import { ACC, CATS, INCCATS, KEY, defMemberAccess } from "/modules/config.js";
import { createSupabaseClient } from "/modules/supabase.js";
import { createMemberAccess } from "/modules/member-access.js";
import { createReports } from "/modules/reports.js";
import { createBackup } from "/modules/backup.js";
import { createInvestments } from "/modules/investments.js";
import { createDefaultUtilities, normalizeUtilities, createUtilities } from "/modules/utilities.js";
import { readLocalState, writeLocalState } from "/modules/local-state.js";
import { quoteCsvText } from "/modules/csv.js";
import { createTransactionOutbox } from "/modules/transaction-outbox.js";
import {
  normalizeAccounts, normalizeCryptoCash, normalizeCryptoInvestments, normalizeEthereumPrice,
  normalizeMarketPrices, normalizeSavings, normalizeStockCash, normalizeStockInvestments,
  normalizeTransaction, normalizeTransactions, normalizeTransfers
} from "/modules/data-validation.js";

function isOpen(x){return x.t==="v"&&(x.cat==="Sold inițial"||/sold\s*ini[țţt]ial/i.test(x.n||""))}
let localStateIssue="",lastSyncMessage="",transactionSyncIssue="",transactionLoadIssue="";
let S={tx:[],bud:{},fx:{EUR:0,USD:0},fxMeta:null,eth:{},accs:defAccs(),tr:[],cry:[],cryF:[{id:"cf1",plat:"Revolut X",amt:0}],stk:[],stkF:[{id:"sf1",plat:"",cur:"RON",amt:0},{id:"sf2",plat:"",cur:"EUR",amt:0},{id:"sf3",plat:"",cur:"USD",amt:0}],bkAt:null,hist:[],goals:[],ef:{months:6,src:null},rem:[],taxCry:"",cpx:[],px:[],rec:{amt:0,cur:"RON",acc:"Cash",day:1},sav:[],memberAccess:defMemberAccess(),utilities:createDefaultUtilities()};
const localCache=readLocalState(KEY,S);
S=localCache.state;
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

function opts(sel,arr){sel.innerHTML=arr.map(a=>`<option>${esc(a)}</option>`).join("")}
refreshAccSel();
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

$("add").onclick=()=>{
  const amt=parseFloat($("f-amt").value);
  if(!(amt>0)){$("err").textContent="Introdu o sumă validă.";return}
  $("err").textContent="";
  if(editId){const t=S.tx.find(z=>z.id===editId);if(t){Object.assign(t,{d:$("f-date").value||today(),t:$("f-type").value,a:Math.round(amt*100)/100,c:$("f-cur").value,acc:$("f-acc").value,cat:$("f-cat").value,n:$("f-note").value.trim()});pushTx(t)}resetEdit();save();render();return}
  if(!$("f-acc").value){$("err").textContent="Adaugă mai întâi un cont în „Conturi și cash”.";return}
  if(!S.accs.some(r=>r.acc===$("f-acc").value&&r.cur===$("f-cur").value)){$("err").textContent="Nu ai contul „"+$("f-acc").value+"” în "+$("f-cur").value+". Adaugă-l în „Conturi și cash”.";return}
  if(!dupOk){const dd0=$("f-date").value||today(),dup=S.tx.find(x=>x.t===$("f-type").value&&x.d===dd0&&Math.abs(x.a-amt)<0.005&&x.c===$("f-cur").value&&x.acc===$("f-acc").value&&x.cat===$("f-cat").value);
    if(dup){showDup(dup);return}
    if($("f-type").value==="c"){const u=unusualInfo($("f-cat").value,$("f-cur").value,amt);if(u){showWarn("Suma "+fmt(amt,$("f-cur").value)+" e de aproximativ "+u.ratio+" ori mai mare decât media tranzacțiilor din „"+esc($("f-cat").value)+"” ("+fmt(u.avg,$("f-cur").value)+"). Verifică să nu fie o greșeală de tastare. Adaugi totuși?");return}}}
  dupOk=false;$("dup-warn").style.display="none";
  addTx({id:uid(),d:$("f-date").value||today(),t:$("f-type").value,a:Math.round(amt*100)/100,c:$("f-cur").value,acc:$("f-acc").value,cat:$("f-cat").value,n:$("f-note").value.trim()});
  $("f-amt").value="";$("f-note").value="";
  save();render();
};

function monthTx(){const m=$("month").value;return S.tx.filter(x=>x.d.slice(0,7)===m)}
const { showMessage: bkMsg, saveFile } = createBackup({ S, $, today, uid, defAccs, save, render, delTx, pushTx, migrate });
const { renderReports } = createReports({ S, $, CATS, INCCATS, isOpen, fmt, esc, saveFile });
const TRANSACTION_PAGE_SIZE = 1000;

function render(){
  const mt=monthTx();
  // sumar pe monedă
  const cur={};
  mt.filter(x=>!isOpen(x)).forEach(x=>{const o=cur[x.c]||(cur[x.c]={v:0,c:0});if(x.t==="v")o.v+=x.a;else o.c+=x.a});
  $("sum").innerHTML=sumHTML(cur);

  // solduri
  const bal={};
  S.tx.forEach(x=>{const k=x.acc+"|"+x.c;bal[k]=(bal[k]||0)+(x.t==="v"?x.a:-x.a)});
  renderBal();

  // categorii
  const cs={};
  mt.filter(x=>x.t==="c").forEach(x=>{const o=cs[x.cat]||(cs[x.cat]={});o[x.c]=(o[x.c]||0)+x.a});
  $("cats").innerHTML=`<table><tr><th>Categorie</th><th>Total</th><th>Buget RON</th><th>Progres</th><th>Față de luna precedentă</th></tr>${CATS.map(c=>{
    const o=cs[c]||{},ron=o.RON||0,b=parseFloat(S.bud[c])||0,p=b>0?ron/b:0;
    const tot=Object.keys(o).sort().map(k=>fmt(o[k],k)).join(" + ")||"–";
    const col=p>1?"var(--er)":p>=.8?"var(--wa)":"var(--ok)";
    return `<tr><td>${esc(c)}</td><td>${tot}</td><td><input class="bud" type="number" min="0" step="0.01" inputmode="decimal" value="${b||""}" data-c="${esc(c)}" placeholder="–"></td><td>${b>0?`<div class="bar" title="${Math.round(p*100)}%"><i style="width:${Math.min(100,p*100)}%;background:${col}"></i></div>`:""}</td><td class="n">${cmpCat(c)}</td></tr>`}).join("")}</table>`;
  document.querySelectorAll(".bud:not(.sv)").forEach(i=>i.onchange=()=>{S.bud[i.dataset.c]=i.value;save();render()});

  // listă
  renderFilters();
  const L=listTx();
  $("list").innerHTML=L.length?listHTML(L):'<span class="mut">Nicio tranzacție.</span>';
  document.querySelectorAll("button.x").forEach(b=>b.onclick=()=>{if(armed(b)){delTx(b.dataset.id);S.tx=S.tx.filter(x=>x.id!==b.dataset.id);save();render()}});

  renderSav();renderReports();renderLedger();renderCat();renderInv();renderAlerts();renderGoals();renderEF();renderRem();renderCatsEst();renderUtilities();
  applyMemberPermissions();updateMemberAccessUI();
}

function renderSav(){
  const T={};S.sav.forEach(s=>{T[s.cur]=(T[s.cur]||0)+(parseFloat(s.val)||0)});
  const tot=Object.keys(T).sort().map(k=>fmt(T[k],k)).join(" + ")||"0";
  $("sav").innerHTML=`<table><tr><th>Nume</th><th>Tip</th><th>Valoare</th><th>Monedă</th><th>Dobândă (% pe an)</th><th>Început</th><th>Scadență</th><th class="n">Dobândă estimată (net)</th><th>Ultima modificare</th><th></th></tr>${S.sav.map(s=>`<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${s.id==="rx"?`<input class="bud sv" type="number" step="0.0001" min="0" inputmode="decimal" value="${s.qty||""}" data-id="${s.id}" data-f="qty" placeholder="0"> ETH<div class="mut">≈ ${fmt(parseFloat(s.val)||0,s.cur)}${S.eth&&S.eth.usd>0?` · 1 ETH = ${fmt(S.eth.usd,"USD")}`:""}</div>`:`<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.val}" data-id="${s.id}" data-f="val">`}</td><td><select class="sv" data-id="${s.id}" data-f="cur">${["RON","EUR","USD"].map(c=>`<option${c===s.cur?" selected":""}>${c}</option>`).join("")}</select></td><td>${s.kind==="Crypto"?"":`<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.rate||""}" data-id="${s.id}" data-f="rate">`}</td><td>${s.kind==="Crypto"?"":`<input class="sv" type="date" value="${s.start||""}" data-id="${s.id}" data-f="start">`}</td><td>${s.kind==="Crypto"?"":`<input class="sv" type="date" value="${s.mat||""}" data-id="${s.id}" data-f="mat">${matTxt(s.mat)}${termTxt(s)}`}</td><td class="n">${intTxt(s)}</td><td class="mut">${s.upd||"–"}</td><td><button class="sd" data-id="${s.id}" title="Șterge">×</button></td></tr>`).join("")}</table><div class="sum"><div><span>Total economii</span><b>${tot}</b></div><div><span>Dobândă estimată până la scadențe (net, după impozit 10%)</span><b>${intTot()}</b></div></div>`;
  if(!S.sav.length)$("sav").innerHTML='<span class="mut">Nu ai adăugat economii. Adaugă prima mai jos.</span>';
  document.querySelectorAll(".sv").forEach(i=>i.onchange=()=>{
    const s=S.sav.find(z=>z.id===i.dataset.id);if(!s)return;
    const f=i.dataset.f,previous=s[f];
    s[f]=(f==="val"||f==="qty")?(parseFloat(i.value)||0):i.value;
    try{S.sav=normalizeSavings(S.sav)}catch(error){s[f]=previous;i.value=previous??"";$("sv-msg").textContent=error.message;return}
    const updated=S.sav.find(z=>z.id===i.dataset.id);
    if(f==="qty"||f==="cur")recalcCrypto();
    updated.upd=today();$("sv-msg").textContent="";save();renderSav();
    if(f==="qty"&&updated.qty>0&&!(S.eth&&S.eth.usd>0))fxUpdate(true)
  });
  document.querySelectorAll("button.sd").forEach(b=>b.onclick=()=>{if(armed(b)){S.sav=S.sav.filter(z=>z.id!==b.dataset.id);save();renderSav()}});
}
$("sv-add").onclick=()=>{
  const n=$("sv-name").value.trim();if(!n)return;
  let savings;
  try{savings=normalizeSavings([...S.sav,{id:uid(),name:n,kind:$("sv-kind").value,cur:$("sv-cur").value,val:parseFloat($("sv-val").value)||0,rate:$("sv-rate").value.trim(),start:$("sv-start").value,mat:$("sv-mat").value,upd:today()}])}
  catch(error){$("sv-msg").textContent=error.message;return}
  S.sav=savings;
  ["sv-name","sv-val","sv-rate","sv-start","sv-mat"].forEach(i=>{$(i).value=""});$("sv-msg").textContent="";save();renderSav();
};




