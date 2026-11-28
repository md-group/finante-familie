import { ACC, CATS, INCCATS, KEY, defMemberAccess } from "/modules/config.js";
import { createSupabaseClient } from "/modules/supabase.js";

function isOpen(x){return x.t==="v"&&(x.cat==="Sold inițial"||/sold\s*ini[țţt]ial/i.test(x.n||""))}
let S={tx:[],bud:{},fx:{EUR:0,USD:0},fxMeta:null,eth:{},accs:defAccs(),tr:[],cry:[],cryF:[{id:"cf1",plat:"Revolut X",amt:0}],stk:[],stkF:[{id:"sf1",plat:"",cur:"RON",amt:0},{id:"sf2",plat:"",cur:"EUR",amt:0},{id:"sf3",plat:"",cur:"USD",amt:0}],bkAt:null,hist:[],goals:[],ef:{months:6,src:null},rem:[],taxCry:"",cpx:[],px:[],rec:{amt:0,cur:"RON",acc:"Cash",day:1},sav:[],memberAccess:defMemberAccess()};
try{const r=localStorage.getItem(KEY);if(r){const p=JSON.parse(r);if(p&&Array.isArray(p.tx))S={tx:p.tx,bud:p.bud||{},sav:Array.isArray(p.sav)?p.sav:S.sav,rec:p.rec||S.rec,fx:p.fx||S.fx,fxMeta:p.fxMeta||null,eth:p.eth||{},accs:Array.isArray(p.accs)?p.accs:S.accs,tr:Array.isArray(p.tr)?p.tr:S.tr,cry:p.cry||S.cry,cryF:p.cryF||S.cryF,stk:p.stk||S.stk,stkF:p.stkF||S.stkF,px:p.px||S.px,cpx:p.cpx||S.cpx,bkAt:p.bkAt||null,hist:Array.isArray(p.hist)?p.hist:S.hist,goals:Array.isArray(p.goals)?p.goals:S.goals,ef:p.ef||S.ef,rem:Array.isArray(p.rem)?p.rem:S.rem,taxCry:p.taxCry||S.taxCry,memberAccess:p.memberAccess||defMemberAccess()}}}catch(e){}
let currentUserRole=null;
let metaVersion=0,lastSyncedMeta={};
function save(){try{if(currentUserRole!=="member")localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}pushMeta()}
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const fmt=(n,c)=>'<span class="amt">'+n.toLocaleString("ro-RO",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+c+"</span>";
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const monthLabel=m=>{const a=/^(\d{4})-(\d{2})$/.exec(m||"");return a?new Intl.DateTimeFormat("ro-RO",{month:"long",year:"numeric"}).format(new Date(+a[1],+a[2]-1,1)):""};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);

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

  renderSav();renderRep();renderLedger();renderCat();renderInv();renderAlerts();renderGoals();renderEF();renderRem();renderCatsEst();
  applyMemberPermissions();updateMemberAccessUI();
}

function renderSav(){
  const T={};S.sav.forEach(s=>{T[s.cur]=(T[s.cur]||0)+(parseFloat(s.val)||0)});
  const tot=Object.keys(T).sort().map(k=>fmt(T[k],k)).join(" + ")||"0";
  $("sav").innerHTML=`<table><tr><th>Nume</th><th>Tip</th><th>Valoare</th><th>Monedă</th><th>Dobândă (% pe an)</th><th>Început</th><th>Scadență</th><th class="n">Dobândă estimată (net)</th><th>Ultima modificare</th><th></th></tr>${S.sav.map(s=>`<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${s.id==="rx"?`<input class="bud sv" type="number" step="0.0001" min="0" inputmode="decimal" value="${s.qty||""}" data-id="${s.id}" data-f="qty" placeholder="0"> ETH<div class="mut">≈ ${fmt(parseFloat(s.val)||0,s.cur)}${S.eth&&S.eth.usd>0?` · 1 ETH = ${fmt(S.eth.usd,"USD")}`:""}</div>`:`<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.val}" data-id="${s.id}" data-f="val">`}</td><td><select class="sv" data-id="${s.id}" data-f="cur">${["RON","EUR","USD"].map(c=>`<option${c===s.cur?" selected":""}>${c}</option>`).join("")}</select></td><td>${s.kind==="Crypto"?"":`<input class="bud sv" type="number" step="0.01" inputmode="decimal" value="${s.rate||""}" data-id="${s.id}" data-f="rate">`}</td><td>${s.kind==="Crypto"?"":`<input class="sv" type="date" value="${s.start||""}" data-id="${s.id}" data-f="start">`}</td><td>${s.kind==="Crypto"?"":`<input class="sv" type="date" value="${s.mat||""}" data-id="${s.id}" data-f="mat">${matTxt(s.mat)}${termTxt(s)}`}</td><td class="n">${intTxt(s)}</td><td class="mut">${s.upd||"–"}</td><td><button class="sd" data-id="${s.id}" title="Șterge">×</button></td></tr>`).join("")}</table><div class="sum"><div><span>Total economii</span><b>${tot}</b></div><div><span>Dobândă estimată până la scadențe (net, după impozit 10%)</span><b>${intTot()}</b></div></div>`;
  if(!S.sav.length)$("sav").innerHTML='<span class="mut">Nu ai adăugat economii. Adaugă prima mai jos.</span>';
  document.querySelectorAll(".sv").forEach(i=>i.onchange=()=>{const s=S.sav.find(z=>z.id===i.dataset.id);if(!s)return;const f=i.dataset.f;s[f]=(f==="val"||f==="qty")?(parseFloat(i.value)||0):i.value;if(f==="qty"||f==="cur")recalcCrypto();s.upd=today();save();renderSav();if(f==="qty"&&s.qty>0&&!(S.eth&&S.eth.usd>0))fxUpdate(true)});
  document.querySelectorAll("button.sd").forEach(b=>b.onclick=()=>{if(armed(b)){S.sav=S.sav.filter(z=>z.id!==b.dataset.id);save();renderSav()}});
}
$("sv-add").onclick=()=>{
  const n=$("sv-name").value.trim();if(!n)return;
  S.sav.push({id:uid(),name:n,kind:$("sv-kind").value,cur:$("sv-cur").value,val:parseFloat($("sv-val").value)||0,rate:$("sv-rate").value.trim(),start:$("sv-start").value,mat:$("sv-mat").value,upd:today()});
  ["sv-name","sv-val","sv-rate","sv-start","sv-mat"].forEach(i=>{$(i).value=""});save();renderSav();
};



