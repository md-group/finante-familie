function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const CURRENCIES = new Set(["RON", "EUR", "USD"]);

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function finiteNumber(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

export function normalizeAccounts(value) {
  if (!Array.isArray(value)) throw new Error("Lista de conturi invalidă");
  const ids = new Set();
  const names = new Set();
  return value.map(account => {
    if (!isRecord(account) || typeof account.id !== "string" || !account.id.trim() || account.id.trim() !== account.id || account.id.length > 200
      || typeof account.acc !== "string" || !account.acc.trim() || account.acc.trim().length > 200) {
      throw new Error("Un cont are identificatorul sau numele invalid");
    }
    const id = account.id;
    const name = account.acc.trim();
    const currency = account.cur ?? "RON";
    const type = account.type ?? (/^cash/i.test(name) ? "cash" : "bank");
    const openingBalance = account.open === undefined || account.open === null || account.open === ""
      ? 0
      : finiteNumber(account.open);
    if (ids.has(id)) throw new Error("Lista de conturi conține identificatori duplicați");
    if (typeof currency !== "string" || !CURRENCIES.has(currency)) throw new Error(`Monedă invalidă pentru contul „${name}”`);
    if (type !== "cash" && type !== "bank") throw new Error(`Tip invalid pentru contul „${name}”`);
    if (openingBalance === null) throw new Error(`Sold inițial invalid pentru contul „${name}”`);
    const uniqueName = `${name.toLocaleLowerCase("ro-RO")}\u0000${currency}`;
    if (names.has(uniqueName)) throw new Error(`Cont duplicat: „${name}” în ${currency}`);
    ids.add(id);
    names.add(uniqueName);
    return { ...account, id, acc: name, cur: currency, type, open: openingBalance };
  });
}

export function normalizeTransfers(value, accounts) {
  if (!Array.isArray(value)) throw new Error("Lista de transferuri invalidă");
  const accountsById = new Map(normalizeAccounts(accounts).map(account => [account.id, account]));
  const ids = new Set();
  return value.map(transfer => {
    if (!isRecord(transfer) || typeof transfer.id !== "string" || !transfer.id.trim() || transfer.id.trim() !== transfer.id || transfer.id.length > 200
      || !validDate(transfer.d) || typeof transfer.from !== "string" || typeof transfer.to !== "string"
      || !transfer.from || !transfer.to) {
      throw new Error("Un transfer are identificatorul, data sau conturile invalide");
    }
    if (ids.has(transfer.id)) throw new Error("Lista de transferuri conține identificatori duplicați");
    const from = accountsById.get(transfer.from);
    const to = accountsById.get(transfer.to);
    if (!from || !to) throw new Error("Un transfer face referire la un cont inexistent");
    if (from.id === to.id) throw new Error("Un transfer nu poate avea același cont la plecare și la destinație");
    const amount = finiteNumber(transfer.a);
    const received = transfer.b === undefined || transfer.b === null || transfer.b === ""
      ? (from.cur === to.cur ? amount : null)
      : finiteNumber(transfer.b);
    if (amount === null || amount <= 0 || received === null || received <= 0) {
      throw new Error("Sumele unui transfer trebuie să fie finite și mai mari decât zero");
    }
    if (from.cur === to.cur && Math.abs(amount - received) > 0.000001) {
      throw new Error("Sumele transferului trebuie să fie egale când conturile au aceeași monedă");
    }
    if (transfer.n !== undefined && transfer.n !== null && typeof transfer.n !== "string") {
      throw new Error("Nota unui transfer trebuie să fie text");
    }
    ids.add(transfer.id);
    return { ...transfer, a: amount, b: received, n: typeof transfer.n === "string" ? transfer.n : "" };
  });
}

function uniqueRecords(value, label, normalize) {
  if (!Array.isArray(value)) throw new Error(`Lista ${label} invalidă`);
  const ids = new Set();
  return value.map(item => {
    const normalized = normalize(item);
    if (ids.has(normalized.id)) throw new Error(`Lista ${label} conține identificatori duplicați`);
    ids.add(normalized.id);
    return normalized;
  });
}

function nonnegative(value, label, fallback = 0) {
  if (value === undefined || value === null || value === "") return fallback;
  const number = finiteNumber(value);
  if (number === null || number < 0) throw new Error(`${label} trebuie să fie un număr pozitiv sau zero`);
  return number;
}

function itemId(item, label) {
  if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || item.id.trim() !== item.id || item.id.length > 200) {
    throw new Error(`${label}: identificator invalid`);
  }
  return item.id;
}

