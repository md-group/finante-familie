export function createTransactions({ S, $, CATS, INCCATS, accountNames, esc, fmt, num, uid, today, save, render, armed, setCats, addTx, pushTx, delTx }) {
  let editId = null, dupOk = false;
  let addSuccessTimer = null;
  const off = { cat: new Set(), acc: new Set() };

  function showAddedMessage() {
    const status = $("tx-success");
    if (!status) return;
    clearTimeout(addSuccessTimer);
    status.textContent = "Tranzacția a fost adăugată.";
    addSuccessTimer = setTimeout(() => { if (status.isConnected) status.textContent = "" }, 4000);
  }

  function resetEdit() {
    editId = null; $("add").textContent = "Adaugă"; $("cancel-edit").style.display = "none";
    $("f-amt").value = ""; $("f-note").value = "";
  }
  function startEdit(id) {
    const t = S.tx.find(z => z.id === id); if (!t) return;
    editId = id; $("f-type").value = t.t; setCats();
    if (![...$("f-cat").options].some(o => o.value === t.cat)) $("f-cat").insertAdjacentHTML("beforeend", "<option>" + esc(t.cat) + "</option>");
    $("f-cat").value = t.cat; $("f-date").value = t.d; $("f-amt").value = t.a; $("f-cur").value = t.c;
    if (![...$("f-acc").options].some(o => o.value === t.acc)) $("f-acc").insertAdjacentHTML("beforeend", "<option>" + esc(t.acc) + "</option>");
    $("f-acc").value = t.acc; $("f-note").value = t.n || "";
    $("add").textContent = "Salvează modificarea"; $("cancel-edit").style.display = "";
    $("f-amt").scrollIntoView({ block: "center" }); $("f-amt").focus();
  }
  function startDup(id) {
    const t = S.tx.find(z => z.id === id); if (!t) return;
    resetEdit(); $("f-type").value = t.t; setCats();
    if (![...$("f-cat").options].some(o => o.value === t.cat)) $("f-cat").insertAdjacentHTML("beforeend", "<option>" + esc(t.cat) + "</option>");
    if (![...$("f-acc").options].some(o => o.value === t.acc)) $("f-acc").insertAdjacentHTML("beforeend", "<option>" + esc(t.acc) + "</option>");
    $("f-cat").value = t.cat; $("f-acc").value = t.acc; $("f-cur").value = t.c; $("f-date").value = today();
    $("f-amt").value = t.a; $("f-note").value = t.n || "";
    $("f-amt").scrollIntoView({ block: "center" }); $("f-amt").focus();
  }
  function showWarn(html) {
    const w = $("dup-warn");
    w.innerHTML = html + ' <button id="dup-yes">Adaugă totuși</button><button class="sec" id="dup-no">Anulează</button>';
    w.style.display = "";
  }
  function showDup(d) {
    showWarn("Există deja o tranzacție identică: " + d.d + ", " + esc(d.cat) + ", " + fmt(d.a, d.c) + ", " + esc(d.acc) + (d.n ? " (" + esc(d.n) + ")" : "") + ". Adaugi totuși?");
  }
  function unusualInfo(cat, cur, amt) {
    const same = S.tx.filter(x => x.t === "c" && x.cat === cat && x.c === cur);
    if (same.length < 3) return null;
    const avg = same.reduce((a, x) => a + x.a, 0) / same.length;
    return avg > 0 && amt > 5 * avg ? { avg, ratio: Math.round(amt / avg) } : null;
  }
  $("add").onclick = () => {
    const amt = parseFloat($("f-amt").value);
    if (!(amt > 0)) { $("err").textContent = "Introdu o sumă validă."; return }
    $("err").textContent = "";
    if (editId) {
      const t = S.tx.find(z => z.id === editId);
      if (t) { Object.assign(t, { d: $("f-date").value || today(), t: $("f-type").value, a: Math.round(amt * 100) / 100, c: $("f-cur").value, acc: $("f-acc").value, cat: $("f-cat").value, n: $("f-note").value.trim() }); pushTx(t) }
      resetEdit(); save(); render(); return;
    }
    if (!$("f-acc").value) { $("err").textContent = "Adaugă mai întâi un cont în „Conturi și cash”."; return }
    if (!S.accs.some(r => r.acc === $("f-acc").value && r.cur === $("f-cur").value)) { $("err").textContent = "Nu ai contul „" + $("f-acc").value + "” în " + $("f-cur").value + ". Adaugă-l în „Conturi și cash”."; return }
    if (!dupOk) {
      const date = $("f-date").value || today();
      const duplicate = S.tx.find(x => x.t === $("f-type").value && x.d === date && Math.abs(x.a - amt) < 0.005 && x.c === $("f-cur").value && x.acc === $("f-acc").value && x.cat === $("f-cat").value);
      if (duplicate) { showDup(duplicate); return }
      if ($("f-type").value === "c") {
        const unusual = unusualInfo($("f-cat").value, $("f-cur").value, amt);
        if (unusual) { showWarn("Suma " + fmt(amt, $("f-cur").value) + " e de aproximativ " + unusual.ratio + " ori mai mare decât media tranzacțiilor din „" + esc($("f-cat").value) + "” (" + fmt(unusual.avg, $("f-cur").value) + "). Verifică să nu fie o greșeală de tastare. Adaugi totuși?"); return }
      }
    }
    dupOk = false; $("dup-warn").style.display = "none";
    addTx({ id: uid(), d: $("f-date").value || today(), t: $("f-type").value, a: Math.round(amt * 100) / 100, c: $("f-cur").value, acc: $("f-acc").value, cat: $("f-cat").value, n: $("f-note").value.trim() });
    $("f-amt").value = ""; $("f-note").value = ""; save(); render(); showAddedMessage();
  };
  $("cancel-edit").onclick = resetEdit;
  $("dup-warn").onclick = e => {
    if (e.target.closest("#dup-yes")) { dupOk = true; $("dup-warn").style.display = "none"; $("add").click() }
    else if (e.target.closest("#dup-no")) $("dup-warn").style.display = "none";
  };
  $("list").onclick = e => {
    const duplicate = e.target.closest("button.dup"); if (duplicate) { startDup(duplicate.dataset.id); return }
    const edit = e.target.closest("button.ed"); if (edit) { startEdit(edit.dataset.id); return }
    const remove = e.target.closest("button.x");
    if (remove && armed(remove)) { delTx(remove.dataset.id); S.tx = S.tx.filter(x => x.id !== remove.dataset.id); save(); render() }
  };
  function fbuild(key, vals) {
    const box = $("fb-" + key), sum = $("fs-" + key);
    [...off[key]].forEach(v => { if (!vals.includes(v)) off[key].delete(v) });
    const n = vals.filter(v => !off[key].has(v)).length;
    sum.textContent = n === vals.length ? "Toate" : n + " din " + vals.length;
    box.innerHTML = '<label><input type="checkbox" data-k="' + key + '" data-all="1"' + (n === vals.length ? " checked" : "") + '> <b>Selectează toate</b></label>' + vals.map(v => '<label><input type="checkbox" data-k="' + key + '" data-v="' + esc(v) + '"' + (off[key].has(v) ? "" : " checked") + '> ' + esc(v) + "</label>").join("");
    box.querySelector("[data-all]").indeterminate = n > 0 && n < vals.length;
  }
  function renderFilters() {
    fbuild("cat", [...new Set(CATS.concat(INCCATS, S.tx.map(x => x.cat)))]);
    fbuild("acc", [...new Set(accountNames().concat(S.tx.map(x => x.acc)))]);
  }
  function listTx() {
    const q = ($("fl-q").value || "").trim().toLowerCase(), all = $("fl-all").checked, m = $("month").value;
    return S.tx.filter(x => (all || x.d.slice(0, 7) === m) && !off.cat.has(x.cat) && !off.acc.has(x.acc) && (!q || (x.n || "").toLowerCase().includes(q))).sort((p, r) => r.d.localeCompare(p.d));
  }
  ["cat", "acc"].forEach(k => { $("fb-" + k).onchange = e => {
    const i = e.target; if (!i.dataset.k) return;
    const vals = [...$("fb-" + k).querySelectorAll("[data-v]")].map(x => x.dataset.v);
    if (i.dataset.all) off[k] = i.checked ? new Set() : new Set(vals);
    else if (i.checked) off[k].delete(i.dataset.v); else off[k].add(i.dataset.v);
    render();
  } });
  $("fl-all").onchange = render; $("fl-q").oninput = render;
  return { resetEdit, startEdit, startDup, renderFilters, listTx };
}
