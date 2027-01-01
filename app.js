import { ACC, CATS, INCCATS, KEY, defMemberAccess } from "/modules/config.js";
import { createSupabaseClient } from "/modules/supabase.js";
import { createMemberAccess } from "/modules/member-access.js";
import { createReports } from "/modules/reports.js";
import { createBackup } from "/modules/backup.js";
import { createInvestments } from "/modules/investments.js";
import { createAccounts } from "/modules/accounts.js";
import { createReminders } from "/modules/reminders.js";
import { createPlanning } from "/modules/planning.js";
import { createSavings } from "/modules/savings.js";
import { createTransactions } from "/modules/transactions.js";
import { createAuth } from "/modules/auth.js";
import { createMetadataSync } from "/modules/metadata-sync.js";
import { createTransactionSync } from "/modules/transaction-sync.js";
import { createCsvTransfer } from "/modules/csv-transfer.js";
import { createDefaultUtilities, normalizeUtilities, createUtilities } from "/modules/utilities.js";
import { normalizePurchases, createPurchases } from "/modules/purchases.js";
import { readLocalState, writeLocalState } from "/modules/local-state.js";
import { createTransactionOutbox } from "/modules/transaction-outbox.js";
import {
  normalizeAccounts, normalizeCryptoCash, normalizeCryptoInvestments, normalizeEthereumPrice,
  normalizeMarketPrices, normalizeSavings, normalizeStockCash, normalizeStockInvestments,
  normalizeTransaction, normalizeTransactions, normalizeTransfers
} from "/modules/data-validation.js";

function isOpen(x){return x.t==="v"&&(x.cat==="Sold inițial"||/sold\s*ini[țţt]ial/i.test(x.n||""))}
function isSavingsTransfer(x){return x.t==="c"&&x.cat==="Economii"&&/^Alimentare:/i.test(x.n||"")}
let localStateIssue="",lastSyncMessage="",transactionSyncIssue="",transactionLoadIssue="";
let S={tx:[],bud:{},fx:{EUR:0,USD:0},fxMeta:null,eth:{},accs:defAccs(),tr:[],cry:[],cryF:[{id:"cf1",plat:"Revolut X",amt:0}],stk:[],stkF:[{id:"sf1",plat:"",cur:"RON",amt:0},{id:"sf2",plat:"",cur:"EUR",amt:0},{id:"sf3",plat:"",cur:"USD",amt:0}],bkAt:null,hist:[],goals:[],ef:{months:6,src:null},rem:[],taxCry:"",cpx:[],px:[],rec:{amt:0,cur:"RON",acc:"Cash",day:1},sav:[],memberAccess:defMemberAccess(),utilities:createDefaultUtilities(),purchases:[]};
const localCache=readLocalState(KEY,S);
S=localCache.state;
S.purchases=normalizePurchases(S.purchases||[]);
try{
  S.utilities=normalizeUtilities(S.utilities??createDefaultUtilities());
}catch(error){
  console.warn("Local utilities state could not be loaded:",error);
  S.utilities=createDefaultUtilities();
  localStateIssue="Datele secțiunii Chirie, utilități și consum sunt invalide; se încearcă restaurarea din Supabase";
}
if(localCache.error){
  console.warn("Local state cache could not be loaded:",localCache.error);
  localStateIssue=localCache.reason==="invalid"
    ?"Date locale invalide; se încearcă restaurarea din Supabase"
    :"Stocarea locală nu este disponibilă";
}
let currentUserRole=null,currentUserId=null;
let metaVersion=0,lastSyncedMeta={};
let lastMetaSyncSucceeded=true;
function save(immediateMeta=false){if(currentUserRole==="admin")persistLocalState();return pushMeta(immediateMeta)}
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const fmt=(n,c)=>'<span class="amt">'+n.toLocaleString("ro-RO",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+c+"</span>";
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const monthLabel=m=>{const a=/^(\d{4})-(\d{2})$/.exec(m||"");return a?new Intl.DateTimeFormat("ro-RO",{month:"long",year:"numeric"}).format(new Date(+a[1],+a[2]-1,1)):""};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const txOutbox=createTransactionOutbox({uid});
const TAX=0.10;
let savingsUi,intGross;
function renderSav(){savingsUi.renderSav();renderTot()}

function opts(sel,arr){sel.innerHTML=arr.map(a=>`<option>${esc(a)}</option>`).join("")}
function setCats(){opts($("f-cat"),$("f-type").value==="c"?CATS:INCCATS)}
setCats();
$("f-type").onchange=setCats;
$("f-date").value=today();
$("month").value=today().slice(0,7);
const MONTH_SHORT=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat("ro-RO",{month:"short"}).format(new Date(2026,i,1)));
function bindMonthPicker(inputId,prefix,onChange){
  const input=$(inputId),trigger=$(prefix+"-trigger"),display=$(prefix+"-display"),picker=$(prefix+"-picker"),yearLabel=$(prefix+"-year"),options=$(prefix+"-options"),control=trigger.closest(".month-control");
  let year=Number(input.value.slice(0,4));
  const draw=()=>{yearLabel.textContent=year;options.innerHTML=MONTH_SHORT.map((name,i)=>{const m=String(i+1).padStart(2,"0");return `<button type="button" class="month-option" data-month="${m}" aria-pressed="${input.value===year+"-"+m}">${name}</button>`}).join("")};
  const close=()=>{picker.setAttribute("hidden","");picker.style.display="none";trigger.setAttribute("aria-expanded","false")};
  display.textContent=monthLabel(input.value);draw();
  trigger.onclick=()=>{const open=picker.hasAttribute("hidden")||picker.style.display==="none";if(open){picker.removeAttribute("hidden");picker.style.display="";trigger.setAttribute("aria-expanded","true");draw()}else close()};
  $(prefix+"-prev").onclick=()=>{year--;draw()};
  $(prefix+"-next").onclick=()=>{year++;draw()};
  options.onclick=e=>{const b=e.target.closest("button[data-month]");if(!b)return;e.preventDefault();e.stopPropagation();input.value=year+"-"+b.dataset.month;display.textContent=monthLabel(input.value);year=Number(input.value.slice(0,4));draw();onChange();requestAnimationFrame(()=>{close();trigger.focus({preventScroll:true})})};
  document.addEventListener("click",e=>{if(!control.contains(e.target))close()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!picker.hidden){close();trigger.focus()}});
}
bindMonthPicker("month","month",render);

const domainOptions=[
  ["sec-sum","Rezumatul lunii"],["sec-add","Adaugă tranzacție"],["sec-accounts","Conturi și cash"],
  ["sec-budgets","Cheltuieli și bugete"],["sec-networth","Patrimoniu"],["sec-savings","Economii"],
  ["sec-goals","Obiective"],["sec-ef","Fond de urgență"],["sec-rem","Plăți de reținut"],
  ["sec-crypto","Investiții crypto"],["sec-stocks","Investiții acțiuni"],["sec-cat","Evidență pe categorie"],
  ["sec-rep-inc","Venituri"],["sec-rep-exp","Cheltuieli"],["sec-rep-net","Economie netă"],
  ["sec-list","Tranzacții"],["sec-utilities","Chirie, utilități și consum"],["sec-purchases","Achiziții"],
  ["sec-member-admin","Acces membru familie"],["sec-data","Date"]
];
if($("domain-trigger")){
  const trigger=$("domain-trigger"),picker=$("domain-picker"),options=$("domain-options"),control=trigger.closest(".domain-control");
  const close=()=>{picker.setAttribute("hidden","");trigger.setAttribute("aria-expanded","false")};
  const draw=()=>{
    options.innerHTML=domainOptions.map(([id,label])=>{
      if(id==="sec-member-admin"&&currentUserRole==="member")return "";
      return `<button type="button" class="domain-option" data-domain="${id}">${esc(label)}</button>`;
    }).join("");
  };
  draw();
  trigger.onclick=()=>{if(picker.hasAttribute("hidden")){draw();picker.removeAttribute("hidden");trigger.setAttribute("aria-expanded","true")}else close()};
  options.onclick=e=>{
    const button=e.target.closest("[data-domain]");
    if(!button)return;
    const section=$(button.dataset.domain);
    if(section){
      if(button.dataset.domain==="sec-cat"){
        $("cat-wrap").style.display="";
        $("cat-toggle").textContent="Ascunde";
      }
      if(button.dataset.domain==="sec-list"){
        $("list-wrap").style.display="";
        $("list-toggle").textContent="Ascunde lista";
      }
      if(section.dataset.col){
        const wrap=Array.from(section.children).find(child=>child.classList?.contains("domain-wrap"));
        if(wrap)wrap.style.display="";
        const toggle=section.querySelector(":scope > .row > button.sec");
        if(toggle)toggle.textContent="Ascunde"+section.dataset.col.slice(5);
      }
      section.scrollIntoView({behavior:"smooth",block:"start"});
      $("domain-display").textContent=button.textContent;
    }
    close();
  };
  document.addEventListener("click",e=>{if(!control.contains(e.target))close()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!picker.hidden){close();trigger.focus()}});
}