const memberAccess = createMemberAccess({ S, $, defMemberAccess, save });
const { renderUtilities } = createUtilities({
  S, $, save, uid, esc, isAdmin: () => currentUserRole === "admin"
});
const {
  setMemberMode,
  getSecPerms,
  applyMemberPermissions,
  updateMemberAccessUI,
  initMemberAdminEvents
} = memberAccess;

let SB=null,metaT=null;const FLAG="finante-familie-sb-sync-v1",LOCAL=S.tx.slice();
let metaDirty=false,rPend=false,metaReady=false;
function showAuth(message=""){
  const splash=$("boot-splash");if(splash)splash.hidden=true;
  $("app-root").hidden=true;
  $("auth-gate").hidden=false;
  if(message)$("auth-status").textContent=message;
}
function showApp(session){
  const splash=$("boot-splash");if(splash)splash.hidden=true;
  $("auth-gate").hidden=true;
  $("app-root").hidden=false;
  if(currentUserRole==="admin"&&!metaReady)preloadMetaBaseline=statePayload();
  const signOut=$("sign-out");
  signOut.title=session&&session.user?session.user.email||"": "";
}
$("login-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const button=$("login-submit"),status=$("auth-status");
  if(!SB){status.textContent="Conexiunea de autentificare nu este disponibilă. Reîncarcă pagina.";return}
  button.disabled=true;status.textContent="Se verifică datele…";
  try{
    const {error}=await SB.auth.signInWithPassword({email:$("login-email").value.trim(),password:$("login-password").value});
    if(error){status.textContent="Nu s-a putut face conectarea. Verifică e-mailul și parola.";return}
    location.reload();
  }catch(error){status.textContent="Conexiunea a eșuat. Verifică internetul și încearcă din nou."}
  finally{button.disabled=false}
});
$("sign-out").addEventListener("click",async()=>{
  const {error}=await SB.auth.signOut({scope:"local"});
  if(error)console.error("Supabase sign out error",error);
  try{localStorage.removeItem(KEY);localStorage.removeItem("finante_app_role");localStorage.removeItem(FLAG)}catch(e){}
  location.reload();
});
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
function statePayload(){return {bud:S.bud,rec:S.rec,sav:S.sav,fx:S.fx,fxMeta:S.fxMeta||{},eth:S.eth||{},accs:S.accs,tr:S.tr,cry:S.cry,cryF:S.cryF,stk:S.stk,stkF:S.stkF,px:S.px,cpx:S.cpx,bkAt:S.bkAt||null,hist:S.hist,goals:S.goals,ef:S.ef,rem:S.rem,taxCry:S.taxCry||"",memberAccess:S.memberAccess||defMemberAccess(),utilities:S.utilities}}
function jsonEqual(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function changedMeta(payload){const changes={};Object.keys(payload).forEach(k=>{if(!jsonEqual(payload[k],lastSyncedMeta[k]))changes[k]=payload[k]});return changes}
let metaWaiters=[];
let preloadMetaBaseline=null,preloadMetaChanges={};
function pushMeta(immediate=false){
  if(!SB||currentUserRole!=="admin"||memberAccess.isMemberMode()){
    if(currentUserRole==="admin")lastMetaSyncSucceeded=false;
    return Promise.resolve(false);
  }
  if(!metaReady){
    const current=statePayload();
    const baseline=preloadMetaBaseline||current;
    Object.keys(current).forEach(key=>{
      if(!jsonEqual(current[key],baseline[key]))preloadMetaChanges[key]=current[key];
    });
    persistLocalState();
    lastMetaSyncSucceeded=false;
    return Promise.resolve(false);
  }
  metaDirty=true;clearTimeout(metaT);
  const result=new Promise(resolve=>metaWaiters.push(resolve));
  const id=metaT=setTimeout(async()=>{
    let synced=false;
    try{
      const stateObj=statePayload(),changes=changedMeta(stateObj);
      if(!Object.keys(changes).length){synced=true;return}
      let {data:nextVersion,error}=await SB.rpc("patch_app_state",{changes:changes,expected_version:metaVersion});
      if(error?.message==="app_state_conflict"){
        const {data:latest,error:loadError}=await SB.from("app_state").select("data,version").eq("id","state").maybeSingle();
        if(loadError)throw loadError;
        const latestData=latest?.data||{};
        applyStatePayload(latestData);
        Object.keys(changes).forEach(k=>{S[k]=changes[k]});
        lastSyncedMeta=latestData;
        metaVersion=Number(latest?.version)||0;
        persistLocalState();
        safeRender();

        ({data:nextVersion,error}=await SB.rpc("patch_app_state",{changes:changes,expected_version:metaVersion}));
        if(error?.message==="app_state_conflict"){
          setSyncStatus("Setările s-au schimbat din nou pe alt dispozitiv. Modificarea ta este păstrată local; schimbă din nou o valoare pentru a reîncerca.");
          return;
        }
      }
      if(error)throw error;
      metaVersion=Number(nextVersion)||metaVersion+1;
      lastSyncedMeta={...lastSyncedMeta,...changes};
      synced=true;
      setSyncStatus("Sincronizat cu Supabase ☁️");
    }catch(e){
      console.error("pushMeta error",e);
      setSyncStatus("Eroare la salvarea setărilor în Supabase. Modificarea rămâne doar pe acest dispozitiv.");
    }
    finally{
      lastMetaSyncSucceeded=synced;
      if(metaT===id){
        metaT=null;metaDirty=false;
        const waiters=metaWaiters;metaWaiters=[];
        waiters.forEach(resolve=>resolve(synced));
      }
    }
  },immediate?0:600);
  return result;
}
function safeRender(){const a=document.activeElement;if(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)){rPend=true;return}render()}
txOutbox.subscribe(()=>{
  const updated=txOutbox.applyTo(S.tx);
  if(JSON.stringify(updated)!==JSON.stringify(S.tx)){
    S.tx=updated;
    if(currentUserRole==="admin")persistLocalState();
    safeRender();
  }
  if(txOutbox.getPendingCount()){
    transactionSyncIssue="Există modificări nesincronizate dintr-o altă filă.";
    setSyncStatus("Sincronizare tranzacții în așteptare");
    scheduleTxRetry();
  }else if(transactionSyncIssue==="Există modificări nesincronizate dintr-o altă filă."){
    transactionSyncIssue="";
    setSyncStatus("Sincronizat cu Supabase ☁️");
  }
});
document.addEventListener("focusout",()=>{if(rPend)setTimeout(()=>{const a=document.activeElement;if(!(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))){rPend=false;render()}},60)});
let txRetryTimer=null,txRetryDelay=1000;
function scheduleTxRetry(){
  if(txRetryTimer||txOutbox.isBlocked())return;
  txRetryTimer=setTimeout(()=>{
    txRetryTimer=null;
    flushTxOutbox();
  },txRetryDelay);
  txRetryDelay=Math.min(txRetryDelay*2,30000);
}
async function sendTxOperation(operation){
  if(!SB||(currentUserRole!=="admin"&&currentUserRole!=="member"))throw new Error("Transaction sync is unavailable");
  if(operation.action==="delete"){
    const {error}=await SB.from("transactions").delete().eq("id",operation.id);
    if(error)throw error;
    return true;
  }
  const x=operation.transaction;
  const {error}=await SB.from("transactions").upsert({
    id:x.id,d:x.d,t:x.t,a:Number(x.a),c:x.c,acc:x.acc,cat:x.cat,n:x.n||""
  });
  if(error)throw error;
  return true;
}
async function flushTxOutbox(){
  if(!SB||(currentUserRole!=="admin"&&currentUserRole!=="member"))return false;
  const result=await txOutbox.flush(sendTxOperation);
  if(!result.ok){
    console.error("Transaction outbox sync error:",result.error);
    const storageError=txOutbox.getError();
    transactionSyncIssue=txOutbox.isBlocked()
      ?"Coada locală de sincronizare nu poate fi folosită; datele ei au fost păstrate."
      :storageError
      ?"Tranzacțiile nu s-au sincronizat și coada locală nu este disponibilă: "+storageError.message
      :"Există "+result.pending+" modificări nesincronizate; se va reîncerca automat.";
    setSyncStatus("Sincronizare tranzacții în așteptare");
    if(!txOutbox.isBlocked())scheduleTxRetry();
    return false;
  }
  if(txRetryTimer){clearTimeout(txRetryTimer);txRetryTimer=null}
  txRetryDelay=1000;
  const storageError=txOutbox.getError();
  transactionSyncIssue=storageError
    ?"Tranzacțiile au fost confirmate, dar coada locală nu a putut fi actualizată: "+storageError.message
    :"";
  setSyncStatus(transactionSyncIssue?"Tranzacții sincronizate cu Supabase ☁️":"Sincronizat cu Supabase ☁️");
  return true;
}
window.addEventListener("online",()=>{
  if(txRetryTimer){clearTimeout(txRetryTimer);txRetryTimer=null}
  flushTxOutbox();
});
async function enqueueTxOperation(action,transaction){
  const queued=await (action==="delete"
    ?txOutbox.enqueueDelete(transaction)
    :txOutbox.enqueueUpsert(transaction));
  if(!queued.ok){
    console.error("Transaction outbox persistence error:",queued.error);
    transactionSyncIssue=txOutbox.isBlocked()
      ?"Coada locală de sincronizare nu poate fi folosită; datele ei au fost păstrate."
      :"Modificarea nu a putut fi salvată în coada locală de sincronizare.";
    setSyncStatus("Sincronizare tranzacții în așteptare");
    if(!queued.queued||txOutbox.isBlocked())return false;
  }
  return flushTxOutbox();
}
async function pushTx(x){
  if(currentUserRole!=="admin"&&currentUserRole!=="member")return false;
  return enqueueTxOperation("upsert",x);
}
async function delTx(id){
  if(currentUserRole!=="admin")return false;
  return enqueueTxOperation("delete",id);
}
function addTx(o){S.tx.push(o);pushTx(o)}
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
    if(metaT||metaWaiters.length){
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
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("/sw.js").catch(err=>console.warn("Service worker registration failed:",err));
  });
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
        utilities:createDefaultUtilities()
      });
      initMemberAdminEvents();
      applyMemberPermissions();
    }
    // Show app shell immediately (admin sees cached local data; member sees clean empty shell while loading)
    showApp(sessionData.session);
    safeRender();
    setSyncStatus("Se sincronizează…");

    const outboxLoad=await txOutbox.load(currentUserId);
    if(!outboxLoad.ok){
      console.error("Transaction outbox load error:",outboxLoad.error);
      transactionSyncIssue=txOutbox.isBlocked()
        ?"Coada locală de sincronizare este invalidă; datele ei au fost păstrate."
        :"Coada locală de sincronizare nu poate fi citită.";
    }else if(txOutbox.getPendingCount()){
      transactionSyncIssue="Se reîncearcă sincronizarea modificărilor locale.";
    }

    const loadTransactions=async()=>{
      const txData=[];
      for(let from=0;;from+=TRANSACTION_PAGE_SIZE){
        let page,txErr;
        try{
          ({data:page,error:txErr}=await SB.from("transactions")
            .select("*")
            .order("id",{ascending:true})
            .range(from,from+TRANSACTION_PAGE_SIZE-1));
        }catch(error){
          if(currentUserRole!=="member")throw error;
          console.error("Member transaction load error:",error);
          transactionLoadIssue="Tranzacțiile nu s-au încărcat; lista poate fi incompletă.";
          setSyncStatus("Eroare la încărcarea tranzacțiilor");
          return false;
        }
        if(txErr){
          if(currentUserRole==="member"){
            console.error("Member transaction load error:",txErr);
            transactionLoadIssue="Tranzacțiile nu s-au încărcat; lista poate fi incompletă.";
            setSyncStatus("Eroare la încărcarea tranzacțiilor");
            return false;
          }
          throw txErr;
        }
        const rows=page||[];
        txData.push(...rows);
        if(rows.length<TRANSACTION_PAGE_SIZE)break;
      }
      let remoteRows;
      try {
        remoteRows=normalizeTransactions(txData||[]);
      } catch(error) {
        console.error("Invalid transaction data received from Supabase:",error);
        transactionLoadIssue="Supabase a returnat tranzacții invalide; datele nu au fost încărcate.";
        setSyncStatus("Eroare la validarea tranzacțiilor");
        return false;
      }
      let reconciliationRequired=false;
      if(currentUserRole==="admin"){
        let done=false;try{done=localStorage.getItem(FLAG)==="1"}catch(e){}
        if(!done&&LOCAL.length>0){
          reconciliationRequired=true;
          const existingIds=new Set(remoteRows.map(x=>x.id));
          for(const lx of LOCAL){
            if(!existingIds.has(lx.id)){
              remoteRows.push(normalizeTransaction(lx));
              const queued=await txOutbox.enqueueUpsert(lx);
              if(!queued.ok){
                console.error("Local transaction reconciliation queue error:",queued.error);
                transactionSyncIssue="Tranzacțiile locale nu au putut fi puse în coada de sincronizare.";
              }
            }
          }
        }
      }
      S.tx=txOutbox.applyTo(remoteRows);
      transactionLoadIssue="";
      if(currentUserRole==="admin")persistLocalState();
      safeRender();
      if(txOutbox.getPendingCount()||reconciliationRequired){
        const synced=await flushTxOutbox();
        if(synced&&reconciliationRequired){
          try{localStorage.setItem(FLAG,"1")}catch(error){
            console.error("Transaction reconciliation marker error:",error);
            transactionSyncIssue="Tranzacțiile s-au sincronizat, dar marcajul local nu a putut fi salvat.";
          }
        }
      }
      setSyncStatus("Sincronizat cu Supabase ☁️");
      return true;
    };
    $("tx-retry").onclick=async()=>{
      const button=$("tx-retry");
      button.disabled=true;
      button.textContent="Se reîncearcă…";
      try{await loadTransactions()}
      catch(error){
        console.error("Member transaction retry error:",error);
        transactionLoadIssue="Tranzacțiile nu s-au încărcat; lista poate fi incompletă.";
        setSyncStatus("Eroare la încărcarea tranzacțiilor");
      }
      finally{button.disabled=false;button.textContent="Reîncearcă încărcarea"}
    };

    const loadState=async()=>{
      if(currentUserRole==="member"){
        const {data:rpcState,error:rpcErr}=await SB.rpc("get_member_state");
        if(rpcErr)throw rpcErr;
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
        lastSyncedMeta=stateRow.data||{};
        metaVersion=Number(stateRow.version)||0;
        metaReady=true;
        const pendingKeys=Object.keys(preloadMetaChanges);
        pendingKeys.forEach(key=>{S[key]=preloadMetaChanges[key]});
        preloadMetaChanges={};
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
    SB.channel("rt-tx")
      .on("postgres_changes",{event:"*",schema:"public",table:"transactions"},payload=>{
        if(payload.eventType==="INSERT"){
          let row;try{row=normalizeTransaction(payload.new)}catch(error){console.error("Invalid realtime transaction:",error);return}
          if(!S.tx.some(x=>x.id===row.id)){S.tx.push(row);S.tx=txOutbox.applyTo(S.tx);if(currentUserRole==="admin")persistLocalState();safeRender()}
        }else if(payload.eventType==="UPDATE"){
          let row;try{row=normalizeTransaction(payload.new)}catch(error){console.error("Invalid realtime transaction:",error);return}
          const idx=S.tx.findIndex(x=>x.id===row.id);
          if(idx!==-1){S.tx[idx]=row;S.tx=txOutbox.applyTo(S.tx);if(currentUserRole==="admin")persistLocalState();safeRender()}
        }else if(payload.eventType==="DELETE"){
          S.tx=S.tx.filter(x=>x.id!==payload.old.id);
          S.tx=txOutbox.applyTo(S.tx);
          if(currentUserRole==="admin")persistLocalState();safeRender();
        }
      })
      .subscribe();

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
          if(metaDirty)return;
          if(payload.new&&payload.new.data){
            applyStatePayload(payload.new.data);
            lastSyncedMeta=payload.new.data||{};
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

let editId=null;
function resetEdit(){editId=null;$("add").textContent="Adaugă";$("cancel-edit").style.display="none";$("f-amt").value="";$("f-note").value=""}
function startEdit(id){
  const t=S.tx.find(z=>z.id===id);if(!t)return;
  editId=id;$("f-type").value=t.t;setCats();
  if(![...$("f-cat").options].some(o=>o.value===t.cat))$("f-cat").insertAdjacentHTML("beforeend",`<option>${esc(t.cat)}</option>`);
  $("f-cat").value=t.cat;$("f-date").value=t.d;$("f-amt").value=t.a;$("f-cur").value=t.c;if(![...$("f-acc").options].some(o=>o.value===t.acc))$("f-acc").insertAdjacentHTML("beforeend",`<option>${esc(t.acc)}</option>`);$("f-acc").value=t.acc;$("f-note").value=t.n||"";
  $("add").textContent="Salvează modificarea";$("cancel-edit").style.display="";
  $("f-amt").scrollIntoView({block:"center"});$("f-amt").focus();
}
$("cancel-edit").onclick=resetEdit;
$("list").onclick=e=>{const d=e.target.closest("button.dup");if(d){startDup(d.dataset.id);return}const b=e.target.closest("button.ed");if(b)startEdit(b.dataset.id)};

$("fx-eur").value=S.fx.EUR||"";$("fx-usd").value=S.fx.USD||"";
["fx-eur","fx-usd"].forEach(id=>$(id).onchange=()=>{S.fx={EUR:parseFloat($("fx-eur").value)||0,USD:parseFloat($("fx-usd").value)||0};S.fxMeta={manual:true,checked:Date.now(),rateTs:0};recalcCrypto();save();renderSav()});
function renderTot(){
  const bal={},sv={};
  S.tx.forEach(x=>{bal[x.c]=(bal[x.c]||0)+(x.t==="v"?x.a:-x.a)});S.accs.forEach(r=>{bal[r.cur]=(bal[r.cur]||0)+num(r.open)});S.tr.forEach(t=>{const f=accOf(t.from),to=accOf(t.to);if(f)bal[f.cur]=(bal[f.cur]||0)-num(t.a);if(to)bal[to.cur]=(bal[to.cur]||0)+num(t.b)});
  S.sav.forEach(s=>{sv[s.cur]=(sv[s.cur]||0)+(parseFloat(s.val)||0)});
  const cr={USD:0},sk={},fl={};
  S.cry.forEach(c=>{if(!sold(c))cr.USD+=num(c.qty)*cpOf(c.coin)});S.cryF.forEach(f=>{fl.USD=(fl.USD||0)+num(f.amt)});
  S.stk.forEach(s=>{if(!sold(s))sk[s.cur]=(sk[s.cur]||0)+num(s.qty)*pxOf(s.sym)});S.stkF.forEach(f=>{fl[f.cur]=(fl[f.cur]||0)+num(f.amt)});
  const miss=new Set(),rate=c=>c==="RON"?1:(parseFloat(S.fx[c])||0);
  const conv=o=>{let t=0;Object.keys(o).forEach(c=>{const r=rate(c);if(!r&&o[c])miss.add(c);t+=o[c]*r});return t};
  const a=conv(bal),b=conv(sv),cc=conv(cr),ss=conv(sk),ff=conv(fl),T=a+b+cc+ss+ff;
  recordHist(T,miss);
  const nat=o=>Object.keys(o).sort().map(c=>fmt(Math.round(o[c]*100)/100,c)).join(" + ")||"0";
  $("tot").innerHTML=`<div class="sum"><div><span>Conturi și cash</span><b>${fmt(a,"RON")}</b><span>${nat(bal)}</span></div><div><span>Economii</span><b>${fmt(b,"RON")}</b><span>${nat(sv)}</span></div><div><span>Investiții crypto</span><b>${fmt(cc,"RON")}</b><span>${nat(cr)}</span></div><div><span>Investiții acțiuni</span><b>${fmt(ss,"RON")}</b><span>${nat(sk)}</span></div><div><span>Lichidități în platforme</span><b>${fmt(ff,"RON")}</b><span>${nat(fl)}</span></div><div><span>Total general</span><b class="${T>=0?"pos":"neg"}">${fmt(T,"RON")}</b></div></div>`+(miss.size?`<p class="neg" style="margin:8px 0 0">Introdu cursul pentru ${[...miss].sort().join(" și ")}, altfel sumele în această monedă nu intră în total.</p>`:"");
}
const _rs=renderSav;renderSav=function(){_rs();renderTot()};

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
    memberAccess:defMemberAccess(),utilities:createDefaultUtilities()
  };
  try{
    if(!SB)throw new Error("supabase_unavailable");
    const {data:nextVersion,error}=await SB.rpc("reset_app_state",{reset_state:resetState});
    if(error)throw error;

    S.tx=[];S.bud=resetState.bud;S.rec=resetState.rec;S.fx=resetState.fx;S.fxMeta=resetState.fxMeta;
    S.eth=resetState.eth;S.cry=resetState.cry;S.stk=resetState.stk;S.px=resetState.px;S.cpx=resetState.cpx;
    S.hist=resetState.hist;S.goals=resetState.goals;S.ef=resetState.ef;S.rem=resetState.rem;
    S.taxCry=resetState.taxCry;S.accs=resetState.accs;S.tr=resetState.tr;S.cryF=resetState.cryF;
    S.stkF=resetState.stkF;S.sav=resetState.sav;S.memberAccess=resetState.memberAccess;
    S.utilities=resetState.utilities;
    metaVersion=Number(nextVersion)||metaVersion+1;
    lastSyncedMeta=resetState;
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
    $("reset-msg").textContent="Resetarea nu a fost efectuată. Datele nu au fost șterse local. Verifică migrația Supabase și conectarea, apoi reîncearcă.";
    $("reset-msg").className="neg";
  }finally{
    button.disabled=false;
  }
};

let ledAcc=null;
function renderLedger(){
  const el=$("ledger");
  if(!ledAcc){el.innerHTML="";return}
  const R=S.accs.find(r=>r.id===ledAcc);
  const items=[];
  S.tx.forEach((x,i)=>{if(R?rowMatch(R,x):orphan(x))items.push({d:x.d,i:i,k:"tx",x:x})});
  if(R)S.tr.forEach((t,i)=>{if(t.from===R.id)items.push({d:t.d,i:1e6+i,k:"out",t:t});else if(t.to===R.id)items.push({d:t.d,i:1e6+i,k:"in",t:t})});
  items.sort((a,b)=>a.d.localeCompare(b.d)||a.i-b.i);
  const run={},tot={};if(R&&num(R.open))run[R.cur]=num(R.open);
  const rows=items.map(o=>{
    if(o.k!=="tx"){
      const t=o.t,out=o.k==="out",other=accOf(out?t.to:t.from),amt=out?num(t.a):num(t.b);
      run[R.cur]=(run[R.cur]||0)+(out?-amt:amt);
      return `<tr><td>${t.d}</td><td><i>Transfer</i></td><td><i>${out?"către ":"de la "}${esc(other?rowName(other):"cont șters")}${t.n?" · "+esc(t.n):""}</i></td><td class="n pos">${out?"":fmt(amt,R.cur)}</td><td class="n">${out?fmt(amt,R.cur):""}</td><td class="n ${run[R.cur]>=0?"pos":"neg"}">${fmt(Math.round(run[R.cur]*100)/100,R.cur)}</td><td></td></tr>`;
    }
    const x=o.x,s=x.t==="v"?x.a:-x.a;run[x.c]=(run[x.c]||0)+s;const t=tot[x.c]||(tot[x.c]={v:0,c:0});if(x.t==="v")t.v+=x.a;else t.c+=x.a;
    return `<tr><td>${x.d}</td><td>${esc(x.cat)}</td><td>${esc(x.n||"")}</td><td class="n pos">${x.t==="v"?fmt(x.a,x.c):""}</td><td class="n">${x.t==="c"?fmt(x.a,x.c):""}</td><td class="n ${run[x.c]>=0?"pos":"neg"}">${fmt(Math.round(run[x.c]*100)/100,x.c)}</td><td><button class="ed" data-id="${x.id}" title="Editează">✎</button><button class="xl" data-id="${x.id}" title="Șterge">×</button></td></tr>`;
  }).reverse();
  const sum=Object.keys(tot).sort().map(c=>`<div><span>Total ${c}</span><b>+${fmt(tot[c].v,c)} / −${fmt(tot[c].c,c)}</b></div>`).join("");
  el.innerHTML=`<h2>Evidență: ${esc(R?rowName(R):"Alte conturi")}</h2>`+(R?`<div class="row" id="led-open-wrap" style="margin-bottom:8px;align-items:flex-end"><label>Sold inițial (${R.cur})<input id="led-open" type="number" step="0.01" inputmode="decimal" value="${R.open||""}" placeholder="0"></label></div>`:"")+(items.length?`<div class="scroll"><table><tr><th>Data</th><th>Categorie</th><th>Notă</th><th class="n">Venit</th><th class="n">Cheltuială</th><th class="n">Sold</th><th></th></tr>${rows.join("")}</table></div><div class="sum">${sum}</div>`:'<span class="mut">Nicio tranzacție pe acest cont.</span>')+`<div class="row" style="margin-top:8px"><button class="sec" id="led-x">Închide</button></div>`;
  $("led-x").onclick=()=>{ledAcc=null;renderLedger()};
  if(R){$("led-open").onchange=()=>{R.open=num($("led-open").value);save();render()}}
}
$("ledger").onclick=e=>{
  const ed=e.target.closest("button.ed");if(ed){startEdit(ed.dataset.id);return}
  const dl=e.target.closest("button.xl");if(!dl)return;
  if(dl.dataset.arm){delTx(dl.dataset.id);S.tx=S.tx.filter(x=>x.id!==dl.dataset.id);save();render();return}
  dl.dataset.arm="1";dl.textContent="Sigur?";dl.style.fontSize="13px";
  setTimeout(()=>{if(dl.isConnected){delete dl.dataset.arm;dl.textContent="×";dl.style.fontSize=""}},3000);
};
$("bal").onclick=e=>{const d=e.target.closest("button.rdel");if(d){if(armed(d)){S.accs=S.accs.filter(r=>r.id!==d.dataset.id);if(ledAcc===d.dataset.id)ledAcc=null;save();render()}return}const b=e.target.closest("button.led");if(!b)return;ledAcc=ledAcc===b.dataset.a?null:b.dataset.a;renderLedger();if(ledAcc)$("ledger").scrollIntoView({block:"nearest"})};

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
  const wrap=document.createElement("div");wrap.style.display="none";wrap.style.marginTop="10px";
  let seen=false;
  Array.from(sec.childNodes).forEach(n=>{if(n===h){seen=true;return}if(seen)wrap.appendChild(n)});
  const head=document.createElement("div");head.className="row";head.style.justifyContent="space-between";
  h.style.margin="0";sec.insertBefore(head,h);head.appendChild(h);
  const b=document.createElement("button");b.className="sec";b.textContent=label;head.appendChild(b);
  sec.appendChild(wrap);
  b.onclick=()=>{const hid=wrap.style.display==="none";wrap.style.display=hid?"":"none";b.textContent=hid?"Ascunde"+label.slice(5):label};
});

