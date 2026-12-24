import { normalizeSavings } from "/modules/data-validation.js";

export function createSavings({ S, $, esc, fmt, num, uid, today, save, addTx, armed, matTxt, recalcCrypto, fxUpdate, renderTotals, TAX }) {
  function termMonths(a, b) {
    if (!a || !b) return 0;
    const A = new Date(a + "T00:00:00"), B = new Date(b + "T00:00:00"); if (!(B > A)) return 0;
    let mm = (B.getFullYear() - A.getFullYear()) * 12 + (B.getMonth() - A.getMonth());
    let anc = new Date(A.getFullYear(), A.getMonth() + mm, A.getDate());
    if (anc > B) { mm--; anc = new Date(A.getFullYear(), A.getMonth() + mm, A.getDate()) }
    return Math.round((mm + Math.round((B - anc) / 86400000) / 30.4375) * 100) / 100;
  }
  function completedMonths(start, end = today()) {
    if (!start) return 0;
    const a = new Date(start + "T00:00:00"), b = new Date(end + "T00:00:00");
    if (!(b >= a)) return 0;
    const monthDay = offset => {
      const month = a.getMonth() + offset, year = a.getFullYear() + Math.floor(month / 12), normalizedMonth = ((month % 12) + 12) % 12;
      return new Date(year, normalizedMonth, Math.min(a.getDate(), new Date(year, normalizedMonth + 1, 0).getDate()));
    };
    let count = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
    if (monthDay(count) > b) count--;
    return Math.max(0, count);
  }
  function balanceAt(s, end = today()) {
    const principal = num(s.val), rate = num(s.rate);
    if (s.kind !== "Cont de economii" || !(principal > 0) || !(rate > 0)) return principal;
    const months = completedMonths(s.start, end), monthlyNetRate = rate * (1 - TAX) / 1200;
    return Math.round(principal * Math.pow(1 + monthlyNetRate, months) * 100) / 100;
  }
  function intGross(s) { const m = termMonths(s.start, s.mat); if (!(m > 0) || !(num(s.val) > 0) || !(num(s.rate) > 0)) return 0; return num(s.val) * num(s.rate) / 100 * m / 12 }
  function termTxt(s) { const m = termMonths(s.start, s.mat); return m > 0 ? `<div class="mut" style="font-size:12px">durată: ${m.toLocaleString("ro-RO", { maximumFractionDigits: 2 })} luni</div>` : "" }
  function netInterest(s) { return s.kind === "Cont de economii" ? balanceAt(s) - num(s.val) : intGross(s) * (1 - TAX) }
  function intTxt(s) { if (s.kind === "Crypto") return ""; const net = netInterest(s); if (!(net > 0)) return "–"; return fmt(net, s.cur) + (s.kind === "Cont de economii" ? `<div class="mut" style="font-size:12px">net acumulat · ${completedMonths(s.start)} luni</div>` : `<div class="mut" style="font-size:12px">brut ${fmt(intGross(s), s.cur)}</div>`) }
  function intTot() { const o = {}; S.sav.forEach(s => { const net = netInterest(s); if (net > 0) o[s.cur] = (o[s.cur] || 0) + net }); const ks = Object.keys(o).sort(); return ks.length ? ks.map(k => fmt(o[k], k)).join(" + ") : "–" }

  function renderSav() {
    const target = $("sv-fund-target"), source = $("sv-fund-source");
    if (target && source) {
      const oldTarget = target.value, oldSource = source.value;
      target.innerHTML = S.sav.filter(s => s.kind !== "Crypto").map(s => `<option value="${esc(s.id)}">${esc(s.name)} (${s.cur})</option>`).join("") || '<option value="">(nicio economie)</option>';
      source.innerHTML = S.accs.map(a => `<option value="${esc(a.id)}">${esc(a.acc)} (${a.cur})</option>`).join("") || '<option value="">(niciun cont)</option>';
      if ([...target.options].some(o => o.value === oldTarget)) target.value = oldTarget;
      if ([...source.options].some(o => o.value === oldSource)) source.value = oldSource;
    }
    const T = {}; S.sav.forEach(s => { T[s.cur] = (T[s.cur] || 0) + balanceAt(s) });
    const tot = Object.keys(T).sort().map(k => fmt(T[k], k)).join(" + ") || "0";
    $("sav").innerHTML = `<table><tr><th>Nume</th><th>Tip</th><th>Valoare</th><th>Monedă</th><th>Dobândă (% pe an)</th><th>Început</th><th>Scadență</th><th class="n">Dobândă estimată (net)</th><th>Ultima modificare</th><th></th></tr>${S.sav.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${s.id === "rx" ? `<input class="bud sv" type="number" step="0.0001" min="0" inputmode="decimal" value="${s.qty || ""}" data-id="${s.id}" data-f="qty" placeholder="0"> ETH<div class="mut">≈ ${fmt(parseFloat(s.val) || 0, s.cur)}${S.eth && S.eth.usd > 0 ? ` · 1 ETH = ${fmt(S.eth.usd, "USD")}` : ""}</div>` : `<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.val}" data-id="${s.id}" data-f="val">${s.kind === "Cont de economii" ? `<div class="mut" style="font-size:12px">sold estimat: ${fmt(balanceAt(s), s.cur)}</div>` : ""}`}</td><td><select class="sv" data-id="${s.id}" data-f="cur">${["RON", "EUR", "USD"].map(c => `<option${c === s.cur ? " selected" : ""}>${c}</option>`).join("")}</select></td><td>${s.kind === "Crypto" ? "" : `<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.rate || ""}" data-id="${s.id}" data-f="rate">`}</td><td>${s.kind === "Crypto" ? "" : `<input class="sv" type="date" value="${s.start || ""}" data-id="${s.id}" data-f="start">`}</td><td>${s.kind === "Crypto" ? "" : s.kind === "Cont de economii" ? "Fără scadență" : `<input class="sv" type="date" value="${s.mat || ""}" data-id="${s.id}" data-f="mat">${matTxt(s.mat)}${termTxt(s)}`}</td><td class="n">${intTxt(s)}</td><td class="mut">${s.upd || "–"}</td><td><button class="sd" data-id="${s.id}" title="Șterge">×</button></td></tr>`).join("")}</table><div class="sum"><div><span>Total economii (sold estimat)</span><b>${tot}</b></div><div><span>Dobândă estimată netă (impozit 10%)</span><b>${intTot()}</b></div></div>`;
    if (!S.sav.length) $("sav").innerHTML = '<span class="mut">Nu ai adăugat economii. Adaugă prima mai jos.</span>';
    document.querySelectorAll(".sv").forEach(i => i.onchange = () => {
      const s = S.sav.find(z => z.id === i.dataset.id); if (!s) return;
      const f = i.dataset.f, previous = s[f]; s[f] = (f === "val" || f === "qty") ? (parseFloat(i.value) || 0) : i.value;
      try { S.sav = normalizeSavings(S.sav) } catch (error) { s[f] = previous; i.value = previous ?? ""; $("sv-msg").textContent = error.message; return }
      const updated = S.sav.find(z => z.id === i.dataset.id);
      if (f === "qty" || f === "cur") recalcCrypto();
      updated.upd = today(); $("sv-msg").textContent = ""; save(); renderSav(); renderTotals();
      if (f === "qty" && updated.qty > 0 && !(S.eth && S.eth.usd > 0)) fxUpdate(true);
    });
    document.querySelectorAll("button.sd").forEach(b => b.onclick = () => { if (armed(b)) { S.sav = S.sav.filter(z => z.id !== b.dataset.id); save(); renderSav(); renderTotals() } });
  }

  const updateFormForKind = () => {
    const account = $("sv-kind").value === "Cont de economii";
    $("sv-val-wrap").firstChild.textContent = account ? "Sold inițial" : "Valoare";
    $("sv-rate-wrap").firstChild.textContent = account ? "Dobândă anuală (%)" : "Dobândă (% pe an)";
    $("sv-mat-wrap").hidden = account;
    $("sv-start").required = account;
    $("sv-rate").required = account;
  };
  $("sv-kind").onchange = updateFormForKind;
  updateFormForKind();
  $("sv-fund-date").value = today();
  $("sv-fund-toggle").onclick = () => { const form = $("sv-fund-form"), open = form.style.display === "none"; form.style.display = open ? "" : "none"; $("sv-fund-toggle").textContent = open ? "Ascunde" : "Arată" };
  $("sv-fund-add").onclick = () => {
    const target = S.sav.find(s => s.id === $("sv-fund-target").value), source = S.accs.find(a => a.id === $("sv-fund-source").value);
    const amount = num($("sv-fund-amount").value), message = $("sv-fund-msg");
    if (!target || !source) { message.textContent = "Adaugă o economie și un cont principal mai întâi."; return }
    if (target.cur !== source.cur) { message.textContent = "Moneda contului și a economiei trebuie să fie aceeași."; return }
    if (!(amount > 0)) { message.textContent = "Introdu o sumă mai mare decât zero."; return }
    const transaction = { id: uid(), d: $("sv-fund-date").value || today(), t: "c", a: amount, c: source.cur, acc: source.acc, cat: "Economii", n: `Alimentare: ${target.name}` };
    target.val = Math.round((num(target.val) + amount) * 100) / 100; target.upd = today();
    addTx(transaction); save(); renderSav(); renderTotals();
    $("sv-fund-amount").value = ""; message.textContent = `Suma a fost adăugată la „${target.name}”.`;
  };
  $("sv-add").onclick = () => {
    const n = $("sv-name").value.trim(); if (!n) return;
    let savings;
    const kind = $("sv-kind").value;
    if (kind === "Cont de economii" && !$("sv-start").value) { $("sv-msg").textContent = "Data de început este necesară pentru calculul dobânzii lunare."; return }
    if (kind === "Cont de economii" && !(parseFloat($("sv-rate").value) > 0)) { $("sv-msg").textContent = "Introdu dobânda anuală a contului."; return }
    try { savings = normalizeSavings([...S.sav, { id: uid(), name: n, kind, cur: $("sv-cur").value, val: parseFloat($("sv-val").value) || 0, rate: $("sv-rate").value.trim(), start: $("sv-start").value, mat: kind === "Cont de economii" ? "" : $("sv-mat").value, upd: today() }]) }
    catch (error) { $("sv-msg").textContent = error.message; return }
    S.sav = savings; ["sv-name", "sv-val", "sv-rate", "sv-start", "sv-mat"].forEach(i => { $(i).value = "" }); $("sv-msg").textContent = ""; save(); renderSav(); renderTotals();
  };
  return { renderSav, intGross, termMonths, balanceAt };
}