function monthTx(){const m=$("month").value;return S.tx.filter(x=>x.d.slice(0,7)===m)}
const TRANSACTION_PAGE_SIZE = 1000;

function render(){
  const mt=monthTx();
  // sumar pe monedă
  const cur={};
  mt.filter(x=>!isOpen(x)&&!isSavingsTransfer(x)).forEach(x=>{const o=cur[x.c]||(cur[x.c]={v:0,c:0});if(x.t==="v")o.v+=x.a;else o.c+=x.a});
  $("sum").innerHTML=sumHTML(cur);

  // solduri
  const bal={};
  S.tx.forEach(x=>{const k=x.acc+"|"+x.c;bal[k]=(bal[k]||0)+(x.t==="v"?x.a:-x.a)});
  renderBal();

  // categorii
  const cs={};
  const budgetsEditable=currentUserRole==="admin"&&!memberAccess.isMemberMode();
  mt.filter(x=>x.t==="c"&&!isSavingsTransfer(x)).forEach(x=>{const o=cs[x.cat]||(cs[x.cat]={});o[x.c]=(o[x.c]||0)+x.a});
  const monthlyIncomeRON=mt.filter(x=>x.t==="v"&&x.c==="RON"&&!isOpen(x)).reduce((sum,x)=>sum+x.a,0);
  const monthlyBudgets=CATS.reduce((sum,c)=>sum+Math.max(0,parseFloat(S.bud[c])||0),0);
  const remainingAfterBudgets=Math.round((monthlyIncomeRON-monthlyBudgets)*100)/100;
  const remainingCell=`<b class="${remainingAfterBudgets>=0?"pos":"neg"}">${fmt(remainingAfterBudgets,"RON")}</b><div class="mut" style="font-size:12px">Venituri RON ${fmt(monthlyIncomeRON,"RON")} − bugete ${fmt(monthlyBudgets,"RON")}</div>`;
  $("cats").innerHTML=`<table><tr><th>Categorie</th><th>Total</th><th>Buget RON</th><th>Progres</th><th>Față de luna precedentă</th></tr>${CATS.map(c=>{
    const o=cs[c]||{},ron=o.RON||0,b=parseFloat(S.bud[c])||0,p=b>0?ron/b:0;
    const tot=Object.keys(o).sort().map(k=>fmt(o[k],k)).join(" + ")||"–";
    const col=p>1?"var(--er)":p>=.8?"var(--wa)":"var(--ok)";
    return `<tr><td>${esc(c)}</td><td>${tot}</td><td><input class="bud" type="number" min="0" step="0.01" inputmode="decimal" value="${b||""}" data-c="${esc(c)}" placeholder="–"${budgetsEditable?"":" readonly aria-readonly=\"true\""}></td><td>${b>0?`<div class="bar" title="${Math.round(p*100)}%"><i style="width:${Math.min(100,p*100)}%;background:${col}"></i></div>`:""}</td><td class="n">${cmpCat(c)}</td></tr>`}).join("")}<tfoot><tr class="budget-remaining"><th scope="row" colspan="2">Rămas după bugetele completate</th><td class="n">${remainingCell}</td><td colspan="2"></td></tr></tfoot></table>${budgetsEditable?'<div id="budget-save-status" class="mut" style="margin-top:8px" role="status" aria-live="polite"></div>':'<div class="mut" style="margin-top:8px">Bugetele se pot modifica doar din aplicația administratorului.</div>'}`;
  document.querySelectorAll(".bud:not(.sv)").forEach(i=>{
    const saveBudget=(immediate=false)=>{if(!budgetsEditable)return Promise.resolve(false);S.bud[i.dataset.c]=i.value;return save(immediate)};
    let saveAttempt=0;
    const reportSave=promise=>{
      const attempt=++saveAttempt,status=$("budget-save-status");
      if(status)status.textContent="Se salvează bugetul…";
      Promise.resolve(promise).then(synced=>{
        if(attempt!==saveAttempt)return;
        const currentStatus=$("budget-save-status");
        if(currentStatus)currentStatus.textContent=synced?"Buget sincronizat cu Supabase.":metaReady?"Sincronizarea a eșuat. Verifică mesajul de stare din partea de sus.":"Se așteaptă încărcarea datelor; verifică starea sincronizării.";
      });
    };
    i.oninput=()=>reportSave(saveBudget());
    i.onchange=()=>{
      const saved=saveBudget(true);
      // Keep the edited input mounted until it loses focus. Replacing the
      // table during Safari's number-input change event can discard the value
      // before the debounced Supabase write has finished.
      safeRender();
      if(!budgetsEditable)return;
      reportSave(saved);
    };
  });

  // listă
  renderFilters();
  const L=listTx();
  $("list").innerHTML=L.length?listHTML(L):'<span class="mut">Nicio tranzacție.</span>';

  renderSav();renderReports();renderLedger();renderCat();renderInv();renderAlerts();renderGoals();renderEF();renderRem();renderCatsEst();renderUtilities();renderPurchases();
  applyMemberPermissions();updateMemberAccessUI();
}

const memberAccess = createMemberAccess({ S, $, defMemberAccess, save });
const { renderUtilities } = createUtilities({
  S, $, save, uid, esc, isAdmin: () => currentUserRole === "admin"
});
const { renderPurchases } = createPurchases({ S, $, esc, fmt, uid, today, save, render });
const {
  setMemberMode,
  getSecPerms,
  applyMemberPermissions,
  updateMemberAccessUI,
  initMemberAdminEvents
} = memberAccess;

let SB=null;const FLAG="finante-familie-sb-sync-v1",LOCAL=S.tx.slice();
let rPend=false,metaReady=false;
const authUi=createAuth({$,getClient:()=>SB,key:KEY,onShowApp:()=>{if(currentUserRole==="admin"&&!metaReady)metadataSync.setPreloadBaseline(statePayload())},reload:()=>location.reload()});
const {showAuth,showApp}=authUi;
function setSyncStatus(msg){
  lastSyncMessage=msg;
  const st=$("sync");
  const details=[localStateIssue,transactionSyncIssue,transactionLoadIssue].filter(Boolean);
  if(st)st.textContent=[msg,...details].join(" · ");
  const retry=$("tx-retry");
  if(retry)retry.hidden=currentUserRole!=="member"||!transactionLoadIssue;
}
function persistLocalState(){
  if(currentUserRole!=="admin")return;
  const error=writeLocalState(KEY,S);
  if(error){
    console.error("Local state persistence error:",error);
    localStateIssue="Copie locală indisponibilă";
  }else{
    localStateIssue="";
  }
  if(lastSyncMessage)setSyncStatus(lastSyncMessage);
}
function cloneMeta(value){return JSON.parse(JSON.stringify(value||{}))}
function statePayload(){return {bud:S.bud,rec:S.rec,sav:S.sav,fx:S.fx,fxMeta:S.fxMeta||{},eth:S.eth||{},accs:S.accs,tr:S.tr,cry:S.cry,cryF:S.cryF,stk:S.stk,stkF:S.stkF,px:S.px,cpx:S.cpx,bkAt:S.bkAt||null,hist:S.hist,goals:S.goals,ef:S.ef,rem:S.rem,taxCry:S.taxCry||"",memberAccess:S.memberAccess||defMemberAccess(),utilities:S.utilities,purchases:S.purchases||[]}}
const metadataSync=createMetadataSync({
  getClient:()=>SB,getRole:()=>currentUserRole,isMemberMode:()=>memberAccess.isMemberMode(),
  getReady:()=>metaReady,getSnapshot:statePayload,persistLocalState,
  getVersion:()=>metaVersion,setVersion:value=>{metaVersion=value},
  getSynced:()=>lastSyncedMeta,setSynced:value=>{lastSyncedMeta=cloneMeta(value)},
  applyStatePayload,S,safeRender:()=>safeRender(),setSyncStatus,
  getLastSucceeded:()=>lastMetaSyncSucceeded,setLastSucceeded:value=>{lastMetaSyncSucceeded=value}
});
const {pushMeta}=metadataSync;
function safeRender(){const a=document.activeElement;if(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)){rPend=true;return}render()}
document.addEventListener("focusout",()=>{if(rPend)setTimeout(()=>{const a=document.activeElement;if(!(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))){rPend=false;render()}},60)});
const transactionSync=createTransactionSync({
  S,$,txOutbox,getClient:()=>SB,getRole:()=>currentUserRole,getUserId:()=>currentUserId,
  localTransactions:()=>LOCAL,reconciliationFlag:FLAG,normalizeTransaction,normalizeTransactions,
  pageSize:TRANSACTION_PAGE_SIZE,persistLocalState,safeRender,setSyncStatus,
  getSyncIssue:()=>transactionSyncIssue,setSyncIssue:value=>{transactionSyncIssue=value},
  setLoadIssue:value=>{transactionLoadIssue=value}
});
const {addTx,pushTx,delTx,loadOutbox,loadTransactions,subscribeRealtime}=transactionSync;
const { showMessage: bkMsg, saveFile } = createBackup({ S, $, today, uid, defAccs, save, render, delTx, pushTx, migrate });
const { renderReports } = createReports({ S, $, CATS, INCCATS, isOpen, isSavingsTransfer, fmt, esc, saveFile });
const transactions=createTransactions({S,$,CATS,INCCATS,accountNames:()=>accNames(),esc,fmt,num,uid,today,save,render,armed,setCats,addTx,pushTx,delTx});
const {resetEdit,startEdit,startDup,renderFilters,listTx}=transactions;
function applyStatePayload(m){
  if(!m||typeof m!=="object")return;
  const accounts=normalizeAccounts(m.accs??defAccs());
  const transfers=normalizeTransfers(m.tr??[],accounts);
  const savings=normalizeSavings(m.sav??[]);
  const crypto=normalizeCryptoInvestments(m.cry??[]);
  const cryptoCash=normalizeCryptoCash(m.cryF??[{id:"cf1",plat:"Revolut X",amt:0}]);
  const stocks=normalizeStockInvestments(m.stk??[]);
  const stockCash=normalizeStockCash(m.stkF??[
    {id:"sf1",plat:"",cur:"RON",amt:0},{id:"sf2",plat:"",cur:"EUR",amt:0},{id:"sf3",plat:"",cur:"USD",amt:0}
  ]);
  const stockPrices=normalizeMarketPrices(m.px??[],"acțiuni");
  const cryptoPrices=normalizeMarketPrices(m.cpx??[],"crypto");
  const ethereumPrice=normalizeEthereumPrice(m.eth||{});
  S.fx=m.fx||S.fx;S.fxMeta=m.fxMeta||S.fxMeta;S.eth=ethereumPrice;
  S.accs=accounts;
  S.tr=transfers;
  S.cry=crypto;
  S.cryF=cryptoCash;
  S.stk=stocks;
  S.stkF=stockCash;
  S.px=stockPrices;
  S.cpx=cryptoPrices;
  S.bkAt=m.bkAt||null;
  S.hist=Array.isArray(m.hist)?m.hist:[];
  S.goals=Array.isArray(m.goals)?m.goals:[];
  S.ef=m.ef||{months:6,src:null};
  S.rem=Array.isArray(m.rem)?m.rem:[];
  S.taxCry=m.taxCry||"";
  S.bud=m.bud||{};
  S.rec=m.rec||{amt:0,cur:"RON",acc:"Cash",day:1};
  S.sav=savings;
  S.memberAccess=m.memberAccess||defMemberAccess();
  S.purchases=normalizePurchases(m.purchases||[]);
  if(currentUserRole==="admin"&&m.utilities!==undefined)S.utilities=normalizeUtilities(m.utilities);
  if($("fx-eur"))$("fx-eur").value=S.fx.EUR||"";
  if($("fx-usd"))$("fx-usd").value=S.fx.USD||"";
  migrate();
  if(currentUserRole==="admin")persistLocalState();
}

