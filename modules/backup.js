import { createDefaultUtilities, normalizeUtilities } from "/modules/utilities.js";
import {
  normalizeAccounts, normalizeCryptoCash, normalizeCryptoInvestments, normalizeEthereumPrice,
  normalizeMarketPrices, normalizeSavings, normalizeStockCash, normalizeStockInvestments,
  normalizeTransaction, normalizeTransfers
} from "/modules/data-validation.js";

export function createBackup({ S, $, today, uid, defAccs, save, render, delTx, pushTx, migrate }) {
  function showMessage(text, isError) {
    const message = $("bk-msg");
    message.textContent = text;
    message.className = isError ? "neg" : "mut";
  }

  async function saveFile(name, text, messageId) {
    const say = (text, isError) => {
      if (messageId) {
        const message = $(messageId);
        message.textContent = text;
        message.className = isError ? "neg" : "mut";
      } else {
        showMessage(text, isError);
      }
    };
    try {
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      say("Fișierul " + name + " a fost descărcat.");
      return true;
    } catch (e) {
      if (messageId) {
        say("Salvarea fișierului nu a reușit.", true);
        return false;
      }
      $("bk-text").value = text;
      $("bk-text").parentElement.open = true;
      say("Copiază textul din caseta de mai jos și păstrează-l într-un fișier " + name + ".");
      return true;
    }
  }

  function backupData() {
    return {
      app: "finante-familie",
      v: 1,
      at: new Date().toISOString(),
      data: {
        tx: S.tx, bud: S.bud, fx: S.fx, fxMeta: S.fxMeta || {}, eth: S.eth || {},
        cry: S.cry, cryF: S.cryF, stk: S.stk, stkF: S.stkF, px: S.px, cpx: S.cpx,
        hist: S.hist, goals: S.goals, ef: S.ef, rem: S.rem, taxCry: S.taxCry,
        sav: S.sav, accs: S.accs, tr: S.tr, utilities: S.utilities, purchases: S.purchases || []
      }
    };
  }

  let pendingBackup = null;
  function parseBackup(text) {
    let value;
    try {
      value = JSON.parse(text);
    } catch (e) {
      return null;
    }
    if (!value || value.app !== "finante-familie" || !value.data || !Array.isArray(value.data.tx)) return null;
    const data = value.data;
    let utilities;
    try {
      utilities = data.utilities === undefined
        ? createDefaultUtilities()
        : normalizeUtilities(data.utilities, { rejectDuplicatePeriods: true });
    } catch {
      return null;
    }
    let accs;
    let transfers;
    const arrayOrEmpty = input => Array.isArray(input) ? input : [];
    const requiredArray = (input, field) => {
      if (input === undefined) return [];
      if (!Array.isArray(input)) throw new Error(`Lista ${field} invalidă`);
      return input;
    };
    let sav, cry, cryF, stk, stkF, px, cpx, eth;
    try {
      accs = normalizeAccounts(data.accs === undefined ? defAccs() : data.accs);
      transfers = normalizeTransfers(data.tr === undefined ? [] : data.tr, accs);
      sav = normalizeSavings(requiredArray(data.sav, "economii"));
      cry = normalizeCryptoInvestments(requiredArray(data.cry, "crypto"));
      cryF = normalizeCryptoCash(requiredArray(data.cryF, "lichidități crypto"));
      stk = normalizeStockInvestments(requiredArray(data.stk, "acțiuni"));
      stkF = normalizeStockCash(requiredArray(data.stkF, "lichidități în platforme"));
      px = normalizeMarketPrices(requiredArray(data.px, "prețuri acțiuni"), "acțiuni");
      cpx = normalizeMarketPrices(requiredArray(data.cpx, "prețuri crypto"), "crypto");
      eth = normalizeEthereumPrice(data.eth || {});
    } catch (error) {
      return { validationError: error.message };
    }
    const transactions = [];
    const transactionIds = new Set();
    let invalidTransactions = 0;
    data.tx.forEach(transaction => {
      try {
        const normalized = normalizeTransaction({ ...transaction, id: transaction?.id || uid() });
        if (transactionIds.has(normalized.id)) throw new Error("Duplicate transaction ID");
        transactionIds.add(normalized.id);
        transactions.push(normalized);
      } catch {
        invalidTransactions++;
      }
    });
    return {
      tx: transactions,
      bad: invalidTransactions,
      bud: data.bud && typeof data.bud === "object" ? data.bud : {},
      fx: data.fx || { EUR: 0, USD: 0 },
      fxMeta: data.fxMeta || {},
      eth,
      cry,
      cryF,
      stk,
      stkF,
      px,
      cpx,
      hist: arrayOrEmpty(data.hist),
      goals: arrayOrEmpty(data.goals),
      ef: data.ef || { months: 6, src: null },
      rem: arrayOrEmpty(data.rem),
      taxCry: data.taxCry || "",
      sav,
      accs,
      tr: transfers,
      utilities,
      purchases: Array.isArray(data.purchases) ? data.purchases.filter(item =>
        item && typeof item.id === "string" && typeof item.name === "string"
      ).map(item => ({
        id: item.id,
        name: item.name.slice(0, 200),
        project: typeof item.project === "string" ? item.project.slice(0, 200) : "",
        amount: Number.isFinite(Number(item.amount)) ? Math.max(0, Number(item.amount)) : 0,
        bought: !!item.bought,
        boughtDate: typeof item.boughtDate === "string" ? item.boughtDate : ""
      })) : []
    };
  }

  function askToImport(text) {
    const backup = parseBackup(text);
    if (backup?.validationError) {
      showMessage("Copia de rezervă respinsă: " + backup.validationError + ". Datele curente nu au fost modificate.", true);
      return;
    }
    if (!backup) {
      showMessage("Conținutul nu e o copie de rezervă validă a aplicației.", true);
      return;
    }
    pendingBackup = backup;
    $("bk-conf-t").textContent = "Copia conține " + backup.tx.length + " tranzacții, "
      + backup.sav.length + " economii, " + backup.cry.length + " poziții crypto și "
      + backup.stk.length + " poziții în acțiuni"
      + " și " + backup.utilities.domains.length + " domenii în tabelul de chirie/utilități"
      + (backup.bad ? " (" + backup.bad + " tranzacții invalide au fost ignorate)" : "")
      + ". Importul înlocuiește toate datele curente.";
    $("bk-conf").style.display = "";
    showMessage("");
  }

  $("bk-exp").onclick = async () => {
    const ok = await saveFile("finante-familie-copie-" + today() + ".json", JSON.stringify(backupData(), null, 1));
    if (ok) {
      S.bkAt = Date.now();
      save();
      render();
    }
  };
  $("bk-file").onchange = event => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => askToImport(String(reader.result));
    reader.onerror = () => showMessage("Nu am putut citi fișierul.", true);
    reader.readAsText(file);
    event.target.value = "";
  };
  $("bk-paste").onclick = () => askToImport($("bk-text").value);
  $("bk-no").onclick = () => {
    pendingBackup = null;
    $("bk-conf").style.display = "none";
  };
  $("bk-go").onclick = async () => {
    const backup = pendingBackup;
    if (!backup) return;
    const button = $("bk-go");
    button.disabled = true;
    showMessage("Se importă și se sincronizează datele…");
    try {
      const retainedIds = new Set(backup.tx.map(transaction => transaction.id));
      const removals = S.tx
        .filter(transaction => !retainedIds.has(transaction.id))
        .map(transaction => delTx(transaction.id));
      const writes = backup.tx.map(transaction => pushTx(transaction));
      const transactionResults = await Promise.all([...removals, ...writes]);
      if (transactionResults.some(result => result !== true)) {
        showMessage("Importul nu a fost confirmat integral. Modificările nesincronizate au rămas în coada locală; verifică conexiunea și reîncearcă.", true);
        return;
      }

      S.tx = backup.tx;
      S.bud = backup.bud;
      S.fx = backup.fx;
      S.fxMeta = backup.fxMeta;
      S.eth = backup.eth;
      S.cry = backup.cry;
      S.cryF = backup.cryF;
      S.stk = backup.stk;
      S.stkF = backup.stkF;
      S.px = backup.px;
      S.cpx = backup.cpx;
      S.hist = backup.hist;
      S.goals = backup.goals;
      S.ef = backup.ef;
      S.rem = backup.rem;
      S.taxCry = backup.taxCry;
      S.sav = backup.sav;
      S.accs = backup.accs;
      S.tr = backup.tr;
      S.utilities = backup.utilities;
      S.purchases = backup.purchases || [];
      migrate();
      $("fx-eur").value = S.fx.EUR || "";
      $("fx-usd").value = S.fx.USD || "";
      render();

      if (!await save(true)) {
        showMessage("Tranzacțiile au fost confirmate, dar setările nu au fost sincronizate. Reîncearcă importul după verificarea conexiunii.", true);
        return;
      }

      pendingBackup = null;
      $("bk-conf").style.display = "none";
      showMessage("Copia a fost importată: " + backup.tx.length + " tranzacții.");
    } catch (error) {
      console.error("Backup import error:", error);
      showMessage("Importul nu a putut fi confirmat. Verifică conexiunea și reîncearcă.", true);
    } finally {
      button.disabled = false;
    }
  };

  return { showMessage, saveFile };
}