function optionalDate(value, label) {
  if (value === undefined || value === null || value === "") return "";
  if (!validDate(value)) throw new Error(`${label} trebuie să fie o dată validă`);
  return value;
}

function symbolValue(value, label) {
  if (typeof value !== "string") throw new Error(`${label}: simbol invalid`);
  const symbol = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._:-]{0,24}$/.test(symbol)) throw new Error(`${label}: simbol invalid`);
  return symbol;
}

export function normalizeSavings(value) {
  return uniqueRecords(value, "economii", item => {
    const id = itemId(item, "Economie");
    if (typeof item.name !== "string" || !item.name.trim() || item.name.trim().length > 200) {
      throw new Error("O economie are numele invalid");
    }
    const kind = item.kind;
    if (kind !== "Depozit" && kind !== "Cont de economii" && kind !== "Altele" && !(id === "rx" && kind === "Crypto")) {
      throw new Error(`Tip invalid pentru economia „${item.name.trim()}”`);
    }
    const currency = item.cur ?? "RON";
    if (typeof currency !== "string" || !CURRENCIES.has(currency)) {
      throw new Error(`Monedă invalidă pentru economia „${item.name.trim()}”`);
    }
    const start = optionalDate(item.start, "Data de început");
    const maturity = optionalDate(item.mat, "Data scadenței");
    if (start && maturity && maturity < start) throw new Error("Scadența unei economii nu poate fi înaintea datei de început");
    const rate = nonnegative(item.rate, "Dobânda");
    const val = nonnegative(item.val, "Valoarea economiei");
    if (item.upd !== undefined && item.upd !== null && item.upd !== "" && !validDate(item.upd)) {
      throw new Error("Data ultimei modificări a economiei este invalidă");
    }
    const normalized = { ...item, id, name: item.name.trim(), kind, cur: currency, val, rate, start, mat: maturity };
    if (id === "rx") normalized.qty = nonnegative(item.qty, "Cantitatea ETH");
    return normalized;
  });
}

export function normalizeCryptoInvestments(value) {
  return uniqueRecords(value, "investiții crypto", item => {
    const id = itemId(item, "Investiția crypto");
    if (typeof item.plat !== "string" || item.plat.length > 200) throw new Error("Platformă crypto invalidă");
    return {
      ...item, id, plat: item.plat,
      coin: symbolValue(item.coin, "Crypto"),
      qty: nonnegative(item.qty, "Cantitatea crypto"),
      buy: nonnegative(item.buy, "Costul crypto"),
      sell: nonnegative(item.sell, "Încasarea crypto"),
      div: nonnegative(item.div, "Veniturile crypto")
    };
  });
}

export function normalizeCryptoCash(value) {
  return uniqueRecords(value, "lichidități crypto", item => {
    const id = itemId(item, "Lichiditatea crypto");
    if (typeof item.plat !== "string" || item.plat.length > 200) throw new Error("Platformă crypto invalidă");
    return { ...item, id, plat: item.plat, amt: nonnegative(item.amt, "Lichiditatea crypto") };
  });
}

export function normalizeStockInvestments(value) {
  return uniqueRecords(value, "investiții în acțiuni", item => {
    const id = itemId(item, "Investiția în acțiuni");
    if (typeof item.plat !== "string" || item.plat.length > 200) throw new Error("Platformă de investiții invalidă");
    const currency = item.cur ?? "RON";
    if (typeof currency !== "string" || !CURRENCIES.has(currency)) throw new Error("Monedă invalidă pentru investiția în acțiuni");
    return {
      ...item, id, plat: item.plat, sym: symbolValue(item.sym, "Acțiune"), cur: currency,
      qty: nonnegative(item.qty, "Numărul de acțiuni"),
      buy: nonnegative(item.buy, "Costul acțiunilor"),
      sell: nonnegative(item.sell, "Încasarea din vânzarea acțiunilor"),
      div: nonnegative(item.div, "Dividendele")
    };
  });
}

