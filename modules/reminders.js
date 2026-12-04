export function createReminders({ S, $, CATS, accNames, esc, fmt, num, uid, today, save, render, armed, daysTo, onPay }) {
  const MSH = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"];
  let remEdit = null;

  function remDue(r) {
    const now = new Date(), day = Math.max(1, Math.min(31, num(r.day) || 1));
    const mk = (y, m) => { const dim = new Date(y, m, 0).getDate(); return y + "-" + String(m).padStart(2, "0") + "-" + String(Math.min(day, dim)).padStart(2, "0") };
    const paidIn = ym => S.tx.some(x => x.t === "c" && x.cat === r.cat && x.d.slice(0, 7) === ym);
    const y = now.getFullYear(), m = now.getMonth() + 1;
    if (r.freq === "y") {
      const mo = Math.max(1, Math.min(12, num(r.month) || 1));
      for (const due of [mk(y - 1, mo), mk(y, mo), mk(y + 1, mo)]) { const dd = daysTo(due); if (dd < -30 || dd > 2) continue; if (paidIn(due.slice(0, 7))) continue; return { due, dd } }
      return null;
    }
    const ym = today().slice(0, 7), due = mk(y, m), dd = daysTo(due);
    if (!paidIn(ym)) { if (dd < 0 || dd <= 2) return { due, dd }; return null }
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1, due2 = mk(ny, nm), d2 = daysTo(due2);
    return d2 <= 2 ? { due: due2, dd: d2 } : null;
  }

  function renderRem() {
    const cs = $("rm-cat"), as = $("rm-acc"), cc = cs.value, ac = as.value;
    cs.innerHTML = CATS.map(c => `<option>${esc(c)}</option>`).join(""); if (CATS.includes(cc)) cs.value = cc;
    const an = accNames(); as.innerHTML = '<option value="">(fără cont)</option>' + an.map(c => `<option>${esc(c)}</option>`).join(""); if (an.includes(ac)) as.value = ac;
    const L = S.rem.slice().sort((a, b) => num(a.day) - num(b.day));
    $("rem-list").innerHTML = L.length ? `<div class="scroll"><table><tr><th>Nume</th><th>Când</th><th class="n">Sumă orientativă</th><th>Categorie</th><th>Cont</th><th></th></tr>${L.map(r => `<tr><td>${esc(r.name)}</td><td>${r.freq === "y" ? "anual, " + num(r.day) + " " + MSH[(num(r.month) || 1) - 1] : "lunar, ziua " + num(r.day)}</td><td class="n">${num(r.amt) > 0 ? fmt(num(r.amt), r.cur) : "–"}</td><td>${esc(r.cat)}</td><td>${esc(r.acc || "–")}</td><td><button class="ed" data-id="${r.id}" title="Editează">✎</button><button class="xl" data-id="${r.id}" title="Șterge">×</button></td></tr>`).join("")}</table></div>` : '<span class="mut">Nicio plată de reținut.</span>';
  }

  function reset() { remEdit = null; ["rm-name", "rm-day", "rm-amt"].forEach(i => { $(i).value = "" }); $("rm-freq").value = "m"; rmFreq(); $("rm-add").textContent = "Adaugă plata"; $("rm-cancel").style.display = "none" }
  function rmFreq() { $("rm-mon-w").style.display = $("rm-freq").value === "y" ? "" : "none" }

  $("rm-freq").onchange = rmFreq;
  $("rm-cancel").onclick = () => { reset(); $("rm-msg").textContent = "" };
  $("rm-add").onclick = () => {
    const m = $("rm-msg"), name = $("rm-name").value.trim(), day = parseInt($("rm-day").value, 10);
    if (!name) { m.textContent = "Scrie un nume."; return }
    if (!(day >= 1 && day <= 31)) { m.textContent = "Ziua lunii trebuie să fie între 1 și 31."; return }
    const o = { id: remEdit || uid(), name, day, freq: $("rm-freq").value, month: parseInt($("rm-mon").value, 10) || 1, amt: num($("rm-amt").value), cur: $("rm-cur").value, cat: $("rm-cat").value, acc: $("rm-acc").value };
    const i = remEdit ? S.rem.findIndex(z => z.id === remEdit) : -1; if (i >= 0) S.rem[i] = o; else S.rem.push(o);
    const was = !!remEdit; reset(); save(); render(); m.textContent = was ? "Plata a fost modificată." : "Plata a fost adăugată.";
  };
  $("rem-list").onclick = e => {
    const ed = e.target.closest("button.ed");
    if (ed) { const r = S.rem.find(z => z.id === ed.dataset.id); if (!r) return; remEdit = r.id; $("rm-name").value = r.name; $("rm-day").value = r.day; $("rm-freq").value = r.freq || "m"; $("rm-mon").value = r.month || 1; rmFreq(); $("rm-amt").value = r.amt || ""; $("rm-cur").value = r.cur; $("rm-cat").value = r.cat; $("rm-acc").value = r.acc || ""; $("rm-add").textContent = "Salvează modificarea"; $("rm-cancel").style.display = ""; $("rm-msg").textContent = ""; return }
    const dl = e.target.closest("button.xl");
    if (dl && armed(dl)) { S.rem = S.rem.filter(z => z.id !== dl.dataset.id); if (remEdit === dl.dataset.id) reset(); save(); render() }
  };
  $("alerts").addEventListener("click", e => { const b = e.target.closest("button.rpay"); if (b) onPay(b.dataset.id, b.dataset.due) });

  function dueAlerts() {
    const out = [];
    S.rem.forEach(r => { const st = remDue(r); if (!st) return;
      const when = st.dd < 0 ? "scadent pe " + ro(st.due) + ", nu ai înregistrat plata" : (st.dd === 0 ? "scadent azi" : st.dd === 1 ? "scadent mâine" : "scadent în " + st.dd + " zile") + " (" + ro(st.due) + ")";
      out.push(`<div class="alert${st.dd < 0 ? " red" : ""}"><b>${esc(r.name)}</b>: ${when}${num(r.amt) > 0 ? " · ~" + fmt(num(r.amt), r.cur) : ""}<button class="sec rpay" data-id="${r.id}" data-due="${st.due}">Plătit</button></div>`);
    });
    return out;
  }
  function ro(ds) { return ds.slice(8, 10) + "." + ds.slice(5, 7) + "." + ds.slice(0, 4) }
  return { renderRem, dueAlerts };
}
