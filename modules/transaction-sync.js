export function createTransactionSync({
  S, $, txOutbox, getClient, getRole, getUserId, localTransactions, reconciliationFlag,
  normalizeTransaction, normalizeTransactions, pageSize, persistLocalState, safeRender,
  setSyncStatus, getSyncIssue, setSyncIssue, setLoadIssue, getLoadIssue
}) {
  let retryTimer = null, retryDelay = 1000;

  function scheduleRetry() {
    if (retryTimer || txOutbox.isBlocked()) return;
    retryTimer = setTimeout(() => { retryTimer = null; flushTxOutbox() }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  }
  async function sendOperation(operation) {
    const client = getClient(), role = getRole();
    if (!client || (role !== "admin" && role !== "member")) throw new Error("Transaction sync is unavailable");
    if (operation.action === "delete") {
      const { error } = await client.from("transactions").delete().eq("id", operation.id);
      if (error) throw error;
      return true;
    }
    const x = operation.transaction;
    const { error } = await client.from("transactions").upsert({
      id: x.id, d: x.d, t: x.t, a: Number(x.a), c: x.c, acc: x.acc, cat: x.cat, n: x.n || ""
    });
    if (error) throw error;
    return true;
  }
  async function flushTxOutbox() {
    const role = getRole();
    if (!getClient() || (role !== "admin" && role !== "member")) return false;
    const result = await txOutbox.flush(sendOperation);
    if (!result.ok) {
      console.error("Transaction outbox sync error:", result.error);
      const storageError = txOutbox.getError();
      setSyncIssue(txOutbox.isBlocked()
        ? "Coada locală de sincronizare nu poate fi folosită; datele ei au fost păstrate."
        : storageError
          ? "Tranzacțiile nu s-au sincronizat și coada locală nu este disponibilă: " + storageError.message
          : "Există " + result.pending + " modificări nesincronizate; se va reîncerca automat.");
      setSyncStatus("Sincronizare tranzacții în așteptare");
      if (!txOutbox.isBlocked()) scheduleRetry();
      return false;
    }
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    retryDelay = 1000;
    const storageError = txOutbox.getError();
    setSyncIssue(storageError
      ? "Tranzacțiile au fost confirmate, dar coada locală nu a putut fi actualizată: " + storageError.message
      : "");
    setSyncStatus(getSyncIssue() ? "Tranzacții sincronizate cu Supabase ☁️" : "Sincronizat cu Supabase ☁️");
    return true;
  }
  async function enqueueOperation(action, transaction) {
    const queued = await (action === "delete" ? txOutbox.enqueueDelete(transaction) : txOutbox.enqueueUpsert(transaction));
    if (!queued.ok) {
      console.error("Transaction outbox persistence error:", queued.error);
      setSyncIssue(txOutbox.isBlocked()
        ? "Coada locală de sincronizare nu poate fi folosită; datele ei au fost păstrate."
        : "Modificarea nu a putut fi salvată în coada locală de sincronizare.");
      setSyncStatus("Sincronizare tranzacții în așteptare");
      if (!queued.queued || txOutbox.isBlocked()) return false;
    }
    return flushTxOutbox();
  }
  async function pushTx(transaction) {
    const role = getRole();
    if (role !== "admin" && role !== "member") return false;
    return enqueueOperation("upsert", transaction);
  }
  async function delTx(id) {
    if (getRole() !== "admin") return false;
    return enqueueOperation("delete", id);
  }
  function addTx(transaction) { S.tx.push(transaction); pushTx(transaction) }

  txOutbox.subscribe(() => {
    const updated = txOutbox.applyTo(S.tx);
    if (JSON.stringify(updated) !== JSON.stringify(S.tx)) {
      S.tx = updated;
      if (getRole() === "admin") persistLocalState();
      safeRender();
    }
    if (txOutbox.getPendingCount()) {
      setSyncIssue("Există modificări nesincronizate dintr-o altă filă.");
      setSyncStatus("Sincronizare tranzacții în așteptare");
      scheduleRetry();
    } else if (getSyncIssue() === "Există modificări nesincronizate dintr-o altă filă.") {
      setSyncIssue("");
      setSyncStatus("Sincronizat cu Supabase ☁️");
    }
  });
  window.addEventListener("online", () => {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    flushTxOutbox();
  });

  async function loadOutbox() {
    const outboxLoad = await txOutbox.load(getUserId());
    if (!outboxLoad.ok) {
      console.error("Transaction outbox load error:", outboxLoad.error);
      setSyncIssue(txOutbox.isBlocked()
        ? "Coada locală de sincronizare este invalidă; datele ei au fost păstrate."
        : "Coada locală de sincronizare nu poate fi citită.");
    } else if (txOutbox.getPendingCount()) {
      setSyncIssue("Se reîncearcă sincronizarea modificărilor locale.");
    }
    return outboxLoad;
  }
  async function loadTransactions() {
    const client = getClient(), role = getRole(), txData = [];
    for (let from = 0; ; from += pageSize) {
      let page, txError;
      try {
        ({ data: page, error: txError } = await client.from("transactions").select("*").order("id", { ascending: true }).range(from, from + pageSize - 1));
      } catch (error) {
        if (role !== "member") throw error;
        console.error("Member transaction load error:", error);
        setLoadIssue("Tranzacțiile nu s-au încărcat; lista poate fi incompletă.");
        setSyncStatus("Eroare la încărcarea tranzacțiilor");
        return false;
      }
      if (txError) {
        if (role === "member") {
          console.error("Member transaction load error:", txError);
          setLoadIssue("Tranzacțiile nu s-au încărcat; lista poate fi incompletă.");
          setSyncStatus("Eroare la încărcarea tranzacțiilor");
          return false;
        }
        throw txError;
      }
      const rows = page || [];
      txData.push(...rows);
      if (rows.length < pageSize) break;
    }
    let remoteRows;
    try { remoteRows = normalizeTransactions(txData || []) }
    catch (error) {
      console.error("Invalid transaction data received from Supabase:", error);
      setLoadIssue("Supabase a returnat tranzacții invalide; datele nu au fost încărcate.");
      setSyncStatus("Eroare la validarea tranzacțiilor");
      return false;
    }
    let reconciliationRequired = false;
    if (role === "admin") {
      let done = false; try { done = localStorage.getItem(reconciliationFlag) === "1" } catch (e) {}
      const local = localTransactions();
      if (!done && local.length > 0) {
        reconciliationRequired = true;
        const existingIds = new Set(remoteRows.map(x => x.id));
        for (const item of local) {
          if (existingIds.has(item.id)) continue;
          remoteRows.push(normalizeTransaction(item));
          const queued = await txOutbox.enqueueUpsert(item);
          if (!queued.ok) {
            console.error("Local transaction reconciliation queue error:", queued.error);
            setSyncIssue("Tranzacțiile locale nu au putut fi puse în coada de sincronizare.");
          }
        }
      }
    }
    S.tx = txOutbox.applyTo(remoteRows);
    setLoadIssue("");
    if (role === "admin") persistLocalState();
    safeRender();
    if (txOutbox.getPendingCount() || reconciliationRequired) {
      const synced = await flushTxOutbox();
      if (synced && reconciliationRequired) {
        try { localStorage.setItem(reconciliationFlag, "1") }
        catch (error) {
          console.error("Transaction reconciliation marker error:", error);
          setSyncIssue("Tranzacțiile s-au sincronizat, dar marcajul local nu a putut fi salvat.");
        }
      }
    }
    setSyncStatus("Sincronizat cu Supabase ☁️");
    return true;
  }
  $("tx-retry").onclick = async () => {
    const button = $("tx-retry");
    button.disabled = true; button.textContent = "Se reîncearcă…";
    try { await loadTransactions() }
    catch (error) {
      console.error("Member transaction retry error:", error);
      setLoadIssue("Tranzacțiile nu s-au încărcat; lista poate fi incompletă.");
      setSyncStatus("Eroare la încărcarea tranzacțiilor");
    } finally { button.disabled = false; button.textContent = "Reîncearcă încărcarea" }
  };
  function subscribeRealtime() {
    const client = getClient();
    client.channel("rt-tx")
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions" }, payload => {
        if (payload.eventType === "INSERT") {
          let row; try { row = normalizeTransaction(payload.new) } catch (error) { console.error("Invalid realtime transaction:", error); return }
          if (!S.tx.some(x => x.id === row.id)) { S.tx.push(row); S.tx = txOutbox.applyTo(S.tx); if (getRole() === "admin") persistLocalState(); safeRender() }
        } else if (payload.eventType === "UPDATE") {
          let row; try { row = normalizeTransaction(payload.new) } catch (error) { console.error("Invalid realtime transaction:", error); return }
          const index = S.tx.findIndex(x => x.id === row.id);
          if (index !== -1) { S.tx[index] = row; S.tx = txOutbox.applyTo(S.tx); if (getRole() === "admin") persistLocalState(); safeRender() }
        } else if (payload.eventType === "DELETE") {
          S.tx = S.tx.filter(x => x.id !== payload.old.id);
          S.tx = txOutbox.applyTo(S.tx);
          if (getRole() === "admin") persistLocalState();
          safeRender();
        }
      }).subscribe();
  }
  return { addTx, pushTx, delTx, flushTxOutbox, loadOutbox, loadTransactions, subscribeRealtime };
}
