const TD_BASE = "https://api.twelvedata.com";
const SYMBOL_RE = /^[A-Z0-9][A-Z0-9._:-]{0,24}$/;

function symbols(value) {
  return [...new Set(String(value || "").split(",").map(s => s.trim().toUpperCase()).filter(s => SYMBOL_RE.test(s)))].slice(0, 20);
}

async function twelve(path, symbol, apiKey) {
  const url = new URL(path, TD_BASE);
  url.searchParams.set("symbol", symbol);
  const response = await fetch(url, { headers: { Authorization: `apikey ${apiKey}` } });
  const data = await response.json();
  if (!response.ok || data.status === "error" || data.code) {
    const error = new Error(data.message || `Twelve Data HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "method_not_allowed" });
  }

  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "twelve_data_key_missing" });

  const crypto = symbols(req.query.crypto);
  const stocks = symbols(req.query.stocks);
  const fx = {};
  const prices = { crypto: {}, stocks: {} };
  const errors = { fx: [], crypto: {}, stocks: {} };

  for (const pair of ["EUR/RON", "USD/RON"]) {
    try {
      const data = await twelve("/exchange_rate", pair, apiKey);
      const rate = Number(data.rate);
      if (!(rate > 0)) throw new Error("invalid_rate");
      fx[pair] = { rate, timestamp: Number(data.timestamp) || Date.now() / 1000 };
    } catch {
      errors.fx.push(pair);
    }
  }

  for (const symbol of crypto) {
    try {
      const pair = `${symbol}/USD`;
      const data = await twelve("/exchange_rate", pair, apiKey);
      const price = Number(data.rate);
      if (!(price > 0)) throw new Error("invalid_price");
      prices.crypto[symbol] = { price, timestamp: Number(data.timestamp) || Date.now() / 1000 };
    } catch {
      errors.crypto[symbol] = "unavailable";
    }
  }

  for (const symbol of stocks) {
    try {
      const data = await twelve("/price", symbol, apiKey);
      const price = Number(data.price);
      if (!(price > 0)) throw new Error("invalid_price");
      prices.stocks[symbol] = { price, timestamp: Date.now() / 1000 };
    } catch {
      errors.stocks[symbol] = "unavailable";
    }
  }

  if (errors.fx.length === 2 && !crypto.length && !stocks.length) {
    return res.status(502).json({ error: "twelve_data_unavailable" });
  }
  return res.status(200).json({ provider: "Twelve Data", fx, prices, errors, updatedAt: Date.now() });
};
