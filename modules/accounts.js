import { normalizeAccounts, normalizeTransfers } from "/modules/data-validation.js";

export function createAccounts({ S, $, esc, fmt, num, uid, today, save, render, armed, startEdit, delTx }) {
  let ledgerAccountId = null;
  let transferEditId = null;

  function accountNames() {
    const seen = [];
    S.accs.map((account, index) => ({ account, index }))
      .sort((a, b) => accountPriority(a.account) - accountPriority(b.account) || a.index - b.index)
      .forEach(({ account }) => { if (!seen.includes(account.acc)) seen.push(account.acc); });
    return seen;
  }

  function rowMatch(account, transaction) {
    return transaction.acc === account.acc && (!account.cur || transaction.c === account.cur);
  }

  function orphan(transaction) {
    return !S.accs.some(account => rowMatch(account, transaction));
  }

  function accountById(id) {
    return S.accs.find(account => account.id === id);
  }

  function sortedAccounts() {
    const currencyOrder = ["RON", "EUR", "USD"];
    return S.accs.map((account, index) => ({ account, index }))
      .sort((a, b) => accountGroup(a.account) - accountGroup(b.account)
        || accountPriority(a.account) - accountPriority(b.account)
        || currencyOrder.indexOf(a.account.cur) - currencyOrder.indexOf(b.account.cur)
        || a.index - b.index)
      .map(row => row.account);
  }

  function accountLabel(account) {
    return account.type === "cash"
      ? (account.acc.toUpperCase().includes(account.cur) ? account.acc : account.acc + " " + account.cur)
      : (account.cur === "RON" ? account.acc : account.acc + " " + account.cur);
  }

  function accountPriority(account) {
    if (account.type === "cash") return 0;
    const index = ["unicredit", "ing", "revolut"].indexOf(account.acc.toLowerCase());
    return index < 0 ? 4 : index + 1;
  }

  function accountGroup(account) {
    return account.cur === "RON" ? 1 : 2;
  }

  function refreshTransactionAccountSelect() {
    const select = $("f-acc"), current = select.value, names = accountNames();
    if (current && !names.includes(current)) names.push(current);
    select.innerHTML = names.length
      ? names.map(name => `<option>${esc(name)}</option>`).join("")
      : '<option value="">(niciun cont)</option>';
    if (current) select.value = current;
  }

  function renderTransfers() {
    const rows = S.tr.slice().sort((a, b) => b.d.localeCompare(a.d));
    const nameFor = id => {
      const account = accountById(id);
      return account ? accountLabel(account) : "cont șters";
    };
    const monthName = date => new Intl.DateTimeFormat("ro-RO", { month: "long", year: "numeric" }).format(new Date(date.slice(0, 7) + "-01T00:00:00"));
    let currentMonth = "";
    const body = rows.map(transfer => {
        const month = transfer.d.slice(0, 7);
        const heading = month !== currentMonth ? (currentMonth = month, `<tr class="monthrow"><td colspan="8"><b>${esc(monthName(transfer.d))}</b></td></tr>`) : "";
        const from = accountById(transfer.from), to = accountById(transfer.to);
        const differentCurrencies = from && to && from.cur !== to.cur;
        const exchangeRate = amount => amount > 0
          ? "1 " + from.cur + " = " + (transfer.b / amount).toLocaleString("ro-RO", { maximumFractionDigits: 4 }) + " " + to.cur
          : "–";
        return `${heading}<tr><td>${transfer.d}</td><td>${esc(nameFor(transfer.from))}</td><td>${esc(nameFor(transfer.to))}</td><td class="n">${fmt(num(transfer.a), from ? from.cur : "")}</td><td class="n">${differentCurrencies ? fmt(num(transfer.b), to.cur) : "–"}</td><td class="n">${differentCurrencies ? exchangeRate(num(transfer.a)) : "–"}</td><td>${esc(transfer.n || "")}</td><td><button class="ed" data-id="${transfer.id}" title="Editează">✎</button><button class="xl" data-id="${transfer.id}" title="Șterge">×</button></td></tr>`;
      }).join("");
    $("tr-list").innerHTML = rows.length
      ? `<table><tr><th>Data</th><th>De la</th><th>Către</th><th class="n">Sumă</th><th class="n">Primit</th><th class="n">Curs</th><th>Notă</th><th></th></tr>${body}</table>`
      : '<span class="mut">Niciun transfer.</span>';
  }

  function transferRateText(fromCurrency, toCurrency, amount, received) {
    return amount > 0 && received > 0
      ? "1 " + fromCurrency + " = " + (received / amount).toLocaleString("ro-RO", { maximumFractionDigits: 4 }) + " " + toCurrency
      : "–";
  }

  function updateTransferRate() {
    const from = accountById($("tr-from").value), to = accountById($("tr-to").value);
    const amount = num($("tr-a").value), received = num($("tr-b").value);
    $("tr-rate").textContent = from && to && from.cur !== to.cur && amount > 0 && received > 0
      ? "Curs efectiv: " + transferRateText(from.cur, to.cur, amount, received)
        + " (și 1 " + to.cur + " = " + (amount / received).toLocaleString("ro-RO", { maximumFractionDigits: 4 }) + " " + from.cur + ")"
      : "";
  }

  function updateTransferLabels() {
    const from = accountById($("tr-from").value), to = accountById($("tr-to").value);
    $("tr-a-l").textContent = "Sumă" + (from ? " (" + from.cur + ")" : "");
    $("tr-b-w").style.display = from && to && from.cur !== to.cur ? "" : "none";
    $("tr-b-l").textContent = "Sumă primită" + (to ? " (" + to.cur + ")" : "");
    updateTransferRate();
  }

  function resetTransferForm() {
    transferEditId = null;
    $("tr-add").textContent = "Adaugă transfer";
    $("tr-cancel").style.display = "none";
    ["tr-a", "tr-b", "tr-n"].forEach(id => { $(id).value = ""; });
    $("tr-d").value = today();
  }

  function renderTransferList() {
    const rows = sortedAccounts();
    const fromSelect = $("tr-from"), toSelect = $("tr-to");
    const previousFrom = fromSelect.value, previousTo = toSelect.value;
    const options = rows.map(account => `<option value="${account.id}">${esc(accountLabel(account))}</option>`).join("");
    fromSelect.innerHTML = options;
    toSelect.innerHTML = options;
    if (rows.some(account => account.id === previousFrom)) fromSelect.value = previousFrom;
    if (rows.some(account => account.id === previousTo)) toSelect.value = previousTo;
    if (rows.length > 1 && fromSelect.value === toSelect.value) {
      const other = rows.find(account => account.id !== fromSelect.value);
      if (other) toSelect.value = other.id;
    }
    updateTransferLabels();
    renderTransfers();
  }

  function renderLedger() {
    const element = $("ledger");
    if (!ledgerAccountId) { element.innerHTML = ""; return; }
    const account = accountById(ledgerAccountId);
    const items = [];
    S.tx.forEach((transaction, index) => {
      if (account ? rowMatch(account, transaction) : orphan(transaction)) {
        items.push({ d: transaction.d, index, kind: "transaction", transaction });
      }
    });
    if (account) S.tr.forEach((transfer, index) => {
      if (transfer.from === account.id) items.push({ d: transfer.d, index: 1e6 + index, kind: "out", transfer });
      else if (transfer.to === account.id) items.push({ d: transfer.d, index: 1e6 + index, kind: "in", transfer });
    });
    items.sort((a, b) => a.d.localeCompare(b.d) || a.index - b.index);
    const running = {}, totals = {};
    if (account && num(account.open)) running[account.cur] = num(account.open);
    const monthName = date => new Intl.DateTimeFormat("ro-RO", { month: "long", year: "numeric" }).format(new Date(date.slice(0, 7) + "-01T00:00:00"));
    const rows = items.map(item => {
      if (item.kind !== "transaction") {
        const transfer = item.transfer, outgoing = item.kind === "out";
        const other = accountById(outgoing ? transfer.to : transfer.from);
        const amount = outgoing ? num(transfer.a) : num(transfer.b);
        running[account.cur] = (running[account.cur] || 0) + (outgoing ? -amount : amount);
        return `<tr><td>${transfer.d}</td><td><i>Transfer</i></td><td><i>${outgoing ? "către " : "de la "}${esc(other ? accountLabel(other) : "cont șters")}${transfer.n ? " · " + esc(transfer.n) : ""}</i></td><td class="n pos">${outgoing ? "" : fmt(amount, account.cur)}</td><td class="n">${outgoing ? fmt(amount, account.cur) : ""}</td><td class="n ${running[account.cur] >= 0 ? "pos" : "neg"}">${fmt(Math.round(running[account.cur] * 100) / 100, account.cur)}</td><td></td></tr>`;
      }
      const transaction = item.transaction, signedAmount = transaction.t === "v" ? transaction.a : -transaction.a;
      running[transaction.c] = (running[transaction.c] || 0) + signedAmount;
      const total = totals[transaction.c] || (totals[transaction.c] = { income: 0, expense: 0 });
      if (transaction.t === "v") total.income += transaction.a;
      else total.expense += transaction.a;
      return `<tr><td>${transaction.d}</td><td>${esc(transaction.cat)}</td><td>${esc(transaction.n || "")}</td><td class="n pos">${transaction.t === "v" ? fmt(transaction.a, transaction.c) : ""}</td><td class="n">${transaction.t === "c" ? fmt(transaction.a, transaction.c) : ""}</td><td class="n ${running[transaction.c] >= 0 ? "pos" : "neg"}">${fmt(Math.round(running[transaction.c] * 100) / 100, transaction.c)}</td><td><button class="ed" data-id="${transaction.id}" title="Editează">✎</button><button class="xl" data-id="${transaction.id}" title="Șterge">×</button></td></tr>`;
    });
    let previousMonth = "";
    const groupedRows = rows.map((row, index) => ({ row, item: items[index] })).reverse().map(({ row, item }) => {
      const month = item.d.slice(0, 7);
      if (month === previousMonth) return row;
      previousMonth = month;
      return `<tr class="monthrow"><td colspan="7"><b>${esc(monthName(item.d))}</b></td></tr>` + row;
    }).join("");
    const summary = Object.keys(totals).sort().map(currency =>
      `<div><span>Total ${currency}</span><b>+${fmt(totals[currency].income, currency)} / −${fmt(totals[currency].expense, currency)}</b></div>`
    ).join("");
    element.innerHTML = `<h2>Evidență: ${esc(account ? accountLabel(account) : "Alte conturi")}</h2>`
      + (account ? `<div class="row" id="led-open-wrap" style="margin-bottom:8px;align-items:flex-end"><label>Sold inițial (${account.cur})<input id="led-open" type="number" step="0.01" inputmode="decimal" value="${account.open || ""}" placeholder="0"></label></div>` : "")
      + (items.length ? `<div class="scroll"><table><tr><th>Data</th><th>Categorie</th><th>Notă</th><th class="n">Venit</th><th class="n">Cheltuială</th><th class="n">Sold</th><th></th></tr>${groupedRows}</table></div><div class="sum">${summary}</div>` : '<span class="mut">Nicio tranzacție pe acest cont.</span>')
      + '<div class="row" style="margin-top:8px"><button class="sec" id="led-x">Închide</button></div>';
    $("led-x").onclick = () => { ledgerAccountId = null; renderLedger(); };
    if (account) $("led-open").onchange = () => { account.open = num($("led-open").value); save(); render(); };
  }

  function renderBalances() {
    const accounts = sortedAccounts();
    const balanceFor = account => {
      const balance = {};
      if (account && num(account.open)) balance[account.cur] = num(account.open);
      if (account) S.tr.forEach(transfer => {
        if (transfer.from === account.id) balance[account.cur] = (balance[account.cur] || 0) - num(transfer.a);
        if (transfer.to === account.id) balance[account.cur] = (balance[account.cur] || 0) + num(transfer.b);
      });
      S.tx.forEach(transaction => {
        if (account ? rowMatch(account, transaction) : orphan(transaction)) {
          balance[transaction.c] = (balance[transaction.c] || 0) + (transaction.t === "v" ? transaction.a : -transaction.a);
        }
      });
      Object.keys(balance).forEach(currency => { balance[currency] = Math.round(balance[currency] * 100) / 100; });
      return balance;
    };
    const cell = (balance, account) => {
      const currencies = Object.keys(balance).sort();
      if (!currencies.length) return fmt(0, account?.cur || "RON");
      return currencies.map(currency => `<span class="${balance[currency] >= 0 ? "pos" : "neg"}">${fmt(balance[currency], currency)}</span>`).join(" + ");
    };
    const row = (id, name, balance, account) => {
      const zero = Object.keys(balance).every(currency => balance[currency] === 0);
      const deleteControl = account && zero && !S.tr.some(transfer => transfer.from === account.id || transfer.to === account.id)
        ? `<button class="dl rdel" data-id="${id}" title="Șterge">×</button>` : "";
      return `<tr><td>${esc(name)}</td><td class="n">${cell(balance, account)}</td><td><button class="sec led" data-a="${id}">Evidență</button>${deleteControl}</td></tr>`;
    };
    const separator = '<tr><td colspan="3" style="padding:8px 0;border:none"><div style="height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,var(--ac),transparent)"></div></td></tr>';
    let html = "", previousGroup = null;
    accounts.forEach(account => {
      const group = accountGroup(account);
      if (previousGroup !== null && group !== previousGroup) html += separator;
      previousGroup = group;
      html += row(account.id, accountLabel(account), balanceFor(account), account);
    });
    if (S.tx.some(orphan)) html += separator + row("orph", "Alte conturi", balanceFor(null), null);
    $("bal").innerHTML = (S.accs.length ? "" : '<div class="mut" style="margin-bottom:8px">Nu ai adăugat niciun cont. Apasă „Arată” mai jos și adaugă primul cont sau cash.</div>')
      + (html ? `<table><tr><th>Cont</th><th class="n">Sold</th><th></th></tr>${html}</table>` : "");
    refreshTransactionAccountSelect();
    renderTransferList();
  }

  function accountBalance(account) {
    let balance = num(account.open);
    S.tx.forEach(transaction => {
      if (rowMatch(account, transaction)) balance += transaction.t === "v" ? transaction.a : -transaction.a;
    });
    S.tr.forEach(transfer => {
      if (transfer.from === account.id) balance -= num(transfer.a);
      if (transfer.to === account.id) balance += num(transfer.b);
    });
    return balance;
  }

  function sources() {
    return sortedAccounts().map(account => ({ id: "a:" + account.id, l: accountLabel(account) + " (cont)" }))
      .concat(S.sav.map(item => ({ id: "s:" + item.id, l: item.name + " (economie)" })));
  }

  function init() {
    $("acc-toggle").onclick = () => {
      const form = $("acc-form"), open = form.style.display === "none";
      form.style.display = open ? "" : "none";
      $("acc-toggle").textContent = open ? "Ascunde" : "Arată";
    };
    $("ac-add").onclick = () => {
      const name = $("ac-name").value.trim(), cash = $("ac-type").value === "Cash";
      const currency = $("ac-cur").value, message = $("ac-msg");
      if (!name) { message.textContent = "Scrie un nume."; return; }
      try {
        S.accs = normalizeAccounts([...S.accs, {
          id: uid(), acc: name, cur: currency, type: cash ? "cash" : "bank", open: num($("ac-open").value)
        }]);
      } catch (error) { message.textContent = error.message; return; }
      $("ac-name").value = ""; $("ac-open").value = ""; message.textContent = "";
      save(); render();
    };
    $("ledger").onclick = event => {
      const edit = event.target.closest("button.ed");
      if (edit) { startEdit(edit.dataset.id); return; }
      const remove = event.target.closest("button.xl");
      if (!remove) return;
      if (remove.dataset.arm) {
        delTx(remove.dataset.id); S.tx = S.tx.filter(transaction => transaction.id !== remove.dataset.id);
        save(); render(); return;
      }
      remove.dataset.arm = "1"; remove.textContent = "Sigur?"; remove.style.fontSize = "13px";
      setTimeout(() => {
        if (remove.isConnected) { delete remove.dataset.arm; remove.textContent = "×"; remove.style.fontSize = ""; }
      }, 3000);
    };
    $("bal").onclick = event => {
      const remove = event.target.closest("button.rdel");
      if (remove) {
        if (armed(remove)) {
          S.accs = S.accs.filter(account => account.id !== remove.dataset.id);
          if (ledgerAccountId === remove.dataset.id) ledgerAccountId = null;
          save(); render();
        }
        return;
      }
      const ledger = event.target.closest("button.led");
      if (!ledger) return;
      ledgerAccountId = ledgerAccountId === ledger.dataset.a ? null : ledger.dataset.a;
      renderLedger();
      if (ledgerAccountId) $("ledger").scrollIntoView({ block: "nearest" });
    };

    $("tr-d").value = today();
    $("tr-from").onchange = updateTransferLabels;
    $("tr-to").onchange = updateTransferLabels;
    $("tr-a").oninput = updateTransferRate;
    $("tr-b").oninput = updateTransferRate;
    $("tr-toggle").onclick = () => {
      const form = $("tr-form"), open = form.style.display === "none";
      form.style.display = open ? "" : "none";
      $("tr-toggle").textContent = open ? "Ascunde" : "Arată";
    };
    $("tr-list-toggle").onclick = () => {
      const list = $("tr-list"), open = list.style.display === "none";
      list.style.display = open ? "" : "none";
      $("tr-list-toggle").textContent = open ? "Ascunde lista" : "Arată lista";
    };
    $("tr-cancel").onclick = () => { resetTransferForm(); $("tr-msg").textContent = ""; };
    $("tr-add").onclick = () => {
      const message = $("tr-msg"), from = accountById($("tr-from").value), to = accountById($("tr-to").value);
      if (!from || !to) { message.textContent = "Adaugă mai întâi conturile în listă."; return; }
      if (from.id === to.id) { message.textContent = "Alege două conturi diferite."; return; }
      const amount = num($("tr-a").value), differentCurrencies = from.cur !== to.cur;
      const received = differentCurrencies ? num($("tr-b").value) : amount;
      if (!(amount > 0)) { message.textContent = "Introdu suma transferată."; return; }
      if (!(received > 0)) { message.textContent = "Introdu suma primită de contul destinatar."; return; }
      const transfer = {
        id: transferEditId || uid(), d: $("tr-d").value || today(), from: from.id, to: to.id,
        a: amount, b: received, n: $("tr-n").value.trim()
      };
      const index = transferEditId ? S.tr.findIndex(item => item.id === transferEditId) : -1;
      const next = S.tr.slice();
      if (index >= 0) next[index] = transfer; else next.push(transfer);
      let normalized;
      try { normalized = normalizeTransfers(next, S.accs); }
      catch (error) { message.textContent = error.message; return; }
      S.tr = normalized;
      const wasEditing = !!transferEditId;
      resetTransferForm(); save(); render();
      message.textContent = wasEditing ? "Transferul a fost modificat." : "Transferul a fost adăugat.";
    };
    $("tr-list").onclick = event => {
      const edit = event.target.closest("button.ed");
      if (edit) {
        const transfer = S.tr.find(item => item.id === edit.dataset.id);
        if (!transfer) return;
        transferEditId = transfer.id;
        $("tr-form").style.display = ""; $("tr-toggle").textContent = "Ascunde";
        $("tr-from").value = transfer.from; $("tr-to").value = transfer.to; updateTransferLabels();
        $("tr-a").value = transfer.a; $("tr-b").value = transfer.b;
        $("tr-d").value = transfer.d; $("tr-n").value = transfer.n || "";
        $("tr-add").textContent = "Salvează modificarea"; $("tr-cancel").style.display = "";
        $("tr-msg").textContent = ""; $("tr-form").scrollIntoView({ block: "nearest" });
        return;
      }
      const remove = event.target.closest("button.xl");
      if (remove && armed(remove)) {
        S.tr = S.tr.filter(item => item.id !== remove.dataset.id);
        if (transferEditId === remove.dataset.id) resetTransferForm();
        save(); render();
      }
    };
  }

  return {
    accountBalance,
    accountById,
    accountLabel,
    accountNames,
    init,
    orphan,
    renderBalances,
    renderLedger,
    rowMatch,
    sources,
    sortedAccounts
  };
}