export function normalizeStockCash(value) {
  return uniqueRecords(value, "lichidități în platforme", item => {
    const id = itemId(item, "Lichiditatea platformei");
    if (typeof item.plat !== "string" || item.plat.length > 200) throw new Error("Platformă de investiții invalidă");
    const currency = item.cur ?? "RON";
    if (typeof currency !== "string" || !CURRENCIES.has(currency)) throw new Error("Monedă invalidă pentru lichiditatea platformei");
    return { ...item, id, plat: item.plat, cur: currency, amt: nonnegative(item.amt, "Lichiditatea platformei") };
  });
}

export function normalizeMarketPrices(value, label) {
  if (!Array.isArray(value)) throw new Error(`Lista prețurilor ${label} invalidă`);
  const symbols = new Set();
  return value.map(item => {
    if (!isRecord(item)) throw new Error(`Preț ${label} invalid`);
    const sym = symbolValue(item.sym, label);
    const price = finiteNumber(item.p);
    const hasTimestamp = item.ts !== undefined && item.ts !== null && item.ts !== "";
    const timestamp = hasTimestamp ? finiteNumber(item.ts) : null;
    if (price === null || price <= 0 || (hasTimestamp && (timestamp === null || timestamp <= 0))) {
      throw new Error(`Preț sau moment de actualizare ${label} invalid`);
    }
    if (symbols.has(sym)) throw new Error(`Lista prețurilor ${label} conține simboluri duplicate`);
    symbols.add(sym);
    return { ...item, sym, p: price, ...(timestamp === null ? {} : { ts: timestamp }) };
  });
}

export function normalizeEthereumPrice(value) {
  if (!isRecord(value)) throw new Error("Prețul ETH invalid");
  if (value.usd === undefined && value.ts === undefined) return { ...value };
  const usd = nonnegative(value.usd, "Prețul ETH");
  const timestamp = value.ts === undefined || value.ts === null || value.ts === "" ? undefined : finiteNumber(value.ts);
  if (timestamp === null || (timestamp !== undefined && timestamp <= 0)) throw new Error("Momentul actualizării ETH este invalid");
  return { ...value, usd, ...(timestamp === undefined ? {} : { ts: timestamp }) };
}

export function normalizeTransaction(value) {
  const date = typeof value?.d === "string" ? new Date(value.d + "T00:00:00Z") : null;
  const amount = typeof value?.a === "number" ? value.a : Number(value?.a);
  if (!isRecord(value) || typeof value.id !== "string" || !value.id.trim() || value.id.length > 200
    || !/^\d{4}-\d{2}-\d{2}$/.test(value.d)
    || !Number.isFinite(date?.getTime()) || date.toISOString().slice(0, 10) !== value.d
    || (value.t !== "v" && value.t !== "c") || !Number.isFinite(amount) || amount <= 0
    || typeof value.c !== "string" || !value.c.trim() || value.c.length > 10
    || typeof value.acc !== "string" || !value.acc.trim() || value.acc.length > 200
    || typeof value.cat !== "string" || !value.cat.trim() || value.cat.length > 200
    || (value.n !== undefined && value.n !== null && typeof value.n !== "string")) {
    throw new Error("Tranzacție invalidă");
  }
  return {
    id: value.id,
    d: value.d,
    t: value.t,
    a: amount,
    c: value.c,
    acc: value.acc,
    cat: value.cat,
    n: typeof value.n === "string" ? value.n : ""
  };
}

export function normalizeTransactions(value) {
  if (!Array.isArray(value)) throw new Error("Lista de tranzacții trebuie să fie un tablou");
  const ids = new Set();
  return value.map(transaction => {
    const normalized = normalizeTransaction(transaction);
    if (ids.has(normalized.id)) throw new Error("Lista de tranzacții conține identificatori duplicați");
    ids.add(normalized.id);
    return normalized;
  });
}