function doneMonths(y){const n=new Date(),cy=n.getFullYear();return +y>cy?0:(+y===cy?n.getMonth():12)}
function elLbl(el){return el===1?"1 lună întreagă":el+" luni întregi"}
function pivot(type,cats,yid){
  const txs=S.tx.filter(x=>x.t===type&&!isOpen(x));
  const y=$(yid).value||String(new Date().getFullYear());
  const dm=txs.filter(x=>x.d.slice(0,4)===y).map(x=>+x.d.slice(5,7));
  if(!dm.length)return '<span class="mut">Nicio tranzacție în '+y+'.</span>';
  const now=new Date(),last=String(now.getFullYear())===y?Math.max(now.getMonth()+1,...dm):12;
  const ms=Array.from({length:last},(_,i)=>y+"-"+String(i+1).padStart(2,"0"));
  const add=(o,k,c,a)=>{o[k]=o[k]||{};o[k][c]=(o[k][c]||0)+a};
  const M={},T={};
  txs.forEach(x=>{const m=x.d.slice(0,7);if(!ms.includes(m))return;M[x.cat]=M[x.cat]||{};add(M[x.cat],m,x.c,x.a);add(T,m,x.c,x.a);add(M[x.cat],"an",x.c,x.a);add(T,"an",x.c,x.a)});
  const cell=o=>o?Object.keys(o).sort().map(k=>fmt(o[k],k)).join(" + "):"–";
  const keys=cats.filter(c=>M[c]).concat(Object.keys(M).filter(c=>!cats.includes(c)));
  const el=doneMonths(y);
  const avgC=o=>{if(!(el>0)||!o)return "–";const sm={};for(let i=1;i<=el;i++){const q=o[y+"-"+String(i).padStart(2,"0")];if(q)Object.keys(q).forEach(c=>{sm[c]=(sm[c]||0)+q[c]})}const ks=Object.keys(sm).sort();return ks.length?ks.map(c=>fmt(sm[c]/el,c)).join(" + "):"–"};
  const cols=ms.concat("an");const head=cols.map(m=>m==="an"?'<th class="n">Total an</th>':`<th class="n">${m.slice(5)}.${m.slice(0,4)}</th>`).join("")+`<th class="n">Medie lunară (${elLbl(el)})</th>`;
  const body=keys.map(c=>`<tr><td>${esc(c)}</td>${cols.map(m=>`<td class="n">${cell(M[c][m])}</td>`).join("")}<td class="n"><i>${avgC(M[c])}</i></td></tr>`).join("");
  const tot=`<tr><td><b>Total</b></td>${cols.map(m=>`<td class="n"><b>${cell(T[m])}</b></td>`).join("")}<td class="n"><i>${avgC(T)}</i></td></tr>`;
  return `<table><tr><th>Categorie</th>${head}</tr>${body}${tot}</table>`;
}
function renderRep(){
  const cy=String(new Date().getFullYear());
  const ys=[...new Set(S.tx.map(x=>x.d.slice(0,4)).concat(cy))].sort().reverse();
  ["rep-year","rep-year-e","rep-year-n"].forEach(id=>{const sel=$(id),cur=sel.value||cy;sel.innerHTML=ys.map(y=>`<option>${y}</option>`).join("");sel.value=ys.includes(cur)?cur:cy});
  $("rep-inc").innerHTML=pivot("v",INCCATS,"rep-year");$("rep-exp").innerHTML=pivot("c",CATS,"rep-year-e");renderNet();
}
$("rep-year").onchange=renderRep;$("rep-year-e").onchange=renderRep;$("rep-year-n").onchange=renderRep;

function renderNet(){
  const y=$("rep-year-n").value||String(new Date().getFullYear());
  const N={},I={};
  S.tx.forEach(x=>{if(isOpen(x)||x.d.slice(0,4)!==y)return;const m=+x.d.slice(5,7)-1,v=x.t==="v"?x.a:-x.a;N[x.c]=N[x.c]||Array(12).fill(null);N[x.c][m]=(N[x.c][m]||0)+v;I[x.c]=I[x.c]||Array(12).fill(0);if(x.t==="v")I[x.c][m]+=x.a});
  const curs=Object.keys(N).sort();
  if(!curs.length){$("rep-net").innerHTML='<span class="mut">Nicio tranzacție în '+y+'.</span>';return}
  const MN=["Ian","Feb","Mar","Apr","Mai","Iun","Iul","Aug","Sep","Oct","Noi","Dec"];
  const cell=(v,c)=>{if(v===null)return "–";const r=Math.round(v*100)/100||0;return `<span class="${r>=0?"pos":"neg"}">${fmt(r,c)}</span>`};
  const rt=(n,i)=>{if(!(i>0))return "–";const r=n/i*100;return `<span class="${r>=0?"pos":"neg"}">${r.toLocaleString("ro-RO",{maximumFractionDigits:0})}%</span>`};
  const el=doneMonths(y);
  $("rep-net").innerHTML=`<table><tr><th>Moneda</th>${MN.map(m=>`<th class="n">${m}</th>`).join("")}<th class="n">Total ${y}</th><th class="n">Medie lunară (${elLbl(el)})</th></tr>${curs.map(c=>{
    const r=N[c],inc=I[c],t=r.reduce((a,v)=>a+(v||0),0),ti=inc.reduce((a,v)=>a+v,0),av=el>0?r.slice(0,el).reduce((a,v)=>a+(v||0),0)/el:null;
    const nI=inc.slice(0,el).reduce((a,v)=>a+v,0),nN=r.slice(0,el).reduce((a,v)=>a+(v||0),0);
    return `<tr><td><b>${c}</b></td>${r.map(v=>`<td class="n">${cell(v,c)}</td>`).join("")}<td class="n"><b>${cell(t,c)}</b></td><td class="n"><i>${cell(av,c)}</i></td></tr>
    <tr><td class="mut">Rata de economisire</td>${r.map((v,i)=>`<td class="n">${v===null?"–":rt(v,inc[i])}</td>`).join("")}<td class="n"><b>${rt(t,ti)}</b></td><td class="n"><i>${el>0?rt(nN,nI):"–"}</i></td></tr>`}).join("")}</table><div class="mut" style="margin-top:6px">Rata de economisire = economia netă împărțită la venituri, în aceeași lună. Media se calculează pe lunile întregi.</div>`;
}

function setMemberMode(active){
  isMemberMode=!!active;
  document.body.classList.toggle("is-member",isMemberMode);
  try{
    if(isMemberMode)localStorage.setItem("finante_app_role","membru");
    else localStorage.removeItem("finante_app_role");
  }catch(e){}
}
const urlParams = new URLSearchParams(window.location.search);
let isMemberMode = false;

if (urlParams.get("acces") === "admin" || urlParams.has("admin")) {
  setMemberMode(false);
} else if (location.pathname.replace(/\/$/,"")==="/membru" || urlParams.has("acces") || urlParams.has("membru")) {
  setMemberMode(true);
} else {
  try {
    setMemberMode(localStorage.getItem("finante_app_role") === "membru");
  } catch(e) {}
}