if("serviceWorker" in navigator){
  let hadController=!!navigator.serviceWorker.controller;
  let pendingUpdateReload=false,updateReloadTimer=null;
  function reloadAfterPendingSaves(){
    if(!pendingUpdateReload)return;
    if(metadataSync.hasPending()){
      updateReloadTimer=setTimeout(reloadAfterPendingSaves,250);
      return;
    }
    pendingUpdateReload=false;
    updateReloadTimer=null;
    if(lastMetaSyncSucceeded)location.reload();
    else $("app-update").hidden=false;
  }
  navigator.serviceWorker.addEventListener("controllerchange",()=>{
    if(hadController&&navigator.serviceWorker.controller&&!pendingUpdateReload){
      pendingUpdateReload=true;
      reloadAfterPendingSaves();
    }
    hadController=!!navigator.serviceWorker.controller;
  });
  $("app-update-reload").addEventListener("click",()=>location.reload());
}

(async()=>{
  if(!window.supabase||!window.supabase.createClient){
    showAuth("Nu s-a încărcat serviciul de autentificare. Reîncarcă pagina.");
    setSyncStatus("Date salvate local");
    return;
  }
  try{
    SB=createSupabaseClient();
    const {data:sessionData,error:sessionError}=await SB.auth.getSession();
    if(sessionError)throw sessionError;
    if(!sessionData.session){showAuth();return}
    SB.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||!session)showAuth();
    });
    setSyncStatus("Se conectează la Supabase…");

    // 0. Resolve server-enforced family role (fast path from JWT app_metadata, fallback to DB)
    const jwtRole=sessionData.session.user&&sessionData.session.user.app_metadata&&sessionData.session.user.app_metadata.family_role;
    let resolvedRole=["admin","member"].includes(jwtRole)?jwtRole:null;
    if(!resolvedRole){
      const {data:roleRow,error:roleErr}=await SB.from("family_members").select("role").eq("user_id",sessionData.session.user.id).maybeSingle();
      if(roleErr){
        console.error("Family role lookup error",roleErr);
        showAuth("Nu s-a putut verifica rolul contului. Accesul este blocat; reîncarcă pagina și încearcă din nou.");
        return;
      }
      resolvedRole=roleRow&&["admin","member"].includes(roleRow.role)?roleRow.role:null;
    }
    if(!resolvedRole){
      showAuth("Contul nu are un rol de familie autorizat. Contactează administratorul familiei.");
      return;
    }
    currentUserRole=resolvedRole;
    currentUserId=sessionData.session.user.id;
    const explicitMemberLink=location.pathname.replace(/\/$/,"")==="/membru"||new URLSearchParams(location.search).has("acces")||new URLSearchParams(location.search).has("membru");
    if(currentUserRole==="admin"&&!explicitMemberLink&&memberAccess.isMemberMode())setMemberMode(false);
    if(currentUserRole==="member"){
      setMemberMode(true);
      try{
        localStorage.removeItem(KEY);
        localStateIssue="";
      }catch(error){
        console.error("Could not clear local admin state for member:",error);
        localStateIssue="Copia locală de administrator nu a putut fi ștearsă";
      }
      Object.assign(S,{
        tx:[],bud:{},fx:{EUR:0,USD:0},fxMeta:null,eth:{},accs:defAccs(),tr:[],cry:[],
        cryF:[{id:"cf1",plat:"Revolut X",amt:0}],stk:[],
        stkF:[{id:"sf1",plat:"",cur:"RON",amt:0},{id:"sf2",plat:"",cur:"EUR",amt:0},{id:"sf3",plat:"",cur:"USD",amt:0}],
        bkAt:null,hist:[],goals:[],ef:{months:6,src:null},rem:[],taxCry:"",cpx:[],px:[],
        rec:{amt:0,cur:"RON",acc:"Cash",day:1},sav:[],memberAccess:defMemberAccess(),
        utilities:createDefaultUtilities(),purchases:[]
      });
      initMemberAdminEvents();
      applyMemberPermissions();
    }
    // Show app shell immediately (admin sees cached local data; member sees clean empty shell while loading)
    showApp(sessionData.session);
    safeRender();
    setSyncStatus("Se sincronizează…");

    await loadOutbox();

    const loadState=async()=>{
      if(currentUserRole==="member"){
        const {data:rpcState,error:rpcErr}=await SB.rpc("get_member_state");
        if(rpcErr)throw rpcErr;
        if(Array.isArray(rpcState?.goals)&&rpcState.goals.some(goal=>(goal.src||[]).some(source=>typeof source==="string"&&source.startsWith("s:")))){
          const {data:goalSavings,error:goalSavingsErr}=await SB.rpc("get_member_goal_savings");
          if(goalSavingsErr)console.error("Member goal savings load error:",goalSavingsErr);
          else rpcState.sav=goalSavings||[];
        }
        applyStatePayload(rpcState||{});
        metaReady=true;
        applyMemberPermissions();updateMemberAccessUI();
        safeRender();
        return;
      }
      const {data:stateRow,error:stErr}=await SB.from("app_state").select("data,version").eq("id","state").maybeSingle();
      if(stErr)throw stErr;
      if(stateRow&&stateRow.data){
        applyStatePayload(stateRow.data);
        lastSyncedMeta=cloneMeta(stateRow.data);
        metaVersion=Number(stateRow.version)||0;
        metaReady=true;
        const preloadChanges=metadataSync.getPreloadChanges();
        const pendingKeys=Object.keys(preloadChanges);
        pendingKeys.forEach(key=>{S[key]=preloadChanges[key]});
        metadataSync.clearPreloadChanges();
        if(pendingKeys.length){
          persistLocalState();
          await pushMeta(true);
        }
        applyMemberPermissions();updateMemberAccessUI();
        safeRender();
        if(!fxTried){fxTried=true;fxUpdate(false)}
      }else{
        metaReady=true;
        pushMeta();
      }
    };

    // 1. Initial transactions & state load in parallel
    await Promise.all([loadTransactions(),loadState()]);
    setSyncStatus("Sincronizat cu Supabase ☁️");

    // 2. Realtime subscriptions
    subscribeRealtime();

    if(currentUserRole==="member"){
      SB.channel("rt-state-version")
        .on("postgres_changes",{event:"*",schema:"public",table:"app_state_version",filter:"id=eq.state"},async()=>{
          try{
            await loadState();
            await loadTransactions();
          }catch(e){console.error("Member realtime refresh error",e)}
        })
        .subscribe();
    }else{
      SB.channel("rt-state")
        .on("postgres_changes",{event:"*",schema:"public",table:"app_state",filter:"id=eq.state"},payload=>{
          if(metadataSync.isDirty())return;
          if(payload.new&&payload.new.data){
            applyStatePayload(payload.new.data);
            lastSyncedMeta=cloneMeta(payload.new.data);
            metaVersion=Number(payload.new.version)||metaVersion;
            applyMemberPermissions();updateMemberAccessUI();
            safeRender();
          }
        })
        .subscribe();
    }
  }catch(err){
    console.error("Supabase sync error:",err);
    showAuth("Nu s-au putut încărca în siguranță datele contului. Accesul este blocat; verifică conexiunea și reîncarcă pagina.");
  }
})();

