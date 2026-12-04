import { normalizeSavings } from "/modules/data-validation.js";

export function createSavings({ S, $, esc, fmt, num, uid, today, save, armed, matTxt, recalcCrypto, fxUpdate, renderTotals, TAX }) {
  function termMonths(a, b) {
    if (!a || !b) return 0;
    const A = new Date(a + "T00:00:00"), B = new Date(b + "T00:00:00"); if (!(B > A)) return 0;
    let mm = (B.getFullYear() - A.getFullYear()) * 12 + (B.getMonth() - A.getMonth());
    let anc = new Date(A.getFullYear(), A.getMonth() + mm, A.getDate());
    if (anc > B) { mm--; anc = new Date(A.getFullYear(), A.getMonth() + mm, A.getDate()) }
    return Math.round((mm + Math.round((B - anc) / 86400000) / 30.4375) * 100) / 100;
  }
  function intGross(s) { const m = termMonths(s.start, s.mat); if (!(m > 0) || !(num(s.val) > 0) || !(num(s.rate) > 0)) return 0; return num(s.val) * num(s.rate) / 100 * m / 12 }
  function termTxt(s) { const m = termMonths(s.start, s.mat); return m > 0 ? `<div class="mut" style="font-size:12px">durată: ${m.toLocaleString("ro-RO", { maximumFractionDigits: 2 })} luni</div>` : "" }
  function intTxt(s) { if (s.kind === "Crypto") return ""; const g = intGross(s); if (!(g > 0)) return "–"; return fmt(g * (1 - TAX), s.cur) + `<div class="mut" style="font-size:12px">brut ${fmt(g, s.cur)}</div>` }
  function intTot() { const o = {}; S.sav.forEach(s => { const g = intGross(s); if (g > 0) o[s.cur] = (o[s.cur] || 0) + g * (1 - TAX) }); const ks = Object.keys(o).sort(); return ks.length ? ks.map(k => fmt(o[k], k)).join(" + ") : "–" }

  function renderSav() {
    const T = {}; S.sav.forEach(s => { T[s.cur] = (T[s.cur] || 0) + (parseFloat(s.val) || 0) });
    const tot = Object.keys(T).sort().map(k => fmt(T[k], k)).join(" + ") || "0";
    $("sav").innerHTML = `<table><tr><th>Nume</th><th>Tip</th><th>Valoare</th><th>Monedă</th><th>Dobândă (% pe an)</th><th>Început</th><th>Scadență</th><th class="n">Dobândă estimată (net)</th><th>Ultima modificare</th><th></th></tr>${S.sav.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${s.id === "rx" ? `<input class="bud sv" type="number" step="0.0001" min="0" inputmode="decimal" value="${s.qty || ""}" data-id="${s.id}" data-f="qty" placeholder="0"> ETH<div class="mut">≈ ${fmt(parseFloat(s.val) || 0, s.cur)}${S.eth && S.eth.usd > 0 ? ` · 1 ETH = ${fmt(S.eth.usd, "USD")}` : ""}</div>` : `<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.val}" data-id="${s.id}" data-f="val">`}</td><td><select class="sv" data-id="${s.id}" data-f="cur">${["RON", "EUR", "USD"].map(c => `<option${c === s.cur ? " selected" : ""}>${c}</option>`).join("")}</select></td><td>${s.kind === "Crypto" ? "" : `<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.rate || ""}" data-id="${s.id}" data-f="rate">`}</td><td>${s.kind === "Crypto" ? "" : `<input class="sv" type="date" value="${s.start || ""}" data-id="${s.id}" data-f="start">`}</td><td>${s.kind === "Crypto" ? "" : `<input class="sv" type="date" value="${s.mat || ""}" data-id="${s.id}" data-f="mat">${matTxt(s.mat)}${termTxt(s)}`}</td><td class="n">${intTxt(s)}</td><td class="mut">${s.upd || "–"}</td><td><button class="sd" data-id="${s.id}" title="Șterge">×</button></td></tr>`).join("")}</table><div class="sum"><div><span>Total economii</span><b>${tot}</b></div><div><span>Dobândă estimată până la scadențe (net, după impozit 10%)</span><b>${intTot()}</b></div></div>`;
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

  $("sv-add").onclick = () => {
    const n = $("sv-name").value.trim(); if (!n) return;
    let savings;
    try { savings = normalizeSavings([...S.sav, { id: uid(), name: n, kind: $("sv-kind").value, cur: $("sv-cur").value, val: parseFloat($("sv-val").value) || 0, rate: $("sv-rate").value.trim(), start: $("sv-start").value, mat: $("sv-mat").value, upd: today() }]) }
    catch (error) { $("sv-msg").textContent = error.message; return }
    S.sav = savings; ["sv-name", "sv-val", "sv-rate", "sv-start", "sv-mat"].forEach(i => { $(i).value = "" }); $("sv-msg").textContent = ""; save(); renderSav(); renderTotals();
  };
  return { renderSav, intGross, termMonths };
}
