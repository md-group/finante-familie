export function createMemberAccess({ S, $, defMemberAccess, save }) {
  let isMemberMode = false;

  function setMemberMode(active) {
    isMemberMode = !!active;
    document.body.classList.toggle("is-member", isMemberMode);
    try {
      if (isMemberMode) localStorage.setItem("finante_app_role", "membru");
      else localStorage.removeItem("finante_app_role");
    } catch (e) {}
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("acces") === "admin" || urlParams.has("admin")) {
    setMemberMode(false);
  } else if (location.pathname.replace(/\/$/, "") === "/membru" || urlParams.has("acces") || urlParams.has("membru")) {
    setMemberMode(true);
  } else {
    try {
      setMemberMode(localStorage.getItem("finante_app_role") === "membru");
    } catch (e) {}
  }

  function getSecPerms() {
    const s = (S.memberAccess && S.memberAccess.sections) || {};
    return {
      sum: s.sum !== undefined ? !!s.sum : s.budgets !== false,
      txAdd: s.txAdd !== undefined ? !!s.txAdd : true,
      accountsRo: s.accountsRo !== undefined ? !!s.accountsRo : s.accounts === true,
      budgetsRo: s.budgetsRo !== undefined ? !!s.budgetsRo : s.budgets !== false,
      goalsRo: s.goalsRo !== undefined ? !!s.goalsRo : s.savings !== undefined ? !!s.savings : true,
      rem: s.rem !== undefined ? !!s.rem : false,
      cat: s.cat !== undefined ? !!s.cat : false,
      txList: s.txList !== undefined ? !!s.txList : true,
      investments: s.investments !== undefined ? !!s.investments : false,
      reports: s.reports !== undefined ? !!s.reports : false,
      alertBudgets: s.alertBudgets !== undefined ? !!s.alertBudgets : true,
      alertMaturities: s.alertMaturities !== undefined ? !!s.alertMaturities : false,
      alertReminders: s.alertReminders !== undefined ? !!s.alertReminders : true,
      alertBackup: s.alertBackup !== undefined ? !!s.alertBackup : false
    };
  }

  function applyMemberPermissions() {
    if (!isMemberMode) return;
    document.body.classList.add("is-member");
    const ma = S.memberAccess || defMemberAccess();
    const disEl = $("member-disabled-banner");
    if (ma.enabled === false) {
      if (disEl) disEl.style.display = "";
      ["sec-sum", "sec-add", "sec-accounts", "sec-budgets", "sec-networth", "sec-savings", "sec-goals", "sec-ef", "sec-rem", "sec-crypto", "sec-stocks", "sec-cat", "sec-rep-inc", "sec-rep-exp", "sec-rep-net", "sec-list", "sec-utilities", "sec-purchases", "sec-data", "sec-member-admin"].forEach(id => {
        const el = $(id);
        if (el) el.style.display = "none";
      });
      return;
    }
    if (disEl) disEl.style.display = "none";
    const sec = getSecPerms();
    const setV = (id, show) => {
      const el = $(id);
      if (el) el.style.display = show ? "" : "none";
    };
    setV("sec-sum", sec.sum);
    setV("sec-add", sec.txAdd);
    setV("sec-accounts", sec.accountsRo);
    setV("sec-budgets", sec.budgetsRo);
    setV("sec-goals", sec.goalsRo);
    setV("sec-rem", sec.rem);
    setV("sec-cat", sec.cat);
    setV("sec-list", sec.txList);
    setV("sec-crypto", sec.investments);
    setV("sec-stocks", sec.investments);
    setV("sec-rep-inc", sec.reports);
    setV("sec-rep-exp", sec.reports);
    setV("sec-rep-net", sec.reports);
    setV("sec-networth", false);
    setV("sec-savings", false);
    setV("sec-ef", false);
    setV("sec-utilities", false);
    setV("sec-purchases", false);
    setV("sec-data", false);
    setV("sec-member-admin", false);
  }

  function updateMemberAccessUI() {
    if (isMemberMode) return;
    const ma = S.memberAccess || defMemberAccess();
    const sec = getSecPerms();
    if ($("ma-enabled")) $("ma-enabled").checked = ma.enabled !== false;
    if ($("ma-status-badge")) {
      $("ma-status-badge").textContent = ma.enabled !== false ? "Activ" : "Oprit";
      $("ma-status-badge").style.background = ma.enabled !== false ? "var(--ok)" : "var(--er)";
    }
    if ($("ma-link-url")) {
      const base = window.location.origin + window.location.pathname;
      $("ma-link-url").value = base + "?acces=membru";
    }
    const map = {
      "ma-sec-sum": "sum",
      "ma-sec-txAdd": "txAdd",
      "ma-sec-accountsRo": "accountsRo",
      "ma-sec-budgetsRo": "budgetsRo",
      "ma-sec-goalsRo": "goalsRo",
      "ma-sec-rem": "rem",
      "ma-sec-cat": "cat",
      "ma-sec-txList": "txList",
      "ma-sec-investments": "investments",
      "ma-sec-reports": "reports",
      "ma-alert-budgets": "alertBudgets",
      "ma-alert-maturities": "alertMaturities",
      "ma-alert-reminders": "alertReminders",
      "ma-alert-backup": "alertBackup"
    };
    Object.keys(map).forEach(id => {
      const el = $(id);
      if (el) el.checked = !!sec[map[id]];
    });
  }

  function initMemberAdminEvents() {
    if (isMemberMode) {
      const elAdmin = $("sec-member-admin");
      const elData = $("sec-data");
      const elUtilities = $("sec-utilities");
      if (elAdmin) elAdmin.style.display = "none";
      if (elData) elData.style.display = "none";
      if (elUtilities) elUtilities.style.display = "none";
      const h1 = document.querySelector("header h1");
      if (h1 && !document.getElementById("ma-badge")) {
        h1.insertAdjacentHTML("beforeend", ' <span id="ma-badge" style="background:var(--ac);color:#fff;font-size:11px;font-weight:600;padding:2px 8px;border-radius:12px;vertical-align:middle">Membru familie</span>');
      }
      applyMemberPermissions();
      return;
    }
    const saveMA = () => {
      S.memberAccess = {
        enabled: $("ma-enabled").checked,
        sections: {
          sum: $("ma-sec-sum") ? $("ma-sec-sum").checked : true,
          txAdd: $("ma-sec-txAdd") ? $("ma-sec-txAdd").checked : true,
          accountsRo: $("ma-sec-accountsRo") ? $("ma-sec-accountsRo").checked : true,
          budgetsRo: $("ma-sec-budgetsRo") ? $("ma-sec-budgetsRo").checked : true,
          goalsRo: $("ma-sec-goalsRo") ? $("ma-sec-goalsRo").checked : true,
          rem: $("ma-sec-rem") ? $("ma-sec-rem").checked : true,
          cat: $("ma-sec-cat") ? $("ma-sec-cat").checked : true,
          txList: $("ma-sec-txList") ? $("ma-sec-txList").checked : true,
          investments: $("ma-sec-investments") ? $("ma-sec-investments").checked : false,
          reports: $("ma-sec-reports") ? $("ma-sec-reports").checked : false,
          alertBudgets: $("ma-alert-budgets") ? $("ma-alert-budgets").checked : true,
          alertMaturities: $("ma-alert-maturities") ? $("ma-alert-maturities").checked : false,
          alertReminders: $("ma-alert-reminders") ? $("ma-alert-reminders").checked : true,
          alertBackup: $("ma-alert-backup") ? $("ma-alert-backup").checked : false
        }
      };
      save();
      updateMemberAccessUI();
    };
    ["ma-enabled", "ma-sec-sum", "ma-sec-txAdd", "ma-sec-accountsRo", "ma-sec-budgetsRo", "ma-sec-goalsRo", "ma-sec-rem", "ma-sec-cat", "ma-sec-txList", "ma-sec-investments", "ma-sec-reports", "ma-alert-budgets", "ma-alert-maturities", "ma-alert-reminders", "ma-alert-backup"].forEach(id => {
      const el = $(id);
      if (el) el.onchange = saveMA;
    });
    if ($("ma-copy-btn")) {
      $("ma-copy-btn").onclick = async () => {
        const url = $("ma-link-url").value;
        try {
          await navigator.clipboard.writeText(url);
          $("ma-copy-msg").textContent = "✓ Link copiat în clipboard! Îl poți trimite pe WhatsApp sau SMS.";
          $("ma-copy-msg").className = "pos";
        } catch (e) {
          $("ma-link-url").select();
          $("ma-copy-msg").textContent = "Selectează și copiază link-ul de mai sus.";
          $("ma-copy-msg").className = "mut";
        }
        setTimeout(() => {
          if ($("ma-copy-msg")) $("ma-copy-msg").textContent = "";
        }, 4000);
      };
    }
    updateMemberAccessUI();
  }

  return {
    setMemberMode,
    getSecPerms,
    applyMemberPermissions,
    updateMemberAccessUI,
    initMemberAdminEvents,
    isMemberMode: () => isMemberMode
  };
}
