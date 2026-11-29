const TD_BASE = "https://api.twelvedata.com";
const { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY } = require("../modules/supabase-public-config.js");
const SYMBOL_RE = /^[A-Z0-9][A-Z0-9._:-]{0,24}$/;
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_LIMIT = 100;
const REQUEST_CONCURRENCY = 6;
const cache = new Map();

function symbols(value) {
  return [...new Set(String(value || "").split(",").map(s => s.trim().toUpperCase()).filter(s => SYMBOL_RE.test(s)))].sort().slice(0, 20);
}

function send(res, status, body) {
  res.setHeader("Cache-Control", "private, max-age=60");
  return res.status(status).json(body);
}

async function authenticated(req) {
  const authorization = String(req.headers.authorization || "");
  if (!authorization.startsWith("Bearer ")) return false;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: authorization }
  });
  if (!response.ok) return false;
  const user = await response.json();
  if (!user || typeof user.id !== "string") return false;

  const membershipResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/family_members?select=user_id&user_id=eq.${encodeURIComponent(user.id)}`,
    { headers: { apikey: SUPABASE_ANON_KEY, Authorization: authorization } }
  );
  if (membershipResponse.status === 401 || membershipResponse.status === 403) return false;
  if (!membershipResponse.ok) throw new Error("family_members_lookup_failed");
  const memberships = await membershipResponse.json();
  return Array.isArray(memberships) && memberships.some(member => member.user_id === user.id);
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

async function allSettledLimited(items, worker) {
  const results = [];
  for (let i = 0; i < items.length; i += REQUEST_CONCURRENCY) {
    results.push(...await Promise.allSettled(items.slice(i, i + REQUEST_CONCURRENCY).map(worker)));
  }
  return results;
}

function cached(key) {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function cacheResult(key, data) {
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { error: "method_not_allowed" });
  }

  try {
    if (!await authenticated(req)) return send(res, 401, { error: "unauthorized" });
  } catch {
    return send(res, 503, { error: "auth_unavailable" });
  }

  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) return send(res, 503, { error: "twelve_data_key_missing" });

  const crypto = symbols(req.query.crypto);
  const stocks = symbols(req.query.stocks);
  const cacheKey = `${crypto.join(",")}|${stocks.join(",")}`;
  const previous = cached(cacheKey);
  if (previous) return send(res, 200, { ...previous, cached: true });

  const fx = {};
  const prices = { crypto: {}, stocks: {} };
  const errors = { fx: [], crypto: {}, stocks: {} };
  const requests = [
    ...["EUR/RON", "USD/RON"].map(symbol => ({ type: "fx", symbol, path: "/exchange_rate" })),
    ...crypto.map(symbol => ({ type: "crypto", symbol, pair: `${symbol}/USD`, path: "/exchange_rate" })),
    ...stocks.map(symbol => ({ type: "stocks", symbol, path: "/price" }))
  ];

  const results = await allSettledLimited(requests, async request => {
    const data = await twelve(request.path, request.pair || request.symbol, apiKey);
    const price = Number(data.rate || data.price);
    if (!(price > 0)) throw new Error("invalid_price");
    return { price, timestamp: Number(data.timestamp) || Date.now() / 1000 };
  });

  results.forEach((result, index) => {
    const request = requests[index];
    if (result.status === "rejected") {
      if (request.type === "fx") errors.fx.push(request.symbol);
      else errors[request.type][request.symbol] = "unavailable";
      return;
    }
    const { price, timestamp } = result.value;
    if (request.type === "fx") fx[request.symbol] = { rate: price, timestamp };
    else prices[request.type][request.symbol] = { price, timestamp };
  });

  if (errors.fx.length === 2 && !crypto.length && !stocks.length) {
    return send(res, 502, { error: "twelve_data_unavailable" });
  }
  const data = { provider: "Twelve Data", fx, prices, errors, updatedAt: Date.now() };
  cacheResult(cacheKey, data);
  return send(res, 200, data);
};
