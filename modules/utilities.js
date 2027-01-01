export function createDefaultUtilities() {
  return { domains: [], rows: [], reference: null };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
}

function validAmount(value) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
}

function emptyEntry() {
  return { index: null, amount: null, paid: false };
}

export function normalizeUtilities(value, { rejectDuplicatePeriods = false } = {}) {
  if (!isRecord(value) || !Array.isArray(value.domains) || !Array.isArray(value.rows)) {
    throw new Error("Invalid utilities state");
  }
  if (!validAmount(value.reference)) throw new Error("Invalid utilities reference value");

  const domainIds = new Set();
  const domains = value.domains.map(domain => {
    if (!isRecord(domain) || !validId(domain.id) || typeof domain.name !== "string"
      || !domain.name.trim() || domain.name.length > 100 || typeof domain.hasIndex !== "boolean"
      || domainIds.has(domain.id)) {
      throw new Error("Invalid utilities domain");
    }
    domainIds.add(domain.id);
    return { id: domain.id, name: domain.name.trim(), hasIndex: domain.hasIndex };
  });

  const rowIds = new Set();
  const periods = new Set();
  const rows = value.rows.map(row => {
    if (!isRecord(row) || !validId(row.id) || rowIds.has(row.id)
      || !Number.isInteger(row.month) || row.month < 1 || row.month > 12
      || !Number.isInteger(row.year) || row.year < 1900 || row.year > 9999
      || !isRecord(row.values)) {
      throw new Error("Invalid utilities row");
    }
    const period = row.year * 12 + row.month;
    if (rejectDuplicatePeriods && periods.has(period)) {
      throw new Error("Duplicate utilities month and year");
    }
    periods.add(period);
    rowIds.add(row.id);
    const values = {};
    domains.forEach(domain => {
      const entry = row.values[domain.id];
      if (entry === undefined) {
        values[domain.id] = emptyEntry();
        return;
      }
      if (!isRecord(entry) || !validAmount(entry.index) || !validAmount(entry.amount)
        || typeof entry.paid !== "boolean") {
        throw new Error("Invalid utilities entry");
      }
      values[domain.id] = { index: entry.index, amount: entry.amount, paid: entry.paid };
    });
    return { id: row.id, month: row.month, year: row.year, values };
  });

  return { domains, rows, reference: value.reference };
}

const MONTHS = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("ro-RO", { month: "long" }).format(new Date(2026, index, 1)));
const numberFormat = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const consumptionFormat = new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 4 });
const displayNumber = value => value === null ? "—" : numberFormat.format(value);
const displayConsumption = value => value === null ? "—" : consumptionFormat.format(value);