function armed(b){if(b.dataset.arm)return true;b.dataset.arm="1";b.textContent="Sigur?";b.style.fontSize="13px";setTimeout(()=>{if(b.isConnected){delete b.dataset.arm;b.textContent="×";b.style.fontSize=""}},3000);return false}

function defAccs(){return []}
function accNames(){const seen=[];S.accs.map((r,i)=>({r,i})).sort((a,b)=>accPri(a.r)-accPri(b.r)||a.i-b.i).forEach(o=>{if(!seen.includes(o.r.acc))seen.push(o.r.acc)});return seen}
function refreshAccSel(){const s=$("f-acc"),cur=s.value,n=accNames();if(cur&&!n.includes(cur))n.push(cur);s.innerHTML=n.length?n.map(c=>`<option>${esc(c)}</option>`).join(""):'<option value="">(niciun cont)</option>';if(cur)s.value=cur}
function rowMatch(r,x){return x.acc===r.acc&&(!r.cur||x.c===r.cur)}
function orphan(x){return !S.accs.some(r=>rowMatch(r,x))}
function accOf(id){return S.accs.find(r=>r.id===id)}
function accSorted(){const CO=["RON","EUR","USD"];return S.accs.map((r,i)=>({r,i})).sort((a,b)=>accGrp(a.r)-accGrp(b.r)||accPri(a.r)-accPri(b.r)||CO.indexOf(a.r.cur)-CO.indexOf(b.r.cur)||a.i-b.i).map(o=>o.r)}
function rowName(r){return r.type==="cash"?(r.acc.toUpperCase().includes(r.cur)?r.acc:r.acc+" "+r.cur):(r.cur==="RON"?r.acc:r.acc+" "+r.cur)}
function accPri(r){if(r.type==="cash")return 0;const i=["unicredit","ing","revolut"].indexOf(r.acc.toLowerCase());return i<0?4:i+1}
function accGrp(r){return r.cur==="RON"?1:2}
function renderBal(){
  const rows=accSorted();
  const bal=r=>{const o={};if(r&&num(r.open))o[r.cur]=num(r.open);if(r)S.tr.forEach(t=>{if(t.from===r.id)o[r.cur]=(o[r.cur]||0)-num(t.a);if(t.to===r.id)o[r.cur]=(o[r.cur]||0)+num(t.b)});S.tx.forEach(x=>{if(r?rowMatch(r,x):orphan(x))o[x.c]=(o[x.c]||0)+(x.t==="v"?x.a:-x.a)});Object.keys(o).forEach(k=>{o[k]=Math.round(o[k]*100)/100});return o};
  const cell=(o,r)=>{const ks=Object.keys(o).sort();if(!ks.length)return fmt(0,r&&r.cur?r.cur:"RON");return ks.map(k=>`<span class="${o[k]>=0?"pos":"neg"}">${fmt(o[k],k)}</span>`).join(" + ")};
  const tr=(id,name,o,r)=>{const zero=Object.keys(o).every(k=>o[k]===0);return `<tr><td>${esc(name)}</td><td class="n">${cell(o,r)}</td><td><button class="sec led" data-a="${id}">Evidență</button>${r&&zero&&!S.tr.some(t=>t.from===r.id||t.to===r.id)?`<button class="dl rdel" data-id="${id}" title="Șterge">×</button>`:""}</td></tr>`};
  const sep='<tr><td colspan="3" style="padding:8px 0;border:none"><div style="height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,var(--ac),transparent)"></div></td></tr>';
  let html="",prev=null;
  rows.forEach(r=>{if(prev!==null&&accGrp(r)!==prev)html+=sep;prev=accGrp(r);html+=tr(r.id,rowName(r),bal(r),r)});
  if(S.tx.some(orphan))html+=sep+tr("orph","Alte conturi",bal(null),null);
  $("bal").innerHTML=(S.accs.length?"":'<div class="mut" style="margin-bottom:8px">Nu ai adăugat niciun cont. Apasă „Arată” mai jos și adaugă primul cont sau cash.</div>')+(html?`<table><tr><th>Cont</th><th class="n">Sold</th><th></th></tr>${html}</table>`:"");
  refreshAccSel();trOpts();renderTrList();
}
$("acc-toggle").onclick=()=>{const f=$("acc-form"),h=f.style.display==="none";f.style.display=h?"":"none";$("acc-toggle").textContent=h?"Ascunde":"Arată"};
$("ac-add").onclick=()=>{
  const raw=$("ac-name").value.trim(),cash=$("ac-type").value==="Cash",cur=$("ac-cur").value,m=$("ac-msg");
  if(!raw){m.textContent="Scrie un nume.";return}
  let accounts;
  try{accounts=normalizeAccounts([...S.accs,{id:uid(),acc:raw,cur:cur,type:cash?"cash":"bank",open:num($("ac-open").value)}])}
  catch(error){m.textContent=error.message;return}
  S.accs=accounts;
  $("ac-name").value="";$("ac-open").value="";m.textContent="";save();render();
};