$("fx-eur").value=S.fx.EUR||"";$("fx-usd").value=S.fx.USD||"";
["fx-eur","fx-usd"].forEach(id=>$(id).onchange=()=>{S.fx={EUR:parseFloat($("fx-eur").value)||0,USD:parseFloat($("fx-usd").value)||0};S.fxMeta={manual:true,checked:Date.now(),rateTs:0};recalcCrypto();save();renderSav()});
function renderTot(){
  const bal={},sv={};
  S.tx.forEach(x=>{bal[x.c]=(bal[x.c]||0)+(x.t==="v"?x.a:-x.a)});S.accs.forEach(r=>{bal[r.cur]=(bal[r.cur]||0)+num(r.open)});S.tr.forEach(t=>{const f=accOf(t.from),to=accOf(t.to);if(f)bal[f.cur]=(bal[f.cur]||0)-num(t.a);if(to)bal[to.cur]=(bal[to.cur]||0)+num(t.b)});
  S.sav.forEach(s=>{sv[s.cur]=(sv[s.cur]||0)+savingsUi.balanceAt(s)});
  const cr={USD:0},sk={},fl={};
  S.cry.forEach(c=>{if(!sold(c))cr.USD+=num(c.qty)*cpOf(c.coin)});S.cryF.forEach(f=>{fl.USD=(fl.USD||0)+num(f.amt)});
  S.stk.forEach(s=>{if(!sold(s))sk[s.cur]=(sk[s.cur]||0)+num(s.qty)*pxOf(s.sym)});S.stkF.forEach(f=>{fl[f.cur]=(fl[f.cur]||0)+num(f.amt)});
  const miss=new Set(),rate=c=>c==="RON"?1:(parseFloat(S.fx[c])||0);
  const conv=o=>{let t=0;Object.keys(o).forEach(c=>{const r=rate(c);if(!r&&o[c])miss.add(c);t+=o[c]*r});return t};
  const a=conv(bal),b=conv(sv),cc=conv(cr),ss=conv(sk),ff=conv(fl),T=a+b+cc+ss+ff;
  recordHist(T,miss,conv(bal));
  const nat=o=>Object.keys(o).sort().map(c=>fmt(Math.round(o[c]*100)/100,c)).join(" + ")||"0";
  $("tot").innerHTML=`<div class="sum"><div><span>Conturi și cash</span><b>${fmt(a,"RON")}</b><span>${nat(bal)}</span></div><div><span>Economii</span><b>${fmt(b,"RON")}</b><span>${nat(sv)}</span></div><div><span>Investiții crypto</span><b>${fmt(cc,"RON")}</b><span>${nat(cr)}</span></div><div><span>Investiții acțiuni</span><b>${fmt(ss,"RON")}</b><span>${nat(sk)}</span></div><div><span>Lichidități în platforme</span><b>${fmt(ff,"RON")}</b><span>${nat(fl)}</span></div><div><span>Total general</span><b class="${T>=0?"pos":"neg"}">${fmt(T,"RON")}</b></div></div>`+(miss.size?`<p class="neg" style="margin:8px 0 0">Introdu cursul pentru ${[...miss].sort().join(" și ")}, altfel sumele în această monedă nu intră în total.</p>`:"");
}

$("reset").onclick=()=>{$("reset-box").style.display="";$("reset-txt").value="";$("reset-msg").textContent=""};
$("reset-no").onclick=()=>{$("reset-box").style.display="none"};
$("reset-go").onclick=async()=>{
  const v=$("reset-txt").value.trim().toUpperCase().replace(/[ȘŞ]/g,"S");
  if(v!=="STERGE"){$("reset-msg").textContent="Scrie ȘTERGE ca să confirmi.";return}
  if(currentUserRole!=="admin"){
    $("reset-msg").textContent="Resetarea totală este permisă doar administratorului.";
    $("reset-msg").className="neg";
    return;
  }
  const button=$("reset-go");
  button.disabled=true;
  $("reset-msg").textContent="Se resetează datele pe toate dispozitivele…";
  $("reset-msg").className="mut";

  const resetState={
    bud:{},rec:{amt:0,cur:"RON",acc:"Cash",day:1},sav:[],fx:{EUR:0,USD:0},fxMeta:null,eth:{},
    accs:defAccs(),tr:[],cry:[],cryF:[{id:"cf1",plat:"Revolut X",amt:0}],stk:[],
    stkF:[{id:"sf1",plat:"",cur:"RON",amt:0},{id:"sf2",plat:"",cur:"EUR",amt:0},{id:"sf3",plat:"",cur:"USD",amt:0}],
    px:[],cpx:[],bkAt:null,hist:[],goals:[],ef:{months:6,src:null},rem:[],taxCry:"",
    memberAccess:defMemberAccess(),utilities:createDefaultUtilities(),purchases:[]
  };
  try{
    if(!SB)throw new Error("supabase_unavailable");
    metadataSync.cancelPending();
    const outboxClear=await txOutbox.clear();
    if(!outboxClear.ok)throw outboxClear.error;
    try{localStorage.removeItem(FLAG)}catch(error){console.warn("Could not clear transaction reconciliation marker:",error)}
    let nextVersion=1;
    const {data:rpcVersion,error:rpcError}=await SB.rpc("reset_app_state",{reset_state:resetState});
    nextVersion=Number(rpcVersion)||1;
    if(rpcError){
      console.warn("Reset RPC unavailable, using patch RPC fallback:",rpcError);
      let expectedVersion=metaVersion;
      const {data:latestState,error:latestError}=await SB.from("app_state").select("version").eq("id","state").maybeSingle();
      if(latestError)throw latestError;
      if(latestState?.version!==undefined&&latestState?.version!==null)expectedVersion=Number(latestState.version)||0;
      const {data:patchedVersion,error:patchError}=await SB.rpc("patch_app_state",{changes:resetState,expected_version:expectedVersion});
      if(patchError)throw patchError;
      nextVersion=Number(patchedVersion)||expectedVersion+1;
      const {error:deleteError}=await SB.from("transactions").delete().neq("id","");
      if(deleteError)throw deleteError;
    }
    S.tx=[];S.bud=resetState.bud;S.rec=resetState.rec;S.fx=resetState.fx;S.fxMeta=resetState.fxMeta;
    S.eth=resetState.eth;S.cry=resetState.cry;S.stk=resetState.stk;S.px=resetState.px;S.cpx=resetState.cpx;
    S.hist=resetState.hist;S.goals=resetState.goals;S.ef=resetState.ef;S.rem=resetState.rem;
    S.taxCry=resetState.taxCry;S.accs=resetState.accs;S.tr=resetState.tr;S.cryF=resetState.cryF;
    S.stkF=resetState.stkF;S.sav=resetState.sav;S.memberAccess=resetState.memberAccess;
    S.utilities=resetState.utilities;S.purchases=[];
    metaVersion=Number(nextVersion)||metaVersion+1;
    lastSyncedMeta=cloneMeta(resetState);
    persistLocalState();
    $("fx-eur").value="";$("fx-usd").value="";
    resetEdit();
    $("reset-box").style.display="none";
    $("reset-msg").textContent="Datele au fost resetate pe toate dispozitivele.";
    $("reset-msg").className="mut";
    setSyncStatus("Sincronizat cu Supabase ☁️");
    render();
  }catch(error){
    console.error("Reset app state error",error);
    const detail=error?.message ? " ("+error.message+")" : "";
    $("reset-msg").textContent="Resetarea nu a fost efectuată. Datele nu au fost șterse local."+detail;
    $("reset-msg").className="neg";
  }finally{
    button.disabled=false;
  }
};

