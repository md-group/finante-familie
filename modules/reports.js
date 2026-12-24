import { quoteCsvText } from "/modules/csv.js";

export function createReports({ S, $, CATS, INCCATS, isOpen, isSavingsTransfer, fmt, esc, saveFile }) {
  function doneMonths(y) {
    const now = new Date();
    const currentYear = now.getFullYear();
    return +y > currentYear ? 0 : (+y === currentYear ? now.getMonth() : 12);
  }

  function elapsedLabel(months) {
    return months === 1 ? "1 lună întreagă" : months + " luni întregi";
  }

  function pivot(type, cats, yearId) {
    const txs = S.tx.filter(x => x.t === type && !isOpen(x) && !(type === "c" && isSavingsTransfer(x)));
    const year = $(yearId).value || String(new Date().getFullYear());
    const transactionMonths = txs.filter(x => x.d.slice(0, 4) === year).map(x => +x.d.slice(5, 7));
    if (!transactionMonths.length) return '<span class="mut">Nicio tranzacție în ' + year + '.</span>';
    const now = new Date();
    const lastMonth = String(now.getFullYear()) === year ? Math.max(now.getMonth() + 1, ...transactionMonths) : 12;
    const months = Array.from({ length: lastMonth }, (_, i) => year + "-" + String(i + 1).padStart(2, "0"));
    const add = (target, key, currency, amount) => {
      target[key] = target[key] || {};
      target[key][currency] = (target[key][currency] || 0) + amount;
    };
    const totalsByCategory = {};
    const totals = {};
    txs.forEach(x => {
      const month = x.d.slice(0, 7);
      if (!months.includes(month)) return;
      totalsByCategory[x.cat] = totalsByCategory[x.cat] || {};
      add(totalsByCategory[x.cat], month, x.c, x.a);
      add(totals, month, x.c, x.a);
      add(totalsByCategory[x.cat], "an", x.c, x.a);
      add(totals, "an", x.c, x.a);
    });
    const cell = value => value ? Object.keys(value).sort().map(currency => fmt(value[currency], currency)).join(" + ") : "–";
    const categories = cats.filter(category => totalsByCategory[category])
      .concat(Object.keys(totalsByCategory).filter(category => !cats.includes(category)));
    const elapsed = doneMonths(year);
    const average = value => {
      if (!(elapsed > 0) || !value) return "–";
      const sums = {};
      for (let i = 1; i <= elapsed; i++) {
        const month = value[year + "-" + String(i).padStart(2, "0")];
        if (month) Object.keys(month).forEach(currency => {
          sums[currency] = (sums[currency] || 0) + month[currency];
        });
      }
      const currencies = Object.keys(sums).sort();
      return currencies.length ? currencies.map(currency => fmt(sums[currency] / elapsed, currency)).join(" + ") : "–";
    };
    const columns = months.concat("an");
    const header = columns.map(month => month === "an"
      ? '<th class="n">Total an</th>'
      : `<th class="n">${month.slice(5)}.${month.slice(0, 4)}</th>`).join("")
      + `<th class="n">Medie lunară (${elapsedLabel(elapsed)})</th>`;
    const body = categories.map(category =>
      `<tr><td>${esc(category)}</td>${columns.map(month => `<td class="n">${cell(totalsByCategory[category][month])}</td>`).join("")}<td class="n"><i>${average(totalsByCategory[category])}</i></td></tr>`
    ).join("");
    const totalRow = `<tr><td><b>Total</b></td>${columns.map(month => `<td class="n"><b>${cell(totals[month])}</b></td>`).join("")}<td class="n"><i>${average(totals)}</i></td></tr>`;
    return `<table><tr><th>Categorie</th>${header}</tr>${body}${totalRow}</table>`;
  }

  function renderNet() {
    const year = $("rep-year-n").value || String(new Date().getFullYear());
    const netByCurrency = {};
    const incomeByCurrency = {};
    S.tx.forEach(x => {
      if (isOpen(x) || isSavingsTransfer(x) || x.d.slice(0, 4) !== year) return;
      const month = +x.d.slice(5, 7) - 1;
      const amount = x.t === "v" ? x.a : -x.a;
      netByCurrency[x.c] = netByCurrency[x.c] || Array(12).fill(null);
      netByCurrency[x.c][month] = (netByCurrency[x.c][month] || 0) + amount;
      incomeByCurrency[x.c] = incomeByCurrency[x.c] || Array(12).fill(0);
      if (x.t === "v") incomeByCurrency[x.c][month] += x.a;
    });
    const currencies = Object.keys(netByCurrency).sort();
    if (!currencies.length) {
      $("rep-net").innerHTML = '<span class="mut">Nicio tranzacție în ' + year + '.</span>';
      return;
    }
    const monthNames = ["Ian", "Feb", "Mar", "Apr", "Mai", "Iun", "Iul", "Aug", "Sep", "Oct", "Noi", "Dec"];
    const cell = (value, currency) => {
      if (value === null) return "–";
      const rounded = Math.round(value * 100) / 100 || 0;
      return `<span class="${rounded >= 0 ? "pos" : "neg"}">${fmt(rounded, currency)}</span>`;
    };
    const rate = (net, income) => {
      if (!(income > 0)) return "–";
      const value = net / income * 100;
      return `<span class="${value >= 0 ? "pos" : "neg"}">${value.toLocaleString("ro-RO", { maximumFractionDigits: 0 })}%</span>`;
    };
    const elapsed = doneMonths(year);
    $("rep-net").innerHTML = `<table><tr><th>Moneda</th>${monthNames.map(month => `<th class="n">${month}</th>`).join("")}<th class="n">Total ${year}</th><th class="n">Medie lunară (${elapsedLabel(elapsed)})</th></tr>${currencies.map(currency => {
      const net = netByCurrency[currency];
      const income = incomeByCurrency[currency];
      const total = net.reduce((sum, value) => sum + (value || 0), 0);
      const totalIncome = income.reduce((sum, value) => sum + value, 0);
      const average = elapsed > 0 ? net.slice(0, elapsed).reduce((sum, value) => sum + (value || 0), 0) / elapsed : null;
      const elapsedIncome = income.slice(0, elapsed).reduce((sum, value) => sum + value, 0);
      const elapsedNet = net.slice(0, elapsed).reduce((sum, value) => sum + (value || 0), 0);
      return `<tr><td><b>${currency}</b></td>${net.map(value => `<td class="n">${cell(value, currency)}</td>`).join("")}<td class="n"><b>${cell(total, currency)}</b></td><td class="n"><i>${cell(average, currency)}</i></td></tr>
      <tr><td class="mut">Rata de economisire</td>${net.map((value, i) => `<td class="n">${value === null ? "–" : rate(value, income[i])}</td>`).join("")}<td class="n"><b>${rate(total, totalIncome)}</b></td><td class="n"><i>${elapsed > 0 ? rate(elapsedNet, elapsedIncome) : "–"}</i></td></tr>`;
    }).join("")}</table><div class="mut" style="margin-top:6px">Rata de economisire = economia netă împărțită la venituri, în aceeași lună. Media se calculează pe lunile întregi.</div>`;
  }

  function renderReports() {
    const currentYear = String(new Date().getFullYear());
    const years = [...new Set(S.tx.map(x => x.d.slice(0, 4)).concat(currentYear))].sort().reverse();
    ["rep-year", "rep-year-e", "rep-year-n"].forEach(id => {
      const select = $(id);
      const selectedYear = select.value || currentYear;
      select.innerHTML = years.map(year => `<option>${year}</option>`).join("");
      select.value = years.includes(selectedYear) ? selectedYear : currentYear;
    });
    $("rep-inc").innerHTML = pivot("v", INCCATS, "rep-year");
    $("rep-exp").innerHTML = pivot("c", CATS, "rep-year-e");
    renderNet();
  }

  const monthNames = ["Ianuarie", "Februarie", "Martie", "Aprilie", "Mai", "Iunie", "Iulie", "August", "Septembrie", "Octombrie", "Noiembrie", "Decembrie"];
  const numberFormat = value => String(Math.round(value * 100) / 100).replace(".", ",");

  function pivotCsv(type, categories, year) {
    const txs = S.tx.filter(x => x.t === type && !isOpen(x) && x.d.slice(0, 4) === year);
    const currencies = [...new Set(txs.map(x => x.c))].sort();
    if (!currencies.length) return null;
    const output = [];
    const elapsed = doneMonths(year);
    const average = values => elapsed > 0
      ? numberFormat(values.slice(0, elapsed).reduce((sum, value) => sum + value, 0) / elapsed)
      : "";
    currencies.forEach(currency => {
      output.push(quoteCsvText("Moneda") + ";" + quoteCsvText(currency));
      output.push([quoteCsvText("Categorie")].concat(monthNames.map(quoteCsvText), quoteCsvText("Total " + year), quoteCsvText("Medie lunară (" + elapsedLabel(elapsed) + ")")).join(";"));
      const keys = [...new Set(categories.concat(txs.map(x => x.cat)))];
      const totals = Array(12).fill(0);
      keys.forEach(category => {
        const row = Array(12).fill(0);
        txs.forEach(x => {
          if (x.c === currency && x.cat === category) row[+x.d.slice(5, 7) - 1] += x.a;
        });
        const sum = row.reduce((total, value) => total + value, 0);
        if (!sum) return;
        row.forEach((value, i) => { totals[i] += value; });
        output.push([quoteCsvText(category)].concat(row.map(numberFormat), numberFormat(sum), average(row)).join(";"));
      });
      output.push([quoteCsvText("Total")].concat(totals.map(numberFormat), numberFormat(totals.reduce((sum, value) => sum + value, 0)), average(totals)).join(";"));
      output.push("");
    });
    return output.join("\n");
  }

  function netCsv(year) {
    const net = {};
    const income = {};
    S.tx.forEach(x => {
      if (isOpen(x) || x.d.slice(0, 4) !== year) return;
      const month = +x.d.slice(5, 7) - 1;
      const amount = x.t === "v" ? x.a : -x.a;
      net[x.c] = net[x.c] || Array(12).fill(0);
      net[x.c][month] += amount;
      income[x.c] = income[x.c] || Array(12).fill(0);
      if (x.t === "v") income[x.c][month] += x.a;
    });
    const currencies = Object.keys(net).sort();
    if (!currencies.length) return null;
    const output = [];
    const elapsed = doneMonths(year);
    const average = values => elapsed > 0
      ? numberFormat(values.slice(0, elapsed).reduce((sum, value) => sum + value, 0) / elapsed)
      : "";
    const percentage = (amount, totalIncome) => totalIncome > 0 ? numberFormat(amount / totalIncome * 100) : "";
    currencies.forEach(currency => {
      output.push(quoteCsvText("Moneda") + ";" + quoteCsvText(currency));
      output.push([quoteCsvText("Economie netă")].concat(monthNames.map(quoteCsvText), quoteCsvText("Total " + year), quoteCsvText("Medie lunară (" + elapsedLabel(elapsed) + ")")).join(";"));
      const amounts = net[currency];
      const incomes = income[currency];
      output.push([quoteCsvText(year)].concat(amounts.map(numberFormat), numberFormat(amounts.reduce((sum, value) => sum + value, 0)), average(amounts)).join(";"));
      output.push([quoteCsvText("Rata de economisire (%)")].concat(
        amounts.map((value, i) => percentage(value, incomes[i])),
        percentage(amounts.reduce((sum, value) => sum + value, 0), incomes.reduce((sum, value) => sum + value, 0)),
        elapsed > 0 ? percentage(amounts.slice(0, elapsed).reduce((sum, value) => sum + value, 0), incomes.slice(0, elapsed).reduce((sum, value) => sum + value, 0)) : ""
      ).join(";"));
      output.push("");
    });
    return output.join("\n");
  }

  async function exportReport(kind) {
    const yearId = kind === "exp" ? "rep-year-e" : kind === "net" ? "rep-year-n" : "rep-year";
    const year = $(yearId).value || String(new Date().getFullYear());
    const messageId = "exp-" + kind + "-m";
    const csv = kind === "inc" ? pivotCsv("v", INCCATS, year)
      : kind === "exp" ? pivotCsv("c", CATS, year)
      : netCsv(year);
    if (!csv) {
      const message = $(messageId);
      message.textContent = "Nu sunt date de exportat.";
      message.className = "mut";
      return;
    }
    const name = kind === "inc" ? "venituri-" + year + ".csv"
      : kind === "exp" ? "cheltuieli-" + year + ".csv"
      : "economie-neta-" + year + ".csv";
    await saveFile(name, "\ufeff" + csv, messageId);
  }

  $("rep-year").onchange = renderReports;
  $("rep-year-e").onchange = renderReports;
  $("rep-year-n").onchange = renderReports;
  $("exp-inc").onclick = () => exportReport("inc");
  $("exp-exp").onclick = () => exportReport("exp");
  $("exp-net").onclick = () => exportReport("net");

  return { renderReports };
}