const off={cat:new Set(),acc:new Set()};
function fbuild(key,vals){
  const box=$("fb-"+key),sum=$("fs-"+key);
  [...off[key]].forEach(v=>{if(!vals.includes(v))off[key].delete(v)});
  const n=vals.filter(v=>!off[key].has(v)).length;
  sum.textContent=n===vals.length?"Toate":n+" din "+vals.length;
  box.innerHTML=`<label><input type="checkbox" data-k="${key}" data-all="1"${n===vals.length?" checked":""}> <b>Selectează toate</b></label>`+vals.map(v=>`<label><input type="checkbox" data-k="${key}" data-v="${esc(v)}"${off[key].has(v)?"":" checked"}> ${esc(v)}</label>`).join("");
  box.querySelector("[data-all]").indeterminate=n>0&&n<vals.length;
}
function renderFilters(){
  fbuild("cat",[...new Set(CATS.concat(INCCATS,S.tx.map(x=>x.cat)))]);
  fbuild("acc",[...new Set(accNames().concat(S.tx.map(x=>x.acc)))]);
}
function listTx(){
  const q=($("fl-q").value||"").trim().toLowerCase(),all=$("fl-all").checked,m=$("month").value;
  return S.tx.filter(x=>(all||x.d.slice(0,7)===m)&&!off.cat.has(x.cat)&&!off.acc.has(x.acc)&&(!q||(x.n||"").toLowerCase().includes(q))).sort((p,r)=>r.d.localeCompare(p.d));
}
["cat","acc"].forEach(k=>{$("fb-"+k).onchange=e=>{
  const i=e.target;if(!i.dataset.k)return;
  const vals=[...$("fb-"+k).querySelectorAll("[data-v]")].map(x=>x.dataset.v);
  if(i.dataset.all)off[k]=i.checked?new Set():new Set(vals);
  else if(i.checked)off[k].delete(i.dataset.v);else off[k].add(i.dataset.v);
  render();
}});
$("fl-all").onchange=render;
$("fl-q").oninput=render;

