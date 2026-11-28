const SUPABASE_URL = "https://mhewhrvnimstlgwssxej.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oZXdocnZuaW1zdGxnd3NzeGVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxOTg5NzUsImV4cCI6MjExMDc3NDk3NX0.axYhshoQAG4HVHLUbcINHOOdEIYdRHgGWSkAcz2GIUg";

export function createSupabaseClient() {
  if (!window.supabase?.createClient) return null;
  return window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
}
