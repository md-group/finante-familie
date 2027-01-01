import {
  normalizeAccounts, normalizeCryptoCash, normalizeCryptoInvestments, normalizeEthereumPrice,
  normalizeMarketPrices, normalizeSavings, normalizeStockCash, normalizeStockInvestments,
  normalizeTransactions, normalizeTransfers
} from "/modules/data-validation.js";

const ARRAY_FIELDS = [
  "accs", "tr", "cry", "cryF", "stk", "stkF", "px", "cpx", "hist", "goals", "rem", "sav", "purchases"
];
const OBJECT_FIELDS = ["bud", "fx", "eth", "rec", "ef", "memberAccess", "utilities"];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeState(parsed, defaults) {
  if (!isRecord(parsed)) throw new Error("Invalid local state");
  let transactions;
  try {
    transactions = normalizeTransactions(parsed.tx);
  } catch (error) {
    throw new Error("Invalid local transaction state", { cause: error });
  }

  const state = { ...defaults, tx: transactions };
  ARRAY_FIELDS.forEach(field => {
    if (parsed[field] === undefined || parsed[field] === null) return;
    if (!Array.isArray(parsed[field]) || !parsed[field].every(isRecord)) {
      throw new Error("Invalid local state field: " + field);
    }
    state[field] = parsed[field];
  });
  OBJECT_FIELDS.forEach(field => {
    if (parsed[field] === undefined || parsed[field] === null) return;
    if (!isRecord(parsed[field])) throw new Error("Invalid local state field: " + field);
    state[field] = parsed[field];
  });
  try {
    state.accs = normalizeAccounts(state.accs);
    state.tr = normalizeTransfers(state.tr, state.accs);
    state.sav = normalizeSavings(state.sav);
    state.cry = normalizeCryptoInvestments(state.cry);
    state.cryF = normalizeCryptoCash(state.cryF);
    state.stk = normalizeStockInvestments(state.stk);
    state.stkF = normalizeStockCash(state.stkF);
    state.px = normalizeMarketPrices(state.px, "acțiuni");
    state.cpx = normalizeMarketPrices(state.cpx, "crypto");
    state.eth = normalizeEthereumPrice(state.eth);
  } catch (error) {
    throw new Error("Invalid local financial state", { cause: error });
  }
  if (parsed.fxMeta !== undefined && parsed.fxMeta !== null && !isRecord(parsed.fxMeta)) {
    throw new Error("Invalid local state field: fxMeta");
  }
  if (parsed.bkAt !== undefined && parsed.bkAt !== null
    && typeof parsed.bkAt !== "string" && !Number.isFinite(parsed.bkAt)) {
    throw new Error("Invalid local state field: bkAt");
  }
  if (parsed.taxCry !== undefined && typeof parsed.taxCry !== "string") {
    throw new Error("Invalid local state field: taxCry");
  }
  state.fxMeta = parsed.fxMeta ?? defaults.fxMeta;
  state.bkAt = parsed.bkAt ?? defaults.bkAt;
  state.taxCry = parsed.taxCry ?? defaults.taxCry;
  return state;
}

export function readLocalState(key, defaults) {
  let serialized;
  try {
    serialized = localStorage.getItem(key);
  } catch (error) {
    return { state: defaults, error, reason: "unavailable" };
  }
  if (serialized === null) return { state: defaults, error: null, reason: null };
  try {
    return { state: normalizeState(JSON.parse(serialized), defaults), error: null, reason: null };
  } catch (error) {
    return { state: defaults, error, reason: "invalid" };
  }
}

export function writeLocalState(key, state) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
    return null;
  } catch (error) {
    return error;
  }
}
