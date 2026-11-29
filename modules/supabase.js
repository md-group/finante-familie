import "/modules/supabase-public-config.js";

export function createSupabaseClient() {
  if (!window.supabase?.createClient) return null;
  const config = globalThis.FINANTE_SUPABASE_CONFIG;
  if (!config || typeof config.url !== "string" || typeof config.anonKey !== "string" || !config.anonKey) {
    throw new Error("Supabase public configuration is incomplete");
  }
  const url = new URL(config.url);
  if (url.protocol !== "https:") throw new Error("Supabase URL must use HTTPS");
  return window.supabase.createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
}
