(() => {
  let failed = false;
  const showRecovery = () => {
    const splash = document.getElementById("boot-splash");
    if (failed || !splash || splash.hidden) return;
    failed = true;
    splash.innerHTML = `<div class="card" style="padding:20px">
      <h1 style="margin:0 0 6px;font-size:20px">Finanțe familie</h1>
      <p class="mut" style="margin:0 0 12px">Aplicația nu a pornit. Verifică internetul și încearcă din nou.</p>
      <button type="button" id="boot-retry">Reîncarcă aplicația</button>
    </div>`;
    document.getElementById("boot-retry").addEventListener("click", () => location.reload());
  };

  window.addEventListener("error", () => showRecovery(), true);
  window.addEventListener("unhandledrejection", () => showRecovery());
  window.setTimeout(showRecovery, 12000);
})();