$("list-toggle").onclick=()=>{const l=$("list-wrap"),h=l.style.display==="none";l.style.display=h?"":"none";$("list-toggle").textContent=h?"Ascunde lista":"Arată lista"};

function renderCat(){
  const sel=$("cat-sel"),ysel=$("cat-year");
  const used=[...new Set(S.tx.map(x=>x.t+"|"+x.cat))];
  const mk=(t,arr)=>arr.concat(used.filter(k=>k.startsWith(t+"|")).map(k=>k.slice(2)).filter(c=>!arr.includes(c)));
  const opt=(t,c)=>`<option value="${t}|${esc(c)}">${esc(c)}</option>`;
  const cur=sel.value;
  sel.innerHTML=`<optgroup label="Cheltuieli">${mk("c",CATS).map(c=>opt("c",c)).join("")}</optgroup><optgroup label="Venituri">${mk("v",INCCATS).map(c=>opt("v",c)).join("")}</optgroup>`;
  if(cur&&[...sel.options].some(o=>o.value===cur))sel.value=cur;
  const cy=String(new Date().getFullYear());
  const ys=[...new Set(S.tx.map(x=>x.d.slice(0,4)).concat(cy))].sort().reverse();
  const yc=ysel.value||cy;
  ysel.innerHTML=ys.map(y=>`<option>${y}</option>`).join("");
  ysel.value=ys.includes(yc)?yc:cy;
  const y=ysel.value;
  const parts=sel.value.split("|"),t=parts[0],cat=parts.slice(1).join("|");
  const txs=S.tx.filter(x=>x.t===t&&x.cat===cat&&x.d.slice(0,4)===y&&(cat==="Sold inițial"||!isOpen(x)));
  const add=(o,c,a)=>{o[c]=(o[c]||0)+a};
  const M={},all={},cnt={};
  txs.forEach(x=>{const k=x.d.slice(5,7);M[k]=M[k]||{};add(M[k],x.c,x.a);add(all,x.c,x.a);cnt[k]=(cnt[k]||0)+1});
  const cell=o=>o&&Object.keys(o).length?Object.keys(o).sort().map(k=>fmt(Math.round(o[k]*100)/100,k)).join(" + "):"–";
  const MN=["Ianuarie","Februarie","Martie","Aprilie","Mai","Iunie","Iulie","August","Septembrie","Octombrie","Noiembrie","Decembrie"];
  const now=new Date(),isCur=String(now.getFullYear())===y;
  let el=12;
  if(+y>now.getFullYear())el=0;
  else if(isCur)el=now.getMonth();
  const done={};
  for(let i=1;i<=el;i++){const o=M[String(i).padStart(2,"0")];if(o)Object.keys(o).forEach(c=>add(done,c,o[c]))}
  const avg={};if(el>0)Object.keys(done).forEach(c=>{avg[c]=done[c]/el});
  const elTxt=el===1?"1 lună întreagă":el+" luni întregi";
  const rows=MN.map((n,i)=>{const k=String(i+1).padStart(2,"0");return `<tr${isCur&&i===now.getMonth()?' style="font-weight:700"':""}><td>${n}</td><td class="n">${cnt[k]||0}</td><td class="n">${cell(M[k])}</td></tr>`}).join("");
  const nTot=Object.keys(cnt).reduce((s,k)=>s+cnt[k],0);
  $("cat-out").innerHTML=`<div style="font-size:17px;font-weight:700;margin-bottom:8px">${esc(cat)} <span class="mut" style="font-weight:400">(${t==="c"?"cheltuieli":"venituri"}, ${y})</span></div>
  <div class="scroll"><table><tr><th>Lună</th><th class="n">Tranzacții</th><th class="n">Total</th></tr>${rows}<tr><td><i>Medie lunară (${elTxt})</i></td><td class="n"></td><td class="n"><i>${cell(avg)}</i></td></tr><tr><td><b>Total ${y}</b></td><td class="n"><b>${nTot}</b></td><td class="n"><b>${cell(all)}</b></td></tr></table></div>`;
  renderCatTx();
}
function renderCatTx(){
  const box=$("cat-tx");if(box.style.display==="none")return;
  const parts=$("cat-sel").value.split("|"),t=parts[0],cat=parts.slice(1).join("|");
  const m=$("cat-month").value;
  const L=S.tx.filter(x=>x.t===t&&x.cat===cat&&x.d.slice(0,7)===m).sort((a,b)=>b.d.localeCompare(a.d));
  box.innerHTML=L.length?`<div class="scroll"><table><tr><th>Data</th><th>Cont</th><th>Notă</th><th class="n">Sumă</th></tr>${L.map(x=>`<tr><td>${x.d}</td><td>${esc(x.acc)}</td><td>${esc(x.n||"")}</td><td class="n">${fmt(x.a,x.c)}</td></tr>`).join("")}</table></div>`:'<span class="mut">Nicio tranzacție în luna aleasă.</span>';
}
$("cat-month").value=today().slice(0,7);
$("cat-sel").onchange=renderCat;$("cat-year").onchange=renderCat;
bindMonthPicker("cat-month","cat-month",renderCatTx);
$("cat-txbtn").onclick=()=>{const b=$("cat-tx"),h=b.style.display==="none";b.style.display=h?"":"none";$("cat-txbtn").textContent=h?"Ascunde tranzacțiile":"Arată tranzacțiile";renderCatTx()};

$("cat-toggle").onclick=()=>{const w=$("cat-wrap"),h=w.style.display==="none";w.style.display=h?"":"none";$("cat-toggle").textContent=h?"Ascunde":"Arată"};

const showCur={EUR:false,USD:false};
function sumHTML(cur){
  const blk=k=>{const o=cur[k]||{v:0,c:0},net=o.v-o.c;return `<div class="sum"><div><span>Venituri ${k}</span><b class="pos">${fmt(o.v,k)}</b></div><div><span>Cheltuieli ${k}</span><b>${fmt(o.c,k)}</b></div><div><span>Net ${k}</span><b class="${net>=0?"pos":"neg"}">${fmt(net,k)}</b></div></div>`};
  const btn=k=>`<div style="padding:8px 0;border-bottom:1px solid var(--bd)"><button class="sec cur-t" data-k="${k}">${showCur[k]?"Ascunde":"Afișează"} ${k}</button></div>`+(showCur[k]?blk(k):"");
  return blk("RON")+btn("EUR")+btn("USD");
}
$("sum").onclick=e=>{const b=e.target.closest("button.cur-t");if(!b)return;showCur[b.dataset.k]=!showCur[b.dataset.k];render()};

let fxTried=false;
function num(v){return parseFloat(v)||0}
function ethPx(){return S.eth&&S.eth.usd>0?S.eth.usd:0}
function pxOf(sym){const o=(S.px||[]).find(p=>p.sym===sym);return o&&o.p>0?o.p:0}
function sold(o){return num(o.sell)>0}
function migrate(){
  S.accs.forEach(r=>{if(!r.type){r.type=/^cash/i.test(r.acc)?"cash":"bank";if(!r.cur)r.cur="RON"}});
  const i=S.sav.findIndex(s=>s.id==="rx");if(i<0)return;
  const r=S.sav[i];
  if(num(r.qty)>0&&!S.cry.some(c=>c.id==="rx"))S.cry.push({id:"rx",plat:"Revolut X",qty:num(r.qty),coin:"ETH",buy:0,sell:0});
  S.sav.splice(i,1);pushMeta();
}
migrate();
const investments=createInvestments({
  S,$,esc,fmt,num,uid,sold,cpOf,pxOf,save,renderCharts,renderTot:()=>renderTot(),renderSav,
  getSupabase:()=>SB
});
const {fxUpdate,showFxSt,recalcCrypto,renderInv}=investments;
const _renderTot=renderTot;
renderTot=function(){_renderTot();showFxSt()};

document.querySelectorAll("section[data-col]").forEach(sec=>{
  const h=sec.querySelector("h2"),label=sec.dataset.col;
  const wrap=document.createElement("div");wrap.className="domain-wrap";wrap.style.display="none";wrap.style.marginTop="10px";
  let seen=false;
  Array.from(sec.childNodes).forEach(n=>{if(n===h){seen=true;return}if(seen)wrap.appendChild(n)});
  const head=document.createElement("div");head.className="row";head.style.justifyContent="space-between";
  h.style.margin="0";sec.insertBefore(head,h);head.appendChild(h);
  const b=document.createElement("button");b.className="sec";b.textContent=label;head.appendChild(b);
  sec.appendChild(wrap);
  b.onclick=()=>{const hid=wrap.style.display==="none";wrap.style.display=hid?"":"none";b.textContent=hid?"Ascunde"+label.slice(5):label};
});

function armed(b){if(b.dataset.arm)return true;b.dataset.arm="1";b.textContent="Sigur?";b.style.fontSize="13px";setTimeout(()=>{if(b.isConnected){delete b.dataset.arm;b.textContent="×";b.style.fontSize=""}},3000);return false}
savingsUi=createSavings({S,$,esc,fmt,num,uid,today,save,addTx,armed,matTxt,recalcCrypto:()=>recalcCrypto(),fxUpdate:force=>fxUpdate(force),renderTotals:()=>renderTot(),TAX});
intGross=savingsUi.intGross;

