export function normalizePurchases(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set();
  return value.reduce((items, item) => {
    if (!item || typeof item !== "object" || typeof item.id !== "string"
      || !item.id || typeof item.name !== "string" || !item.name.trim()) return items;
    if (ids.has(item.id)) return items;
    ids.add(item.id);
    const amount = Number(item.amount);
    items.push({
      id: item.id,
      name: item.name.trim().slice(0, 200),
      project: typeof item.project === "string" ? item.project.trim().slice(0, 200) : "",
      amount: Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100) / 100) : 0,
      bought: !!item.bought,
      boughtDate: typeof item.boughtDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.boughtDate)
        ? item.boughtDate
        : ""
    });
    return items;
  }, []);
}

export function createPurchases({ S, $, esc, fmt, uid, today, save, render }) {
  function renderPurchases() {
    const section = $("sec-purchases");
    if (!section) return;
    const list = $("purchases-list");
    const items = normalizePurchases(S.purchases);
    list.innerHTML = items.length
      ? `<table><tr><th>Proiect</th><th>Lucru</th><th class="n">Sumă estimată</th><th>Cumpărat</th><th>Data achiziției</th><th></th></tr>${items.map(item => `
        <tr data-purchase-id="${esc(item.id)}">
          <td><input class="purchase-project" maxlength="200" value="${esc(item.project)}" aria-label="Proiect"></td>
          <td><input class="purchase-name" maxlength="200" value="${esc(item.name)}" aria-label="Nume achiziție"></td>
          <td class="n"><input class="purchase-amount" type="number" min="0" step="0.01" inputmode="decimal" value="${item.amount || ""}" aria-label="Sumă estimată"></td>
          <td><input class="purchase-bought" type="checkbox"${item.bought ? " checked" : ""} aria-label="Am cumpărat ${esc(item.name)}"></td>
          <td><input class="purchase-date" type="date" value="${esc(item.boughtDate)}" aria-label="Data achiziției"></td>
          <td><button class="sec purchase-delete" type="button" title="Șterge">×</button></td>
        </tr>`).join("")}</table>`
      : '<span class="mut">Nicio achiziție în listă.</span>';
  }

  $("purchase-add").onclick = () => {
    const name = $("purchase-name").value.trim();
    if (!name) {
      $("purchase-msg").textContent = "Introdu ce vrei să cumperi.";
      return;
    }
    const amount = Number($("purchase-amount").value);
    S.purchases = normalizePurchases([...(S.purchases || []), {
      id: uid(),
      name,
      project: $("purchase-project").value.trim(),
      amount: Number.isFinite(amount) ? amount : 0,
      bought: $("purchase-bought").checked,
      boughtDate: $("purchase-bought").checked ? ($("purchase-date").value || today()) : ""
    }]);
    $("purchase-name").value = "";
    $("purchase-project").value = "";
    $("purchase-amount").value = "";
    $("purchase-bought").checked = false;
    $("purchase-date").value = "";
    $("purchase-msg").textContent = "Achiziția a fost adăugată.";
    save();
    render();
  };
  $("purchase-bought").onchange = () => {
    if ($("purchase-bought").checked && !$("purchase-date").value) $("purchase-date").value = today();
  };
  $("purchases-list").onchange = event => {
    const row = event.target.closest("tr[data-purchase-id]");
    if (!row) return;
    const item = (S.purchases || []).find(entry => entry.id === row.dataset.purchaseId);
    if (!item) return;
    if (event.target.classList.contains("purchase-project")) item.project = event.target.value.trim();
    if (event.target.classList.contains("purchase-name")) item.name = event.target.value.trim();
    if (event.target.classList.contains("purchase-amount")) {
      const amount = Number(event.target.value);
      item.amount = Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100) / 100) : 0;
    }
    if (event.target.classList.contains("purchase-bought")) {
      item.bought = event.target.checked;
      if (item.bought && !item.boughtDate) {
        item.boughtDate = today();
        row.querySelector(".purchase-date").value = item.boughtDate;
      }
    }
    if (event.target.classList.contains("purchase-date")) item.boughtDate = event.target.value;
    S.purchases = normalizePurchases(S.purchases);
    save();
    render();
  };
  $("purchases-list").onclick = event => {
    const button = event.target.closest(".purchase-delete");
    if (!button) return;
    const row = button.closest("tr[data-purchase-id]");
    S.purchases = (S.purchases || []).filter(item => item.id !== row.dataset.purchaseId);
    save();
    render();
  };
  return { renderPurchases };
}