function getSecPerms(){
  const s = (S.memberAccess && S.memberAccess.sections) || {};
  return {
    sum: s.sum !== undefined ? !!s.sum : (s.budgets !== false),
    txAdd: s.txAdd !== undefined ? !!s.txAdd : true,
    accountsRo: s.accountsRo !== undefined ? !!s.accountsRo : (s.accounts === true),
    budgetsRo: s.budgetsRo !== undefined ? !!s.budgetsRo : (s.budgets !== false),
    goalsRo: s.goalsRo !== undefined ? !!s.goalsRo : (s.savings === true),
    rem: s.rem !== undefined ? !!s.rem : false,
    cat: s.cat !== undefined ? !!s.cat : false,
    txList: s.txList !== undefined ? !!s.txList : true,
    investments: s.investments !== undefined ? !!s.investments : false,
    reports: s.reports !== undefined ? !!s.reports : false
  };
}

function applyMemberPermissions(){
  if(!isMemberMode)return;
  document.body.classList.add("is-member");
  const ma=S.memberAccess||defMemberAccess();
  const disEl=$("member-disabled-banner");
  if(ma.enabled===false){
    if(disEl)disEl.style.display="";
    ["sec-sum","sec-add","sec-accounts","sec-budgets","sec-networth","sec-savings","sec-goals","sec-ef","sec-rem","sec-crypto","sec-stocks","sec-cat","sec-rep-inc","sec-rep-exp","sec-rep-net","sec-list","sec-data","sec-member-admin"].forEach(id=>{
      const el=$(id);if(el)el.style.display="none";
    });
    return;
  }
  if(disEl)disEl.style.display="none";
  const sec=getSecPerms();
  const setV=(id,show)=>{const el=$(id);if(el)el.style.display=show?"":"none"};
  setV("sec-sum",sec.sum);
  setV("sec-add",sec.txAdd);
  setV("sec-accounts",sec.accountsRo);
  setV("sec-budgets",sec.budgetsRo);
  setV("sec-goals",sec.goalsRo);
  setV("sec-rem",sec.rem);
  setV("sec-cat",sec.cat);
  setV("sec-list",sec.txList);
  setV("sec-crypto",sec.investments);
  setV("sec-stocks",sec.investments);
  setV("sec-rep-inc",sec.reports);
  setV("sec-rep-exp",sec.reports);
  setV("sec-rep-net",sec.reports);
  setV("sec-networth",false);
  setV("sec-savings",false);
  setV("sec-ef",false);
  setV("sec-data",false);
  setV("sec-member-admin",false);
}

function updateMemberAccessUI(){
  if(isMemberMode)return;
  const ma=S.memberAccess||defMemberAccess();
  const sec=getSecPerms();
  if($("ma-enabled"))$("ma-enabled").checked=ma.enabled!==false;
  if($("ma-status-badge")){
    $("ma-status-badge").textContent=ma.enabled!==false?"Activ":"Oprit";
    $("ma-status-badge").style.background=ma.enabled!==false?"var(--ok)":"var(--er)";
  }
  if($("ma-link-url")){
    const base=window.location.origin+window.location.pathname;
    $("ma-link-url").value=base+"?acces=membru";
  }
  const map={
    "ma-sec-sum":"sum",
    "ma-sec-txAdd":"txAdd",
    "ma-sec-accountsRo":"accountsRo",
    "ma-sec-budgetsRo":"budgetsRo",
    "ma-sec-goalsRo":"goalsRo",
    "ma-sec-rem":"rem",
    "ma-sec-cat":"cat",
    "ma-sec-txList":"txList",
    "ma-sec-investments":"investments",
    "ma-sec-reports":"reports"
  };
  Object.keys(map).forEach(id=>{
    const el=$(id);if(el)el.checked=!!sec[map[id]];
  });
}

function initMemberAdminEvents(){
  if(isMemberMode){
    const elAdmin=$("sec-member-admin"),elData=$("sec-data");
    if(elAdmin)elAdmin.style.display="none";
    if(elData)elData.style.display="none";
    const h1=document.querySelector("header h1");
    if(h1&&!document.getElementById("ma-badge")){
      h1.insertAdjacentHTML("beforeend",' <span id="ma-badge" style="background:var(--ac);color:#fff;font-size:11px;font-weight:600;padding:2px 8px;border-radius:12px;vertical-align:middle">Membru familie</span>');
    }
    applyMemberPermissions();
    return;
  }
  const saveMA=()=>{
    S.memberAccess={
      enabled:$("ma-enabled").checked,
      sections:{
        sum:$("ma-sec-sum")?$("ma-sec-sum").checked:true,
        txAdd:$("ma-sec-txAdd")?$("ma-sec-txAdd").checked:true,
        accountsRo:$("ma-sec-accountsRo")?$("ma-sec-accountsRo").checked:true,
        budgetsRo:$("ma-sec-budgetsRo")?$("ma-sec-budgetsRo").checked:true,
        goalsRo:$("ma-sec-goalsRo")?$("ma-sec-goalsRo").checked:true,
        rem:$("ma-sec-rem")?$("ma-sec-rem").checked:true,
        cat:$("ma-sec-cat")?$("ma-sec-cat").checked:true,
        txList:$("ma-sec-txList")?$("ma-sec-txList").checked:true,
        investments:$("ma-sec-investments")?$("ma-sec-investments").checked:false,
        reports:$("ma-sec-reports")?$("ma-sec-reports").checked:false
      }
    };
    save();
    updateMemberAccessUI();
  };
  ["ma-enabled","ma-sec-sum","ma-sec-txAdd","ma-sec-accountsRo","ma-sec-budgetsRo","ma-sec-goalsRo","ma-sec-rem","ma-sec-cat","ma-sec-txList","ma-sec-investments","ma-sec-reports"].forEach(id=>{
    const el=$(id);if(el)el.onchange=saveMA;
  });
  if($("ma-copy-btn")){
    $("ma-copy-btn").onclick=async()=>{
      const url=$("ma-link-url").value;
      try{
        await navigator.clipboard.writeText(url);
        $("ma-copy-msg").textContent="✓ Link copiat în clipboard! Îl poți trimite pe WhatsApp sau SMS.";
        $("ma-copy-msg").className="pos";
      }catch(e){
        $("ma-link-url").select();
        $("ma-copy-msg").textContent="Selectează și copiază link-ul de mai sus.";
        $("ma-copy-msg").className="mut";
      }
      setTimeout(()=>{if($("ma-copy-msg"))$("ma-copy-msg").textContent=""},4000);
    };
  }
  updateMemberAccessUI();
}