function defAccs(){return []}
const accountUi=createAccounts({S,$,esc,fmt,num,uid,today,save,render,armed,startEdit,delTx});
const {
  accountBalance:accBal,accountById:accOf,accountNames:accNames,init:initAccounts,
  orphan,renderBalances:renderBal,renderLedger,rowMatch,sources:srcList,sortedAccounts:accSorted
}=accountUi;
initAccounts();

function cpOf(sym){const y=String(sym||"").toUpperCase(),o=(S.cpx||[]).find(p=>p.sym===y);if(o&&o.p>0)return o.p;return y==="ETH"?ethPx():0}
function fxr(c){return c==="RON"?1:(parseFloat(S.fx[c])||0)}
const PAL=["#1d6f5c","#3b82c4","#d9822b","#8b5cf6","#d1495b","#e0b43a","#2a9d8f","#7c5cbf"];
function donut(items,cur,title,empty){
  const tot=items.reduce((a,i)=>a+i.v,0);
  if(!(tot>0))return `<div class="mut">${empty}</div>`;
  const R=40,C=2*Math.PI*R;let off=0;
  const arcs=items.map(i=>{const len=i.v/tot*C;const a=`<circle cx="60" cy="60" r="${R}" fill="none" stroke="${i.c}" stroke-width="22" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"/>`;off+=len;return a}).join("");
  const pct=v=>(v/tot*100).toLocaleString("ro-RO",{maximumFractionDigits:1})+"%";
  const leg=items.map(i=>`<div style="display:flex;gap:8px;align-items:center;padding:3px 0"><span style="width:12px;height:12px;border-radius:3px;background:${i.c};flex:none"></span><span style="flex:1">${esc(i.l)}</span><b>${pct(i.v)}</b><span class="mut">${fmt(i.v,cur)}</span></div>`).join("");
  return `<div style="font-weight:700;margin-bottom:6px">${title}</div><div style="display:flex;flex-wrap:wrap;gap:16px;align-items:center"><svg viewBox="0 0 120 120" width="150" height="150" role="img" aria-label="${esc(title)}">${arcs}</svg><div style="flex:1;min-width:210px">${leg}<div class="mut" style="margin-top:6px">Total: ${fmt(tot,cur)}</div></div></div>`;
}
function renderCharts(){
  const g={};
  S.cry.forEach(c=>{const y=(c.coin||"?").toUpperCase();if(!sold(c)&&num(c.buy)>0)g[y]=(g[y]||0)+num(c.buy)});
  const it=Object.keys(g).sort((a,b)=>g[b]-g[a]).map((k,i)=>({l:k,v:g[k],c:PAL[i%PAL.length]}));
  const lq=S.cryF.reduce((a,f)=>a+num(f.amt),0);if(lq>0)it.push({l:"Lichidități",v:lq,c:"#9aa1a9"});
  $("cry-chart").innerHTML=donut(it,"USD","Structura investițiilor crypto (cost de achiziție + lichidități)","Adaugă o investiție cu cost de achiziție sau lichidități ca să apară diagrama.")+retBlock(S.cry.map(c=>({buy:num(c.buy),sell:num(c.sell),div:num(c.div),val:num(c.qty)*cpOf(c.coin),k:1})),"USD");
  if(document.activeElement!==$("cr-tax"))$("cr-tax").value=S.taxCry||"";
  {const pc=parseFloat(S.taxCry)||0;
   if(pc>0){let rl=0,pt=0;S.cry.forEach(c=>{if(sold(c))rl+=num(c.sell)-num(c.buy)+num(c.div);else{const v=num(c.qty)*cpOf(c.coin);if(v>0&&num(c.buy)>0)pt+=v-num(c.buy)+num(c.div)}});
     $("cry-tax").innerHTML=`<div class="sum"><div><span>Profit realizat (poziții vândute)</span><b class="${rl>=0?"pos":"neg"}">${fmt(rl,"USD")}</b></div><div><span>Impozit estimat la profitul realizat (${pc.toLocaleString("ro-RO")}%)</span><b>${fmt(Math.max(0,rl)*pc/100,"USD")}</b></div><div><span>Impozit estimat dacă ai vinde la prețul de azi</span><b>${fmt(Math.max(0,pt)*pc/100,"USD")}</b></div></div><div class="mut">Sume informative și orientative, calculate la profit; nu se adaugă nicăieri în aplicație.</div>`}
   else $("cry-tax").innerHTML=""}
  const h={};let skip=false;
  S.stk.forEach(s=>{if(sold(s)||!(num(s.buy)>0))return;const r=fxr(s.cur);if(!r){skip=true;return}const y=(s.sym||"?").toUpperCase();h[y]=(h[y]||0)+num(s.buy)*r});
  const it2=Object.keys(h).sort((a,b)=>h[b]-h[a]).map((k,i)=>({l:k,v:h[k],c:PAL[i%PAL.length]}));
  let lq2=0;S.stkF.forEach(f=>{const r=fxr(f.cur);if(!r&&num(f.amt)>0)skip=true;lq2+=num(f.amt)*r});
  if(lq2>0)it2.push({l:"Lichidități",v:lq2,c:"#9aa1a9"});
  $("stk-chart").innerHTML=donut(it2,"RON","Structura investițiilor în acțiuni (cost de achiziție + lichidități), în RON","Adaugă o acțiune cu cost de achiziție sau lichidități ca să apară diagrama.")+retBlock(S.stk.map(s=>({buy:num(s.buy),sell:num(s.sell),div:num(s.div),val:num(s.qty)*pxOf(s.sym),k:fxr(s.cur)})),"RON")+(skip?'<div class="mut" style="margin-top:6px">Sumele în EUR sau USD nu sunt incluse până nu introduci cursul în „Patrimoniu total”.</div>':"");
}

