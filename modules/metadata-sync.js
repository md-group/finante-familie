export function createMetadataSync({
  getClient, getRole, isMemberMode, getReady, getSnapshot,
  persistLocalState, getVersion, setVersion, getSynced, setSynced,
  applyStatePayload, S, safeRender, setSyncStatus, getLastSucceeded, setLastSucceeded
}) {
  let timer = null, dirty = false, waiters = [], preloadChanges = {};
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function changesSince(payload) {
    const changes = {}, synced = getSynced();
    Object.keys(payload).forEach(key => { if (!equal(payload[key], synced[key])) changes[key] = payload[key] });
    return changes;
  }
  function setPreloadBaseline(payload) { preloadBaseline = payload }
  let preloadBaseline = null;
  function getPreloadChanges() { return preloadChanges }
  function clearPreloadChanges() { preloadChanges = {} }

  function pushMeta(immediate = false) {
    const client = getClient(), role = getRole();
    if (!client || role !== "admin" || isMemberMode()) {
      if (role === "admin") setLastSucceeded(false);
      return Promise.resolve(false);
    }
    if (!getReady()) {
      const current = getSnapshot(), baseline = preloadBaseline || current;
      Object.keys(current).forEach(key => { if (!equal(current[key], baseline[key])) preloadChanges[key] = current[key] });
      persistLocalState(); setLastSucceeded(false);
      return Promise.resolve(false);
    }
    dirty = true; clearTimeout(timer);
    const result = new Promise(resolve => waiters.push(resolve));
    const id = setTimeout(async () => {
      let synced = false;
      try {
        const stateObj = getSnapshot(), changes = changesSince(stateObj);
        if (!Object.keys(changes).length) { synced = true; return }
        let { data: nextVersion, error } = await client.rpc("patch_app_state", { changes, expected_version: getVersion() });
        if (error?.message === "app_state_conflict") {
          const { data: latest, error: loadError } = await client.from("app_state").select("data,version").eq("id", "state").maybeSingle();
          if (loadError) throw loadError;
          const latestData = latest?.data || {};
          applyStatePayload(latestData);
          Object.keys(changes).forEach(key => { S[key] = changes[key] });
          setSynced(latestData); setVersion(Number(latest?.version) || 0);
          persistLocalState(); safeRender();
          ({ data: nextVersion, error } = await client.rpc("patch_app_state", { changes, expected_version: getVersion() }));
          if (error?.message === "app_state_conflict") {
            setSyncStatus("Setările s-au schimbat din nou pe alt dispozitiv. Modificarea ta este păstrată local; schimbă din nou o valoare pentru a reîncerca.");
            return;
          }
        }
        if (error) throw error;
        setVersion(Number(nextVersion) || getVersion() + 1);
        setSynced({ ...getSynced(), ...changes }); synced = true;
        setSyncStatus("Sincronizat cu Supabase ☁️");
      } catch (error) {
        console.error("pushMeta error", error);
        setSyncStatus("Eroare la salvarea setărilor în Supabase. Modificarea rămâne doar pe acest dispozitiv.");
      } finally {
        setLastSucceeded(synced);
        if (timer === id) {
          timer = null; dirty = false;
          const pending = waiters; waiters = [];
          pending.forEach(resolve => resolve(synced));
        }
      }
    }, immediate ? 0 : 600);
    timer = id;
    return result;
  }
  return {
    pushMeta, setPreloadBaseline, getPreloadChanges, clearPreloadChanges,
    hasPending: () => timer !== null || waiters.length > 0,
    isDirty: () => dirty,
    lastSucceeded: getLastSucceeded,
    cancelPending: () => {
      if (timer) clearTimeout(timer);
      timer = null;
      dirty = false;
      const pending = waiters;
      waiters = [];
      pending.forEach(resolve => resolve(false));
    }
  };
}
