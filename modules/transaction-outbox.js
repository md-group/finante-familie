const OUTBOX_KEY_PREFIX = "finante-familie-tx-outbox-v1:";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeTransaction(value) {
  const date = typeof value?.d === "string" ? new Date(value.d + "T00:00:00Z") : null;
  if (!isRecord(value) || typeof value.id !== "string" || !value.id
    || !/^\d{4}-\d{2}-\d{2}$/.test(value.d)
    || !Number.isFinite(date?.getTime()) || date.toISOString().slice(0, 10) !== value.d
    || (value.t !== "v" && value.t !== "c") || !Number.isFinite(Number(value.a))
    || Number(value.a) <= 0 || typeof value.c !== "string"
    || typeof value.acc !== "string" || typeof value.cat !== "string") {
    throw new Error("Invalid transaction in local outbox");
  }
  return {
    id: value.id,
    d: value.d,
    t: value.t,
    a: Number(value.a),
    c: value.c,
    acc: value.acc,
    cat: value.cat,
    n: typeof value.n === "string" ? value.n : ""
  };
}

function normalizeOperation(value) {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id
    || typeof value.revision !== "string" || !value.revision) {
    throw new Error("Invalid transaction outbox entry");
  }
  if (value.action === "delete") return { id: value.id, action: "delete", revision: value.revision };
  if (value.action !== "upsert") throw new Error("Invalid transaction outbox action");
  const transaction = normalizeTransaction(value.transaction);
  if (transaction.id !== value.id) throw new Error("Mismatched transaction outbox ID");
  return { id: value.id, action: "upsert", revision: value.revision, transaction };
}