// ---------- funcții practice ----------
const DAY=86400000;
function daysTo(ds){return Math.round((Date.parse(ds+"T00:00:00")-Date.parse(today()+"T00:00:00"))/DAY)}
function matInfo(ds){
  if(!ds)return null;const d=daysTo(ds);
  const t=d>1?"scadent în "+d+" zile":d===1?"scadent mâine":d===0?"scadent azi":d===-1?"scadent ieri":"scadent de "+(-d)+" zile";
  return {d:d,t:t,col:d<=7?"var(--er)":d<=30?"var(--wa)":"var(--mut)"};
}
function matTxt(ds){const m=matInfo(ds);return m?`<div style="font-size:12px;color:${m.col}">${m.t}</div>`:""}
function ro(ds){return ds.slice(8,10)+"."+ds.slice(5,7)+"."+ds.slice(0,4)}
const readDismissedAlertKeys=(storage,name)=>{try{const value=JSON.parse(storage.getItem(name)||"[]");return Array.isArray(value)?value:[]}catch{return []}};
const dismissedAlertKeys=new Set(readDismissedAlertKeys(sessionStorage,"finante-dismissed-alerts"));
const permanentlyDismissedAlertKeys=new Set(readDismissedAlertKeys(localStorage,"finante-permanently-dismissed-alerts"));
function dismissibleAlert(markup){
  const hashText=value=>{let hash=2166136261;for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619)}return (hash>>>0).toString(36)};
  const key=hashText(markup),permanentKey=hashText(markup.replace(/\d+(?:[.,]\d+)?/g,"#"));
  if(dismissedAlertKeys.has(key)||permanentlyDismissedAlertKeys.has(permanentKey))return "";
  return markup.replace('<div class="alert','<div data-dismiss-key="'+key+'" data-permanent-key="'+permanentKey+'" class="alert').replace(/<\/div>$/,'<div class="alert-actions"><button class="alert-close" type="button" aria-label="Închide până la următoarea deschidere">×</button><button class="sec alert-close-forever" type="button" aria-label="Nu mai afișa acest mesaj">Permanent</button></div></div>');
}
$("alerts").addEventListener("click",e=>{
  const close=e.target.closest("button.alert-close,button.alert-close-forever");if(!close)return;
  const alert=close.closest(".alert"),key=alert?.dataset.dismissKey,permanentKey=alert?.dataset.permanentKey;if(!alert||!key)return;
  if(close.classList.contains("alert-close-forever")){
    permanentlyDismissedAlertKeys.add(permanentKey);try{localStorage.setItem("finante-permanently-dismissed-alerts",JSON.stringify([...permanentlyDismissedAlertKeys]))}catch{}
  }else{
    dismissedAlertKeys.add(key);try{sessionStorage.setItem("finante-dismissed-alerts",JSON.stringify([...dismissedAlertKeys]))}catch{}
  }
  alert.remove();
});
function renderAlerts(){
  const out=[],memberPrefs=memberAccess.isMemberMode()?memberAccess.getSecPerms():null;
  if(!memberPrefs||memberPrefs.alertMaturities)S.sav.forEach(s=>{const m=matInfo(s.mat);if(m&&m.d<=30&&num(s.val)>0)out.push(`<div class="alert${m.d<=7?" red":""}"><b>${esc(s.name)}</b>: ${m.t} (${ro(s.mat)}).</div>`)});
  if(!memberPrefs||memberPrefs.alertBudgets){const cm=today().slice(0,7),now=new Date(),day=now.getDate(),dim=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(),rd=[],am=[];
   CATS.forEach(c=>{const b=parseFloat(S.bud[c])||0;if(!(b>0))return;const sp=ronSpent(c,cm);
     if(sp>b)rd.push(`<div class="alert red"><b>${esc(c)}</b>: ai depășit bugetul cu ${fmt(sp-b,"RON")} (cheltuit ${fmt(sp,"RON")} din ${fmt(b,"RON")}).</div>`);
     else if(sp>=0.8*b)am.push(`<div class="alert"><b>${esc(c)}</b>: ai folosit ${Math.round(sp/b*100)}% din buget (${fmt(sp,"RON")} din ${fmt(b,"RON")}).</div>`);
     else if(day>=5&&sp/day*dim>b)am.push(`<div class="alert"><b>${esc(c)}</b>: la ritmul actual ajungi la ~${fmt(sp/day*dim,"RON")} la final de lună, peste bugetul de ${fmt(b,"RON")}.</div>`)});
   rd.concat(am).forEach(x=>out.push(x))}
  if(!memberPrefs||memberPrefs.alertReminders)out.push(...reminders.dueAlerts());
  const has=S.tx.length||S.accs.length||S.sav.some(s=>num(s.val)>0);
  const ago=S.bkAt?Math.floor((Date.now()-S.bkAt)/DAY):null;
  $("bk-last").textContent=S.bkAt?"Ultima copie de rezervă completă: "+ro(new Date(S.bkAt).toISOString().slice(0,10))+" (acum "+ago+(ago===1?" zi":" zile")+").":"Nu ai făcut încă nicio copie de rezervă completă.";
  if((!memberPrefs||memberPrefs.alertBackup)&&has&&(ago===null||ago>=30))out.push(`<div class="alert${ago===null?" red":""}">${ago===null?"Nu ai făcut încă nicio copie de rezervă completă.":"Ultima copie de rezervă a fost acum "+ago+" zile."} Fă una din secțiunea „Date”.</div>`);
  $("alerts").innerHTML=out.map(dismissibleAlert).filter(Boolean).join("");
}
function recordHist(T,miss,accountTotalNow){
  renderProj(T,miss);
  if(miss.size||!(Math.abs(T)>0)){renderHist();return}
  const currentMonth=today().slice(0,7), fixedAssets=T-accountTotalNow;
  const activeMonths=[...new Set([...S.tx.map(x=>x.d),...S.tr.map(x=>x.d)].filter(Boolean).map(d=>d.slice(0,7)))].sort();
  const visibleMonths=(activeMonths.length?activeMonths:[currentMonth]).slice(-12), history=visibleMonths.map(m=>{
    const [year,month]=m.split("-").map(Number),lastDay=new Date(year,month,0).getDate();
    const cutoff=`${m}-${String(lastDay).padStart(2,"0")}`;
    const bal={};
    S.accs.forEach(a=>{bal[a.cur]=(bal[a.cur]||0)+num(a.open)});
    S.tx.forEach(x=>{if(x.d<=cutoff)bal[x.c]=(bal[x.c]||0)+(x.t==="v"?x.a:-x.a)});
    S.tr.forEach(x=>{if(x.d<=cutoff){const from=accOf(x.from),to=accOf(x.to);if(from)bal[from.cur]=(bal[from.cur]||0)-num(x.a);if(to)bal[to.cur]=(bal[to.cur]||0)+num(x.b)}});
    const rates={RON:1,EUR:num(S.fx.EUR),USD:num(S.fx.USD)};
    const accountRON=Object.keys(bal).reduce((sum,c)=>sum+bal[c]*(rates[c]||0),0);
    return {m,t:Math.round((accountRON+fixedAssets)*100)/100};
  });
  if(JSON.stringify(history)!==JSON.stringify(S.hist)){S.hist=history;save()}
  renderHist();
}
function renderHist(){
  const el=$("hist"),h=S.hist.slice().sort((a,b)=>a.m.localeCompare(b.m)).slice(-12);
  if(!h.length){el.innerHTML="";return}
  const lbl=m=>m.slice(5)+"."+m.slice(2,4);
  if(h.length<2){el.innerHTML=`<div style="font-weight:700;margin-bottom:6px">Evoluția patrimoniului</div><div class="mut">Diagrama apare după cel puțin două luni de utilizare. Total înregistrat în ${lbl(h[0].m)}: ${fmt(h[0].t,"RON")}.</div>`;return}
  const W=360,H=150,pl=6,pr=6,pt=10,pb=22,vals=h.map(x=>x.t),mx=Math.max(0,...vals),mn=Math.min(0,...vals),rg=(mx-mn)||1;
  const y=v=>pt+(mx-v)/rg*(H-pt-pb),bw=(W-pl-pr)/h.length,zero=y(0);
  const bars=h.map((x,i)=>{const yy=y(x.t),top=Math.min(yy,zero),ht=Math.max(Math.abs(yy-zero),1.5);return `<rect x="${pl+i*bw+bw*0.15}" y="${top}" width="${bw*0.7}" height="${ht}" rx="3" fill="${x.t>=0?"#1d6f5c":"#b42318"}"/><text x="${pl+i*bw+bw/2}" y="${H-6}" font-size="9" text-anchor="middle" fill="#9aa1a9">${lbl(x.m)}</text>`}).join("");
  const rows=h.slice().reverse().map((x,i,arr)=>{const prev=arr[i+1];let d="–";if(prev){const df=x.t-prev.t,pc=prev.t?df/Math.abs(prev.t)*100:0;d=`<span class="${df>=0?"pos":"neg"}">${df>=0?"+":"−"}${fmt(Math.abs(df),"RON")} (${df>=0?"+":"−"}${Math.abs(pc).toLocaleString("ro-RO",{maximumFractionDigits:1})}%)</span>`}return `<tr><td>${lbl(x.m)}</td><td class="n">${fmt(x.t,"RON")}</td><td class="n">${d}</td></tr>`}).join("");
  el.innerHTML=`<div style="font-weight:700;margin-bottom:6px">Evoluția patrimoniului (ultimele ${h.length} luni, în RON)</div><svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:560px" role="img" aria-label="Evoluția patrimoniului">${bars}<line x1="${pl}" x2="${W-pr}" y1="${zero}" y2="${zero}" stroke="#9aa1a9" stroke-width="0.5"/></svg><div class="scroll"><table><tr><th>Lună</th><th class="n">Total</th><th class="n">Față de luna precedentă</th></tr>${rows}</table></div><div class="mut" style="margin-top:4px">Soldurile conturilor includ tranzacțiile și transferurile până la ultima zi a fiecărei luni. Economiile și investițiile folosesc valorile curente.</div>`;
}
function retBlock(list,cur){
  let oc=0,ov=0,re=0,dv=0,n=0;
  list.forEach(o=>{
    if(o.sell>0){re+=(o.sell-o.buy+o.div)*(o.k||0);return}
    if(o.k>0)dv+=o.div*o.k;
    if(o.buy>0&&o.val>0&&o.k>0){oc+=o.buy*o.k;ov+=o.val*o.k;n++}
  });
  if(!n&&!re&&!dv)return "";
  const un=ov-oc,tt=un+dv,pc=oc?un/oc*100:0,pt=oc?tt/oc*100:0,sg=v=>v>=0?"pos":"neg",pm=v=>(v>=0?"+":"−")+fmt(Math.abs(v),cur),pp=v=>(v>=0?"+":"−")+Math.abs(v).toLocaleString("ro-RO",{maximumFractionDigits:1})+"%";
  return `<div class="sum" style="margin-top:10px"><div><span>Cost poziții deschise</span><b>${fmt(oc,cur)}</b></div><div><span>Valoare la zi</span><b>${fmt(ov,cur)}</b></div><div><span>Profit / pierdere nerealizat(ă)</span><b class="${sg(un)}">${pm(un)} (${pp(pc)})</b></div>${dv?`<div><span>Dividende / venituri încasate</span><b class="pos">${pm(dv)}</b></div><div><span>Randament total (nerealizat + venituri)</span><b class="${sg(tt)}">${pm(tt)} (${pp(pt)})</b></div>`:""}${re?`<div><span>Profit / pierdere realizat(ă), poziții vândute</span><b class="${sg(re)}">${pm(re)}</b></div>`:""}</div>`;
}
try{if(localStorage.getItem("finante-priv")==="1")document.body.classList.add("priv")}catch(e){}
function privLabel(){$("priv-btn").textContent=document.body.classList.contains("priv")?"Arată sumele":"Ascunde sumele"}
privLabel();
$("priv-btn").onclick=()=>{document.body.classList.toggle("priv");try{localStorage.setItem("finante-priv",document.body.classList.contains("priv")?"1":"0")}catch(e){}privLabel()};

