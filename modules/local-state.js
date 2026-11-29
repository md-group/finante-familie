const ARRAY_FIELDS = [
  "accs", "tr", "cry", "cryF", "stk", "stkF", "px", "cpx", "hist", "goals", "rem", "sav"
];
const OBJECT_FIELDS = ["bud", "fx", "eth", "rec", "ef", "memberAccess", "utilities"];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isTransaction(value) {
  const date = typeof value?.d === "string" ? new Date(value.d + "T00:00:00Z") : null;
  return isRecord(value)
    && typeof value.id === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(value.d)
    && Number.isFinite(date?.getTime())
    && date.toISOString().slice(0, 10) === value.d
    && (value.t === "v" || value.t === "c")
    && Number.isFinite(Number(value.a))
    && typeof value.c === "string"
    && typeof value.acc === "string"
    && typeof value.cat === "string";
}

function normalizeState(parsed, defaults) {
  if (!isRecord(parsed) || !Array.isArray(parsed.tx) || !parsed.tx.every(isTransaction)) {
    throw new Error("Invalid local transaction state");
  }

  const state = { ...defaults, tx: parsed.tx };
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
