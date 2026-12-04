(() => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(error => console.warn("Service worker registration failed:", error));
  }
  let failed = false;
  let failureDetail = "";
  const showRecovery = () => {
    const splash = document.getElementById("boot-splash");
    if (failed || !splash || splash.hidden) return;
    failed = true;
    splash.innerHTML = `<div class="card" style="padding:20px">
      <h1 style="margin:0 0 6px;font-size:20px">Finanțe familie</h1>
      <p class="mut" style="margin:0 0 12px">Aplicația nu a pornit. Verifică internetul și încearcă din nou.</p>
      <p id="boot-error" class="mut" style="margin:0 0 12px;font-size:12px;overflow-wrap:anywhere"></p>
      <button type="button" id="boot-retry">Reîncarcă aplicația</button>
    </div>`;
    document.getElementById("boot-error").textContent = failureDetail || "Cod: STARTUP_TIMEOUT";
    document.getElementById("boot-retry").addEventListener("click", () => location.reload());
  };

  window.addEventListener("error", event => {
    if (event.target && event.target !== window) {
      const resource = event.target.src || event.target.href || "resursă";
      failureDetail = "Cod: RESOURCE_LOAD · " + String(resource).split("/").pop().slice(0, 100);
    } else {
      failureDetail = "Cod: SCRIPT_ERROR · " + String(event.message || "eroare JavaScript").slice(0, 140)
        + (event.lineno ? " · linia " + event.lineno : "");
    }
    showRecovery();
  }, true);
  window.addEventListener("unhandledrejection", event => {
    const reason = event.reason && (event.reason.message || event.reason);
    failureDetail = "Cod: UNHANDLED_REJECTION · " + String(reason || "promisiune respinsă").slice(0, 140);
    showRecovery();
  });
  window.setTimeout(showRecovery, 12000);
})();