let trEdit=null;
function trOpts(){
  const rs=accSorted(),f=$("tr-from"),t=$("tr-to"),fv=f.value,tv=t.value;
  const o=rs.map(r=>`<option value="${r.id}">${esc(rowName(r))}</option>`).join("");
  f.innerHTML=o;t.innerHTML=o;
  if(rs.some(r=>r.id===fv))f.value=fv;
  if(rs.some(r=>r.id===tv))t.value=tv;
  if(rs.length>1&&f.value===t.value){const o2=rs.find(r=>r.id!==f.value);if(o2)t.value=o2.id}
  trLabels();
}
function trLabels(){
  const a=accOf($("tr-from").value),b=accOf($("tr-to").value);
  $("tr-a-l").textContent="Sumă"+(a?" ("+a.cur+")":"");
  $("tr-b-w").style.display=(a&&b&&a.cur!==b.cur)?"":"none";
  $("tr-b-l").textContent="Sumă primită"+(b?" ("+b.cur+")":"");
  trRate();
}
function rateTxt(c1,c2,a,b){return a>0&&b>0?"1 "+c1+" = "+(b/a).toLocaleString("ro-RO",{maximumFractionDigits:4})+" "+c2:"–"}
function trRate(){
  const a=accOf($("tr-from").value),b=accOf($("tr-to").value),x=num($("tr-a").value),y=num($("tr-b").value);
  $("tr-rate").textContent=(a&&b&&a.cur!==b.cur&&x>0&&y>0)?"Curs efectiv: "+rateTxt(a.cur,b.cur,x,y)+" (și 1 "+b.cur+" = "+(x/y).toLocaleString("ro-RO",{maximumFractionDigits:4})+" "+a.cur+")":"";
}
function trReset(){trEdit=null;$("tr-add").textContent="Adaugă transfer";$("tr-cancel").style.display="none";["tr-a","tr-b","tr-n"].forEach(i=>{$(i).value=""});$("tr-d").value=today()}
function renderTrList(){
  const nm=id=>{const r=accOf(id);return r?rowName(r):"cont șters"};
  const L=S.tr.slice().sort((a,b)=>b.d.localeCompare(a.d));
  $("tr-list").innerHTML=L.length?`<table><tr><th>Data</th><th>De la</th><th>Către</th><th class="n">Sumă</th><th class="n">Primit</th><th class="n">Curs</th><th>Notă</th><th></th></tr>${L.map(t=>{const f=accOf(t.from),to=accOf(t.to),diff=f&&to&&f.cur!==to.cur;return `<tr><td>${t.d}</td><td>${esc(nm(t.from))}</td><td>${esc(nm(t.to))}</td><td class="n">${fmt(num(t.a),f?f.cur:"")}</td><td class="n">${diff?fmt(num(t.b),to.cur):"–"}</td><td class="n">${diff&&num(t.a)>0?rateTxt(f.cur,to.cur,num(t.a),num(t.b)):"–"}</td><td>${esc(t.n||"")}</td><td><button class="ed" data-id="${t.id}" title="Editează">✎</button><button class="xl" data-id="${t.id}" title="Șterge">×</button></td></tr>`}).join("")}</table>`:'<span class="mut">Niciun transfer.</span>';
}
$("tr-d").value=today();
$("tr-from").onchange=trLabels;$("tr-to").onchange=trLabels;$("tr-a").oninput=trRate;$("tr-b").oninput=trRate;
$("tr-toggle").onclick=()=>{const f=$("tr-form"),h=f.style.display==="none";f.style.display=h?"":"none";$("tr-toggle").textContent=h?"Ascunde":"Arată"};
$("tr-list-toggle").onclick=()=>{const l=$("tr-list"),h=l.style.display==="none";l.style.display=h?"":"none";$("tr-list-toggle").textContent=h?"Ascunde lista":"Arată lista"};
$("tr-cancel").onclick=()=>{trReset();$("tr-msg").textContent=""};
$("tr-add").onclick=()=>{
  const m=$("tr-msg"),f=accOf($("tr-from").value),t=accOf($("tr-to").value);
  if(!f||!t){m.textContent="Adaugă mai întâi conturile în listă.";return}
  if(f.id===t.id){m.textContent="Alege două conturi diferite.";return}
  const a=num($("tr-a").value),diff=f.cur!==t.cur,b=diff?num($("tr-b").value):a;
  if(!(a>0)){m.textContent="Introdu suma transferată.";return}
  if(!(b>0)){m.textContent="Introdu suma primită de contul destinatar.";return}
  const o={id:trEdit||uid(),d:$("tr-d").value||today(),from:f.id,to:t.id,a:a,b:b,n:$("tr-n").value.trim()};
  const i=trEdit?S.tr.findIndex(z=>z.id===trEdit):-1;
  const nextTransfers=S.tr.slice();
  if(i>=0)nextTransfers[i]=o;else nextTransfers.push(o);
  let transfers;
  try{transfers=normalizeTransfers(nextTransfers,S.accs)}catch(error){m.textContent=error.message;return}
  S.tr=transfers;
  const was=!!trEdit;trReset();save();render();m.textContent=was?"Transferul a fost modificat.":"Transferul a fost adăugat.";
};
$("tr-list").onclick=e=>{
  const ed=e.target.closest("button.ed");
  if(ed){const t=S.tr.find(z=>z.id===ed.dataset.id);if(!t)return;
    trEdit=t.id;$("tr-form").style.display="";$("tr-toggle").textContent="Ascunde";
    $("tr-from").value=t.from;$("tr-to").value=t.to;trLabels();
    $("tr-a").value=t.a;$("tr-b").value=t.b;$("tr-d").value=t.d;$("tr-n").value=t.n||"";
    $("tr-add").textContent="Salvează modificarea";$("tr-cancel").style.display="";$("tr-msg").textContent="";
    $("tr-form").scrollIntoView({block:"nearest"});return}
  const dl=e.target.closest("button.xl");
  if(dl&&armed(dl)){S.tr=S.tr.filter(z=>z.id!==dl.dataset.id);if(trEdit===dl.dataset.id)trReset();save();render()}
};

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
function renderAlerts(){
  const out=[];
  S.sav.forEach(s=>{const m=matInfo(s.mat);if(m&&m.d<=30&&num(s.val)>0)out.push(`<div class="alert${m.d<=7?" red":""}"><b>${esc(s.name)}</b>: ${m.t} (${ro(s.mat)}).</div>`)});
  {const cm=today().slice(0,7),now=new Date(),day=now.getDate(),dim=new Date(now.getFullYear(),now.getMonth()+1,0).getDate(),rd=[],am=[];
   CATS.forEach(c=>{const b=parseFloat(S.bud[c])||0;if(!(b>0))return;const sp=ronSpent(c,cm);
     if(sp>b)rd.push(`<div class="alert red"><b>${esc(c)}</b>: ai depășit bugetul cu ${fmt(sp-b,"RON")} (cheltuit ${fmt(sp,"RON")} din ${fmt(b,"RON")}).</div>`);
     else if(sp>=0.8*b)am.push(`<div class="alert"><b>${esc(c)}</b>: ai folosit ${Math.round(sp/b*100)}% din buget (${fmt(sp,"RON")} din ${fmt(b,"RON")}).</div>`);
     else if(day>=5&&sp/day*dim>b)am.push(`<div class="alert"><b>${esc(c)}</b>: la ritmul actual ajungi la ~${fmt(sp/day*dim,"RON")} la final de lună, peste bugetul de ${fmt(b,"RON")}.</div>`)});
   rd.concat(am).forEach(x=>out.push(x))}
  S.rem.forEach(r=>{const st=remDue(r);if(!st)return;
    const when=st.dd<0?"scadent pe "+ro(st.due)+", nu ai înregistrat plata":(st.dd===0?"scadent azi":st.dd===1?"scadent mâine":"scadent în "+st.dd+" zile")+" ("+ro(st.due)+")";
    out.push(`<div class="alert${st.dd<0?" red":""}"><b>${esc(r.name)}</b>: ${when}${num(r.amt)>0?" · ~"+fmt(num(r.amt),r.cur):""}<button class="sec rpay" data-id="${r.id}" data-due="${st.due}">Plătit</button></div>`)});
  const has=S.tx.length||S.accs.length||S.sav.some(s=>num(s.val)>0);
  const ago=S.bkAt?Math.floor((Date.now()-S.bkAt)/DAY):null;
  $("bk-last").textContent=S.bkAt?"Ultima copie de rezervă completă: "+ro(new Date(S.bkAt).toISOString().slice(0,10))+" (acum "+ago+(ago===1?" zi":" zile")+").":"Nu ai făcut încă nicio copie de rezervă completă.";
  if(has&&(ago===null||ago>=30))out.push(`<div class="alert${ago===null?" red":""}">${ago===null?"Nu ai făcut încă nicio copie de rezervă completă.":"Ultima copie de rezervă a fost acum "+ago+" zile."} Fă una din secțiunea „Date”.</div>`);
  $("alerts").innerHTML=out.join("");
}
function recordHist(T,miss){
  renderProj(T,miss);
  if(miss.size||!(Math.abs(T)>0)){renderHist();return}
  const m=today().slice(0,7),t=Math.round(T*100)/100,h=S.hist.find(x=>x.m===m);
  if(!h){S.hist.push({m:m,t:t});save()}else if(h.t!==t){h.t=t;save()}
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
  el.innerHTML=`<div style="font-weight:700;margin-bottom:6px">Evoluția patrimoniului (ultimele ${h.length} luni, în RON)</div><svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:560px" role="img" aria-label="Evoluția patrimoniului">${bars}<line x1="${pl}" x2="${W-pr}" y1="${zero}" y2="${zero}" stroke="#9aa1a9" stroke-width="0.5"/></svg><div class="scroll"><table><tr><th>Lună</th><th class="n">Total</th><th class="n">Față de luna precedentă</th></tr>${rows}</table></div><div class="mut" style="margin-top:4px">Valoarea unei luni este ultima înregistrată când ai deschis aplicația în acea lună.</div>`;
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
function startDup(id){
  const t=S.tx.find(z=>z.id===id);if(!t)return;
  resetEdit();
  $("f-type").value=t.t;setCats();
  if(![...$("f-cat").options].some(o=>o.value===t.cat))$("f-cat").insertAdjacentHTML("beforeend",`<option>${esc(t.cat)}</option>`);
  if(![...$("f-acc").options].some(o=>o.value===t.acc))$("f-acc").insertAdjacentHTML("beforeend",`<option>${esc(t.acc)}</option>`);
  $("f-cat").value=t.cat;$("f-acc").value=t.acc;$("f-cur").value=t.c;$("f-date").value=today();$("f-amt").value=t.a;$("f-note").value=t.n||"";
  $("f-amt").scrollIntoView({block:"center"});$("f-amt").focus();
}
try{if(localStorage.getItem("finante-priv")==="1")document.body.classList.add("priv")}catch(e){}
function privLabel(){$("priv-btn").textContent=document.body.classList.contains("priv")?"Arată sumele":"Ascunde sumele"}
privLabel();
$("priv-btn").onclick=()=>{document.body.classList.toggle("priv");try{localStorage.setItem("finante-priv",document.body.classList.contains("priv")?"1":"0")}catch(e){}privLabel()};

// ---------- buget, dobândă, obiective, export ----------
function prevMonth(m){const a=m.split("-").map(Number),d=new Date(a[0],a[1]-2,1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")}
function ronSpent(cat,m){return S.tx.filter(x=>x.t==="c"&&x.c==="RON"&&x.cat===cat&&x.d.slice(0,7)===m).reduce((a,x)=>a+x.a,0)}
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
  const sp=S.tx.filter(x=>x.t==="c"&&x.c==="RON"&&x.d.slice(0,7)===m).reduce((a,x)=>a+x.a,0);
  const bt=CATS.reduce((a,c)=>a+(parseFloat(S.bud[c])||0),0);
  el.innerHTML=`<div class="mut" style="margin-top:8px">Luna curentă (doar cheltuieli în RON): ${fmt(sp,"RON")} până azi (ziua ${day} din ${dim}). La ritmul actual: ~${fmt(sp/day*dim,"RON")} la final de lună${bt>0?", față de bugetul total de "+fmt(bt,"RON"):""}.${day<5?" Estimarea e nesigură la început de lună.":""}</div>`;
}
const TAX=0.10;
function termMonths(a,b){
  if(!a||!b)return 0;
  const A=new Date(a+"T00:00:00"),B=new Date(b+"T00:00:00");if(!(B>A))return 0;
  let mm=(B.getFullYear()-A.getFullYear())*12+(B.getMonth()-A.getMonth());
  let anc=new Date(A.getFullYear(),A.getMonth()+mm,A.getDate());
  if(anc>B){mm--;anc=new Date(A.getFullYear(),A.getMonth()+mm,A.getDate())}
  return Math.round((mm+Math.round((B-anc)/86400000)/30.4375)*100)/100;
}
function termTxt(s){const m=termMonths(s.start,s.mat);return m>0?`<div class="mut" style="font-size:12px">durată: ${m.toLocaleString("ro-RO",{maximumFractionDigits:2})} luni</div>`:""}
function intGross(s){const m=termMonths(s.start,s.mat);if(!(m>0)||!(num(s.val)>0)||!(num(s.rate)>0))return 0;return num(s.val)*num(s.rate)/100*m/12}
function intTxt(s){if(s.kind==="Crypto")return "";const g=intGross(s);if(!(g>0))return "–";return fmt(g*(1-TAX),s.cur)+`<div class="mut" style="font-size:12px">brut ${fmt(g,s.cur)}</div>`}
function intTot(){const o={};S.sav.forEach(s=>{const g=intGross(s);if(g>0)o[s.cur]=(o[s.cur]||0)+g*(1-TAX)});const ks=Object.keys(o).sort();return ks.length?ks.map(k=>fmt(o[k],k)).join(" + "):"–"}

let goalEdit=null,gSel=new Set();
function accBal(r){let v=num(r.open);S.tx.forEach(x=>{if(rowMatch(r,x))v+=(x.t==="v"?x.a:-x.a)});S.tr.forEach(t=>{if(t.from===r.id)v-=num(t.a);if(t.to===r.id)v+=num(t.b)});return v}
function srcList(){return accSorted().map(r=>({id:"a:"+r.id,l:rowName(r)+" (cont)"})).concat(S.sav.map(x=>({id:"s:"+x.id,l:x.name+" (economie)"})))}
function srcAmt(id){
  if(id.slice(0,2)==="a:"){const r=accOf(id.slice(2));return r?{a:accBal(r),c:r.cur}:null}
  const x=S.sav.find(z=>z.id===id.slice(2));return x?{a:num(x.val),c:x.cur}:null;
}
function goalProg(g){
  let t=0,miss=false;const gr=fxr(g.cur);
  (g.src||[]).forEach(id=>{const o=srcAmt(id);if(!o)return;if(o.c===g.cur)t+=o.a;else{const r=fxr(o.c);if(r&&gr)t+=o.a*r/gr;else miss=true}});
  return {t:t,miss:miss};
}
function renderGoals(){
  const sl=srcList(),box=$("fb-g");
  [...gSel].forEach(id=>{if(!sl.some(x=>x.id===id))gSel.delete(id)});
  box.innerHTML=sl.length?sl.map(x=>`<label><input type="checkbox" data-gs="${esc(x.id)}"${gSel.has(x.id)?" checked":""}> ${esc(x.l)}</label>`).join(""):'<span class="mut">Adaugă mai întâi conturi sau economii.</span>';
  $("fs-g").textContent=gSel.size?gSel.size+" alese":"Alege";
  $("goals").innerHTML=S.goals.length?S.goals.map(g=>{
    const p=goalProg(g),tg=num(g.target),pc=tg>0?p.t/tg*100:0,done=p.t>=tg&&tg>0;
    return `<div style="padding:10px 0;border-bottom:1px solid var(--bd)"><div class="row" style="justify-content:space-between"><b>${esc(g.name)}</b><span><button class="ed" data-id="${g.id}" title="Editează">✎</button><button class="xl" data-id="${g.id}" title="Șterge">×</button></span></div><div class="bar" style="margin:6px 0"><i style="width:${Math.max(0,Math.min(100,pc))}%;background:${done?"var(--ok)":"var(--ac)"}"></i></div><div>${fmt(p.t,g.cur)} din ${fmt(tg,g.cur)} <b class="${done?"pos":""}">(${Math.round(pc)}%)</b></div>${p.miss?'<div class="mut">Sursele în altă monedă nu sunt incluse până nu introduci cursul.</div>':""}</div>`}).join(""):'<span class="mut">Niciun obiectiv.</span>';
}
function gReset(){goalEdit=null;gSel=new Set();["g-name","g-target"].forEach(i=>{$(i).value=""});$("g-add").textContent="Adaugă obiectiv";$("g-cancel").style.display="none"}
$("fb-g").onchange=e=>{const i=e.target;if(!i.dataset.gs)return;if(i.checked)gSel.add(i.dataset.gs);else gSel.delete(i.dataset.gs);$("fs-g").textContent=gSel.size?gSel.size+" alese":"Alege"};
$("g-cancel").onclick=()=>{gReset();renderGoals();$("g-msg").textContent=""};
$("g-add").onclick=()=>{
  const m=$("g-msg"),name=$("g-name").value.trim(),target=num($("g-target").value);
  if(!name){m.textContent="Scrie un nume.";return}
  if(!(target>0)){m.textContent="Introdu suma țintă.";return}
  if(!gSel.size){m.textContent="Alege cel puțin o sursă.";return}
  const o={id:goalEdit||uid(),name:name,target:target,cur:$("g-cur").value,src:[...gSel]};
  const i=goalEdit?S.goals.findIndex(z=>z.id===goalEdit):-1;if(i>=0)S.goals[i]=o;else S.goals.push(o);
  const was=!!goalEdit;gReset();save();render();m.textContent=was?"Obiectivul a fost modificat.":"Obiectivul a fost adăugat.";
};
$("goals").onclick=e=>{
  const ed=e.target.closest("button.ed");
  if(ed){const g=S.goals.find(z=>z.id===ed.dataset.id);if(!g)return;goalEdit=g.id;gSel=new Set(g.src||[]);$("g-name").value=g.name;$("g-target").value=g.target;$("g-cur").value=g.cur;$("g-add").textContent="Salvează modificarea";$("g-cancel").style.display="";$("g-msg").textContent="";renderGoals();return}
  const dl=e.target.closest("button.xl");
  if(dl&&armed(dl)){S.goals=S.goals.filter(z=>z.id!==dl.dataset.id);if(goalEdit===dl.dataset.id)gReset();save();render()}
};


// ---------- fond de urgență, plăți de reținut, proiecție, dubluri ----------
function monthsBack(n){const set=new Set();let m=today().slice(0,7);for(let i=0;i<n;i++){m=prevMonth(m);set.add(m)}return set}
function pastWindow(txs){ // ultimele max 12 luni întregi, începând de la prima lună cu date
  const cm=today().slice(0,7),past=txs.filter(x=>x.d.slice(0,7)<cm);
  if(!past.length)return null;
  const first=past.reduce((m,x)=>x.d.slice(0,7)<m?x.d.slice(0,7):m,"9999-99");
  const f=first.split("-").map(Number),c=cm.split("-").map(Number);
  const n=Math.min(12,Math.max(1,(c[0]-f[0])*12+(c[1]-f[1])));
  return {n:n,set:monthsBack(n)};
}
function avgExpRON(){
  const w=pastWindow(S.tx.filter(x=>x.t==="c"));if(!w)return {avg:0,n:0};
  let sum=0;S.tx.forEach(x=>{if(x.t!=="c"||!w.set.has(x.d.slice(0,7)))return;const r=fxr(x.c);if(r)sum+=x.a*r});
  return {avg:sum/w.n,n:w.n};
}
function avgNetRON(){
  const w=pastWindow(S.tx.filter(x=>!isOpen(x)));if(!w)return null;
  let sum=0;S.tx.forEach(x=>{if(isOpen(x)||!w.set.has(x.d.slice(0,7)))return;const r=fxr(x.c);if(r)sum+=(x.t==="v"?x.a:-x.a)*r});
  return {avg:sum/w.n,n:w.n};
}
function efSrcIds(){return S.ef.src||srcList().filter(x=>x.id.slice(0,2)==="a:").map(x=>x.id)}
function renderEF(){
  const sl=srcList(),box=$("fb-ef"),ids=efSrcIds();
  box.innerHTML=sl.length?sl.map(x=>`<label><input type="checkbox" data-es="${esc(x.id)}"${ids.includes(x.id)?" checked":""}> ${esc(x.l)}</label>`).join(""):'<span class="mut">Adaugă mai întâi conturi sau economii.</span>';
  $("fs-ef").textContent=S.ef.src?ids.length+" alese":"Toate conturile";
  if(document.activeElement!==$("ef-months"))$("ef-months").value=S.ef.months||6;
  let liq=0,miss=false;ids.forEach(id=>{const o=srcAmt(id);if(!o)return;const r=fxr(o.c);if(!r){if(o.a)miss=true;return}liq+=o.a*r});
  const ex=avgExpRON(),tg=num(S.ef.months)||6;
  if(!(ex.avg>0)){$("ef-out").innerHTML='<div class="mut">Calculul apare după ce ai cel puțin o lună încheiată cu cheltuieli.</div>';return}
  const mo=liq/ex.avg,pc=Math.max(0,Math.min(100,mo/tg*100)),ok=mo>=tg;
  $("ef-out").innerHTML=`<div style="font-size:17px"><b class="${ok?"pos":"neg"}">Ai acoperite ${mo.toLocaleString("ro-RO",{maximumFractionDigits:1})} luni</b> de cheltuieli (țintă: ${tg.toLocaleString("ro-RO")} luni)</div><div class="bar" style="margin:8px 0"><i style="width:${pc}%;background:${ok?"var(--ok)":"var(--wa)"}"></i></div><div class="mut">Lichidități: ${fmt(liq,"RON")} · Cheltuieli medii: ${fmt(ex.avg,"RON")} pe lună (${ex.n} ${ex.n===1?"lună":"luni"} întregi)${ok?"":" · Mai ai nevoie de "+fmt(tg*ex.avg-liq,"RON")+" pentru țintă"}</div>${miss?'<div class="mut">Sumele în EUR sau USD lipsesc din calcul până nu introduci cursul.</div>':""}`;
}
$("ef-months").onchange=()=>{S.ef.months=num($("ef-months").value)||6;save();render()};
$("fb-ef").onchange=e=>{const i=e.target;if(!i.dataset.es)return;const cur=new Set(efSrcIds());if(i.checked)cur.add(i.dataset.es);else cur.delete(i.dataset.es);S.ef.src=[...cur];save();render()};

function renderProj(T,miss){
  const el=$("proj");
  if(miss.size){el.innerHTML='<div class="mut">Proiecția apare după ce introduci cursurile EUR și USD.</div>';return}
  const a=avgNetRON();
  if(!a){el.innerHTML='<div class="mut">Proiecția patrimoniului apare după cel puțin o lună încheiată cu tranzacții.</div>';return}
  const rows=[3,6,12].map(k=>{
    const lim=new Date();lim.setMonth(lim.getMonth()+k);const limS=lim.getFullYear()+"-"+String(lim.getMonth()+1).padStart(2,"0")+"-"+String(lim.getDate()).padStart(2,"0");
    let it=0;S.sav.forEach(s=>{const g=intGross(s);if(g>0&&s.mat>today()&&s.mat<=limS)it+=g*(1-TAX)*fxr(s.cur)});
    const v=T+k*a.avg+it,d=v-T;
    return `<tr><td>Peste ${k} luni</td><td class="n">${fmt(v,"RON")}</td><td class="n"><span class="${d>=0?"pos":"neg"}">${d>=0?"+":"−"}${fmt(Math.abs(d),"RON")}</span></td></tr>`}).join("");
  el.innerHTML=`<div style="font-weight:700;margin-bottom:6px">Proiecția patrimoniului (estimare)</div><div class="scroll"><table><tr><th>Orizont</th><th class="n">Patrimoniu estimat</th><th class="n">Față de azi</th></tr>${rows}</table></div><div class="mut" style="margin-top:4px">Se bazează pe economia medie lunară de ${fmt(a.avg,"RON")} (ultimele ${a.n} ${a.n===1?"lună întreagă":"luni întregi"}) și pe dobânzile nete estimate ale depozitelor, la scadență. Nu ține cont de variațiile de curs sau de prețurile investițiilor.</div>`;
}

function remDue(r){
  const now=new Date(),day=Math.max(1,Math.min(31,num(r.day)||1));
  const mk=(y,m)=>{const dim=new Date(y,m,0).getDate();return y+"-"+String(m).padStart(2,"0")+"-"+String(Math.min(day,dim)).padStart(2,"0")};
  const paidIn=ym=>S.tx.some(x=>x.t==="c"&&x.cat===r.cat&&x.d.slice(0,7)===ym);
  const y=now.getFullYear(),m=now.getMonth()+1;
  if(r.freq==="y"){
    const mo=Math.max(1,Math.min(12,num(r.month)||1));
    for(const due of [mk(y-1,mo),mk(y,mo),mk(y+1,mo)]){const dd=daysTo(due);if(dd<-30||dd>2)continue;if(paidIn(due.slice(0,7)))continue;return {due:due,dd:dd}}
    return null;
  }
  const ym=today().slice(0,7),due=mk(y,m),dd=daysTo(due);
  if(!paidIn(ym)){if(dd<0||dd<=2)return {due:due,dd:dd};return null}
  const ny=m===12?y+1:y,nm=m===12?1:m+1,due2=mk(ny,nm),d2=daysTo(due2);
  return d2<=2?{due:due2,dd:d2}:null;
}
const MSH=["ian","feb","mar","apr","mai","iun","iul","aug","sep","oct","noi","dec"];
function rmFreq(){$("rm-mon-w").style.display=$("rm-freq").value==="y"?"":"none"}
$("rm-freq").onchange=rmFreq;
let remEdit=null;
function renderRem(){
  const cs=$("rm-cat"),as=$("rm-acc"),cc=cs.value,ac=as.value;
  cs.innerHTML=CATS.map(c=>`<option>${esc(c)}</option>`).join("");if(CATS.includes(cc))cs.value=cc;
  const an=accNames();as.innerHTML='<option value="">(fără cont)</option>'+an.map(c=>`<option>${esc(c)}</option>`).join("");if(an.includes(ac))as.value=ac;
  const L=S.rem.slice().sort((a,b)=>num(a.day)-num(b.day));
  $("rem-list").innerHTML=L.length?`<div class="scroll"><table><tr><th>Nume</th><th>Când</th><th class="n">Sumă orientativă</th><th>Categorie</th><th>Cont</th><th></th></tr>${L.map(r=>`<tr><td>${esc(r.name)}</td><td>${r.freq==="y"?"anual, "+num(r.day)+" "+MSH[(num(r.month)||1)-1]:"lunar, ziua "+num(r.day)}</td><td class="n">${num(r.amt)>0?fmt(num(r.amt),r.cur):"–"}</td><td>${esc(r.cat)}</td><td>${esc(r.acc||"–")}</td><td><button class="ed" data-id="${r.id}" title="Editează">✎</button><button class="xl" data-id="${r.id}" title="Șterge">×</button></td></tr>`).join("")}</table></div>`:'<span class="mut">Nicio plată de reținut.</span>';
}
function rmReset(){remEdit=null;["rm-name","rm-day","rm-amt"].forEach(i=>{$(i).value=""});$("rm-freq").value="m";rmFreq();$("rm-add").textContent="Adaugă plata";$("rm-cancel").style.display="none"}
$("rm-cancel").onclick=()=>{rmReset();$("rm-msg").textContent=""};
$("rm-add").onclick=()=>{
  const m=$("rm-msg"),name=$("rm-name").value.trim(),day=parseInt($("rm-day").value,10);
  if(!name){m.textContent="Scrie un nume.";return}
  if(!(day>=1&&day<=31)){m.textContent="Ziua lunii trebuie să fie între 1 și 31.";return}
  const o={id:remEdit||uid(),name:name,day:day,freq:$("rm-freq").value,month:parseInt($("rm-mon").value,10)||1,amt:num($("rm-amt").value),cur:$("rm-cur").value,cat:$("rm-cat").value,acc:$("rm-acc").value};
  const i=remEdit?S.rem.findIndex(z=>z.id===remEdit):-1;if(i>=0)S.rem[i]=o;else S.rem.push(o);
  const was=!!remEdit;rmReset();save();render();m.textContent=was?"Plata a fost modificată.":"Plata a fost adăugată.";
};
$("rem-list").onclick=e=>{
  const ed=e.target.closest("button.ed");
  if(ed){const r=S.rem.find(z=>z.id===ed.dataset.id);if(!r)return;remEdit=r.id;$("rm-name").value=r.name;$("rm-day").value=r.day;$("rm-freq").value=r.freq||"m";$("rm-mon").value=r.month||1;rmFreq();$("rm-amt").value=r.amt||"";$("rm-cur").value=r.cur;$("rm-cat").value=r.cat;$("rm-acc").value=r.acc||"";$("rm-add").textContent="Salvează modificarea";$("rm-cancel").style.display="";$("rm-msg").textContent="";return}
  const dl=e.target.closest("button.xl");
  if(dl&&armed(dl)){S.rem=S.rem.filter(z=>z.id!==dl.dataset.id);if(remEdit===dl.dataset.id)rmReset();save();render()}
};
function startRemPay(id,due){
  const r=S.rem.find(z=>z.id===id);if(!r)return;
  resetEdit();$("f-type").value="c";setCats();
  if(![...$("f-cat").options].some(o=>o.value===r.cat))$("f-cat").insertAdjacentHTML("beforeend",`<option>${esc(r.cat)}</option>`);
  $("f-cat").value=r.cat;
  if(r.acc&&[...$("f-acc").options].some(o=>o.value===r.acc))$("f-acc").value=r.acc;
  $("f-cur").value=r.cur;$("f-date").value=due||today();$("f-amt").value=num(r.amt)>0?r.amt:"";$("f-note").value=r.name;
  $("f-amt").scrollIntoView({block:"center"});$("f-amt").focus();
}
$("alerts").onclick=e=>{const b=e.target.closest("button.rpay");if(b)startRemPay(b.dataset.id,b.dataset.due)};

let dupOk=false;
function showWarn(html){const w=$("dup-warn");w.innerHTML=html+' <button id="dup-yes">Adaugă totuși</button><button class="sec" id="dup-no">Anulează</button>';w.style.display=""}
function showDup(d){showWarn(`Există deja o tranzacție identică: ${d.d}, ${esc(d.cat)}, ${fmt(d.a,d.c)}, ${esc(d.acc)}${d.n?" ("+esc(d.n)+")":""}. Adaugi totuși?`)}
function unusualInfo(cat,cur,amt){
  const same=S.tx.filter(x=>x.t==="c"&&x.cat===cat&&x.c===cur);
  if(same.length<3)return null;
  const avg=same.reduce((a,x)=>a+x.a,0)/same.length;
  return (avg>0&&amt>5*avg)?{avg:avg,ratio:Math.round(amt/avg)}:null;
}
$("dup-warn").onclick=e=>{
  if(e.target.closest("#dup-yes")){dupOk=true;$("dup-warn").style.display="none";$("add").click()}
  else if(e.target.closest("#dup-no")){$("dup-warn").style.display="none"}
};

// ---------- buget propus, listă pe zile, impozit ----------
function bgProposal(){
  const w=pastWindow(S.tx.filter(x=>x.t==="c"&&x.c==="RON"));if(!w)return null;
  const rows=[];
  CATS.forEach(c=>{let sum=0;S.tx.forEach(x=>{if(x.t==="c"&&x.c==="RON"&&x.cat===c&&w.set.has(x.d.slice(0,7)))sum+=x.a});const avg=sum/w.n;if(avg>0)rows.push({c:c,avg:avg,p:Math.ceil(avg/10)*10})});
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
  const body=days.map(g=>{
    const net={};g.items.forEach(x=>{net[x.c]=(net[x.c]||0)+(x.t==="v"?x.a:-x.a)});
    const sub=Object.keys(net).sort().map(c=>{const v=Math.round(net[c]*100)/100;return `<span class="${v>=0?"pos":"neg"}">${v>=0?"+":"−"}${fmt(Math.abs(v),c)}</span>`}).join(" · ");
    const wd=WD[new Date(g.d+"T00:00:00").getDay()];
    return `<tr class="dayrow"><td colspan="3"><b>${wd}, ${g.d.slice(8,10)}.${g.d.slice(5,7)}.${g.d.slice(0,4)}</b> <span class="mut">· ${g.items.length} ${g.items.length===1?"tranzacție":"tranzacții"}</span></td><td class="n" colspan="2"><b>${sub}</b></td></tr>`+g.items.map(x=>`<tr><td><span class="dot" style="background:${catColor(x.cat)}"></span>${esc(x.cat)}</td><td>${esc(x.acc)}</td><td>${esc(x.n)}</td><td class="n ${x.t==="v"?"pos":"neg"}">${x.t==="v"?"+":"−"}${fmt(x.a,x.c)}</td><td><button class="ed" data-id="${x.id}" title="Editează">✎</button><button class="dup" data-id="${x.id}" title="Duplică">⧉</button><button class="x" data-id="${x.id}" title="Șterge">×</button></td></tr>`).join("");
  }).join("");
  return `<table><tr><th>Categorie</th><th>Cont</th><th>Notă</th><th class="n">Sumă</th><th></th></tr>${body}</table>`;
}

// CSV
const q=v=>'"'+String(v).replace(/"/g,'""')+'"';
$("exp").onclick=()=>{
  const rows=[["data","tip","suma","moneda","cont","categorie","nota"].map(q).join(",")].concat(S.tx.map(x=>[
    quoteCsvText(x.d),quoteCsvText(x.t==="v"?"venit":"cheltuiala"),q(x.a),
    quoteCsvText(x.c),quoteCsvText(x.acc),quoteCsvText(x.cat),quoteCsvText(x.n)
  ].join(",")));
  saveFile("finante-familie.csv","\ufeff"+rows.join("\n"));
};
function parseCSV(t){const rows=[];let r=[],f="",inq=false;
  for(let i=0;i<t.length;i++){const ch=t[i];
    if(inq){if(ch==='"'){if(t[i+1]==='"'){f+='"';i++}else inq=false}else f+=ch}
    else if(ch==='"')inq=true;
    else if(ch===","){r.push(f);f=""}
    else if(ch==="\n"){r.push(f);rows.push(r);r=[];f=""}
    else if(ch!=="\r")f+=ch}
  if(f!==""||r.length){r.push(f);rows.push(r)}return rows}
$("imp").onchange=e=>{
  const file=e.target.files[0];if(!file)return;
  const rd=new FileReader();
  rd.onload=()=>{try{
    const rows=parseCSV(String(rd.result).replace(/^\ufeff/,"")).slice(1);let n=0;
    rows.forEach(r=>{if(r.length<6)return;const a=parseFloat(r[2]);if(!(a>0)||!/^\d{4}-\d{2}-\d{2}$/.test(r[0]))return;
      addTx({id:uid(),d:r[0],t:r[1]==="venit"?"v":"c",a:a,c:r[3]||"RON",acc:r[4]||"Cash",cat:r[5]||"Diverse",n:r[6]||""});n++});
    save();render();bkMsg("Importate din CSV: "+n+" tranzacții.");
  }catch(err){bkMsg("Fișier CSV invalid.",true)}e.target.value=""};
  rd.readAsText(file);
};
initMemberAdminEvents();
render();
