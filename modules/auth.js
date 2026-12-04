export function createAuth({ $, getClient, key, onShowApp, reload }) {
  function showAuth(message = "") {
    const splash = $("boot-splash"); if (splash) splash.hidden = true;
    $("app-root").hidden = true; $("auth-gate").hidden = false;
    if (message) $("auth-status").textContent = message;
  }
  function showApp(session) {
    const splash = $("boot-splash"); if (splash) splash.hidden = true;
    $("auth-gate").hidden = true; $("app-root").hidden = false;
    onShowApp();
    const signOut = $("sign-out");
    signOut.title = session && session.user ? session.user.email || "" : "";
  }
  $("login-form").addEventListener("submit", async e => {
    e.preventDefault();
    const button = $("login-submit"), status = $("auth-status"), client = getClient();
    if (!client) { status.textContent = "Conexiunea de autentificare nu este disponibilă. Reîncarcă pagina."; return }
    button.disabled = true; status.textContent = "Se verifică datele…";
    try {
      const { error } = await client.auth.signInWithPassword({ email: $("login-email").value.trim(), password: $("login-password").value });
      if (error) { status.textContent = "Nu s-a putut face conectarea. Verifică e-mailul și parola."; return }
      reload();
    } catch (error) { status.textContent = "Conexiunea a eșuat. Verifică internetul și încearcă din nou." }
    finally { button.disabled = false }
  });
  $("sign-out").addEventListener("click", async () => {
    const client = getClient(), { error } = await client.auth.signOut({ scope: "local" });
    if (error) console.error("Supabase sign out error", error);
    try { localStorage.removeItem(key); localStorage.removeItem("finante_app_role"); localStorage.removeItem("finante-familie-sb-sync-v1") } catch (e) {}
    reload();
  });
  return { showAuth, showApp };
}