export function createUtilities({ S, $, save, uid, esc, isAdmin }) {
  const section = $("sec-utilities");
  const table = $("utilities-table");
  const status = $("utilities-status");

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.className = isError ? "neg" : "mut";
  }

  function entryFor(row, domainId) {
    return row.values[domainId] || emptyEntry();
  }

  function rowTotal(row) {
    return S.utilities.domains.reduce((total, domain) => {
      const amount = entryFor(row, domain.id).amount;
      return total + (amount === null ? 0 : amount);
    }, 0);
  }

  function averageTotal() {
    const rows = S.utilities.rows;
    return rows.length ? rows.reduce((sum, row) => sum + rowTotal(row), 0) / rows.length : null;
  }

  function consumption(rowIndex, domainId) {
    const row = S.utilities.rows[rowIndex];
    if (!row) return null;
    const previous = S.utilities.rows
      .filter(item => item.year * 12 + item.month < row.year * 12 + row.month)
      .sort((left, right) => right.year - left.year || right.month - left.month)[0];
    if (!previous) return null;
    const current = entryFor(row, domainId).index;
    const previousIndex = entryFor(previous, domainId).index;
    return current === null || previousIndex === null ? null : current - previousIndex;
  }

  function updateComputed() {
    table.querySelectorAll("[data-utility-total-row]").forEach(cell => {
      const row = S.utilities.rows.find(item => item.id === cell.dataset.utilityTotalRow);
      if (row) cell.textContent = displayNumber(rowTotal(row));
    });
    table.querySelectorAll("[data-utility-consumption]").forEach(cell => {
      const rowIndex = S.utilities.rows.findIndex(item => item.id === cell.dataset.rowId);
      cell.textContent = displayConsumption(consumption(rowIndex, cell.dataset.domainId));
    });
    const average = averageTotal();
    const difference = average === null || S.utilities.reference === null
      ? null
      : S.utilities.reference - average;
    const averageCell = $("utilities-average");
    const differenceCell = $("utilities-difference");
    if (averageCell) averageCell.textContent = displayNumber(average);
    if (differenceCell) {
      differenceCell.textContent = displayNumber(difference);
      differenceCell.className = difference === null ? "" : difference >= 0 ? "pos" : "neg";
    }
  }

  function renderUtilities() {
    if (!isAdmin()) {
      section.hidden = true;
      table.innerHTML = "";
      $("utilities-summary").innerHTML = "";
      return;
    }
    section.hidden = false;

    const domains = S.utilities.domains;
    const rows = S.utilities.rows;
    const domainColumnCount = domains.reduce((count, domain) => count + (domain.hasIndex ? 4 : 2), 0);
    const headerGroups = domains.map(domain =>
      `<th colspan="${domain.hasIndex ? 4 : 2}"><span>${esc(domain.name)}</span><button type="button" class="utility-domain-delete" data-domain-id="${esc(domain.id)}" aria-label="Șterge domeniul ${esc(domain.name)}" title="Șterge domeniul">×</button></th>`
    ).join("");
    const subHeaders = domains.map(domain =>
      (domain.hasIndex ? "<th>Index</th><th>Consum</th>" : "")
      + "<th>Sumă</th><th>Achitat</th>"
    ).join("");
    const header = domains.length
      ? `<thead><tr><th rowspan="2">Lună</th><th rowspan="2">An</th>${headerGroups}<th rowspan="2" class="n">Total</th></tr><tr>${subHeaders}</tr></thead>`
      : "<thead><tr><th>Lună</th><th>An</th><th class=\"n\">Total</th></tr></thead>";
    const body = rows.length
      ? rows.map((row, rowIndex) => {
        const monthOptions = MONTHS.map((name, index) =>
          `<option value="${index + 1}"${row.month === index + 1 ? " selected" : ""}>${esc(name)}</option>`
        ).join("");
        const currentYear = new Date().getFullYear();
        const years = Array.from({ length: currentYear + 20 - 1900 + 1 }, (_, index) => 1900 + index);
        if (!years.includes(row.year)) years.push(row.year);
        years.sort((left, right) => left - right);
        const yearOptions = years.map(year =>
          `<option value="${year}"${row.year === year ? " selected" : ""}>${year}</option>`
        ).join("");
        const cells = domains.map(domain => {
          const entry = entryFor(row, domain.id);
          const indexInput = domain.hasIndex
            ? `<td><input class="utility-cell" type="number" min="0" step="any" aria-label="Index ${esc(domain.name)}, ${esc(MONTHS[row.month - 1])} ${row.year}" data-row-id="${esc(row.id)}" data-domain-id="${esc(domain.id)}" data-field="index" value="${entry.index === null ? "" : entry.index}"></td><td class="n" data-utility-consumption data-row-id="${esc(row.id)}" data-domain-id="${esc(domain.id)}">${displayConsumption(consumption(rowIndex, domain.id))}</td>`
            : "";
          return indexInput
            + `<td><input class="utility-cell" type="number" min="0" step="0.01" aria-label="Sumă ${esc(domain.name)}, ${esc(MONTHS[row.month - 1])} ${row.year}" data-row-id="${esc(row.id)}" data-domain-id="${esc(domain.id)}" data-field="amount" value="${entry.amount === null ? "" : entry.amount}"></td>`
            + `<td><input class="utility-cell" type="checkbox" aria-label="Achitat ${esc(domain.name)}, ${esc(MONTHS[row.month - 1])} ${row.year}" data-row-id="${esc(row.id)}" data-domain-id="${esc(domain.id)}" data-field="paid"${entry.paid ? " checked" : ""}></td>`;
        }).join("");
        return `<tr><td><select class="utility-cell" aria-label="Lună, rând ${rowIndex + 1}" data-row-id="${esc(row.id)}" data-field="month">${monthOptions}</select></td><td><select class="utility-cell" aria-label="An, rând ${rowIndex + 1}" data-row-id="${esc(row.id)}" data-field="year">${yearOptions}</select></td>${cells}<td class="n" data-utility-total-row="${esc(row.id)}">${displayNumber(rowTotal(row))}</td></tr>`;
      }).join("")
      : `<tr><td colspan="${3 + domainColumnCount}" class="mut">Adaugă un domeniu sau un rând pentru a începe.</td></tr>`;
    table.innerHTML = `<table>${header}<tbody>${body}</tbody></table>`;

    $("utilities-summary").innerHTML = `<div class="utility-summary-item"><span class="utility-summary-label">Media totalului</span><strong id="utilities-average"></strong></div><label class="utility-summary-item"><span class="utility-summary-label">Valoare de referință</span><input id="utilities-reference" type="number" min="0" step="0.01" value="${S.utilities.reference === null ? "" : S.utilities.reference}"></label><div class="utility-summary-item"><span class="utility-summary-label">Diferență (referință-mediă)</span><strong id="utilities-difference"></strong></div>`;
    updateComputed();
  }

  function addDomain() {
    if (!isAdmin()) return;
    const input = $("utility-domain-name");
    const name = input.value.trim();
    if (!name) {
      showStatus("Introdu numele domeniului.", true);
      input.focus();
      return;
    }
    if (name.length > 100) {
      showStatus("Numele domeniului nu poate depăși 100 de caractere.", true);
      input.focus();
      return;
    }
    if (S.utilities.domains.some(domain => domain.name.toLocaleLowerCase("ro-RO") === name.toLocaleLowerCase("ro-RO"))) {
      showStatus("Există deja un domeniu cu acest nume.", true);
      input.focus();
      return;
    }
    const domain = { id: uid(), name, hasIndex: $("utility-domain-index").checked };
    S.utilities.domains.push(domain);
    S.utilities.rows.forEach(row => { row.values[domain.id] = emptyEntry(); });
    if (!S.utilities.rows.length) {
      const now = new Date();
      S.utilities.rows.push({ id: uid(), month: now.getMonth() + 1, year: now.getFullYear(), values: { [domain.id]: emptyEntry() } });
    }
    input.value = "";
    $("utility-domain-index").checked = false;
    showStatus("");
    save();
    renderUtilities();
  }

  function addRow() {
    if (!isAdmin()) return;
    const lastRow = S.utilities.rows
      .slice()
      .sort((left, right) => right.year - left.year || right.month - left.month)[0];
    const now = new Date();
    let month = now.getMonth() + 1;
    let year = now.getFullYear();
    if (lastRow) {
      month = lastRow.month === 12 ? 1 : lastRow.month + 1;
      year = lastRow.month === 12 ? lastRow.year + 1 : lastRow.year;
    }
    if (year > 9999) {
      showStatus("Nu se poate adăuga un rând după anul 9999.", true);
      return;
    }
    const values = {};
    S.utilities.domains.forEach(domain => { values[domain.id] = emptyEntry(); });
    S.utilities.rows.push({ id: uid(), month, year, values });
    showStatus("");
    save();
    renderUtilities();
  }

  function hasDuplicatePeriod(rowId, month, year) {
    return S.utilities.rows.some(row =>
      row.id !== rowId && row.month === month && row.year === year);
  }

  $("utility-domain-add").addEventListener("click", addDomain);
  $("utility-row-add").addEventListener("click", addRow);
  $("utility-domain-name").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      addDomain();
    }
  });
  $("utilities-summary").addEventListener("change", event => {
    if (!isAdmin() || event.target.id !== "utilities-reference") return;
    const value = event.target.value.trim() === "" ? null : Number(event.target.value);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      showStatus("Introdu o valoare de referință validă, mai mare sau egală cu zero.", true);
      event.target.value = S.utilities.reference === null ? "" : S.utilities.reference;
      return;
    }
    S.utilities.reference = value;
    showStatus("");
    save();
    updateComputed();
  });
  table.addEventListener("click", event => {
    const button = event.target.closest("button.utility-domain-delete");
    if (!button || !isAdmin()) return;
    const domain = S.utilities.domains.find(item => item.id === button.dataset.domainId);
    if (!domain || !confirm(`Ștergi domeniul „${domain.name}” și valorile sale din toate rândurile?`)) return;
    S.utilities.domains = S.utilities.domains.filter(item => item.id !== domain.id);
    S.utilities.rows.forEach(row => { delete row.values[domain.id]; });
    showStatus("");
    save();
    renderUtilities();
  });
  table.addEventListener("change", event => {
    const input = event.target.closest(".utility-cell");
    if (!input || !isAdmin()) return;
    const row = S.utilities.rows.find(item => item.id === input.dataset.rowId);
    if (!row) return;
    const field = input.dataset.field;
    if (field === "month") {
      const month = Number(input.value);
      if (hasDuplicatePeriod(row.id, month, row.year)) {
        showStatus("Există deja un rând pentru această lună și acest an.", true);
        renderUtilities();
        return;
      }
      row.month = month;
    } else if (field === "year") {
      const year = Number(input.value);
      if (!Number.isInteger(year) || year < 1900 || year > 9999) {
        showStatus("Anul trebuie să fie un număr întreg între 1900 și 9999.", true);
        renderUtilities();
        return;
      }
      if (hasDuplicatePeriod(row.id, row.month, year)) {
        showStatus("Există deja un rând pentru această lună și acest an.", true);
        renderUtilities();
        return;
      }
      row.year = year;
    } else {
      const entry = row.values[input.dataset.domainId];
      if (!entry) return;
      if (field === "paid") {
        entry.paid = input.checked;
      } else {
        const value = input.value.trim() === "" ? null : Number(input.value);
        if (value !== null && (!Number.isFinite(value) || value < 0)) {
          showStatus("Indexul și suma trebuie să fie numere mai mari sau egale cu zero.", true);
          renderUtilities();
          return;
        }
        entry[field] = value;
      }
    }
    showStatus("");
    save();
    updateComputed();
  });

  return { renderUtilities };
}
