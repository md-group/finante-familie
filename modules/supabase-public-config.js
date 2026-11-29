const config = Object.freeze({
  url: "https://mhewhrvnimstlgwssxej.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oZXdocnZuaW1zdGxnd3NzeGVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxOTg5NzUsImV4cCI6MjExMDc3NDk3NX0.axYhshoQAG4HVHLUbcINHOOdEIYdRHgGWSkAcz2GIUg"
});

if (typeof module === "object" && module.exports) {
  module.exports = config;
} else {
  globalThis.FINANTE_SUPABASE_CONFIG = config;
}
