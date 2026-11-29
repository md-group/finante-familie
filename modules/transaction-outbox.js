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
  let entries = [];
  let loaded = false;
  let blocked = false;
  let storageError = null;
  let flushPromise = null;

  function getStorage() {
    try {
      return globalThis.localStorage;
    } catch (error) {
      storageError = error;
      return null;
    }
  }

  function persist() {
    if (!userKey) return { ok: false, error: new Error("Transaction outbox has no user key") };
    const storage = getStorage();
    if (!storage) {
      storageError ||= new Error("Local storage is unavailable");
      return { ok: false, error: storageError };
    }
    try {
      storage.setItem(userKey, JSON.stringify(entries));
      storageError = null;
      return { ok: true, error: null };
    } catch (error) {
      storageError = error;
      return { ok: false, error };
    }
  }

  function load(userId) {
    userKey = OUTBOX_KEY_PREFIX + encodeURIComponent(userId);
    entries = [];
    loaded = true;
    blocked = false;
    storageError = null;

    const storage = getStorage();
    if (!storage) {
      storageError ||= new Error("Local storage is unavailable");
      return { ok: false, error: storageError };
    }
    let serialized;
    try {
      serialized = storage.getItem(userKey);
    } catch (error) {
      blocked = true;
      storageError = error;
      return { ok: false, error };
    }
    if (serialized === null) {
      storageError = null;
      return { ok: true, error: null };
    }
    try {
      const parsed = JSON.parse(serialized);
      if (!Array.isArray(parsed)) throw new Error("Transaction outbox must be an array");
      entries = parsed.map(normalizeOperation);
      if (new Set(entries.map(entry => entry.id)).size !== entries.length) {
        throw new Error("Transaction outbox contains duplicate transaction IDs");
      }
      storageError = null;
      return { ok: true, error: null };
    } catch (error) {
      entries = [];
      blocked = true;
      storageError = error;
      return { ok: false, error };
    }
  }

  function enqueue(action, transactionId, transaction) {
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

    const existingIndex = entries.findIndex(entry => entry.id === operation.id);
    if (existingIndex < 0) entries.push(operation);
    else entries[existingIndex] = operation;
    return { ...persist(), queued: true };
  }

  function enqueueUpsert(transaction) {
    return enqueue("upsert", transaction?.id, transaction);
  }

  function enqueueDelete(transactionId) {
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

    flushPromise = (async () => {
      while (entries.length) {
        const operation = entries[0];
        try {
          const sent = await send(operation);
          if (sent === false) throw new Error("Transaction write was not confirmed");
        } catch (error) {
          return { ok: false, error, pending: entries.length };
        }

        const currentIndex = entries.findIndex(entry => entry.id === operation.id);
        if (currentIndex >= 0 && entries[currentIndex].revision === operation.revision) {
          entries.splice(currentIndex, 1);
        }
        persist();
      }
      return { ok: true, error: null, pending: 0 };
    })().finally(() => {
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
    load
  };
}
