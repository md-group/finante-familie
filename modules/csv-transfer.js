import { quoteCsvText } from "/modules/csv.js";

export function createCsvTransfer({ S, $, saveFile, uid, addTx, save, render, showMessage }) {
  const q = value => '"' + String(value).replace(/"/g, '""') + '"';
  $("exp").onclick = () => {
    const rows = [["data", "tip", "suma", "moneda", "cont", "categorie", "nota"].map(q).join(",")].concat(S.tx.map(x => [
      quoteCsvText(x.d), quoteCsvText(x.t === "v" ? "venit" : "cheltuiala"), q(x.a),
      quoteCsvText(x.c), quoteCsvText(x.acc), quoteCsvText(x.cat), quoteCsvText(x.n)
    ].join(",")));
    saveFile("finante-familie.csv", "\ufeff" + rows.join("\n"));
  };
  function parseCSV(text) {
    const rows = []; let row = [], field = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else quoted = false }
        else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(field); field = "" }
      else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = "" }
      else if (ch !== "\r") field += ch;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row) }
    return rows;
  }
  $("imp").onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCSV(String(reader.result).replace(/^\ufeff/, "")).slice(1); let count = 0;
        const normalizeText = value => String(value ?? "").trim().normalize("NFKC").replace(/\s+/g, " ");
        const keyFor = x => [
          x.d,
          x.t,
          Math.round(Number(x.a) * 100) / 100,
          normalizeText(x.c).toLocaleUpperCase("ro-RO"),
          normalizeText(x.acc).toLocaleLowerCase("ro-RO"),
          normalizeText(x.cat).toLocaleLowerCase("ro-RO"),
          normalizeText(x.n).toLocaleLowerCase("ro-RO")
        ].join("\u001f");
        const existing = new Set(S.tx.map(keyFor));
        rows.forEach(row => {
          if (row.length < 6) return;
          const amount = parseFloat(row[2]);
          if (!(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(row[0])) return;
          const data = { d: row[0], t: row[1] === "venit" ? "v" : "c", a: Math.round(amount * 100) / 100, c: row[3] || "RON", acc: row[4] || "Cash", cat: row[5] || "Diverse", n: row[6] || "" };
          const fingerprint = keyFor(data);
          const stableId = "csv-" + Array.from(fingerprint).reduce((hash, character) => ((hash * 31) + character.charCodeAt(0)) >>> 0, 5381).toString(36);
          const transaction = { id: stableId, ...data };
          const key = keyFor(transaction);
          if (existing.has(key)) return;
          existing.add(key);
          addTx(transaction);
          count++;
        });
        save(); render(); showMessage("Importate din CSV: " + count + " tranzacții.");
      } catch (error) { showMessage("Fișier CSV invalid.", true) }
      e.target.value = "";
    };
    reader.readAsText(file);
  };
  return { parseCSV };
}