export function createTransactionOutbox({ uid }) {
  let userKey = null;
  let lockName = null;
  let entries = [];
  let loaded = false;
  let blocked = false;
  let storageError = null;
  let flushPromise = null;
  let channel = null;
  let storageListener = null;
  const listeners = new Set();

  function getStorage() {
    try {
      return globalThis.localStorage;
    } catch (error) {
      storageError = error;
      return null;
    }
  }

  function withLock(callback) {
    const locks = globalThis.navigator?.locks;
    return locks?.request
      ? locks.request(lockName, callback)
      : Promise.resolve().then(callback);
  }

  function withFlushLock(callback) {
    const locks = globalThis.navigator?.locks;
    return locks?.request
      ? locks.request(lockName + ":flush", callback)
      : Promise.resolve().then(callback);
  }

  function persist(nextEntries = entries) {
    if (!userKey) return { ok: false, error: new Error("Transaction outbox has no user key") };
    const storage = getStorage();
    if (!storage) {
      storageError ||= new Error("Local storage is unavailable");
      return { ok: false, error: storageError };
    }
    try {
      storage.setItem(userKey, JSON.stringify(nextEntries));
      storageError = null;
      return { ok: true, error: null };
    } catch (error) {
      storageError = error;
      return { ok: false, error };
    }
  }

  function readStoredEntries() {
    const storage = getStorage();
    if (!storage) {
      storageError ||= new Error("Local storage is unavailable");
      return { ok: false, unavailable: true, error: storageError };
    }
    let serialized;
    try {
      serialized = storage.getItem(userKey);
    } catch (error) {
      blocked = true;
      storageError = error;
      return { ok: false, blocked: true, error };
    }
    if (serialized === null) {
      blocked = false;
      storageError = null;
      return { ok: true, entries: [], error: null };
    }
    try {
      const parsed = JSON.parse(serialized);
      if (!Array.isArray(parsed)) throw new Error("Transaction outbox must be an array");
      const normalized = parsed.map(normalizeOperation);
      if (new Set(normalized.map(entry => entry.id)).size !== normalized.length) {
        throw new Error("Transaction outbox contains duplicate transaction IDs");
      }
      blocked = false;
      storageError = null;
      return { ok: true, entries: normalized, error: null };
    } catch (error) {
      blocked = true;
      storageError = error;
      return { ok: false, blocked: true, error };
    }
  }

  function notifyListeners() {
    listeners.forEach(listener => {
      try {
        listener();
      } catch (error) {
        console.error("Transaction outbox listener error:", error);
      }
    });
  }

  function announceChange() {
    if (!channel) return;
    try {
      channel.postMessage({ key: userKey });
    } catch (error) {
      console.warn("Transaction outbox broadcast failed:", error);
    }
  }

  async function refreshFromStorage() {
    if (!loaded) return;
    const previous = JSON.stringify(entries);
    try {
      const latest = await withLock(readStoredEntries);
      if (latest.ok) entries = latest.entries;
      else if (latest.blocked) entries = [];
    } catch (error) {
      storageError = error;
    }
    if (JSON.stringify(entries) !== previous) notifyListeners();
  }

  function startListening() {
    if (channel) {
      channel.close();
      channel = null;
    }
    if (storageListener && typeof window !== "undefined") {
      window.removeEventListener("storage", storageListener);
      storageListener = null;
    }
    if (typeof window === "undefined") return;
    if (typeof BroadcastChannel === "function") {
      try {
        channel = new BroadcastChannel("finante-familie-tx-outbox");
        channel.onmessage = event => {
          if (event.data?.key === userKey) refreshFromStorage();
        };
      } catch (error) {
        console.warn("Transaction outbox broadcast is unavailable:", error);
      }
    }
    storageListener = event => {
      if (event.key === userKey || event.key === null) refreshFromStorage();
    };
    window.addEventListener("storage", storageListener);
  }

  async function load(userId) {
    userKey = OUTBOX_KEY_PREFIX + encodeURIComponent(userId);
    lockName = userKey + ":lock";
    entries = [];
    loaded = true;
    blocked = false;
    storageError = null;
    const result = await withLock(readStoredEntries);
    if (result.ok) entries = result.entries;
    else if (result.blocked) entries = [];
    startListening();
    return { ok: result.ok, error: result.error || null };
  }

  async function enqueue(action, transactionId, transaction) {
    if (!loaded || blocked) {
      return {
        ok: false,
        queued: false,
        error: storageError || new Error("Transaction outbox is not available")
      };
    }
    let operation;
    try {
      operation = action === "upsert"
        ? normalizeOperation({ id: transactionId, action, revision: uid(), transaction })
        : normalizeOperation({ id: transactionId, action, revision: uid() });
    } catch (error) {
      return { ok: false, queued: false, error };
    }

    try {
      const result = await withLock(() => {
        const latest = readStoredEntries();
        if (latest.ok) entries = latest.entries;
        else if (latest.blocked) {
          entries = [];
          return { ok: false, queued: false, error: latest.error };
        }

        const nextEntries = entries.slice();
        const existingIndex = nextEntries.findIndex(entry => entry.id === operation.id);
        if (existingIndex < 0) nextEntries.push(operation);
        else nextEntries[existingIndex] = operation;
        entries = nextEntries;
        return { ...persist(nextEntries), queued: true };
      });
      if (result.queued) announceChange();
      return result;
    } catch (error) {
      return { ok: false, queued: false, error };
    }
  }

  async function enqueueUpsert(transaction) {
    return enqueue("upsert", transaction?.id, transaction);
  }

  async function enqueueDelete(transactionId) {
    return enqueue("delete", transactionId, null);
  }

  async function flush(send) {
    if (!loaded || blocked) {
      return {
        ok: false,
        error: storageError || new Error("Transaction outbox is not available"),
        pending: entries.length
      };
    }
    if (flushPromise) return flushPromise;

    flushPromise = withFlushLock(async () => {
      while (true) {
        let next;
        try {
          next = await withLock(() => {
            const latest = readStoredEntries();
            if (latest.ok) entries = latest.entries;
            else if (latest.blocked) {
              entries = [];
              return { error: latest.error };
            }
            return { operation: entries[0] || null, pending: entries.length };
          });
        } catch (error) {
          return { ok: false, error, pending: entries.length };
        }
        if (next.error) return { ok: false, error: next.error, pending: entries.length };
        if (!next.operation) return { ok: true, error: null, pending: 0 };

        const operation = next.operation;
        try {
          const sent = await send(operation);
          if (sent === false) throw new Error("Transaction write was not confirmed");
        } catch (error) {
          try {
            await withLock(() => {
              const latest = readStoredEntries();
              if (latest.ok) entries = latest.entries;
            });
          } catch (refreshError) {
            console.error("Could not refresh transaction outbox after a failed write:", refreshError);
          }
          return { ok: false, error, pending: entries.length };
        }

        let acknowledgement;
        try {
          acknowledgement = await withLock(() => {
            const latest = readStoredEntries();
            if (latest.ok) entries = latest.entries;
            else if (latest.blocked) {
              entries = [];
              return { ok: false, error: latest.error };
            }
            const nextEntries = entries.filter(entry =>
              entry.id !== operation.id || entry.revision !== operation.revision);
            entries = nextEntries;
            return persist(nextEntries);
          });
        } catch (error) {
          return { ok: false, error, pending: entries.length };
        }
        if (!acknowledgement.ok) {
          return { ok: false, error: acknowledgement.error, pending: entries.length };
        }
        announceChange();
      }
    }).catch(error => ({ ok: false, error, pending: entries.length })).finally(() => {
      flushPromise = null;
    });

    return flushPromise;
  }

  function applyTo(transactions) {
    const byId = new Map(transactions.map(transaction => [transaction.id, transaction]));
    entries.forEach(operation => {
      if (operation.action === "delete") byId.delete(operation.id);
      else byId.set(operation.id, operation.transaction);
    });
    return [...byId.values()];
  }

  return {
    applyTo,
    enqueueDelete,
    enqueueUpsert,
    flush,
    getError: () => storageError,
    getPendingCount: () => entries.length,
    isBlocked: () => blocked,
    load,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