let SB=null,metaT=null;const FLAG="finante-familie-sb-sync-v1",LOCAL=S.tx.slice();
let metaDirty=false,rPend=false,metaReady=false;
function showAuth(message=""){
  $("app-root").hidden=true;
  $("auth-gate").hidden=false;
  if(message)$("auth-status").textContent=message;
}
function showApp(session){
  $("auth-gate").hidden=true;
  $("app-root").hidden=false;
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
function setSyncStatus(msg){const st=$("sync");if(st)st.textContent=msg}
function statePayload(){return {bud:S.bud,rec:S.rec,sav:S.sav,fx:S.fx,fxMeta:S.fxMeta||{},eth:S.eth||{},accs:S.accs,tr:S.tr,cry:S.cry,cryF:S.cryF,stk:S.stk,stkF:S.stkF,px:S.px,cpx:S.cpx,bkAt:S.bkAt||null,hist:S.hist,goals:S.goals,ef:S.ef,rem:S.rem,taxCry:S.taxCry||"",memberAccess:S.memberAccess||defMemberAccess()}}
function jsonEqual(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function changedMeta(payload){const changes={};Object.keys(payload).forEach(k=>{if(!jsonEqual(payload[k],lastSyncedMeta[k]))changes[k]=payload[k]});return changes}
function pushMeta(){
  if(!SB||!metaReady||currentUserRole==="member"||isMemberMode)return;
  metaDirty=true;clearTimeout(metaT);
  const id=metaT=setTimeout(async()=>{
    try{
      const stateObj=statePayload(),changes=changedMeta(stateObj);
      if(!Object.keys(changes).length)return;
      const {data:nextVersion,error}=await SB.rpc("patch_app_state",{changes:changes,expected_version:metaVersion});
      if(error){
        if(error.message==="app_state_conflict"){
          const {data:latest,error:loadError}=await SB.from("app_state").select("data,version").eq("id","state").maybeSingle();
          if(loadError)throw loadError;
          if(latest){
            applyStatePayload(latest.data||{});
            Object.keys(changes).forEach(k=>{S[k]=changes[k]});
            lastSyncedMeta=latest.data||{};
            metaVersion=Number(latest.version)||0;
            try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}
            safeRender();
          }
          setSyncStatus("Setările s-au schimbat pe alt dispozitiv. Modificarea ta rămâne aici; salveaz-o din nou.");
          return;
        }
        throw error;
      }
      metaVersion=Number(nextVersion)||metaVersion+1;
      lastSyncedMeta=stateObj;
      setSyncStatus("Sincronizat cu Supabase ☁️");
    }catch(e){
      console.error("pushMeta error",e);
      setSyncStatus("Eroare la salvarea setărilor în Supabase. Modificarea rămâne doar pe acest dispozitiv.");
    }
    finally{if(metaT===id)metaDirty=false}
  },600);
}
function safeRender(){const a=document.activeElement;if(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)){rPend=true;return}render()}
document.addEventListener("focusout",()=>{if(rPend)setTimeout(()=>{const a=document.activeElement;if(!(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))){rPend=false;render()}},60)});
async function pushTx(x){
  if(!SB)return;
  try{
    const {error}=await SB.from("transactions").upsert({
      id:x.id,
      d:x.d,
      t:x.t,
      a:Number(x.a),
      c:x.c,
      acc:x.acc,
      cat:x.cat,
      n:x.n||""
    });
    if(error)throw error;
    setSyncStatus("Sincronizat cu Supabase ☁️");
  }catch(e){
    console.error("pushTx error",e);
    setSyncStatus("Eroare la salvarea tranzacției în Supabase. Modificarea rămâne doar pe acest dispozitiv.");
  }
}
async function delTx(id){
  if(!SB||currentUserRole==="member")return;
  try{
    const {error}=await SB.from("transactions").delete().eq("id",id);
    if(error)throw error;
    setSyncStatus("Sincronizat cu Supabase ☁️");
  }catch(e){
    console.error("delTx error",e);
    setSyncStatus("Eroare la ștergerea tranzacției în Supabase. Tranzacția rămâne salvată în Supabase.");
  }
}
function addTx(o){S.tx.push(o);pushTx(o)}
function applyStatePayload(m){
  if(!m||typeof m!=="object")return;
  S.fx=m.fx||S.fx;S.fxMeta=m.fxMeta||S.fxMeta;S.eth=m.eth||S.eth;
  S.accs=Array.isArray(m.accs)?m.accs:defAccs();
  S.tr=Array.isArray(m.tr)?m.tr:[];
  S.cry=Array.isArray(m.cry)?m.cry:[];
  S.cryF=Array.isArray(m.cryF)?m.cryF:[{id:"cf1",plat:"Revolut X",amt:0}];
  S.stk=Array.isArray(m.stk)?m.stk:[];
  S.stkF=Array.isArray(m.stkF)?m.stkF:[{id:"sf1",plat:"",cur:"RON",amt:0},{id:"sf2",plat:"",cur:"EUR",amt:0},{id:"sf3",plat:"",cur:"USD",amt:0}];
  S.px=Array.isArray(m.px)?m.px:[];
  S.cpx=Array.isArray(m.cpx)?m.cpx:[];
  S.bkAt=m.bkAt||null;
  S.hist=Array.isArray(m.hist)?m.hist:[];
  S.goals=Array.isArray(m.goals)?m.goals:[];
  S.ef=m.ef||{months:6,src:null};
  S.rem=Array.isArray(m.rem)?m.rem:[];
  S.taxCry=m.taxCry||"";
  S.bud=m.bud||{};
  S.rec=m.rec||{amt:0,cur:"RON",acc:"Cash",day:1};
  S.sav=Array.isArray(m.sav)?m.sav:[];
  S.memberAccess=m.memberAccess||defMemberAccess();
  if($("fx-eur"))$("fx-eur").value=S.fx.EUR||"";
  if($("fx-usd"))$("fx-usd").value=S.fx.USD||"";
  migrate();
  if(currentUserRole!=="member"){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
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
    showApp(sessionData.session);
    SB.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||!session)showAuth();
    });
    setSyncStatus("Se conectează la Supabase…");

    // 0. Resolve server-enforced family role
    const {data:roleRow,error:roleErr}=await SB.from("family_members").select("role").eq("user_id",sessionData.session.user.id).maybeSingle();
    if(!roleErr&&roleRow&&roleRow.role){
      currentUserRole=roleRow.role;
      if(currentUserRole==="member"){
        setMemberMode(true);
        try{localStorage.removeItem(KEY)}catch(e){}
        S.tx=[];S.sav=[];S.cry=[];S.stk=[];S.hist=[];
        initMemberAdminEvents();
      }
    }

    const loadTransactions=async()=>{
      const {data:txData,error:txErr}=await SB.from("transactions").select("*");
      if(txErr){
        if(currentUserRole==="member"){S.tx=[];return}
        throw txErr;
      }
      if(currentUserRole!=="member"){
        let done=false;try{done=localStorage.getItem(FLAG)==="1"}catch(e){}
        if(!done&&LOCAL.length>0){
          const existingIds=new Set((txData||[]).map(x=>x.id));
          for(const lx of LOCAL){
            if(!existingIds.has(lx.id)){
              txData.push(lx);
              await pushTx(lx);
            }
          }
          try{localStorage.setItem(FLAG,"1")}catch(e){}
        }
      }
      S.tx=(txData||[]).map(r=>({id:r.id,d:r.d,t:r.t,a:parseFloat(r.a),c:r.c,acc:r.acc,cat:r.cat,n:r.n||""}));
      if(currentUserRole!=="member"){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
      safeRender();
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
      if(!stErr&&stateRow&&stateRow.data){
        applyStatePayload(stateRow.data);
        lastSyncedMeta=stateRow.data||{};
        metaVersion=Number(stateRow.version)||0;
        metaReady=true;
        applyMemberPermissions();updateMemberAccessUI();
        safeRender();
        if(!fxTried){fxTried=true;fxUpdate(false)}
      }else{
        metaReady=true;
        pushMeta();
      }
    };

    // 1. Initial transactions & state load
    await loadTransactions();
    await loadState();
    setSyncStatus("Sincronizat cu Supabase ☁️");

    // 2. Realtime subscriptions
    SB.channel("rt-tx")
      .on("postgres_changes",{event:"*",schema:"public",table:"transactions"},payload=>{
        if(payload.eventType==="INSERT"){
          const row={id:payload.new.id,d:payload.new.d,t:payload.new.t,a:parseFloat(payload.new.a),c:payload.new.c,acc:payload.new.acc,cat:payload.new.cat,n:payload.new.n||""};
          if(!S.tx.some(x=>x.id===row.id)){S.tx.push(row);if(currentUserRole!=="member"){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}safeRender()}
        }else if(payload.eventType==="UPDATE"){
          const row={id:payload.new.id,d:payload.new.d,t:payload.new.t,a:parseFloat(payload.new.a),c:payload.new.c,acc:payload.new.acc,cat:payload.new.cat,n:payload.new.n||""};
          const idx=S.tx.findIndex(x=>x.id===row.id);
          if(idx!==-1){S.tx[idx]=row;if(currentUserRole!=="member"){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}safeRender()}
        }else if(payload.eventType==="DELETE"){
          S.tx=S.tx.filter(x=>x.id!==payload.old.id);
          if(currentUserRole!=="member"){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}safeRender();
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
    setSyncStatus("Eroare conexiune Supabase; folosim date locale");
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
$("reset-go").onclick=()=>{
  const v=$("reset-txt").value.trim().toUpperCase().replace(/[ȘŞ]/g,"S");
  if(v!=="STERGE"){$("reset-msg").textContent="Scrie ȘTERGE ca să confirmi.";return}
  S.tx.forEach(x=>delTx(x.id));
  S.tx=[];S.bud={};S.rec={amt:0,cur:"RON",acc:"Cash",day:1};S.fx={EUR:0,USD:0};S.eth={};S.fxMeta=null;S.cry=[];S.stk=[];S.px=[];S.cpx=[];S.hist=[];S.goals=[];S.ef={months:6,src:null};S.rem=[];S.taxCry="";S.accs=defAccs();S.tr=[];S.cryF=[{id:"cf1",plat:"Revolut X",amt:0}];S.stkF=["RON","EUR","USD"].map((c,i)=>({id:"sf"+(i+1),plat:"",cur:c,amt:0}));
  S.sav=[];
  $("fx-eur").value="";$("fx-usd").value="";
  resetEdit();$("reset-box").style.display="none";save();render();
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

let fxTried=false,fxBusy=false,fxMsg="";
function bucDate(ms){return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Bucharest",year:"numeric",month:"2-digit",day:"2-digit"}).format(ms)}
function bucH(ms){return parseInt(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Bucharest",hour:"2-digit",hourCycle:"h23"}).format(ms),10)}
function at19(ds){const a=ds.split("-").map(Number);let t=Date.UTC(a[0],a[1]-1,a[2],17);t+=(19-bucH(t))*3600000;return t}
function last19(now){let t=at19(bucDate(now));if(t>now){const a=bucDate(now).split("-").map(Number);t=at19(new Date(Date.UTC(a[0],a[1]-1,a[2]-1)).toISOString().slice(0,10))}return t}
function showFxSt(){const m=S.fxMeta||{},st=$("fx-st");
  st.textContent=fxMsg||(m.rateTs?"Curs de piață din "+new Intl.DateTimeFormat("ro-RO",{timeZone:"Europe/Bucharest",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(m.rateTs):(m.manual?"Cursuri introduse manual.":""))}
async function fxUpdate(force){
  if(fxBusy)return;
  if(!force&&S.fxMeta&&S.fx.EUR>0&&S.fx.USD>0&&(S.fxMeta.checked||0)>=last19(Date.now())){showFxSt();return}
  fxBusy=true;fxLast=Date.now();fxMsg="Se conectează la Twelve Data…";showFxSt();
  try{
    const crypto=[...new Set(S.cry.filter(c=>c.coin&&!sold(c)).map(c=>String(c.coin).trim().toUpperCase()).filter(Boolean))];
    const stocks=[...new Set(S.stk.filter(s=>s.sym&&!sold(s)).map(s=>String(s.sym).trim().toUpperCase()).filter(Boolean))];
    const query=new URLSearchParams({crypto:crypto.join(","),stocks:stocks.join(",")});
    const {data:sessionData,error:sessionError}=await SB.auth.getSession();
    if(sessionError||!sessionData.session)throw Object.assign(new Error(),{code:"unauthorized"});
    const response=await fetch("/api/market-data?"+query.toString(),{headers:{Authorization:"Bearer "+sessionData.session.access_token}});
    const data=await response.json();
    if(data.error==="twelve_data_key_missing")throw Object.assign(new Error(),{code:"key_missing"});
    if(!response.ok)throw Object.assign(new Error(),{code:data.error||"provider_unavailable"});
    const eur=data.fx&&data.fx["EUR/RON"],usd=data.fx&&data.fx["USD/RON"];
    if(!(eur&&eur.rate>0&&usd&&usd.rate>0))throw Object.assign(new Error(),{code:"rates_missing"});
    S.fx={EUR:eur.rate,USD:usd.rate};
    S.fxMeta={checked:Date.now(),rateTs:Math.min(eur.timestamp||0,usd.timestamp||0)*1000||Date.now()};
    $("fx-eur").value=S.fx.EUR;$("fx-usd").value=S.fx.USD;
    const cpx=new Map((S.cpx||[]).map(p=>[p.sym,p]));
    Object.entries(data.prices.crypto||{}).forEach(([sym,row])=>cpx.set(sym,{sym,p:row.price,ts:(row.timestamp||0)*1000||Date.now()}));
    S.cpx=[...cpx.values()];
    const eth=S.cpx.find(p=>p.sym==="ETH");if(eth)S.eth={usd:eth.p,ts:eth.ts};
    const px=new Map((S.px||[]).map(p=>[p.sym,p]));
    Object.entries(data.prices.stocks||{}).forEach(([sym,row])=>px.set(sym,{sym,p:row.price,ts:(row.timestamp||0)*1000||Date.now()}));
    S.px=[...px.values()];
    const unavailable=[...Object.keys(data.errors.crypto||{}),...Object.keys(data.errors.stocks||{})];
    recalcCrypto();fxMsg=unavailable.length?"Twelve Data nu a găsit preț pentru: "+unavailable.join(", "):"";
    save();renderTot();renderSav();renderInv();
  }catch(err){
    const c=err&&err.code;
    fxMsg=c==="key_missing"?"Twelve Data nu este configurat în Vercel (lipsește cheia API).":c==="unauthorized"?"Sesiunea a expirat. Conectează-te din nou pentru actualizarea cursurilor.":c==="rate_limited"?"Limita API Twelve Data a fost atinsă; încearcă mai târziu.":"Nu am putut citi cursurile Twelve Data; verifică cheia API și planul contului.";
    showFxSt();
  }finally{fxBusy=false}
}
$("fx-now").onclick=()=>fxUpdate(true);
const _rt=renderTot;renderTot=function(){_rt();showFxSt()};

function recalcCrypto(){
  if(!(S.eth&&S.eth.usd>0))return;
  S.sav.forEach(s=>{
    if(s.id!=="rx"||!(parseFloat(s.qty)>0))return;
    const u=parseFloat(S.fx.USD)||0,e=parseFloat(S.fx.EUR)||0;
    const k=s.cur==="USD"?1:s.cur==="RON"?u:s.cur==="EUR"?(u&&e?u/e:0):0;
    if(k>0)s.val=Math.round(s.qty*S.eth.usd*k*100)/100;
  });
}

let fxLast=0;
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
function inp(id,f,v,st){return `<input class="nin" type="number" step="${st}" min="0" inputmode="decimal" value="${v||""}" data-id="${id}" data-f="${f}">`}
function txt(id,f,v){return `<input class="nin" value="${esc(v||"")}" data-id="${id}" data-f="${f}">`}
function sel(id,f,v){return `<select class="nin" data-id="${id}" data-f="${f}">${["RON","EUR","USD"].map(c=>`<option${c===v?" selected":""}>${c}</option>`).join("")}</select>`}
function dl(id){return `<button class="dl" data-id="${id}" title="Șterge">×</button>`}
function curCell(v,cur,o){const cls=v>0&&!sold(o)?(v>=num(o.buy)?" pos":" neg"):"";return `<td class="n${cls}">${v>0?fmt(v,cur):"–"}${sold(o)?'<div class="mut">nu intră în total</div>':""}</td>`}
function profit(o,cur){if(!sold(o))return '<td class="n">–</td>';const p=Math.round((num(o.sell)-num(o.buy)+num(o.div))*100)/100;return `<td class="n ${p>=0?"pos":"neg"}">${fmt(p,cur)}</td>`}
function renderInv(){
  $("cry").innerHTML=S.cry.length?`<table><tr><th>Platformă</th><th>Cantitate</th><th>Simbol</th><th>Cost de achiziție (USD)</th><th class="n">Valoare la zi (USD)</th><th>Încasat la vânzare (USD)</th><th>Dividende / venituri (USD)</th><th class="n">Profit / pierdere (USD)</th><th></th></tr>${S.cry.map(c=>`<tr><td>${txt(c.id,"plat",c.plat)}</td><td>${inp(c.id,"qty",c.qty,"0.0001")}</td><td>${txt(c.id,"coin",c.coin)}</td><td>${inp(c.id,"buy",c.buy,"0.01")}</td>${curCell(num(c.qty)*cpOf(c.coin),"USD",c)}<td>${inp(c.id,"sell",c.sell,"0.01")}</td><td>${inp(c.id,"div",c.div,"0.01")}</td>${profit(c,"USD")}<td>${dl(c.id)}</td></tr>`).join("")}</table><div class="mut" style="margin-top:6px">${(S.cpx&&S.cpx.length)?"Prețuri: "+S.cpx.map(p=>esc(p.sym)+" "+fmt(p.p,"USD")).join(" · "):"Prețurile apar după actualizarea cursului."}</div>`:'<span class="mut">Nicio investiție crypto adăugată.</span>';
  $("cryF").innerHTML=S.cryF.length?`<table><tr><th>Platformă</th><th>Sumă (USD)</th><th></th></tr>${S.cryF.map(f=>`<tr><td>${txt(f.id,"plat",f.plat)}</td><td>${inp(f.id,"amt",f.amt,"0.01")}</td><td>${dl(f.id)}</td></tr>`).join("")}</table>`:'<span class="mut">Niciun rând.</span>';
  $("stk").innerHTML=S.stk.length?`<table><tr><th>Platformă</th><th>Simbol</th><th>Nr. acțiuni</th><th>Valută</th><th>Cost de achiziție</th><th class="n">Valoare la zi</th><th>Încasat la vânzare</th><th>Dividende / venituri</th><th class="n">Profit / pierdere</th><th></th></tr>${S.stk.map(s=>`<tr><td>${txt(s.id,"plat",s.plat)}</td><td>${txt(s.id,"sym",s.sym)}</td><td>${inp(s.id,"qty",s.qty,"0.0001")}</td><td>${sel(s.id,"cur",s.cur)}</td><td>${inp(s.id,"buy",s.buy,"0.01")}</td>${curCell(num(s.qty)*pxOf(s.sym),s.cur,s)}<td>${inp(s.id,"sell",s.sell,"0.01")}</td><td>${inp(s.id,"div",s.div,"0.01")}</td>${profit(s,s.cur)}<td>${dl(s.id)}</td></tr>`).join("")}</table>${S.px&&S.px.length?'<div class="mut" style="margin-top:6px">Prețuri: '+S.px.map(p=>esc(p.sym)+" "+fmt(p.p,"").trim()).join(" · ")+"</div>":""}`:'<span class="mut">Nicio investiție în acțiuni adăugată.</span>';
  $("stkF").innerHTML=S.stkF.length?`<table><tr><th>Platformă</th><th>Valută</th><th>Sumă</th><th></th></tr>${S.stkF.map(f=>`<tr><td>${txt(f.id,"plat",f.plat)}</td><td>${sel(f.id,"cur",f.cur)}</td><td>${inp(f.id,"amt",f.amt,"0.01")}</td><td>${dl(f.id)}</td></tr>`).join("")}</table>`:'<span class="mut">Niciun rând.</span>';
  renderCharts();
  renderTot();
}
function needPx(){return S.stk.some(s=>s.sym&&!sold(s)&&!pxOf(s.sym))||S.cry.some(c=>c.coin&&!sold(c)&&!cpOf(c.coin))}
function afterInv(){renderInv();if(needPx()&&Date.now()-fxLast>20000)fxUpdate(true)}
function bindList(el,get){
  el.onchange=e=>{const i=e.target.closest("[data-f]");if(!i)return;const o=get().find(z=>z.id===i.dataset.id);if(!o)return;const f=i.dataset.f;
    o[f]=i.type==="number"?(parseFloat(i.value)||0):((f==="sym"||f==="coin")?i.value.trim().toUpperCase():i.value);save();afterInv()};
  el.onclick=e=>{const b=e.target.closest("button.dl");if(!b)return;
    if(b.dataset.arm){const a=get(),k=a.findIndex(z=>z.id===b.dataset.id);if(k>=0)a.splice(k,1);save();renderInv();return}
    b.dataset.arm="1";b.textContent="Sigur?";b.style.fontSize="13px";
    setTimeout(()=>{if(b.isConnected){delete b.dataset.arm;b.textContent="×";b.style.fontSize=""}},3000)};
}
bindList($("cry"),()=>S.cry);bindList($("cryF"),()=>S.cryF);bindList($("stk"),()=>S.stk);bindList($("stkF"),()=>S.stkF);
const clr=ids=>ids.forEach(i=>{$(i).value=""});
$("cr-add").onclick=()=>{if(!$("cr-coin").value.trim())return;S.cry.push({id:uid(),plat:$("cr-plat").value.trim(),qty:num($("cr-qty").value),coin:$("cr-coin").value.trim().toUpperCase(),buy:num($("cr-buy").value),sell:0});clr(["cr-plat","cr-qty","cr-coin","cr-buy"]);save();afterInv()};
$("cf-add").onclick=()=>{S.cryF.push({id:uid(),plat:$("cf-plat").value.trim(),amt:num($("cf-amt").value)});clr(["cf-plat","cf-amt"]);save();renderInv()};
$("st-add").onclick=()=>{const sym=$("st-sym").value.trim().toUpperCase();if(!sym)return;S.stk.push({id:uid(),plat:$("st-plat").value.trim(),sym:sym,qty:num($("st-qty").value),cur:$("st-cur").value,buy:num($("st-buy").value),sell:0});clr(["st-plat","st-sym","st-qty","st-buy"]);save();afterInv()};
$("sf-add").onclick=()=>{S.stkF.push({id:uid(),plat:$("sf-plat").value.trim(),cur:$("sf-cur").value,amt:num($("sf-amt").value)});clr(["sf-plat","sf-amt"]);save();renderInv()};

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
function bkMsg(t,err){const m=$("bk-msg");m.textContent=t;m.className=err?"neg":"mut"}
async function saveFile(name,text,mid){
  const say=(t,e)=>{if(mid){const m=$(mid);m.textContent=t;m.className=e?"neg":"mut"}else bkMsg(t,e)};
  try{
    const blob=new Blob([text],{type:"text/plain;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download=name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    say("Fișierul "+name+" a fost descărcat.");
    return true;
  }catch(e){
    if(mid){say("Salvarea fișierului nu a reușit.",true);return false}
    $("bk-text").value=text;$("bk-text").parentElement.open=true;
    say("Copiază textul din caseta de mai jos și păstrează-l într-un fișier "+name+".");
    return true;
  }
}
function bkData(){return {app:"finante-familie",v:1,at:new Date().toISOString(),data:{tx:S.tx,bud:S.bud,fx:S.fx,fxMeta:S.fxMeta||{},eth:S.eth||{},cry:S.cry,cryF:S.cryF,stk:S.stk,stkF:S.stkF,px:S.px,cpx:S.cpx,hist:S.hist,goals:S.goals,ef:S.ef,rem:S.rem,taxCry:S.taxCry,sav:S.sav,accs:S.accs,tr:S.tr}}}
$("bk-exp").onclick=async()=>{const ok=await saveFile("finante-familie-copie-"+today()+".json",JSON.stringify(bkData(),null,1));if(ok){S.bkAt=Date.now();save();render()}};
let bkPending=null;
function bkParse(text){
  let o;try{o=JSON.parse(text)}catch(e){return null}
  if(!o||o.app!=="finante-familie"||!o.data||!Array.isArray(o.data.tx))return null;
  const d=o.data,arr=a=>Array.isArray(a)?a:[];
  const tx=[];let bad=0;
  d.tx.forEach(x=>{
    if(x&&/^\d{4}-\d{2}-\d{2}$/.test(x.d)&&(x.t==="v"||x.t==="c")&&Number(x.a)>0&&typeof x.c==="string"&&typeof x.acc==="string"&&typeof x.cat==="string")
      tx.push({id:(typeof x.id==="string"&&x.id)?x.id:uid(),d:x.d,t:x.t,a:Number(x.a),c:x.c,acc:x.acc,cat:x.cat,who:"",n:typeof x.n==="string"?x.n:""});
    else bad++;
  });
  return {tx:tx,bad:bad,bud:(d.bud&&typeof d.bud==="object")?d.bud:{},fx:d.fx||{EUR:0,USD:0},fxMeta:d.fxMeta||{},eth:d.eth||{},cry:arr(d.cry),cryF:arr(d.cryF),stk:arr(d.stk),stkF:arr(d.stkF),px:arr(d.px),cpx:arr(d.cpx),hist:arr(d.hist),goals:arr(d.goals),ef:d.ef||{months:6,src:null},rem:arr(d.rem),taxCry:d.taxCry||"",sav:arr(d.sav),accs:Array.isArray(d.accs)?d.accs:defAccs(),tr:Array.isArray(d.tr)?d.tr:[]};
}
function bkAsk(text){
  const p=bkParse(text);
  if(!p){bkMsg("Conținutul nu e o copie de rezervă validă a aplicației.",true);return}
  bkPending=p;
  $("bk-conf-t").textContent="Copia conține "+p.tx.length+" tranzacții, "+p.sav.length+" economii, "+p.cry.length+" poziții crypto și "+p.stk.length+" poziții în acțiuni"+(p.bad?" ("+p.bad+" tranzacții invalide au fost ignorate)":"")+". Importul înlocuiește toate datele curente.";
  $("bk-conf").style.display="";bkMsg("");
}
$("bk-file").onchange=e=>{const f=e.target.files[0];if(!f)return;const rd=new FileReader();rd.onload=()=>bkAsk(String(rd.result));rd.onerror=()=>bkMsg("Nu am putut citi fișierul.",true);rd.readAsText(f);e.target.value=""};
$("bk-paste").onclick=()=>bkAsk($("bk-text").value);
$("bk-no").onclick=()=>{bkPending=null;$("bk-conf").style.display="none"};
$("bk-go").onclick=()=>{
  const p=bkPending;if(!p)return;
  const keep=new Set(p.tx.map(x=>x.id));
  S.tx.forEach(x=>{if(!keep.has(x.id))delTx(x.id)});
  S.tx=p.tx;p.tx.forEach(pushTx);
  S.bud=p.bud;S.fx=p.fx;S.fxMeta=p.fxMeta;S.eth=p.eth;S.cry=p.cry;S.cryF=p.cryF;S.stk=p.stk;S.stkF=p.stkF;S.px=p.px;S.cpx=p.cpx;S.hist=p.hist;S.goals=p.goals;S.ef=p.ef;S.rem=p.rem;S.taxCry=p.taxCry;S.sav=p.sav;S.accs=p.accs;S.tr=p.tr;migrate();
  $("fx-eur").value=S.fx.EUR||"";$("fx-usd").value=S.fx.USD||"";
  bkPending=null;$("bk-conf").style.display="none";
  save();render();bkMsg("Copia a fost importată: "+p.tx.length+" tranzacții.");
};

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
  if(S.accs.some(r=>r.acc.toLowerCase()===raw.toLowerCase()&&r.cur===cur)){m.textContent="Există deja acest cont în "+cur+".";return}
  S.accs.push({id:uid(),acc:raw,cur:cur,type:cash?"cash":"bank",open:num($("ac-open").value)});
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
  if(i>=0)S.tr[i]=o;else S.tr.push(o);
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

const MNS=["Ianuarie","Februarie","Martie","Aprilie","Mai","Iunie","Iulie","August","Septembrie","Octombrie","Noiembrie","Decembrie"];
function csvq(v){return '"'+String(v).replace(/"/g,'""')+'"'}
function nf(n){return String(Math.round(n*100)/100).replace(".",",")}
function pivotCsv(type,cats,y){
  const txs=S.tx.filter(x=>x.t===type&&!isOpen(x)&&x.d.slice(0,4)===y);
  const curs=[...new Set(txs.map(x=>x.c))].sort();
  if(!curs.length)return null;
  const out=[],el=doneMonths(y),av=a=>el>0?nf(a.slice(0,el).reduce((q,v)=>q+v,0)/el):"";
  curs.forEach(c=>{
    out.push(csvq("Moneda")+";"+csvq(c));
    out.push([csvq("Categorie")].concat(MNS.map(csvq),csvq("Total "+y),csvq("Medie lunară ("+elLbl(el)+")")).join(";"));
    const keys=[...new Set(cats.concat(txs.map(x=>x.cat)))],tot=Array(12).fill(0);
    keys.forEach(k=>{const row=Array(12).fill(0);txs.forEach(x=>{if(x.c===c&&x.cat===k)row[+x.d.slice(5,7)-1]+=x.a});
      const sum=row.reduce((a,v)=>a+v,0);if(!sum)return;row.forEach((v,i)=>{tot[i]+=v});
      out.push([csvq(k)].concat(row.map(nf),nf(sum),av(row)).join(";"))});
    out.push([csvq("Total")].concat(tot.map(nf),nf(tot.reduce((a,v)=>a+v,0)),av(tot)).join(";"));out.push("");
  });
  return out.join("\n");
}
function netCsv(y){
  const N={},I={};
  S.tx.forEach(x=>{if(isOpen(x)||x.d.slice(0,4)!==y)return;const m=+x.d.slice(5,7)-1,v=x.t==="v"?x.a:-x.a;N[x.c]=N[x.c]||Array(12).fill(0);N[x.c][m]+=v;I[x.c]=I[x.c]||Array(12).fill(0);if(x.t==="v")I[x.c][m]+=x.a});
  const curs=Object.keys(N).sort();if(!curs.length)return null;
  const out=[],el=doneMonths(y),av=a=>el>0?nf(a.slice(0,el).reduce((q,v)=>q+v,0)/el):"";
  const pc=(n,i)=>i>0?nf(n/i*100):"";
  curs.forEach(c=>{
    out.push(csvq("Moneda")+";"+csvq(c));
    out.push([csvq("Economie netă")].concat(MNS.map(csvq),csvq("Total "+y),csvq("Medie lunară ("+elLbl(el)+")")).join(";"));
    const r=N[c],inc=I[c];
    out.push([csvq(y)].concat(r.map(nf),nf(r.reduce((a,v)=>a+v,0)),av(r)).join(";"));
    out.push([csvq("Rata de economisire (%)")].concat(r.map((v,i)=>pc(v,inc[i])),pc(r.reduce((a,v)=>a+v,0),inc.reduce((a,v)=>a+v,0)),el>0?pc(r.slice(0,el).reduce((a,v)=>a+v,0),inc.slice(0,el).reduce((a,v)=>a+v,0)):"").join(";"));
    out.push("");
  });
  return out.join("\n");
}
async function expRep(kind){
  const y=$(kind==="exp"?"rep-year-e":kind==="net"?"rep-year-n":"rep-year").value||String(new Date().getFullYear()),mid="exp-"+kind+"-m";
  const csv=kind==="inc"?pivotCsv("v",INCCATS,y):kind==="exp"?pivotCsv("c",CATS,y):netCsv(y);
  if(!csv){const m=$(mid);m.textContent="Nu sunt date de exportat.";m.className="mut";return}
  const name=kind==="inc"?"venituri-"+y+".csv":kind==="exp"?"cheltuieli-"+y+".csv":"economie-neta-"+y+".csv";
  await saveFile(name,"\ufeff"+csv,mid);
}
$("exp-inc").onclick=()=>expRep("inc");$("exp-exp").onclick=()=>expRep("exp");$("exp-net").onclick=()=>expRep("net");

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
  const rows=[["data","tip","suma","moneda","cont","categorie","nota"]].concat(S.tx.map(x=>[x.d,x.t==="v"?"venit":"cheltuiala",x.a,x.c,x.acc,x.cat,x.n]));
  saveFile("finante-familie.csv","\ufeff"+rows.map(r=>r.map(q).join(",")).join("\n"));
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