// ---------- buget, dobândă, obiective, export ----------
function prevMonth(m){const a=m.split("-").map(Number),d=new Date(a[0],a[1]-2,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")}
function ronSpent(cat,m){return S.tx.filter(x=>x.t==="c"&&!isSavingsTransfer(x)&&x.c==="RON"&&x.cat===cat&&x.d.slice(0,7)===m).reduce((a,x)=>a+x.a,0)}
function cmpCat(c){
  const m=$("month").value,cur=ronSpent(c,m),pv=ronSpent(c,prevMonth(m));
  if(!cur&&!pv)return "–";
  if(!pv)return '<span class="neg">nou</span>';
  const d=cur-pv,pc=d/pv*100,up=d>0;
  if(Math.abs(d)<0.005)return "=";
  return `<span class="${up?"neg":"pos"}">${up?"↑ +":"↓ −"}${fmt(Math.abs(d),"RON")} (${up?"+":"−"}${Math.abs(pc).toLocaleString("ro-RO",{maximumFractionDigits:0})}%)</span>`;
}
function renderCatsEst(){
  const el=$("cats-est"),m=$("month").value;
  if(m!==today().slice(0,7)){el.innerHTML="";return}
  const now=new Date(),day=now.getDate(),dim=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
  const sp=S.tx.filter(x=>x.t==="c"&&!isSavingsTransfer(x)&&x.c==="RON"&&x.d.slice(0,7)===m).reduce((a,x)=>a+x.a,0);
  const bt=CATS.reduce((a,c)=>a+(parseFloat(S.bud[c])||0),0);
  el.innerHTML=`<div class="mut" style="margin-top:8px">Luna curentă (doar cheltuieli în RON): ${fmt(sp,"RON")} până azi (ziua ${day} din ${dim}). La ritmul actual: ~${fmt(sp/day*dim,"RON")} la final de lună${bt>0?", față de bugetul total de "+fmt(bt,"RON"):""}.${day<5?" Estimarea e nesigură la început de lună.":""}</div>`;
}
const planning=createPlanning({S,$,accOf,accBal,srcList,fxr,isOpen,isSavingsTransfer,fmt,esc,num,uid,today,save,render,armed,intGross,balanceAt:savingsUi.balanceAt,TAX});
const {renderGoals,renderEF,renderProj,pastWindow}=planning;

function startRemPay(id,due){
  const r=S.rem.find(z=>z.id===id);if(!r)return;
  resetEdit();$("f-type").value="c";setCats();
  if(![...$("f-cat").options].some(o=>o.value===r.cat))$("f-cat").insertAdjacentHTML("beforeend",`<option>${esc(r.cat)}</option>`);
  $("f-cat").value=r.cat;
  if(r.acc&&[...$("f-acc").options].some(o=>o.value===r.acc))$("f-acc").value=r.acc;
  $("f-cur").value=r.cur;$("f-date").value=due||today();$("f-amt").value=num(r.amt)>0?r.amt:"";$("f-note").value=r.name;
  $("f-amt").scrollIntoView({block:"center"});$("f-amt").focus();
}
const reminders=createReminders({S,$,CATS,accNames,esc,fmt,num,uid,today,save,render,armed,daysTo,onPay:startRemPay});
const {renderRem}=reminders;

// ---------- buget propus, listă pe zile, impozit ----------
function bgProposal(){
  const w=pastWindow(S.tx.filter(x=>x.t==="c"&&!isSavingsTransfer(x)&&x.c==="RON"));if(!w)return null;
  const rows=[];
  CATS.forEach(c=>{let sum=0;S.tx.forEach(x=>{if(x.t==="c"&&!isSavingsTransfer(x)&&x.c==="RON"&&x.cat===c&&w.set.has(x.d.slice(0,7)))sum+=x.a});const avg=sum/w.n;if(avg>0)rows.push({c:c,avg:avg,p:Math.ceil(avg/10)*10})});
  return {rows:rows,n:w.n};
}
$("bg-prop").onclick=()=>{
  const pr=bgProposal(),pn=$("bg-panel"),m=$("bg-msg");
  if(!pr||!pr.rows.length){m.textContent="Nu am destule date: e nevoie de cel puțin o lună încheiată cu cheltuieli în RON.";pn.style.display="none";return}
  m.textContent="";
  pn.innerHTML=`<div class="mut" style="margin-bottom:6px">Propunere din media a ${pr.n} ${pr.n===1?"lună întreagă":"luni întregi"}, rotunjită în sus la 10 RON.</div><div class="scroll"><table><tr><th>Categorie</th><th class="n">Medie lunară</th><th class="n">Buget actual</th><th class="n">Buget propus</th></tr>${pr.rows.map(r=>`<tr><td>${esc(r.c)}</td><td class="n">${fmt(r.avg,"RON")}</td><td class="n">${parseFloat(S.bud[r.c])>0?fmt(parseFloat(S.bud[r.c]),"RON"):"–"}</td><td class="n"><b>${fmt(r.p,"RON")}</b></td></tr>`).join("")}</table></div><label style="flex-direction:row;align-items:center;gap:8px;margin:8px 0"><input type="checkbox" id="bg-keep" checked> Păstrează bugetele deja setate (completez doar categoriile fără buget)</label><div class="row"><button id="bg-apply">Aplică propunerea</button><button class="sec" id="bg-no">Anulează</button></div>`;
  pn.style.display="";
};
$("bg-panel").onclick=e=>{
  if(e.target.closest("#bg-no")){$("bg-panel").style.display="none";return}
  if(e.target.closest("#bg-apply")){
    const pr=bgProposal(),keep=$("bg-keep").checked;if(!pr)return;let n=0;
    pr.rows.forEach(r=>{if(keep&&parseFloat(S.bud[r.c])>0)return;S.bud[r.c]=String(r.p);n++});
    $("bg-panel").style.display="none";$("bg-msg").textContent="Am setat "+n+(n===1?" buget.":" bugete.");save();render();
  }
};
$("cr-tax").onchange=()=>{S.taxCry=$("cr-tax").value;save();renderInv()};

const WD=["Duminică","Luni","Marți","Miercuri","Joi","Vineri","Sâmbătă"];
function catColor(c){let h=0;for(const ch of String(c))h=(h*31+ch.charCodeAt(0))%360;return "hsl("+h+",55%,50%)"}
function listHTML(L){
  const days=[];let cur=null;
  L.forEach(x=>{if(!cur||cur.d!==x.d){cur={d:x.d,items:[]};days.push(cur)}cur.items.push(x)});
  let currentMonth="";
  const body=days.map(g=>{
    const month=g.d.slice(0,7);
    const heading=month!==currentMonth?(currentMonth=month,`<tr class="monthrow"><td colspan="5"><b>${esc(new Intl.DateTimeFormat("ro-RO",{month:"long",year:"numeric"}).format(new Date(month+"-01T00:00:00")))}</b></td></tr>`):"";
    const net={};g.items.forEach(x=>{net[x.c]=(net[x.c]||0)+(x.t==="v"?x.a:-x.a)});
    const sub=Object.keys(net).sort().map(c=>{const v=Math.round(net[c]*100)/100;return `<span class="${v>=0?"pos":"neg"}">${v>=0?"+":"−"}${fmt(Math.abs(v),c)}</span>`}).join(" · ");
    const wd=WD[new Date(g.d+"T00:00:00").getDay()];
    return `${heading}<tr class="dayrow"><td colspan="3"><b>${wd}, ${g.d.slice(8,10)}.${g.d.slice(5,7)}.${g.d.slice(0,4)}</b> <span class="mut">· ${g.items.length} ${g.items.length===1?"tranzacție":"tranzacții"}</span></td><td class="n" colspan="2"><b>${sub}</b></td></tr>`+g.items.map(x=>`<tr><td><span class="dot" style="background:${catColor(x.cat)}"></span>${esc(x.cat)}</td><td>${esc(x.acc)}</td><td>${esc(x.n)}</td><td class="n ${x.t==="v"?"pos":"neg"}">${x.t==="v"?"+":"−"}${fmt(x.a,x.c)}</td><td><button class="ed" data-id="${x.id}" title="Editează">✎</button><button class="dup" data-id="${x.id}" title="Duplică">⧉</button><button class="x" data-id="${x.id}" title="Șterge">×</button></td></tr>`).join("");
  }).join("");
  return `<table><tr><th>Categorie</th><th>Cont</th><th>Notă</th><th class="n">Sumă</th><th></th></tr>${body}</table>`;
}

createCsvTransfer({S,$,saveFile,uid,addTx,delTx,save,render,showMessage:bkMsg});
initMemberAdminEvents();
render();
