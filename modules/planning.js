export function createPlanning({ S, $, accOf, accBal, srcList, fxr, isOpen, isSavingsTransfer, fmt, esc, num, uid, today, save, render, armed, intGross, balanceAt, TAX }) {
  let goalEdit = null, gSel = new Set();

  function srcAmt(id) {
    if (id.slice(0, 2) === "a:") { const r = accOf(id.slice(2)); return r ? { a: accBal(r), c: r.cur } : null }
    const x = S.sav.find(z => z.id === id.slice(2)); return x ? { a: balanceAt(x), c: x.cur } : null;
  }
  function goalProg(g) {
    let t = 0, miss = false; const gr = fxr(g.cur);
    (g.src || []).forEach(id => { const o = srcAmt(id); if (!o) { miss = true; return } if (o.c === g.cur) t += o.a; else { const r = fxr(o.c); if (r && gr) t += o.a * r / gr; else miss = true } });
    return { t, miss };
  }
  function renderGoals() {
    const sl = srcList(), box = $("fb-g");
    [...gSel].forEach(id => { if (!sl.some(x => x.id === id)) gSel.delete(id) });
    box.innerHTML = sl.length ? sl.map(x => `<label><input type="checkbox" data-gs="${esc(x.id)}"${gSel.has(x.id) ? " checked" : ""}> ${esc(x.l)}</label>`).join("") : '<span class="mut">Adaugă mai întâi conturi sau economii.</span>';
    $("fs-g").textContent = gSel.size ? gSel.size + " alese" : "Alege";
    $("goals").innerHTML = S.goals.length ? S.goals.map(g => {
      const p = goalProg(g), tg = num(g.target), pc = tg > 0 ? p.t / tg * 100 : 0, done = p.t >= tg && tg > 0;
      return `<div style="padding:10px 0;border-bottom:1px solid var(--bd)"><div class="row" style="justify-content:space-between"><b>${esc(g.name)}</b><span><button class="ed" data-id="${g.id}" title="Editează">✎</button><button class="xl" data-id="${g.id}" title="Șterge">×</button></span></div><div class="bar" style="margin:6px 0"><i style="width:${Math.max(0, Math.min(100, pc))}%;background:${done ? "var(--ok)" : "var(--ac)"}"></i></div><div>${fmt(p.t, g.cur)} din ${fmt(tg, g.cur)} <b class="${done ? "pos" : ""}">(${Math.round(pc)}%)</b></div>${p.miss ? '<div class="mut">Progres incomplet: o sursă nu este disponibilă sau lipsește cursul valutar.</div>' : ""}</div>`;
    }).join("") : '<span class="mut">Niciun obiectiv.</span>';
  }
  function gReset() { goalEdit = null; gSel = new Set(); $("fd-g").open = false; ["g-name", "g-target"].forEach(i => { $(i).value = "" }); $("g-add").textContent = "Adaugă obiectiv"; $("g-cancel").style.display = "none" }
  $("fb-g").onchange = e => { const i = e.target; if (!i.dataset.gs) return; if (i.checked) gSel.add(i.dataset.gs); else gSel.delete(i.dataset.gs); $("fs-g").textContent = gSel.size ? gSel.size + " alese" : "Alege" };
  $("g-cancel").onclick = () => { gReset(); renderGoals(); $("g-msg").textContent = "" };
  $("g-add").onclick = () => {
    const m = $("g-msg"), name = $("g-name").value.trim(), target = num($("g-target").value);
    if (!name) { m.textContent = "Scrie un nume."; return }
    if (!(target > 0)) { m.textContent = "Introdu suma țintă."; return }
    if (!gSel.size) { m.textContent = "Alege cel puțin o sursă."; return }
    const o = { id: goalEdit || uid(), name, target, cur: $("g-cur").value, src: [...gSel] };
    const i = goalEdit ? S.goals.findIndex(z => z.id === goalEdit) : -1; if (i >= 0) S.goals[i] = o; else S.goals.push(o);
    const was = !!goalEdit; gReset(); save(); render(); m.textContent = was ? "Obiectivul a fost modificat." : "Obiectivul a fost adăugat.";
  };
  $("goals").onclick = e => {
    const ed = e.target.closest("button.ed");
    if (ed) { const g = S.goals.find(z => z.id === ed.dataset.id); if (!g) return; goalEdit = g.id; gSel = new Set(g.src || []); $("g-name").value = g.name; $("g-target").value = g.target; $("g-cur").value = g.cur; $("g-add").textContent = "Salvează modificarea"; $("g-cancel").style.display = ""; $("g-msg").textContent = ""; renderGoals(); return }
    const dl = e.target.closest("button.xl");
    if (dl && armed(dl)) { S.goals = S.goals.filter(z => z.id !== dl.dataset.id); if (goalEdit === dl.dataset.id) gReset(); save(); render() }
  };

  function prevMonth(m) { const a = m.split("-").map(Number), d = new Date(a[0], a[1] - 2, 1); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") }
  function monthsBack(n) { const set = new Set(); let m = today().slice(0, 7); for (let i = 0; i < n; i++) { m = prevMonth(m); set.add(m) } return set }
  function pastWindow(txs) {
    const cm = today().slice(0, 7), past = txs.filter(x => x.d.slice(0, 7) < cm); if (!past.length) return null;
    const first = past.reduce((m, x) => x.d.slice(0, 7) < m ? x.d.slice(0, 7) : m, "9999-99"), f = first.split("-").map(Number), c = cm.split("-").map(Number);
    const n = Math.min(12, Math.max(1, (c[0] - f[0]) * 12 + (c[1] - f[1]))); return { n, set: monthsBack(n) };
  }
  function avgExpRON() {
    const w = pastWindow(S.tx.filter(x => x.t === "c" && !isSavingsTransfer(x))); if (!w) return { avg: 0, n: 0 };
    let sum = 0; S.tx.forEach(x => { if (x.t !== "c" || isSavingsTransfer(x) || !w.set.has(x.d.slice(0, 7))) return; const r = fxr(x.c); if (r) sum += x.a * r });
    return { avg: sum / w.n, n: w.n };
  }
  function avgNetRON() {
    const w = pastWindow(S.tx.filter(x => !isOpen(x) && !isSavingsTransfer(x))); if (!w) return null;
    let sum = 0; S.tx.forEach(x => { if (isOpen(x) || isSavingsTransfer(x) || !w.set.has(x.d.slice(0, 7))) return; const r = fxr(x.c); if (r) sum += (x.t === "v" ? x.a : -x.a) * r });
    return { avg: sum / w.n, n: w.n };
  }
  function efSrcIds() { return S.ef.src || srcList().filter(x => x.id.slice(0, 2) === "a:").map(x => x.id) }
  function renderEF() {
    const sl = srcList(), box = $("fb-ef"), ids = efSrcIds();
    box.innerHTML = sl.length ? sl.map(x => `<label><input type="checkbox" data-es="${esc(x.id)}"${ids.includes(x.id) ? " checked" : ""}> ${esc(x.l)}</label>`).join("") : '<span class="mut">Adaugă mai întâi conturi sau economii.</span>';
    $("fs-ef").textContent = S.ef.src ? ids.length + " alese" : "Toate conturile";
    if (document.activeElement !== $("ef-months")) $("ef-months").value = S.ef.months || 6;
    let liq = 0, miss = false; ids.forEach(id => { const o = srcAmt(id); if (!o) return; const r = fxr(o.c); if (!r) { if (o.a) miss = true; return } liq += o.a * r });
    const ex = avgExpRON(), tg = num(S.ef.months) || 6;
    if (!(ex.avg > 0)) { $("ef-out").innerHTML = '<div class="mut">Calculul apare după ce ai cel puțin o lună încheiată cu cheltuieli.</div>'; return }
    const mo = liq / ex.avg, pc = Math.max(0, Math.min(100, mo / tg * 100)), ok = mo >= tg;
    $("ef-out").innerHTML = `<div style="font-size:17px"><b class="${ok ? "pos" : "neg"}">Ai acoperite ${mo.toLocaleString("ro-RO", { maximumFractionDigits: 1 })} luni</b> de cheltuieli (țintă: ${tg.toLocaleString("ro-RO")} luni)</div><div class="bar" style="margin:8px 0"><i style="width:${pc}%;background:${ok ? "var(--ok)" : "var(--wa)"}"></i></div><div class="mut">Lichidități: ${fmt(liq, "RON")} · Cheltuieli medii: ${fmt(ex.avg, "RON")} pe lună (${ex.n} ${ex.n === 1 ? "lună" : "luni"} întregi)${ok ? "" : " · Mai ai nevoie de " + fmt(tg * ex.avg - liq, "RON") + " pentru țintă"}</div>${miss ? '<div class="mut">Sumele în EUR sau USD lipsesc din calcul până nu introduci cursul.</div>' : ""}`;
  }
  $("ef-months").onchange = () => { S.ef.months = num($("ef-months").value) || 6; save(); render() };
  $("fb-ef").onchange = e => { const i = e.target; if (!i.dataset.es) return; const cur = new Set(efSrcIds()); if (i.checked) cur.add(i.dataset.es); else cur.delete(i.dataset.es); S.ef.src = [...cur]; save(); render() };
  function renderProj(T, miss) {
    const el = $("proj");
    if (miss.size) { el.innerHTML = '<div class="mut">Proiecția apare după ce introduci cursurile EUR și USD.</div>'; return }
    const a = avgNetRON(); if (!a) { el.innerHTML = '<div class="mut">Proiecția patrimoniului apare după cel puțin o lună încheiată cu tranzacții.</div>'; return }
    const rows = [3, 6, 12].map(k => {
      const lim = new Date(); lim.setMonth(lim.getMonth() + k); const limS = lim.getFullYear() + "-" + String(lim.getMonth() + 1).padStart(2, "0") + "-" + String(lim.getDate()).padStart(2, "0");
      let it = 0; S.sav.forEach(s => {
        if (s.kind === "Cont de economii") it += (balanceAt(s, limS) - balanceAt(s, today())) * fxr(s.cur);
        else { const g = intGross(s); if (g > 0 && s.mat > today() && s.mat <= limS) it += g * (1 - TAX) * fxr(s.cur) }
      });
      const v = T + k * a.avg + it, d = v - T;
      return `<tr><td>Peste ${k} luni</td><td class="n">${fmt(v, "RON")}</td><td class="n"><span class="${d >= 0 ? "pos" : "neg"}">${d >= 0 ? "+" : "−"}${fmt(Math.abs(d), "RON")}</span></td></tr>`;
    }).join("");
    el.innerHTML = `<div style="font-weight:700;margin-bottom:6px">Proiecția patrimoniului (estimare)</div><div class="scroll"><table><tr><th>Orizont</th><th class="n">Patrimoniu estimat</th><th class="n">Față de azi</th></tr>${rows}</table></div><div class="mut" style="margin-top:4px">Se bazează pe economia medie lunară de ${fmt(a.avg, "RON")} (ultimele ${a.n} ${a.n === 1 ? "lună întreagă" : "luni întregi"}), dobânda netă estimată a depozitelor la scadență și capitalizarea lunară a conturilor de economii. Nu ține cont de variațiile de curs sau de prețurile investițiilor.</div>`;
  }
  return { renderGoals, renderEF, renderProj, pastWindow };
}
