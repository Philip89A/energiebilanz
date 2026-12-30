// Seiten der Energiebilanz. Die render*-Funktionen sind aus reference/energiebilanz_v0.14.html übernommen
// (zweiter <script>-Block), die Rechenfunktionen kommen aus calc.js. Geändert gegenüber der Referenz:
//  - S/A kommen aus setModel(), Ansicht und UI-Auswahl (S.view, S.ui) je Gerät im localStorage
//  - private Details in Texten (Anbieter, Daten, Geräteaufbau) durch Werte aus den Daten oder neutral ersetzt
//  - Bearbeiten (v0.5): Handler der Referenz, jede Änderung wird als einzelner Datensatz nach Supabase geschrieben
import { createCalc, shiftYear, weekKey, monthEnd, carBucket, toDb, tarifRechner, parseBoniNote, ausbauRechner, AUSBAU_DEFAULTS, abschlagEmpty, tariffEmpty, movingAvgN, movingAvg, offerSums, offerShare, offerBookingRows, OFFER_DUES, OFFER_ALLOC } from './calc.js?v=0.76.0';
import { parseNum } from './queue.js?v=0.76.0';
import { geocode, fetchDays, fetchForecast } from './weather.js?v=0.76.0';
import { parseTapoCsv, tapoDeviceName, parseMerossSheets, monthRows, diffDevice, parseClimateCsv, goveeRoomName } from './import.js?v=0.76.0';
import { parseHpCsv, hpSum } from './hp.js?v=0.76.0';
import { explainAll } from './explain.js?v=0.76.0';
import { fetchGridCo2 } from './gridco2.js?v=0.76.0';
import { fetchGridPrice } from './gridprice.js?v=0.76.0';
import { DYN_DEFAULTS } from './dyn.js?v=0.76.0';
const hpSumOne = r => hpSum([r]);

let S = null, A = null, C = null;
const VIEW_KEY = 'eb_view_v1';
const VIEW_DEFAULTS = { view: { mode: 'all', key: '', from: '', to: '', cmp: 'none', cfrom: '', cto: '' },
  ui: { meterFilter: 'all', yoyGroup: 'wp', logCar: 'tavascan', logGran: 'month' } };
function loadView() {
  let v = {};
  try { v = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}'); } catch (e) { v = {}; }
  const ui = { ...VIEW_DEFAULTS.ui, ...(v.ui || {}) };
  if (!ui.log69) { ui.logCar = 'tavascan'; ui.log69 = true; }   // v0.69: Auswertung startet einmalig mit dem Tavascan
  return { view: { ...VIEW_DEFAULTS.view, ...(v.view || {}) }, ui };
}
// Referenz: persist() speicherte alles. Hier: Ansicht je Gerät in localStorage, Parameter (battery, pv, amort, cars)
// verzögert nach Supabase, Rechenmodell neu aufbauen. Einzelne Datensätze schreibt write()/remove().
let store = null;              // { saveRow, deleteRow, saveSettings, reload } aus app.js
export function setStore(s) { store = s; }
let settingsJson = null, settingsTimer = null;
function persist() {
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({ view: S.view, ui: S.ui })); } catch (e) { /* privat/voll */ }
  refreshCalc();
  const data = toDb.settings(S), json = JSON.stringify(data);
  if (json !== settingsJson) {
    settingsJson = json;
    clearTimeout(settingsTimer);
    setSaveState('Änderung …');
    settingsTimer = setTimeout(() => track(store.saveSettings(data)), 700);
  }
}
function refreshCalc() { C = createCalc(S); A = C.A; }
function setSaveState(t) { const e = document.getElementById('save-state'); if (e) e.textContent = t; }
let pending = 0;
// Ergebnis: 'saved' (in Supabase), 'queued' (offline vorgemerkt) oder 'error'
async function track(promise) {
  pending++; setSaveState('Speichert …');
  try {
    const r = await promise;
    if (--pending === 0) setSaveState(r === 'readonly' ? 'Nur lesen' : r === 'queued' ? 'Offline gespeichert' : 'Gespeichert');
    return r === 'queued' ? 'queued' : 'saved';
  } catch (err) {
    pending--; setSaveState('Fehler');
    $("main").insertAdjacentHTML("afterbegin", flag("Speichern fehlgeschlagen: " + esc(err.message) + " Der Stand aus der Datenbank wird neu geladen."));
    store.reload();
    return 'error';
  }
}
// Einzelnen Datensatz schreiben bzw. löschen (kind wie in db.js), danach neu rechnen
function write(kind, obj) { if (!obj.id && kind !== 'reading') obj.id = crypto.randomUUID(); refreshCalc(); return track(store.saveRow(kind, toDb[kind](obj))); }
function remove(kind, obj) { refreshCalc(); return track(store.deleteRow(kind, toDb[kind](obj))); }

export function setModel(state) {
  const v = loadView();
  S = { ...state, view: v.view, ui: v.ui };
  C = createCalc(S);
  A = C.A;
  settingsJson = JSON.stringify(toDb.settings(S));
}
export const hasModel = () => !!C;

/* ---------- Rechenfunktionen aus calc.js (Namen wie in der Referenz) ---------- */
const today = () => new Date().toISOString().slice(0, 10);
const IMPORT_START = () => C.IMPORT_START();
const sumRange = (...a) => C.sumRange(...a);
const last12 = () => C.last12();
const groupSeries = g => C.groupSeries(g);
const waterStatsOf = (f, t) => C.waterStats(f, t);
const C_ = new Proxy({}, { get: (_, k) => C[k] });   // v0.30: Rechenkern, wo C lokal überdeckt ist   // v0.25; in renderFinance ist C überdeckt
const tariffAt = (g, d) => C.tariffAt(g, d);
const currentTariff = g => C.currentTariff(g);
const costs = (...a) => C.costs(...a);
const last365Cost = g => C.last365Cost(g);
const pvSavings = (f, t) => C.pvSavings(f, t);
const lastDataDay = () => C.lastDataDay();
const firstDataDay = () => C.firstDataDay();
const periodOf = (...a) => C.periodOf(...a);
const periodKeys = m => C.periodKeys(m);
const currentPeriods = () => C.currentPeriods(S.view);
const metrics = (f, t) => C.metrics(f, t);
const ankerSeries = (keys, from, to, g) => { const s = C.ankerSeries(keys, from, to, g); return { ...s, labels: s.ks.map(k => bucketLabel(k, s.g)) }; };
const amortTimeline = () => C.amortTimeline();
const abschlagCheck = g => C.abschlagCheck(g, today());
const odoPoints = car => C.odoPoints(car);
const kmDaily = car => C.kmDaily(car);
const carCostItems = car => C.carCostItems(car);
const fuelStats = () => C.fuelStats();
const fuelPrice = n => C.fuelPrice(n);
const carCalc = () => C.carCalc(today());
const finData = (f, t) => C.finData(f, t, today());
// Break-even einheitlich aus der Amortisations-Rechnung (v0.7; vorher drei verschiedene Rechnungen)
function breakEven() {
  const tl = C.amortTimeline(); if (!tl.be) return null;
  const yrsFrom = (a, b) => (new Date(b + "-01") - new Date(a + "-01")) / 864e5 / 365.25;
  return { be: tl.be, total: yrsFrom(tl.startK, tl.be), rest: Math.max(0, yrsFrom(today().slice(0, 7), tl.be)) };
}

const DAY = 86400000;
const toD = s => new Date(s+"T00:00:00Z");
const iso = d => d.toISOString().slice(0,10);
const addDays = (s,n) => iso(new Date(toD(s).getTime()+n*DAY));
const diffDays = (a,b) => Math.round((toD(b)-toD(a))/DAY);
const nf = (v,d=0) => (v==null||!isFinite(v)) ? "–" : v.toLocaleString("de-DE",{minimumFractionDigits:d,maximumFractionDigits:d});
const eur = (v,d=0) => nf(v,d)+" €";
const kwh = (v,d=0) => nf(v,d)+" kWh";
const pct = (v,d=0) => nf(v*100,d)+" %";
const dde = s => s ? s.slice(8,10)+"."+s.slice(5,7)+"."+s.slice(0,4) : "–";
const monthKey = s => s.slice(0,7);
const monthLabel = k => ["Jan","Feb","Mär","Apr","Mai","Jun","Jul","Aug","Sep","Okt","Nov","Dez"][+k.slice(5,7)-1]+" "+k.slice(2,4);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const $ = id => document.getElementById(id);
function esc(s){ return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function kpi(v,l,s){ return `<div class="panel kpi"><div class="v">${v}</div><div class="l">${l}</div>${s?`<div class="s">${s}</div>`:""}</div>`; }
function flag(t,info){ return `<div class="flag${info?" info":""}">${t}</div>`; }

const PERIOD_PAGES = ["p-overview","p-fin","p-pv","p-batt","p-meter","p-hp","p-rel","p-co2","p-cost","p-tarif","p-ausbau","p-log"];
// v0.16: Zeitraum für Listen und Fahrzeugdaten; „Gesamter Zeitraum“ filtert nicht (Einträge können außerhalb der Energiedaten liegen)
function periodSel(){ const {P,C:Cp}=currentPeriods(), all=S.view.mode==="all"; return {P,Cp,all,inP:d=>all||(d>=P.from&&d<=P.to),inC:d=>!!Cp&&d>=Cp.from&&d<=Cp.to}; }
const MON = ["Jan","Feb","Mär","Apr","Mai","Jun","Jul","Aug","Sep","Okt","Nov","Dez"];

function keyLabel(mode,k){ return mode==="quarter" ? `Q${k.slice(6)} ${k.slice(0,4)}` : mode==="month" ? `${MON[+k.slice(5,7)-1]} ${k.slice(0,4)}` : k; }

function renderPeriodBar(){
  const bar=$("period-bar"); bar.hidden = !PERIOD_PAGES.includes(current); if(bar.hidden) return;
  const v=S.view;
  const keys = periodKeys(v.mode);
  if(["year","quarter","month"].includes(v.mode) && !keys.includes(v.key)) v.key = keys[0];
  $("pb-mode").value=v.mode; $("pb-cmp").value=v.cmp;
  $("pb-key").innerHTML = keys.map(k=>`<option value="${k}" ${k===v.key?"selected":""}>${keyLabel(v.mode,k)}</option>`).join("");
  $("pb-keywrap").hidden = !["year","quarter","month"].includes(v.mode);
  $("pb-cust").hidden = v.mode!=="custom"; $("pb-from").value=v.from||""; $("pb-to").value=v.to||"";
  $("pb-ccust").hidden = v.cmp!=="custom"; $("pb-cfrom").value=v.cfrom||""; $("pb-cto").value=v.cto||"";
  const {P,C}=currentPeriods(), m=metrics(P.from,P.to);
  let info=`<b>${esc(P.label)}</b>`; if(C) info+=` verglichen mit <b>${esc(C.label)}</b>`;
  const cov=[]; if(m.ankDays<m.days) cov.push(`Anker-Daten für ${m.ankDays} von ${m.days} Tagen`);
  if(m.asDays<m.days) cov.push(`Zählerdaten Allgemeinstrom für ${m.asDays} Tage`);
  if(C){ const mc=metrics(C.from,C.to); if(mc.ankDays<mc.days) cov.push(`Vergleich: Anker-Daten für ${mc.ankDays} von ${mc.days} Tagen`); }
  $("pb-info").innerHTML = info + (cov.length?` <span class="pill">${cov.join(", ")}</span>`:"");
}

/* ---------- Kennzahlen je Zeitraum ---------- */

const METRIC_ROWS = [
  ["Erzeugung","gen","kwh",1],["Selbst genutzter Solarstrom","use","kwh",1],["Eigenverbrauchsquote","evq","pct",1],
  ["Autarkie Anker-Messkreis","aut","pct",1],["Eingespeist","feed","kwh",0],
  ["Speicher entladen","bdis","kwh",1],["Speicherwirkungsgrad","eff","pct",1],["Vollzyklen","cyc","n1",1],["Tage mit vollem Speicher","full","n0",0],
  ["Vermiedene Netzkosten","sav","eur",1],["Wert des Speichers","battVal","eur",1],
  ["Allgemeinstrom aus dem Netz","asKwh","kwh",-1],["Allgemeinstrom gesamt (Netz + PV)","asTotal","kwh",-1],["PV-Anteil am Allgemeinstrom","pvShare","pct",1],
  ["Wärmepumpe","wpKwh","kwh",-1],["Gesamtverbrauch Haus","house","kwh",-1],
  ["Stromkosten Allgemeinstrom","asEur","eur",-1],["Stromkosten Wärmepumpe","wpEur","eur",-1]
];
function fmtM(v,f){ if(v==null||!isFinite(v)) return "–"; return f==="kwh"?kwh(v):f==="eur"?eur(v):f==="pct"?pct(v,1):f==="n1"?nf(v,1):nf(v); }
function deltaHtml(a,b,f,dir){
  if(a==null||b==null||!isFinite(a)||!isFinite(b)) return {abs:"–",rel:"–",col:"inherit"};
  const d=a-b, rel = f==="pct" ? null : (Math.abs(b)>Math.abs(a)*0.02 && b!==0 ? d/Math.abs(b) : null);
  const good = dir===0 ? null : (d*dir>0);
  const col = good===null||Math.abs(d)<1e-9 ? "inherit" : good ? "var(--ok)" : "var(--warn)";
  const absS = f==="pct" ? `${d>=0?"+":"−"}${nf(Math.abs(d)*100,1)} Pp.` : (d>=0?"+":"")+fmtM(d,f).replace(/^-/,"−");
  return {abs:absS, rel: rel==null?"–":`${rel>=0?"+":"−"}${nf(Math.abs(rel)*100,1)} %`, col};
}
// v0.76: Vor dem Smart Meter (IMPORT_START) war die Einspeisung nicht messbar – Anker zählte alles, was die Solarbank
// abgab, als im Haus genutzt. Diese Kennzahlen sind für Zeiträume davor überschätzt.
const PRE_SM = new Set(["use","evq","sav","battVal","pvShare","asTotal","house"]);
function preSmInfo(){ const {P,C:Cp}=currentPeriods(), is=IMPORT_START(), p=P.from<is, c=!!Cp&&Cp.from<is; return {is, p, c, any:p||c}; }
const preSmText = i => `${i.p?"Zeitraum":"Vergleich"} reicht vor den Smart Meter (${dde(i.is)}): Einspeisung nicht gemessen, Eigenverbrauch überschätzt`;
function kpiC(m,c,key,f,dir,label,sub){
  let s=sub||"";
  if(PRE_SM.has(key)){ const i=preSmInfo(); if(i.any) s += `${s?"<br>":""}<span class="note" title="Bis zum Smart Meter hat Anker alles, was die Solarbank abgab, als im Haus genutzt gezählt – auch was ungemessen ins Netz floss.">⚠ ${preSmText(i)}</span>`; }
  if(c){ const d=deltaHtml(m[key],c[key],f,dir); if(d.abs!=="–") s += `${s?"<br>":""}<span style="color:${d.col};font-weight:600">${d.rel!=="–"?d.rel:d.abs}</span> ggü. Vergleich (${fmtM(c[key],f)})`; }
  return kpi(fmtM(m[key],f), label, s);
}
function compareTable(m,c,P,C){
  const is=IMPORT_START(), pre=P.from<is||(!!c&&!!C&&C.from<is);
  const note = `<p class="note">Autarkie, Einspeisung und volle Speichertage erscheinen nur, wenn mindestens die Hälfte des Zeitraums nach dem Smart-Meter-Start (${dde(is)}) liegt; sonst „–“.${pre?` <b>*</b> Vor dem Smart Meter war die Einspeisung nicht messbar: Anker zählte alles, was die Solarbank abgab, als im Haus genutzt. Mit * markierte Werte sind für die Zeit davor überschätzt.`:""}</p>`;
  return note + `<div class="tbl-wrap"><table><thead><tr><th>Kennzahl</th><th>${esc(P.label)}</th>${c?`<th>${esc(C.label)}</th><th>Differenz</th><th>Veränderung</th>`:""}</tr></thead><tbody>${
    METRIC_ROWS.map(([l,k,f,dir])=>{ if(false) return ""; const d=c?deltaHtml(m[k],c[k],f,dir):null;
      return `<tr><td>${l}${pre&&PRE_SM.has(k)?" *":""}</td><td>${fmtM(m[k],f)}</td>${c?`<td>${fmtM(c[k],f)}</td><td style="color:${d.col}">${d.abs}</td><td style="color:${d.col}">${d.rel}</td>`:""}</tr>`; }).join("")}</tbody></table></div>`;
}
/* Zeitreihen mit automatischer Auflösung: Tage bis 62 Tage, sonst Monate */
function gran(from,to){ return diffDays(from,to)<=62 ? "day" : "month"; }
function bucketOf(d,g){ return g==="day"?d:monthKey(d); }
function bucketLabel(k,g){ return g==="day" ? k.slice(8,10)+"."+k.slice(5,7)+"." : monthLabel(k); }

const CAR_CATS=["Kilometerstand","Versicherung","Kfz-Steuer","Räderwechsel","Räder/Reifen","Wartung/Reparatur","Pflege","Überführung","Sonstiges"];
const CARS={leon:"Cupra Leon", tavascan:"Cupra Tavascan"};

function carBucketLabel(k,g){ if(g==="week") return "Wo. "+k.slice(8,10)+"."+k.slice(5,7)+"."+k.slice(2,4); if(g==="month") return monthLabel(k); if(g==="quarter") return `Q${k.slice(6)} ${k.slice(0,4)}`; return k; }

function renderCarAnalytics(){
  const car=S.ui.logCar, g=S.ui.logGran, PS=periodSel();
  $("lg-car").value=car; $("lg-gran").value=g;
  const kd=kmDaily(car), b={}; Object.entries(kd).forEach(([d,v])=>{ if(!PS.inP(d)) return; const k=carBucket(d,g); b[k]=(b[k]||0)+v; });
  const ks=Object.keys(b).sort();
  chart("lg-km",{type:"bar",data:{labels:ks.map(k=>carBucketLabel(k,g)),datasets:[{label:"Kilometer",data:ks.map(k=>b[k]),backgroundColor:css("--grid")}]},
    options:{plugins:{legend:{display:false},tooltip:numTip("km")},scales:{x:{ticks:{maxTicksLimit:16}},y:{title:{display:true,text:"km"}}}}});
  $("lg-km-note").textContent = ks.length ? `Aus ${odoPoints(car).length} Kilometerständen (Tanken, Laden und Fahrzeugbuch), zwischen zwei Ständen gleichmäßig verteilt.` : "Mindestens zwei Kilometerstände nötig (Tankvorgang, Ladevorgang oder Eintrag „Kilometerstand“ im Fahrzeugbuch).";
  const items=carCostItems(car), cats=[...new Set(items.map(x=>x.cat))], cb={};
  items.forEach(x=>{ if(!PS.inP(x.d)) return; const k=carBucket(x.d,g); cb[k]=cb[k]||{}; cb[k][x.cat]=(cb[k][x.cat]||0)+x.e; });
  const ck=Object.keys(cb).sort(), pal=["--sun","--grid","--heat","--batt","--warn","--muted","--loss","--feed"];
  chart("lg-cost",{type:"bar",data:{labels:ck.map(k=>carBucketLabel(k,g)),datasets:cats.map((c,i)=>({label:c,data:ck.map(k=>cb[k][c]||0),backgroundColor:css(pal[i%pal.length]),stack:"s"}))},
    options:{plugins:{tooltip:numTip("€",2)},scales:{x:{stacked:true,ticks:{maxTicksLimit:16}},y:{stacked:true,title:{display:true,text:"€"}}}}});
  const fs=PS.all?fuelStats():C.fuelStatsIn(PS.P.from,PS.P.to);
  // v0.22: Spritpreis je Tankvorgang (auch Teilbetankungen, hohler Punkt), Ø im Zeitraum; l/100 km je Volltank-Intervall.
  // v0.24: gleitender Ø über die letzten 5 Tankvorgänge (Liter-gewichtet) bzw. 3 Volltank-Intervalle (km-gewichtet),
  // gerechnet über das ganze Tankbuch, damit das Fenster am Zeitraumbeginn nicht leer ist.
  const allFills=S.fuel.filter(x=>+x.l>0).sort((x,y)=>x.d.localeCompare(y.d)||x.km-y.km), allIv=fuelStats().intervals;
  const maP=movingAvgN(allFills.map(x=>({y:(+x.e||0)/(+x.l),w:+x.l})),5,3), maC=movingAvgN(allIv.map(iv=>({y:iv.l100,w:iv.km})),3,2);
  const fills=allFills.filter(x=>PS.inP(x.d));
  const L=fills.reduce((a,x)=>a+(+x.l),0), avgP=L?fills.reduce((a,x)=>a+(+x.e||0),0)/L:null;
  const pP=fills.map(x=>({x:x.d,y:(+x.e||0)/(+x.l),full:!!x.full})), pC=fs.intervals.map(iv=>({x:iv.to.d,y:iv.l100}));
  const mP=allFills.map((x,i)=>({x:x.d,y:maP[i],i})).filter(q=>q.y!=null&&PS.inP(q.x)), ivIdx=new Map(allIv.map((iv,i)=>[iv.to,i]));
  const mC=fs.intervals.map(iv=>{ const i=ivIdx.get(iv.to); return {x:iv.to.d,y:maC[i],i}; }).filter(q=>q.y!=null);
  const fD=[...new Set([...pP,...pC].map(q=>q.x))].sort();
  const dot=(data,label,c,axis,unit)=>data.length?[{label,unit,data,borderColor:css(c),backgroundColor:css(c),yAxisID:axis,pointRadius:0,borderWidth:1.5,borderDash:[2,3]}]:[];
  chart("lg-fuel",{type:"line",data:{datasets:[
    {label:"l/100 km",unit:"l/100 km",data:pC,borderColor:css("--warn"),backgroundColor:css("--warn"),yAxisID:"y",pointRadius:3},
    {label:"€/l je Tankvorgang",unit:"€/l",data:pP,borderColor:css("--grid"),backgroundColor:css("--grid"),yAxisID:"y1",borderWidth:1.5,pointRadius:3.5,
      pointBackgroundColor:pP.map(q=>q.full?css("--grid"):css("--panel")),pointBorderColor:css("--grid"),pointBorderWidth:1.5},
    ...(avgP&&fD.length>1?[{label:"Ø €/l im Zeitraum",unit:"€/l",data:[{x:fD[0],y:avgP},{x:fD[fD.length-1],y:avgP}],borderColor:css("--grid"),backgroundColor:css("--grid"),yAxisID:"y1",pointRadius:0,borderWidth:1,borderDash:[6,4]}]:[]),
    ...dot(mC,"Ø 3 Volltank-Intervalle l/100 km","--warn","y","l/100 km"), ...dot(mP,"Ø 5 Tankvorgänge €/l","--grid","y1","€/l")]},
    options:{parsing:true,interaction:{mode:"x",intersect:false},
      plugins:{tooltip:{callbacks:{title:c=>dde(c[0].raw.x),label:c=>`${c.dataset.label}: ${nf(c.parsed.y,c.dataset.unit==="€/l"?3:2)} ${c.dataset.unit}${c.dataset.label==="€/l je Tankvorgang"?(c.raw.full?" (voll)":" (Teilbetankung)"):""}`}}},
      scales:{x:{type:"category",labels:fD,ticks:{maxTicksLimit:10,callback:function(v){return dde(this.getLabelForValue(v));}}},
        y:{title:{display:true,text:"l/100 km"}},y1:{position:"right",grid:{drawOnChartArea:false},title:{display:true,text:"€/l"}}}}});
  const chg=(a,b)=>a!=null&&b?` (${a>=b?"+":"−"}${pct(Math.abs(a/b-1))})`:"";
  const lastP=mP[mP.length-1], prevP=lastP&&lastP.i>=5?maP[lastP.i-5]:null, lastC=mC[mC.length-1], prevC=lastC&&lastC.i>=3?maC[lastC.i-3]:null;
  const maTxt=(lastP?` Gepunktet, gleitender Ø: Spritpreis ${nf(lastP.y,3)} €/l (letzte 5 Tankvorgänge${prevP!=null?`, 5 Tankvorgänge davor ${nf(prevP,3)}${chg(lastP.y,prevP)}`:""})`:"")
    +(lastC?`${lastP?";":" Gepunktet, gleitender Ø:"} Verbrauch ${nf(lastC.y,2)} l/100 km (letzte 3 Volltank-Intervalle${prevC!=null?`, davor ${nf(prevC,2)}${chg(lastC.y,prevC)}`:""})`:"")+(lastP||lastC?".":"");
  $("lg-fuel-note").innerHTML = fills.length ? `<p class="note">${nf(fills.length)} ${fills.length===1?"Tankvorgang":"Tankvorgänge"}${(()=>{ const k=fills.filter(x=>!x.full).length; return k?`, davon ${nf(k)} ${k===1?"Teilbetankung":"Teilbetankungen"} (hohler Punkt)`:""; })()}; Ø ${nf(avgP,3)} €/l im Zeitraum (nach Litern gewichtet, gestrichelt).${maTxt} Verbrauch nur zwischen zwei Volltankungen.</p>` : `<p class="note">Keine Tankvorgänge im Zeitraum.</p>`;
  // Fahrzeugbuch-Tabelle
  const allRows=S.carlog.map((x,i)=>({...x,i})).filter(x=>PS.inP(x.d)).sort((a,b)=>b.d.localeCompare(a.d));
  const clTbl=(rows,empty)=>rows.length ? `<thead><tr><th>Datum</th><th class="l">Fahrzeug</th><th class="l">Kategorie</th><th>km</th><th>Betrag</th><th class="l">Notiz</th><th></th></tr></thead><tbody>${
    rows.map(x=>isLE("carlog",x.i)?carlogEditRow(x):`<tr><td>${dde(x.d)}</td><td class="l">${CARS[x.car]||x.car}</td><td class="l">${esc(x.cat)}</td><td>${x.km?nf(x.km):"–"}${x.soc!=null?`<br><span class="note">Akku ${nf(x.soc)} %</span>`:""}</td><td>${x.e?eur(x.e,2):"–"}</td><td class="l">${esc(x.note||"")}</td><td style="white-space:nowrap">${leBtn("carlog",x.i)}<button class="x" data-del-cl="${x.i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">${empty}</td></tr></tbody>`;   // v0.69: je Fahrzeug getrennt
  $("cl-tbl-leon").innerHTML = clTbl(allRows.filter(x=>x.car==="leon"), "Keine Einträge zum Leon im Zeitraum.");
  const rows=allRows.filter(x=>x.car!=="leon");
  $("cl-tbl").innerHTML = rows.length ? `<thead><tr><th>Datum</th><th class="l">Fahrzeug</th><th class="l">Kategorie</th><th>km</th><th>Betrag</th><th class="l">Notiz</th><th></th></tr></thead><tbody>${
    rows.map(x=>isLE("carlog",x.i)?carlogEditRow(x):`<tr><td>${dde(x.d)}</td><td class="l">${CARS[x.car]||x.car}</td><td class="l">${esc(x.cat)}</td><td>${x.km?nf(x.km):"–"}${x.soc!=null?`<br><span class="note">Akku ${nf(x.soc)} %</span>`:""}</td><td>${x.e?eur(x.e,2):"–"}</td><td class="l">${esc(x.note||"")}</td><td style="white-space:nowrap">${leBtn("carlog",x.i)}<button class="x" data-del-cl="${x.i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">Noch keine Einträge. Hier landen Kilometerstände ohne Tanken, Versicherung, Steuer, Räderwechsel und alles Weitere mit Datum.</td></tr></tbody>`;
  // KPIs Fahrzeug: gesamter Zeitraum → letzte 12 Monate (wie bisher), sonst der gewählte Zeitraum mit Vergleich
  if(!PS.all){ renderCarPeriodKpis(car,kd,items,PS); return; }
  const to=iso(new Date()), from=addDays(to,-364);
  const km12=Object.entries(kd).filter(([d])=>d>=from&&d<=to).reduce((s,[,v])=>s+v,0);
  const span=Object.keys(kd).filter(d=>d>=from&&d<=to).length;
  const cost12=items.filter(x=>x.d>=from&&x.d<=to).reduce((s,x)=>s+x.e,0);
  const lease = car==="leon"?S.cars.ice.rate:S.cars.ev.rate;
  $("lg-car-kpis").innerHTML =
    kpi(km12?nf(km12)+" km":"–","Gefahren, letzte 12 Monate", km12?`Kontingent Leasing ${nf(car==="leon"?S.cars.ice.km:S.cars.ev.km)} km`:"Kilometerstände fehlen") +
    kpi(eur(cost12,0),"Kosten ohne Leasing, 12 Monate","Sprit bzw. Laden und Fahrzeugbuch") +
    kpi(km12?nf(cost12/km12*100,1)+" ct":"–","Je km ohne Leasing","") +
    kpi(km12?nf((cost12+lease*span/30.4375)/km12*100,1)+" ct":"–","Je km mit Leasing",`Leasing ${eur(lease,2)} pro Monat, anteilig für ${nf(span)} Tage mit Kilometerdaten`);
}

/* ---------- PV-Kalender ---------- */
// v0.42: Kalender je Jahr untereinander, Zeilen = Monate, Spalten = Tage 1–31; nur der gewählte Zeitraum,
// Farbstufen relativ zum besten Tag im Zeitraum.
function renderHeat(P){
  const days=A.dates.filter(d=>d>=P.from&&d<=P.to&&A.c.gen[A.idx[d]]!=null), vals=days.map(d=>+A.c.gen[A.idx[d]]||0);
  if(!days.length){ $("pv-heat").innerHTML=""; $("pv-top").textContent="Keine Anker-Daten im gewählten Zeitraum."; return; }
  const max=Math.max(...vals)||1, months=[...new Set(days.map(d=>d.slice(0,7)))].sort().reverse(), years=[...new Set(months.map(k=>k.slice(0,4)))];
  const head=`<div class="cal-row cal-head"><span></span>${Array.from({length:31},(_,i)=>`<b>${[1,5,10,15,20,25,31].includes(i+1)?i+1:""}</b>`).join("")}</div>`;
  let html="";
  for(const y of years){
    html+=`<div class="cal-year"><h3>${y}</h3>${head}`;
    for(const k of months.filter(x=>x.startsWith(y))){
      const dim=+monthEnd(k).slice(8,10); let row=`<div class="cal-row"><span>${MON[+k.slice(5,7)-1]}</span>`;
      for(let i=1;i<=31;i++){ const d=`${k}-${String(i).padStart(2,"0")}`, j=A.idx[d];
        if(i>dim){ row+='<i class="x"></i>'; continue; }
        const v=j===undefined||d<P.from||d>P.to?null:A.c.gen[j];
        row+= v==null?`<i class="e" title="${dde(d)}: keine Daten"></i>`:`<i style="background:color-mix(in srgb,var(--sun) ${Math.round(8+92*v/max)}%,var(--bg))" title="${dde(d)}: ${nf(v,2)} kWh"></i>`; }
      html+=row+"</div>"; }
    html+="</div>"; }
  $("pv-heat").innerHTML=html+`<p class="note" style="margin-top:6px">Kräftigstes Gelb = ${nf(max,1)} kWh (bester Tag im Zeitraum), blass = wenig, umrandet = keine Daten.</p>`;
  const list=days.map((d,i)=>({d,v:vals[i]})), top=[...list].sort((a,b)=>b.v-a.v).slice(0,5), low=[...list].sort((a,b)=>a.v-b.v).slice(0,3);
  const avg=vals.reduce((a,b)=>a+b,0)/vals.length;
  $("pv-top").innerHTML=`Im Zeitraum Ø ${nf(avg,2)} kWh am Tag. Beste Tage: ${top.map(x=>`${dde(x.d)} (${nf(x.v,2)} kWh)`).join(", ")}. Schwächste: ${low.map(x=>`${dde(x.d)} (${nf(x.v,2)} kWh)`).join(", ")}.`;
}

/* ---------- Zähler: Filter und Monatsgrafiken ---------- */
function renderMeterExtras(){
  const f=S.ui.meterFilter||"all";
  $("rd-filter").innerHTML = `<option value="all">Alle Zähler</option>`+S.meters.map(m=>`<option value="${m.id}" ${m.id===f?"selected":""}>${esc(m.name)}</option>`).join("");
  const groups=[["as","Allgemeinstrom","--grid"],["wp","Wärmepumpe","--heat"],["feed","Einspeisung (Zähler)","--feed"]].filter(([g])=>groupSeries(g).intervals.length);
  // v0.13: nur der oben gewählte Zeitraum, bis 62 Tage je Tag
  const {P:MP}=currentPeriods(), mg=gran(MP.from,MP.to);
  const mo={}; groups.forEach(([g])=>{ for(const [d,k] of Object.entries(groupSeries(g).daily)){ if(d<MP.from||d>MP.to) continue; const key=mg==="day"?d:monthKey(d); mo[key]=mo[key]||{}; mo[key][g]=(mo[key][g]||0)+k; } });
  const ks=Object.keys(mo).sort();
  // v0.75: Allgemeinstrom geteilt in Haus und „davon E-Auto“ (Wallbox je Tag), gestapelt
  const ed=C.evDay(), evk={}; if(groups.some(([g])=>g==="as")) for(const [d,k] of Object.entries(ed)){ if(d<MP.from||d>MP.to) continue; const key=mg==="day"?d:monthKey(d); if(mo[key]?.as!=null) evk[key]=(evk[key]||0)+k; }
  const hasEv=Object.keys(evk).length>0;
  $("mt-month-title").textContent = mg==="day" ? "Verbrauch pro Tag" : "Verbrauch pro Monat";
  const mds=groups.flatMap(([g,l,c])=>g==="as"&&hasEv
    ? [{label:"Allgemeinstrom ohne E-Auto",data:ks.map(k=>Math.max(0,(mo[k].as||0)-(evk[k]||0))),backgroundColor:css(c),stack:"as"},
       {label:"davon E-Auto",data:ks.map(k=>evk[k]?Math.min(evk[k],mo[k].as||0):0),backgroundColor:evColor(),stack:"as"}]
    : [{label:l,data:ks.map(k=>mo[k][g]||0),backgroundColor:css(c),stack:g}]);
  chart("mt-month",{type:"bar",data:{labels:ks.map(k=>mg==="day"?dde(k).slice(0,6):monthLabel(k)),datasets:mds},
    options:{plugins:{tooltip:numTip("kWh")},scales:{x:{stacked:true},y:{stacked:true,title:{display:true,text:"kWh"}}}}});
  const yg=S.ui.yoyGroup||"wp"; $("mt-yoy-g").value=yg;
  const ser=groupSeries(yg).daily, yy={}; for(const [d,k] of Object.entries(ser)){ const y=d.slice(0,4), m=+d.slice(5,7)-1; yy[y]=yy[y]||Array(12).fill(null); yy[y][m]=(yy[y][m]||0)+k; }
  const pal=["--loss","--grid","--sun","--heat"];
  // v0.75: beim Allgemeinstrom je Jahr „davon E-Auto“ gestapelt
  const ey={}; if(yg==="as") for(const [d,k] of Object.entries(C.evDay())){ if(ser[d]==null) continue; const y=d.slice(0,4), m=+d.slice(5,7)-1; ey[y]=ey[y]||Array(12).fill(null); ey[y][m]=(ey[y][m]||0)+k; }
  const yds=Object.keys(yy).sort().flatMap((y,i)=>{ const c=css(pal[i%pal.length]);
    if(!ey[y]) return [{label:y,data:yy[y],backgroundColor:c,stack:y}];
    return [{label:`${y} ohne E-Auto`,data:yy[y].map((v,m)=>v==null?null:Math.max(0,v-(ey[y][m]||0))),backgroundColor:c,stack:y},
            {label:`${y} davon E-Auto`,data:yy[y].map((v,m)=>v==null||!ey[y][m]?null:Math.min(ey[y][m],v)),backgroundColor:evColor(),stack:y}]; });
  chart("mt-yoy",{type:"bar",data:{labels:MON,datasets:yds},
    options:{plugins:{tooltip:numTip("kWh")},scales:{x:{stacked:true},y:{stacked:true,title:{display:true,text:"kWh"}}}}});
}

/* ---------- Wasser (v0.25) ---------- */
const WT_FIELDS=[["persons","Personen im Haushalt"],["priceM3","Wasserpreis €/m³"],["sewageM3","Abwasser €/m³ (nach Frischwasser)"],["baseYear","Grundgebühr €/Jahr (optional)"]];
const meterUnit = id => (S.meters.find(m=>m.id===id)?.group==="water" ? "m³" : "kWh");
function renderWater(){
  const wm=S.meters.find(m=>m.group==="water"), w=S.water=S.water||{};
  $("wt-create").hidden=!!wm;
  const f=$("wt-form");
  if(!f.children.length) f.innerHTML=WT_FIELDS.map(([k,l])=>`<label class="f">${l}<input type="text" inputmode="decimal" data-wt="${k}"></label>`).join("");
  f.querySelectorAll("[data-wt]").forEach(el=>{ if(document.activeElement===el) return; const v=w[el.dataset.wt]; el.value=v===""||v==null?"":nf(+v,+v%1?2:0).replace(/\./g,""); });
  const RS=periodSel(), g=groupSeries("water");
  if(!wm||g.intervals.length===0){
    $("wt-flags").innerHTML=flag(wm?"Noch keine zwei Wasserstände: unter „Erfassen → Zählerstand“ den Zähler „Wasser“ wählen und den Stand in m³ eintragen.":"Noch kein Wasserzähler: „Wasserzähler anlegen“ (vorher das SQL-Update v0.25 ausführen, siehe docs/ANLEITUNG_UPDATES.md).",true);
    $("wt-kpis").innerHTML=""; $("wt-note").innerHTML=""; $("wt-chart-wrap").hidden=true; return; }
  $("wt-chart-wrap").hidden=false;
  const last=g.intervals[g.intervals.length-1].to, P0=RS.all?{from:g.intervals[0].from,to:addDaysIso(last,-1)}:RS.P;
  const a=C.waterStats(P0.from,P0.to), c=RS.Cp?C.waterStats(RS.Cp.from,RS.Cp.to):null, L=RS.Cp?RS.Cp.label:"";
  const cv=c&&c.days?c:null;
  const dWat=C.deviceWater(P0.from,P0.to); $("wt-kpis").className=`grid ${dWat.length?"g3":"g4"}`;
  $("wt-kpis").innerHTML=kpi(`${nf(a.m3,a.m3<100?2:1)} m³`,"Wasser im Zeitraum",`${nf(a.days)} Tage mit Ablesungen`+(cv?vsTxt(a.m3,cv.m3,v=>nf(v,2)+" m³",L):""))
    +kpi(a.lpd!=null?`${nf(a.lpd)} l`:"–","pro Tag",cv?vsTxt(a.lpd,cv.lpd,v=>nf(v)+" l",L).replace(/^ · /,""):"")
    +kpi(a.lpp!=null?`${nf(a.lpp)} l`:"–","pro Person und Tag",`${nf(a.persons)} Personen; bundesweit üblich etwa 125 l`)
    +dWat.map(x=>kpi(x.share!=null?`${nf(x.l)} l · ${pct(x.share)}`:`${nf(x.l)} l`,`davon ${esc(x.name)}`,
      [x.wash?`${nf(x.wash)} Wäschen, ${nf(x.lPerWash)} l je Wäsche (ohne Auffrischen und Schleudern)`:x.runs?`${nf(x.runs)} Waschgänge, ${nf(x.perRun)} l je Waschgang`:"",x.restLpp!=null?`übriger Verbrauch ${nf(x.restPerDay)} l/Tag, ${nf(x.restLpp)} l pro Person`:"",
       x.n<a.days?`nur ${dde(x.from)}–${dde(x.to)} (${nf(x.n)} Tage mit Werten)`:"",x.month?"teils aus Monatssummen":""].filter(Boolean).join("; "))).join("")
    +kpi(a.cost!=null?eur(a.cost):"–","Kosten (geschätzt)",a.cost!=null?`${nf(a.priceM3,2)} €/m³ Wasser und Abwasser${+w.baseYear?", Grundgebühr anteilig":""}`+(cv&&cv.cost!=null?vsTxt(a.cost,cv.cost,v=>eur(v),L):""):"Preise unten eintragen");
  const fl=[];
  if(a.high.length) fl.push(flag(`Auffällig hoher Verbrauch: ${a.high.map(iv=>`${dde(iv.from)}–${dde(iv.to)} ${nf(iv.rate*1000)} l/Tag`).join(", ")} (über 150 % des üblichen Werts von ${nf(a.median*1000)} l/Tag). Ohne erklärenden Anlass (Besuch, Gartenbewässerung, Pool): WC-Spülung und tropfende Hähne prüfen; bei geschlossenen Hähnen darf sich der Zähler nicht drehen.`));
  $("wt-flags").innerHTML=fl.join("");
  // Liter pro Tag je Ableseintervall (am Zeitraum abgeschnitten) und gleitender 30-Tage-Durchschnitt
  const end=addDaysIso(P0.to,1), ivs=g.intervals.filter(iv=>iv.to>P0.from&&iv.from<=P0.to);
  const step=ivs.flatMap(iv=>{ const x0=iv.from<P0.from?P0.from:iv.from, x1=iv.to>end?end:iv.to; return [{x:x0,y:iv.rate*1000},{x:x1,y:iv.rate*1000}]; });
  const lastD=Object.keys(g.daily).sort().pop(), days=[]; for(let d=P0.from; d<=(lastD<P0.to?lastD:P0.to); d=addDaysIso(d,1)) days.push(d);
  const dl=Object.fromEntries(Object.entries(g.daily).map(([d,v])=>[d,v*1000])), ma=movingAvg(dl,days,30,15);
  const maPts=days.map((d,i)=>({x:d,y:ma[i]})).filter(q=>q.y!=null);
  const lab=[...new Set([...step,...maPts].map(q=>q.x))].sort();
  chart("wt-rate",{type:"line",data:{datasets:[
    {label:"Liter pro Tag",data:step,borderColor:css("--grid"),backgroundColor:css("--grid"),pointRadius:0,borderWidth:2},
    ...(maPts.length?[{label:"Ø 30 Tage",data:maPts,borderColor:css("--grid"),backgroundColor:css("--grid"),pointRadius:0,borderWidth:1.5,borderDash:[2,3]}]:[])]},
    options:{parsing:true,interaction:{mode:"nearest",axis:"x",intersect:false},scales:{x:{type:"category",labels:lab,ticks:{maxTicksLimit:8,callback:function(v){return dde(this.getLabelForValue(v));}}},y:{beginAtZero:true,title:{display:true,text:"Liter pro Tag"}}},
      plugins:{tooltip:{callbacks:{title:c=>dde(c[0].raw.x),label:c=>`${c.dataset.label}: ${nf(c.parsed.y)} l`}}}}});
  const dwTxt=dWat.length?" Der Anteil der Geräte gilt nur für die Tage mit Gerätewerten; zwischen zwei Ablesungen wird der Zähler gleichmäßig verteilt, monatliches Ablesen macht ihn genauer.":"";
  const nR=S.readings.filter(r=>r.m===wm.id).length;
  $("wt-note").innerHTML=`<p class="note">${nf(nR)} Ablesungen insgesamt, letzte am ${dde(last)}. Bei Ablesungen alle 1–2 Wochen zeigt die Grafik Wochendurchschnitte, keine einzelnen Tage.${dwTxt}</p>`;
}


/* ---------- Geräte (v0.32) ---------- */
const DV_PAL = ["--grid","--sun","--batt","--heat","--warn","--feed","--loss","--muted"];
const dvColor = i => css(DV_PAL[i % DV_PAL.length]);
let dvMsg = "";
// v0.56: Tagesprofil Strom (Wärmepumpe + Messsteckdosen je Stunde, Netz-CO₂)
let tpDay = "";
// v0.61: Stromverbrauch über den Tag – Haushalt (Allgemeinstrom ohne Wallbox und Wärmepumpe) je Stunde im Zeitraum
function renderHouseDay(){
  const all = C.houseDays("0000-01-01", "9999-12-31");
  if (!all.length) { $("hd-panel").hidden = true; return; } $("hd-panel").hidden = false;
  // Zeitraum und Vergleich aus der Zeitraumleiste der Seite
  const RS = periodSel(), P = RS.all ? { from: all[0].d, to: all[all.length - 1].d } : RS.P;
  const st = C.houseDayStats(P.from, P.to), pv = RS.Cp ? C.houseDayStats(RS.Cp.from, RS.Cp.to) : null, fl = [];
  if (!st) { $("hd-flags").innerHTML = flag("Im gewählten Zeitraum gibt es keine Verbrauchsdaten des Haushalts.", true); $("hd-kpis").innerHTML = ""; $("hd-note").innerHTML = "";
    for (const id of ["hd-chart", "hd-trend"]) chart(id, { type: "bar", data: { labels: [], datasets: [] } }); return; }
  const prof = C.houseProfile(), pct = v => `${nf(v * 100)} %`, k = v => `${nf(v, 2)} kWh`, hl = h => `${String(h).padStart(2, "0")}–${String(h + 1).padStart(2, "0")} Uhr`;
  if (!st.measured) fl.push(flag(`Im Zeitraum gibt es keinen Tag mit gemessenen Stundenwerten – die Kurve ist die Form des Lastprofils${prof && prof.src === "measured" ? " (aus den Messtagen anderer Zeiträume)" : prof ? "" : " (allgemeines Haushaltsprofil)"}, skaliert auf den gemessenen Tagesverbrauch.`, true));
  $("hd-flags").innerHTML = fl.join("");
  $("hd-kpis").innerHTML = kpi(k(st.kwhDay), "Ø Haushalt pro Tag", `${dde(st.from)}–${dde(st.to)}, ${nf(st.n)} Tage${pv ? `; Vergleich ${k(pv.kwhDay)}` : ""}`)
    + kpi(`${nf(st.nightW)} W`, "Grundlast nachts (0–5 Uhr)", st.nightMeasured ? `aus ${nf(st.measured)} Messtagen` : "nur aus dem Profil geschätzt")
    + kpi(st.eveningShare != null ? pct(st.eveningShare) : "–", "Anteil 17–22 Uhr", `${k(st.kwhDay * (st.eveningShare || 0))} pro Tag`)
    + kpi(hl(st.peak.h), "Stärkste Stunde", `Ø ${k(st.peak.kwh)}`);
  const ds = [];
  if (st.we0) ds.push({ label: `Werktag (${nf(st.nWe0)} Tage)`, data: st.we0, backgroundColor: css("--sun"), order: 2 });
  if (st.we1) ds.push({ label: `Wochenende (${nf(st.nWe1)} Tage)`, data: st.we1, backgroundColor: css("--batt"), order: 2 });
  if (pv) ds.push({ type: "line", label: `Ø Vergleich ${dde(pv.from)}–${dde(pv.to)} (${nf(pv.n)} Tage)`, data: pv.avg, borderColor: css("--ink"), borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5, order: 0, stepped: "middle" });
  chart("hd-chart", { type: "bar", data: { labels: Array.from({ length: 24 }, (_, h) => String(h)), datasets: ds },
    options: { plugins: { ebTotals: false, tooltip: { callbacks: { title: c => hl(+c[0].label), label: c => `${c.dataset.label}: ${nf(c.parsed.y, 3)} kWh` } } },
      scales: { x: { title: { display: true, text: "Uhrzeit" } }, y: { title: { display: true, text: "Ø kWh je Stunde" } } } } });
  // Tagesverlauf: Tagesverbrauch, gemessene Tage hervorgehoben, gleitender Ø 7 und 30 Tage
  const it = st.days.map(x => ({ y: x.kwh, w: 1 })), m7 = movingAvgN(it, 7, 4), m30 = movingAvgN(it, 30, 15);
  chart("hd-trend", { type: "bar", data: { labels: st.days.map(x => x.d), datasets: [
      { label: "Tag (Anker)", data: st.days.map(x => (x.src === "e" ? x.kwh : null)), backgroundColor: css("--grid-soft"), stack: "d", order: 2 },
      { label: "Tag mit Stundenwerten", data: st.days.map(x => (x.src === "m" ? x.kwh : null)), backgroundColor: css("--sun"), stack: "d", order: 2 },
      { type: "line", label: "Ø 7 Tage", data: m7, borderColor: css("--ink"), pointRadius: 0, borderWidth: 1.5, order: 0, spanGaps: true },
      { type: "line", label: "Ø 30 Tage", data: m30, borderColor: css("--muted"), borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5, order: 0, spanGaps: true }] },
    options: { plugins: { ebTotals: false, tooltip: { callbacks: { title: c => dde(c[0].label), label: c => `${c.dataset.label}: ${nf(c.parsed.y, 2)} kWh` } } },
      scales: { x: { stacked: true, ticks: { callback: function (v) { return dde(this.getLabelForValue(v)); }, maxTicksLimit: 10 } }, y: { title: { display: true, text: "kWh pro Tag" } } } } });
  const src = prof && prof.src === "measured" ? `Lastprofil aus ${nf(C.houseMeasuredDays().length)} Messtagen (${Object.entries(prof.n).map(([g, n]) => `${({ W: "Winter", U: "Übergang", S: "Sommer" })[g[0]]} ${g.endsWith("we1") ? "Wochenende" : "Werktag"} ${n}`).join(", ")})`
    : prof ? "gespeichertes Lastprofil" : "allgemeines Haushaltsprofil";
  $("hd-note").innerHTML = `<p class="note"><b>${nf(st.measured)} Tage gemessen</b> (Stundenwerte), <b>${nf(st.est)} Tage geschätzt</b>: Tagesverbrauch laut Anker (Eigenverbrauch ohne Wallbox) × ${src}. Ohne Wärmepumpe (eigener Zähler). Geschätzte Tage zeigen nur die typische Form – einzelne Spitzen (Waschen, Kochen) sehen nur die Messtage.</p>`;
}
function renderPowerDay(){
  const days = C.powerDays(), sel = $("tp-day");
  if (!days.length) { $("tp-panel").hidden = true; return; } $("tp-panel").hidden = false;
  if (!tpDay || !days.includes(tpDay)) tpDay = days[days.length - 1];
  sel.innerHTML = [...days].reverse().map(d => `<option value="${d}"${d === tpDay ? " selected" : ""}>${dde(d)}</option>`).join("");
  const p = C.powerDayProfile(tpDay), showAvg = $("tp-avg").checked, avg = showAvg ? C.powerDayAverage(tpDay) : null, fl = [];
  if (S.deviceHourlyError) fl.push(flag("Für Stundenwerte der Messsteckdosen fehlt noch die Tabelle: bitte <b>docs/UPDATE_V56.sql</b> ausführen.", true));
  if (p && !p.devs.length) fl.push(flag("Für diesen Tag liegen keine Stundenwerte der Messsteckdosen vor (nur Wärmepumpe). Excel-Export der Tapo-App wöchentlich hochladen.", true));
  if (p && !p.wp) fl.push(flag("Für diesen Tag fehlen die Stundenwerte der Wärmepumpe (Buderus-Export).", true));
  $("tp-flags").innerHTML = fl.join("");
  if (!p) { $("tp-kpis").innerHTML = ""; $("tp-tbl").innerHTML = ""; return; }
  const k = v => `${nf(v, 2)} kWh`, hl = h => `${String(h).padStart(2, "0")}–${String(h + 1).padStart(2, "0")} Uhr`;
  const g = p.co2, gw = g ? (() => { let e = 0, s = 0; for (let h = 0; h < 24; h++) if (g[h] != null) { e += p.total[h]; s += p.total[h] * g[h]; } return e > 0 ? s / e : null; })() : null;
  $("tp-kpis").innerHTML = kpi(k(p.sums.total), "Gemessen an diesem Tag", `Wärmepumpe ${k(p.sums.heat + p.sums.dhw)}, Geräte ${k(p.sums.total - p.sums.heat - p.sums.dhw)}`)
    + kpi(hl(p.peak.h), "Stärkste Stunde", `${k(p.peak.kwh)}`)
    + kpi(`${nf(p.nightW)} W`, "Grundlast nachts (0–5 Uhr)", "gemessene Quellen, Ø Leistung")
    + kpi(gw != null ? `${nf(gw)} g/kWh` : "–", "Netz-CO₂ dieser Verbräuche", gw != null ? `Tagesmittel ${nf(S.gridCo2[tpDay].g)} g/kWh` : "keine Stundenwerte des Netzes");
  const ds = [];
  if (p.wp) ds.push({ label: "Wärmepumpe Heizen", data: p.wp.heat, backgroundColor: css("--heat"), stack: "s", yAxisID: "y", order: 2 },
    { label: "Wärmepumpe Warmwasser", data: p.wp.dhw, backgroundColor: `color-mix(in srgb, ${css("--heat")} 55%, ${css("--warn")})`, stack: "s", yAxisID: "y", order: 2 });
  for (const x of p.devs) ds.push({ label: x.name, data: x.h, backgroundColor: dvColor((S.devices || []).findIndex(d => d.id === x.id)), stack: "s", yAxisID: "y", order: 2 });
  if (avg && avg.n) ds.push({ type: "line", label: `Ø ${nf(avg.n)} Tage davor`, data: avg.total, borderColor: css("--ink"), borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5, yAxisID: "y", order: 0, stepped: "middle" });
  if (g) ds.push({ type: "line", label: "Netz-CO₂ g/kWh", data: g, borderColor: css("--muted"), pointRadius: 0, borderWidth: 1.2, yAxisID: "y1", order: 1 });
  chart("tp-chart", { type: "bar", data: { labels: Array.from({ length: 24 }, (_, h) => String(h)), datasets: ds },
    options: { plugins: { ebTotals: false, tooltip: { callbacks: { title: c => hl(+c[0].label), label: c => c.dataset.yAxisID === "y1" ? `${c.dataset.label}: ${nf(c.parsed.y)}` : `${c.dataset.label}: ${nf(c.parsed.y, 3)} kWh` } } },
      scales: { x: { stacked: true, title: { display: true, text: "Uhrzeit" } }, y: { stacked: true, title: { display: true, text: "kWh je Stunde" } },
        ...(g ? { y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "g CO₂/kWh" } } } : {}) } } });
  const rows = [...(p.wp ? [["Wärmepumpe Heizen", p.wp.heat], ["Wärmepumpe Warmwasser", p.wp.dhw]] : []), ...p.devs.map(x => [x.name, x.h])];
  const av = name => { if (!avg) return null; if (name.startsWith("Wärmepumpe")) return null; const x = p.devs.find(d => d.name === name); const a = x && avg.devs[x.id]; return a ? a.h.reduce((s, v) => s + v, 0) : null; };
  $("tp-tbl").innerHTML = `<thead><tr><th class="l">Quelle</th><th>kWh am Tag</th><th>stärkste Stunde</th><th>nachts 0–5 Uhr (W)</th><th>Ø 7 Tage kWh</th></tr></thead><tbody>${rows.map(([n, h]) => {
    const s = h.reduce((a, v) => a + v, 0), pk = h.reduce((b, v, i) => (v > h[b] ? i : b), 0), a = av(n);
    return `<tr><td class="l">${esc(n)}</td><td>${nf(s, 2)}</td><td>${s > 0 ? `${hl(pk)} (${nf(h[pk], 2)})` : "–"}</td><td>${nf(h.slice(0, 5).reduce((x, v) => x + v, 0) / 5 * 1000)}</td><td>${a != null ? nf(a, 2) : "–"}</td></tr>`; }).join("")}</tbody>`;
}
// v0.75: Farbe E-Auto (Wallbox) – Batterie-Grün mit Netzblau gemischt, unterscheidbar von Geräten und Rest
const evColor = () => `color-mix(in srgb, ${css("--batt")} 70%, ${css("--grid")})`;
function renderDevices(){
  const devs = S.devices || [], RS = periodSel(), fl = [];
  if (S.deviceError) fl.push(flag("Tabelle für Geräte fehlt noch in Supabase: bitte <b>docs/UPDATE_V32.sql</b> im SQL Editor ausführen. Bis dahin werden keine Gerätewerte gespeichert.", true));
  const days = (S.deviceDays || []).map(r => r.d).concat(devs.some(d => +d.est > 0 && d.estFrom) ? [A.dates[A.n - 1]] : []).sort();   // v0.52: Schätzwerte reichen bis zum letzten Anker-Tag
  let P = RS.P;
  if (RS.all && days.length) P = { from: days[0], to: days[days.length - 1] };
  const st = days.length ? C.deviceStats(P.from, P.to) : { list: [] };
  for (const a of C.deviceAlerts()) fl.push(flag(`${esc(a.name)}: in den letzten 4 Wochen bis ${dde(a.to)} ${nf(a.now, 2)} kWh/Tag, ${pct(a.change)} mehr als im Vorjahr (${nf(a.prev, 2)} kWh/Tag). Bei Kühl- und Gefriergeräten Türdichtung, Vereisung und Lüftungsgitter prüfen.`));
  if (!devs.length) fl.push(flag("Noch keine Geräte. Unter „Daten → Geräte“ einen Messsteckdosen-Export importieren, das Gerät wird dabei angelegt, oder unten ein Gerät hinzufügen.", true));
  else if (!st.list.length) fl.push(flag(days.length ? "Keine Gerätewerte im gewählten Zeitraum." : "Noch keine Gerätewerte importiert.", true));
  $("dv-flags").innerHTML = fl.join("");
  if (st.list.length) {
    const row = x => `<tr><td class="l"><span class="dot" style="background:${dvColor(devs.findIndex(d => d.id === x.id))}"></span>${esc(x.name)}${x.month ? ` <span class="pill">teils aus Monatssummen</span>` : ""}${x.est ? ` <span class="pill">${nf(x.est)} Tage geschätzt (${nf(+(devs.find(d => d.id === x.id)?.est || 0), 2)} kWh/Tag)</span>` : ""}</td>
      <td>${kwh(x.kwh, 1)}</td><td>${nf(x.perDay, 2)}</td><td${x.shareMeas != null ? ` title="An den ${nf(x.measN)} Messtagen des Geräts: ${pct(x.shareMeas, 1)} des Allgemeinstroms"` : ""}>${x.share != null ? pct(x.share, 1) : "–"}${x.measN < x.hhN ? `<br><span class="note">gemessen an ${nf(x.measN)} von ${nf(x.hhN)} Tagen</span>` : ""}</td><td>${eur(x.eur, 2)}</td>
      <td>${x.prev ? `${nf(x.prev.perDay, 2)} (${x.change >= 0 ? "+" : "−"}${pct(Math.abs(x.change))})` : "–"}</td>
      <td>${x.water != null ? nf(x.water) + " l" : "–"}</td><td>${x.runs ? nf(x.runs) : "–"}</td><td>${nf(x.n)}</td></tr>`;
    $("dv-tbl").innerHTML = `<thead><tr><th class="l">Gerät</th><th>kWh</th><th>kWh/Tag</th><th title="kWh des Geräts ÷ Allgemeinstrom im gewählten Zeitraum">Anteil im Zeitraum</th><th>Kosten</th><th>Vorjahr kWh/Tag</th><th>Wasser</th><th>Programme</th><th>Tage</th></tr></thead><tbody>${st.list.map(row).join("")}</tbody>
      ${st.hhKwh != null ? `<tfoot><tr><td class="l"><b>Allgemeinstrom gesamt</b> <span class="note">(Netz + eigener Solarstrom, ohne Wärmepumpe)</span></td><td><b>${kwh(st.hhKwh, 1)}</b></td><td>${nf(st.hhKwh / st.hhDays, 2)}</td><td>100 %</td><td>${eur(st.hhKwh * st.ap)}</td><td colspan="4" class="l note">${nf(st.hhDays)} Tage mit Haushaltswert</td></tr>
      <tr><td class="l">davon gemessene Geräte</td><td>${kwh(st.devKwhOnHh, 1)}</td><td>${nf(st.devKwhOnHh / st.hhDays, 2)}</td><td>${pct(st.devShare, 1)}</td><td>${eur(st.devKwhOnHh * st.ap)}</td><td colspan="4"></td></tr>
      ${st.evKwh > 0 ? `<tr><td class="l"><span class="dot" style="background:${evColor()}"></span>davon E-Auto (Wallbox zu Hause)</td><td>${kwh(st.evKwh, 1)}</td><td>${nf(st.evKwh / st.hhDays, 2)}</td><td>${pct(st.evShare, 1)}</td><td>${eur(st.evEur)}</td><td colspan="4" class="l note">${nf(st.evN)} Ladetage, Anker-Wallbox bzw. Ladebuch</td></tr>` : ""}
      <tr><td class="l">davon nicht gemessen (Rest)</td><td>${kwh(st.restKwh, 1)}</td><td>${nf(st.restKwh / st.hhDays, 2)}</td><td>${pct(1 - st.coverShare, 1)}</td><td>${eur(st.restKwh * st.ap)}</td><td colspan="4"></td></tr></tfoot>` : ""}`;
    const ser = C.deviceSeries(P.from, P.to), lab = ser.ks.map(k => ser.g === "day" ? dde(k).slice(0, 6) : monthLabel(k)), hasT = Object.keys(ser.temp).length > 0;
    chart("dv-chart", { type: "bar", data: { labels: lab, datasets: [
      ...devs.map((d, i) => ({ label: d.name, data: ser.ks.map(k => ser.val[d.id]?.[k] ?? null), backgroundColor: dvColor(i), stack: "s", yAxisID: "y", order: 1 })).filter(ds => ds.data.some(v => v != null)),
      ...(Object.keys(ser.ev).length ? [{ label: "E-Auto (Wallbox)", data: ser.ks.map(k => ser.ev[k] ?? null), backgroundColor: evColor(), stack: "s", yAxisID: "y", order: 1 }] : []),
      ...(Object.keys(ser.rest).length ? [{ label: "Rest Allgemeinstrom (nicht gemessen)", data: ser.ks.map(k => ser.rest[k] ?? null), backgroundColor: `color-mix(in srgb, ${css("--grid")} 22%, transparent)`, borderColor: css("--grid"), borderWidth: { top: 1, left: 0, right: 0, bottom: 0 }, stack: "s", yAxisID: "y", order: 1 }] : []),
      ...(hasT ? [{ type: "line", label: "Außentemperatur Ø", data: ser.ks.map(k => ser.temp[k] ?? null), borderColor: css("--muted"), backgroundColor: css("--muted"), borderDash: [4, 3], pointRadius: 0, borderWidth: 1.5, yAxisID: "y1", order: 0 }] : [])] },
      options: { plugins: { tooltip: { callbacks: { label: c => c.dataset.yAxisID === "y1" ? `${c.dataset.label}: ${deg(c.parsed.y)}` : `${c.dataset.label}: ${nf(c.parsed.y, 2)} kWh` } } },
        scales: { x: { stacked: true, ticks: { maxTicksLimit: 14 } }, y: { stacked: true, title: { display: true, text: ser.g === "day" ? "kWh pro Tag" : "kWh pro Monat" } },
          ...(hasT ? { y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "°C" } } } : {}) } } });
    $("dv-note").innerHTML = `${st.coverShare != null ? `<p class="note"><b>${pct(st.coverShare)}</b> des Allgemeinstroms sind durch Messsteckdosen, Monatswerte${st.evKwh > 0 ? ` und die Wallbox (E-Auto ${pct(st.evShare)})` : ""} erfasst, ${kwh(st.restKwh / st.hhDays, 1)} am Tag sind noch offen (Kochen, Licht, Router, Unterhaltung …). Der helle Block in der Grafik ist dieser Rest; jeder Balken ist so hoch wie der gesamte Allgemeinstrom. Geräte mit Monatswerten sind gleichmäßig verteilt – an einzelnen Tagen schwankt der Rest deshalb.</p>` : ""}<p class="note">Zeitraum ${dde(P.from)} – ${dde(P.to)}. Kosten zum Arbeitspreis des Allgemeinstroms (ohne Abzug für Solarstrom). Vorjahr nur, wenn für mindestens 80 % der Tage Werte vorliegen. Die gestrichelte Linie zeigt die Außentemperatur, hilfreich beim Gefrierschrank im Keller.</p>`;
  } else { $("dv-tbl").innerHTML = ""; $("dv-note").innerHTML = ""; chart("dv-chart", { type: "bar", data: { labels: [], datasets: [] } }); }
  // Geräteliste und Monatswerte (Bearbeiten)
  const roomOpt = sel => `<option value="">–</option>${(S.rooms || []).map(r => `<option value="${esc(r.id)}"${r.id === sel ? " selected" : ""}>${esc(r.name)}</option>`).join("")}`;
  $("dv-list").innerHTML = devs.length ? `<thead><tr><th class="l">Name</th><th>gemessen ab</th><th class="l">Standort (Raum)</th><th class="l">Notiz</th><th>gemessen bis</th><th>Schätzung kWh/Tag</th><th>geschätzt ab</th><th>Werte</th><th></th></tr></thead><tbody>${
    devs.map((d, i) => `<tr><td class="l"><input type="text" value="${esc(d.name)}" data-dv="${i}" data-k="name"></td><td><input type="date" value="${d.from || ""}" data-dv="${i}" data-k="from"></td><td class="l"><select data-dv="${i}" data-k="room">${roomOpt(d.room)}</select></td>
      <td class="l"><input type="text" value="${esc(d.note || "")}" data-dv="${i}" data-k="note" style="min-width:220px"></td>
      <td><input type="date" value="${d.to || ""}" data-dv="${i}" data-k="to" title="Letzter Messtag: ab diesem Tag nimmt das Gerät keine Import- oder Monatswerte mehr an (z. B. Messsteckdose umgesteckt)"></td>
      <td><input type="number" step="0.01" min="0" style="width:90px" value="${d.est ?? ""}" data-dv="${i}" data-k="est" title="Für Tage ohne Messung ab „geschätzt ab“ (z. B. nach dem Umstecken der Messsteckdose)"></td><td><input type="date" value="${d.estFrom || ""}" data-dv="${i}" data-k="estFrom"></td>
      <td>${nf((S.deviceDays || []).filter(r => r.dev === d.id).length)}</td>
      <td><button class="x" data-dv-del="${i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>` : "";
  const cur = $("dvm-dev").value; $("dvm-dev").innerHTML = devs.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
  if (cur && devs.some(d => d.id === cur)) $("dvm-dev").value = cur;
  if (!$("dvm-month").value) { const t = new Date(); t.setUTCDate(0); $("dvm-month").value = t.toISOString().slice(0, 7); }
  $("dvm-msg").innerHTML = dvMsg;
}
/* ---------- Waschprogramme (v0.36) ---------- */
const PG_CLS = [["30", "30 °C", "--batt"], ["40", "40 °C", "--sun"], ["60", "60 °C und mehr", "--heat"], ["kalt", "kalt / ohne Angabe", "--feed"], ["other", "Auffrischen, Schleudern", "--muted"]];
let pgMsg = "", pgDraft = null;
const pgKey = () => `${$("pg-edev").value}|${$("pg-month").value}`;
function pgLoadDraft() {
  const dev = $("pg-edev").value, m = $("pg-month").value;
  const rows = (S.programs || []).filter(p => p.dev === dev && p.m === m).map(p => ({ prog: p.prog, temp: p.temp || "", rpm: p.rpm || "", extra: p.extra, runs: p.runs, kwh: p.kwh == null ? "" : String(p.kwh).replace(".", ","), l: p.l == null ? "" : String(p.l).replace(".", ",") }));
  pgDraft = { key: pgKey(), rows: rows.length ? rows : [{ prog: "", temp: "", rpm: "", extra: "", runs: "", kwh: "", l: "" }], stored: rows.length };
}
function renderPrograms() {
  const devs = S.devices || [], progs = S.programs || [];
  const panel = $("pg-panel"); panel.hidden = !devs.length && !progs.length; if (panel.hidden) return;
  const withP = devs.filter(d => progs.some(p => p.dev === d.id)), fl = [];
  if (S.programError) fl.push(flag("Tabelle für Programme fehlt noch in Supabase: bitte <b>docs/UPDATE_V36.sql</b> im SQL Editor ausführen.", true));
  const cur = $("pg-dev").value; $("pg-dev").innerHTML = withP.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
  if (cur && withP.some(d => d.id === cur)) $("pg-dev").value = cur;
  const id = $("pg-dev").value, RS = periodSel(), ms = progs.filter(p => p.dev === id).map(p => p.m).sort();
  const P = RS.all && ms.length ? { from: `${ms[0]}-01`, to: `${ms[ms.length - 1]}-28` } : RS.P;
  const sm = id ? C.programSummary(id, P.from, P.to) : null;
  if (!withP.length) fl.push(flag("Noch keine Programme eingetragen. Unten Gerät und Monat wählen und die Zeilen aus der Monatsanalyse der App übernehmen.", true));
  else if (!sm) fl.push(flag("Keine Programme im gewählten Zeitraum.", true));
  if (sm) for (const o of sm.months) if (o.kwhDiff != null && Math.abs(o.kwhDiff) > 0.05)
    fl.push(flag(`${monthLabel(o.m)}: Programme ergeben ${kwh(o.kwh, 2)}, die Gerätewerte ${kwh(o.dayKwh, 2)} (${o.kwhDiff > 0 ? "+" : "−"}${pct(Math.abs(o.kwhDiff))}). Fehlt eine Zeile, oder ist die Monatssumme veraltet?`));
  $("pg-flags").innerHTML = fl.join("");
  if (sm) {
    $("pg-kpis").innerHTML = kpi(nf(sm.wash), "Wäschen", sm.other ? `dazu ${nf(sm.other)} Auffrischen oder Schleudern; die App zählt ${nf(sm.runs)} Gänge` : `${nf(sm.months.length)} Monate`)
      + kpi(sm.kwhPerWash != null ? `${nf(sm.kwhPerWash, 2)} kWh` : "–", "Strom je Wäsche", `zusammen ${kwh(sm.kwh, 1)} inkl. aller Gänge`)
      + kpi(sm.lPerWash != null ? `${nf(sm.lPerWash)} l` : "–", "Wasser je Wäsche", `zusammen ${nf(sm.l)} l`)
      + kpi(sm.hotShareRuns != null ? pct(sm.hotShareRuns) : "–", "Wäschen mit 60 °C und mehr", sm.hotShareKwh != null ? `${nf(sm.hot)} Wäschen, ${pct(sm.hotShareKwh)} des Stroms` : "");
    const metric = $("pg-metric").value, f = metric === "runs" ? 0 : metric === "l" ? 0 : 2, unit = metric === "runs" ? "Gänge" : metric === "l" ? "l" : "kWh";
    const labs = sm.months.map(o => o.m), used = PG_CLS.filter(([k]) => sm.months.some(o => o.cls[k]));
    chart("pg-chart", { type: "bar", data: { labels: labs.map(monthLabel), datasets: [
      ...used.map(([k, lab, c]) => ({ label: lab, data: sm.months.map(o => o.cls[k] ? o.cls[k][metric] : 0), backgroundColor: css(c), stack: "s" })),
      ...(metric !== "runs" ? [{ type: "line", label: metric === "kwh" ? "kWh je Wäsche" : "Liter je Wäsche", data: sm.months.map(o => metric === "kwh" ? o.kwhPerWash : o.lPerWash), borderColor: css("--ink"), backgroundColor: css("--ink"), yAxisID: "y1", pointRadius: 3, borderWidth: 1.5 }] : [])] },
      options: { scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, title: { display: true, text: unit } },
        ...(metric !== "runs" ? { y1: { position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: metric === "kwh" ? "kWh je Wäsche" : "l je Wäsche" } } } : {}) },
        plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.parsed.y, c.dataset.yAxisID === "y1" ? (metric === "kwh" ? 2 : 0) : f)}` } } } } });
    $("pg-tbl").innerHTML = `<thead><tr><th class="l">Programm</th><th>Gänge</th><th>Anteil</th><th>kWh je Gang</th><th>kWh</th><th>Anteil Strom</th><th>l je Gang</th><th>Liter</th></tr></thead><tbody>${
      sm.list.map(o => `<tr><td class="l"><span class="dot" style="background:${css(PG_CLS.find(c => c[0] === o.cls)[2])}"></span>${esc(o.label)}${o.wash ? "" : ` <span class="pill">keine Wäsche</span>`}</td>
        <td>${nf(o.runs)}</td><td>${pct(o.shareRuns)}</td><td>${o.kwhRun != null ? nf(o.kwhRun, 2) : "–"}</td><td>${nf(o.kwh, 2)}</td><td>${o.shareKwh != null ? pct(o.shareKwh) : "–"}</td>
        <td>${o.lRun != null ? nf(o.lRun, 1) : "–"}</td><td>${o.l ? nf(o.l) : "–"}</td></tr>`).join("")}</tbody>`;
    $("pg-note").innerHTML = `<p class="note">${sm.months.length === 1 ? monthLabel(sm.months[0].m) : `${monthLabel(sm.months[0].m)} – ${monthLabel(sm.months[sm.months.length - 1].m)}`}, ganze Monate im gewählten Zeitraum. Eine 60-°C-Wäsche braucht etwa das Dreifache einer 30-°C-Wäsche; sie lohnt sich an Tagen mit Solarüberschuss.</p>`;
  } else { $("pg-kpis").innerHTML = ""; $("pg-tbl").innerHTML = ""; $("pg-note").innerHTML = ""; chart("pg-chart", { type: "bar", data: { labels: [], datasets: [] } }); }
  // Eingabe
  const ce = $("pg-edev").value; $("pg-edev").innerHTML = devs.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
  if (ce && devs.some(d => d.id === ce)) $("pg-edev").value = ce; else { const w = devs.find(d => /wasch/i.test(d.name)); if (w) $("pg-edev").value = w.id; }
  if (!$("pg-month").value) { const t = new Date(); t.setUTCDate(0); $("pg-month").value = t.toISOString().slice(0, 7); }
  if (!pgDraft || pgDraft.key !== pgKey()) pgLoadDraft();
  renderPgRows();
}
function renderPgRows() {
  const inp = (i, k, v, w, num) => `<input type="text"${num ? ' inputmode="decimal"' : ""} value="${esc(String(v ?? ""))}" data-pr="${i}" data-k="${k}" style="width:${w}px">`;
  const sum = pgDraft.rows.reduce((a, r) => { const n = parseNum(String(r.runs)) || 0; a.n += n; a.k += n * (parseNum(String(r.kwh)) || 0); a.l += n * (parseNum(String(r.l)) || 0); return a; }, { n: 0, k: 0, l: 0 });
  $("pg-rows").innerHTML = `<thead><tr><th class="l">Programm</th><th>°C</th><th>U/min</th><th class="l">Zusatz</th><th>Anzahl</th><th>kWh je Gang</th><th>l je Gang</th><th></th></tr></thead><tbody>${
    pgDraft.rows.map((r, i) => `<tr><td class="l">${inp(i, "prog", r.prog, 150)}</td><td>${inp(i, "temp", r.temp, 50, 1)}</td><td>${inp(i, "rpm", r.rpm, 60, 1)}</td><td class="l">${inp(i, "extra", r.extra, 90)}</td>
      <td>${inp(i, "runs", r.runs, 50, 1)}</td><td>${inp(i, "kwh", r.kwh, 60, 1)}</td><td>${inp(i, "l", r.l, 60, 1)}</td><td><button class="x" data-pr-del="${i}" aria-label="Zeile löschen">×</button></td></tr>`).join("")}</tbody>
    <tfoot><tr><td class="l">Summe${pgDraft.stored ? ` <span class="pill">gespeichert</span>` : ""}</td><td></td><td></td><td></td><td>${nf(sum.n)}</td><td>${nf(sum.k, 2)} kWh</td><td>${nf(sum.l)} l</td><td></td></tr></tfoot>`;
  $("pg-msg").innerHTML = pgMsg;
}
function wirePrograms() {
  $("pg-dev").addEventListener("change", renderPrograms); $("pg-metric").addEventListener("change", renderPrograms);
  $("pg-edev").addEventListener("change", () => { pgMsg = ""; pgLoadDraft(); renderPgRows(); });
  $("pg-month").addEventListener("change", () => { pgMsg = ""; pgLoadDraft(); renderPgRows(); });
  $("pg-addrow").addEventListener("click", () => { pgDraft.rows.push({ prog: "", temp: "", rpm: "", extra: "", runs: "", kwh: "", l: "" }); renderPgRows(); });
  $("pg-rows").addEventListener("change", e => { const i = e.target.dataset.pr; if (i === undefined) return; pgDraft.rows[+i][e.target.dataset.k] = e.target.value.trim(); renderPgRows(); });
  $("pg-rows").addEventListener("click", e => { const i = e.target.dataset.prDel; if (i === undefined) return; pgDraft.rows.splice(+i, 1); if (!pgDraft.rows.length) pgDraft.rows.push({ prog: "", temp: "", rpm: "", extra: "", runs: "", kwh: "", l: "" }); renderPgRows(); });
  $("pg-save").addEventListener("click", async () => {
    const dev = $("pg-edev").value, m = $("pg-month").value, num = v => String(v ?? "").trim() === "" ? null : parseNum(String(v));
    if (!dev || !/^\d{4}-\d{2}$/.test(m)) { pgMsg = "Bitte Gerät und Monat wählen."; renderPgRows(); return; }
    const rows = [], seen = new Set();
    for (const r of pgDraft.rows) {
      if (!String(r.prog || "").trim() && String(r.runs ?? "").trim() === "") continue;
      const x = { device_id: dev, month: `${m}-01`, program: String(r.prog).trim(), temp: Math.round(num(r.temp) || 0), rpm: Math.round(num(r.rpm) || 0), extra: String(r.extra || "").trim(),
        runs: num(r.runs), kwh_run: num(r.kwh), l_run: num(r.l) };
      if (!x.program || !(x.runs >= 0) || x.runs % 1 || (x.kwh_run != null && !(x.kwh_run >= 0)) || (x.l_run != null && !(x.l_run >= 0))) { pgMsg = `Zeile „${esc(x.program || "?")}“: Programm und Anzahl (ganze Zahl) angeben, kWh und Liter als Zahl ≥ 0.`; renderPgRows(); return; }
      const k = [x.program, x.temp, x.rpm, x.extra].join("|"); if (seen.has(k)) { pgMsg = `„${esc(x.program)}“ mit gleicher Temperatur, Drehzahl und Zusatz steht doppelt da; bitte zusammenfassen.`; renderPgRows(); return; }
      seen.add(k); rows.push(x);
    }
    try {
      await store.savePrograms(dev, `${m}-01`, rows);
      S.programs = (S.programs || []).filter(p => !(p.dev === dev && p.m === m)).concat(rows.map(r => ({ dev, m, prog: r.program, temp: r.temp, rpm: r.rpm, extra: r.extra, runs: r.runs, kwh: r.kwh_run, l: r.l_run })));
      let extra = "";
      if ($("pg-sum").checked && rows.length) {
        const hasDay = (S.deviceDays || []).some(r => r.dev === dev && r.d.startsWith(m) && r.src === "day");
        if (hasDay) extra = " Monatssumme nicht übernommen: für diesen Monat gibt es Tageswerte einer Messsteckdose.";
        else { const k = rows.reduce((a, r) => a + r.runs * (r.kwh_run || 0), 0), l = rows.some(r => r.l_run != null) ? rows.reduce((a, r) => a + r.runs * (r.l_run || 0), 0) : null, n = rows.reduce((a, r) => a + r.runs, 0);
          const mr = monthRows(m, { kwh: Math.round(k * 100) / 100, water_l: l != null ? Math.round(l) : null, runs: n }).map(r => ({ ...r, device_id: dev }));
          const sv = await saveDevRows(mr); extra = ` Gerätewerte: ${kwh(k, 2)}${l != null ? `, ${nf(l)} l` : ""}, ${nf(n)} Gänge.` + lockTxt(sv.blocked); }
      }
      pgMsg = `${monthLabel(m)}: ${nf(rows.length)} Programme gespeichert.${extra}`; pgDraft = null; refreshCalc(); rerender();
    } catch (err) { pgMsg = "Speichern fehlgeschlagen: " + esc(err.message); renderPgRows(); }
  });
}
// v0.53: Sperre – ein Gerät mit „gemessen bis“ (dv.to) nimmt ab diesem Tag keine Werte mehr an (Messsteckdose umgesteckt)
// v0.55: zusätzlich gesperrte Zeiträume (dv.lock = [[von, bis], …]), z. B. wenn Messsteckdosen vertauscht waren
const devLocked = (id, day) => { const d = (S.devices || []).find(x => x.id === id); if (!d) return false;
  return !!(d.to && day >= d.to) || (Array.isArray(d.lock) && d.lock.some(r => Array.isArray(r) && day >= r[0] && day <= (r[1] || r[0]))); };
async function saveDevRows(rows) {
  const ok = rows.filter(r => !devLocked(r.device_id, r.day));
  if (ok.length) { await store.saveDevice(ok); mergeDeviceDays(ok); }
  return { n: ok.length, blocked: rows.length - ok.length };
}
const lockTxt = b => b ? ` ${nf(b)} Tage gesperrt (Messende bzw. gesperrter Zeitraum, nicht übernommen).` : "";
function newDevice(name, from = "") { const d = { id: crypto.randomUUID().slice(0, 8), name, from, note: "" }; (S.devices = S.devices || []).push(d); return d; }
function wireDevices() {
  $("tp-day").addEventListener("change", e => { tpDay = e.target.value; renderPowerDay(); });
  $("tp-avg").addEventListener("change", () => renderPowerDay());
  $("dv-add").addEventListener("click", () => { newDevice("Neues Gerät"); persist(); rerender(); });
  $("dv-list").addEventListener("change", e => { const el = e.target; if (el.dataset.dv === undefined) return; const d = S.devices[+el.dataset.dv]; d[el.dataset.k] = el.value.trim(); persist(); rerender(); });
  $("dv-list").addEventListener("click", e => { const i = e.target.dataset.dvDel; if (i === undefined) return; const d = S.devices[+i];
    if (!confirm(`Gerät „${d.name}“ aus der Liste entfernen? Gespeicherte Tageswerte bleiben in der Datenbank, zählen aber nicht mehr.`)) return;
    S.devices.splice(+i, 1); persist(); rerender(); });
  $("dvm-save").addEventListener("click", async () => {
    const id = $("dvm-dev").value, ym = $("dvm-month").value, k = parseNum($("dvm-kwh").value), l = $("dvm-l").value.trim() ? parseNum($("dvm-l").value.trim().replace(/^(\d{1,3})((?:\.\d{3})+)$/, (m, a, b) => a + b.replace(/\./g, ""))) : null, n = $("dvm-runs").value.trim() ? parseNum($("dvm-runs").value) : null;
    if (!id || !/^\d{4}-\d{2}$/.test(ym) || !(k >= 0) || (l != null && !(l >= 0)) || (n != null && !(n >= 0))) { dvMsg = "Bitte Gerät, Monat und kWh angeben (Zahlen ≥ 0)."; renderDevices(); return; }
    const rows = monthRows(ym, { kwh: k, water_l: l, runs: n }).map(r => ({ ...r, device_id: id }));
    if (rows.some(r => devLocked(id, r.day))) { const dv = S.devices.find(d => d.id === id); dvMsg = dv.to && rows.some(r => r.day >= dv.to) ? `Gesperrt: Für dieses Gerät endet die Messung am ${dde(dv.to)} – Monatswerte ab diesem Monat werden nicht angenommen (Feld „gemessen bis“ in der Geräteliste).` : "Gesperrt: Der Monat enthält einen gesperrten Zeitraum dieses Geräts (siehe Notiz)."; renderDevices(); return; }
    try { await store.saveDevice(rows); mergeDeviceDays(rows); dvMsg = `${monthLabel(ym)} gespeichert: ${kwh(k, 2)}${l != null ? `, ${nf(l)} l` : ""}${n != null ? `, ${nf(n)} Programme` : ""} (gleichmäßig auf ${rows.length} Tage verteilt).`;
      ["dvm-kwh", "dvm-l", "dvm-runs"].forEach(x => $(x).value = ""); refreshCalc(); rerender(); }
    catch (err) { dvMsg = "Speichern fehlgeschlagen: " + esc(err.message); renderDevices(); }
  });
}
function mergeDeviceDays(rows) {
  const key = r => r.dev + "|" + r.d, map = new Map((S.deviceDays || []).map(r => [key(r), r]));
  for (const r of rows) map.set(r.device_id + "|" + r.day, { dev: r.device_id, d: r.day, kwh: r.kwh, l: r.water_l ?? null, runs: r.runs ?? null, src: r.src });
  S.deviceDays = [...map.values()];
}
// Import Messsteckdosen (Daten-Seite): Tapo-CSV und Meross-Excel; SheetJS wird erst bei Bedarf geladen
let dvImports = null, dvImportMsg = "";
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => { const sc = document.createElement("script"), v = document.querySelector('meta[name="app-version"]')?.content || "";
    sc.src = `vendor/xlsx.core.min.js?v=${v}`; sc.onload = () => res(window.XLSX); sc.onerror = () => rej(new Error("Excel-Leser konnte nicht geladen werden (offline?).")); document.head.appendChild(sc); });
}
async function readDeviceFile(f) {
  if (/\.xlsx?$/i.test(f.name)) {
    const X = await loadXlsx(), wb = X.read(await f.arrayBuffer(), { type: "array" });
    const sheets = Object.fromEntries(wb.SheetNames.map(n => [n, X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true })]));
    return { name: f.name, kind: "Meross", guess: null, ...parseMerossSheets(sheets) };
  }
  return { name: f.name, kind: "Tapo", guess: tapoDeviceName(f.name), ...parseTapoCsv(await f.text()) };
}
function renderDevImport() {
  const devs = S.devices || [], opt = (sel) => `<option value="">– Gerät wählen –</option>${devs.map(d => `<option value="${d.id}"${d.id === sel ? " selected" : ""}>${esc(d.name)}</option>`).join("")}<option value="new"${sel === "new" ? " selected" : ""}>Neues Gerät …</option>`;
  let h = S.deviceError ? flag("Tabelle fehlt noch in Supabase: bitte <b>docs/UPDATE_V32.sql</b> im SQL Editor ausführen.") : "";
  if (dvImports) {
    h += `<div class="tbl-wrap"><table><thead><tr><th class="l">Datei</th><th class="l">Gerät</th><th>Tage</th><th>von – bis</th><th>davon aus Monatssummen</th><th class="l">Vorschau</th></tr></thead><tbody>${dvImports.map((x, i) => {
      const dv = devs.find(d => d.id === x.dev), df = dv ? diffDevice((S.deviceDays || []).filter(r => r.dev === dv.id).map(r => ({ day: r.d, kwh: r.kwh, src: r.src, water_l: r.l })), x.rows, dv.from || "") : null;
      x.diff = df;
      return `<tr><td class="l">${esc(x.name)} <span class="pill">${x.kind}</span></td><td class="l"><select data-dvi="${i}">${opt(x.dev)}</select>${x.dev === "new" ? ` <input type="text" data-dvn="${i}" value="${esc(x.newName || x.guess || "")}" placeholder="Name">` : ""}</td>
        <td>${nf(x.rows.length)}</td><td>${x.rows.length ? `${dde(x.rows[0].day)} – ${dde(x.rows[x.rows.length - 1].day)}` : "–"}</td><td>${nf(x.rows.filter(r => r.src === "month").length)}</td>
        <td class="l">${df ? `${df.neu} neu, ${df.geaendert} geändert, ${df.gleich} gleich${df.vorher ? `, ${df.vorher} vor „gemessen ab“ ignoriert` : ""}` : x.dev === "new" ? "neues Gerät" : "–"}${x.hourly?.length ? `<br><span class="note">${nf(x.hourly.length)} Tage mit Stundenwerten</span>` : ""}${x.errors.length ? `<br><span class="error">${esc(x.errors.slice(0, 3).join(" "))}</span>` : ""}</td></tr>`; }).join("")}</tbody></table></div>
      <div class="row"><button type="button" id="dvi-save">Übernehmen</button><button type="button" class="ghost" id="dvi-cancel">Abbrechen</button></div>`;
  }
  $("dv-result").innerHTML = h + (dvImportMsg ? `<p class="note">${dvImportMsg}</p>` : "");
}
function wireDevImport() {
  $("dv-file").addEventListener("change", async e => {
    const files = [...e.target.files]; e.target.value = ""; if (!files.length) return;
    dvImportMsg = "Lese Dateien …"; renderDevImport();
    try {
      dvImports = await Promise.all(files.map(readDeviceFile));
      for (const x of dvImports) { const m = x.guess && (S.devices || []).find(d => d.name.toLowerCase() === x.guess.toLowerCase()); x.dev = m ? m.id : (x.guess ? "new" : ""); x.newName = x.guess || ""; }
      dvImportMsg = "";
    } catch (err) { dvImports = null; dvImportMsg = esc(err.message); }
    renderDevImport();
  });
  $("dv-result").addEventListener("change", e => {
    const i = e.target.dataset.dvi ?? e.target.dataset.dvn; if (i === undefined || !dvImports) return;
    if (e.target.dataset.dvi !== undefined) dvImports[+i].dev = e.target.value; else dvImports[+i].newName = e.target.value.trim();
    renderDevImport();
  });
  $("dv-result").addEventListener("click", async e => {
    if (e.target.id === "dvi-cancel") { dvImports = null; dvImportMsg = ""; renderDevImport(); return; }
    if (e.target.id !== "dvi-save" || !dvImports) return;
    if (dvImports.some(x => !x.dev || (x.dev === "new" && !x.newName))) { dvImportMsg = "Bitte jeder Datei ein Gerät zuordnen."; renderDevImport(); return; }
    e.target.disabled = true; dvImportMsg = "Speichert …"; renderDevImport();
    try {
      let n = 0, blocked = 0, nh = 0, hourErr = "", changed = false;
      for (const x of dvImports) {
        if (x.dev === "new") { const d = newDevice(x.newName, x.rows[0]?.day || ""); x.dev = d.id; changed = true; }
        const dv = S.devices.find(d => d.id === x.dev);
        const rows = x.rows.filter(r => !dv.from || r.day >= dv.from).map(r => ({ device_id: dv.id, day: r.day, kwh: r.kwh, src: r.src }));
        if (rows.length) { const sv = await saveDevRows(rows); n += sv.n; blocked += sv.blocked; }
        // v0.56: Stundenwerte (Excel-Blatt „Tag“) – gleiche Regeln wie Tageswerte (gemessen ab, Sperren)
        const hr = (x.hourly || []).filter(r => (!dv.from || r.day >= dv.from) && !devLocked(dv.id, r.day)).map(r => ({ device_id: dv.id, day: r.day, hours: r.hours }));
        if (hr.length && !S.deviceHourlyError && store.saveDeviceHourly) {
          try { await store.saveDeviceHourly(hr); const key = r => r.dev + "|" + r.d, m = new Map((S.deviceHours || []).map(r => [key(r), r]));
            for (const r of hr) m.set(r.device_id + "|" + r.day, { dev: r.device_id, d: r.day, h: r.hours }); S.deviceHours = [...m.values()]; nh += hr.length; }
          catch (err) { hourErr = err.message; } }
      }
      if (changed) persist();
      dvImportMsg = `${nf(n)} Tageswerte gespeichert.` + lockTxt(blocked) + (nh ? ` Stundenwerte für ${nf(nh)} Tage gespeichert.` : "") + (hourErr ? ` Stundenwerte nicht gespeichert: ${esc(hourErr)}` : "") + (S.deviceHourlyError && (dvImports || []).some(x => x.hourly?.length) ? " Stundenwerte nicht gespeichert: bitte <b>docs/UPDATE_V56.sql</b> ausführen." : ""); dvImports = null; refreshCalc(); rerender();
    } catch (err) { dvImportMsg = "Speichern fehlgeschlagen: " + esc(err.message); renderDevImport(); }
  });
}


/* ---------- Raumklima (v0.33) ---------- */
const rkColor = i => css(DV_PAL[i % DV_PAL.length]);
function renderClimate(){
  const RS = periodSel(), fl = [], all = (S.climate || []).filter(r => r.n >= 48).map(r => r.d).sort();
  if (S.climateError) fl.push(flag("Tabelle für das Raumklima fehlt noch in Supabase: bitte <b>docs/UPDATE_V33.sql</b> im SQL Editor ausführen.", true));
  let P = RS.P; if (RS.all && all.length) P = { from: all[0], to: all[all.length - 1] };
  const st = all.length ? C.climateStats(P.from, P.to) : [];
  if (!all.length) fl.push(flag("Noch keine Raumklima-Daten: unter „Daten → Raumklima“ die Govee-Exporte hochladen.", true));
  else if (!st.length) fl.push(flag(`Keine Raumklima-Daten im gewählten Zeitraum. Vorhanden: ${dde(all[0])} bis ${dde(all[all.length - 1])}.`, true));
  for (const x of st) {
    const nightWet = x.rhNight != null && x.rhDay != null && x.rhNight >= 60 && x.rhNight - x.rhDay >= 5;
    if (x.wet != null && (x.wet >= 0.3 || nightWet)) fl.push(flag(`${esc(x.name)}: ${pct(x.wet)} der Zeit 60 % Feuchte oder mehr${x.rhNight != null && x.rhDay != null && x.rhNight - x.rhDay >= 3 ? `, nachts ${nf(x.rhNight)} % gegen tagsüber ${nf(x.rhDay)} %` : ""}. Auf Dauer Schimmelrisiko an kühlen Wänden: mehr lüften, nachts die Lüftung nicht ganz abschalten.`));
    if (x.dry != null && x.dry >= 0.5) fl.push(flag(`${esc(x.name)}: ${pct(x.dry)} der Zeit unter 40 % Feuchte, die Luft ist trocken. Lüftung auf kleinere Stufe oder nachts drosseln.`, true));
  }
  $("rk-flags").innerHTML = fl.join("");
  const rooms = S.rooms || [], ids = [...new Set([...rooms.map(r => r.id), ...st.map(x => x.id)])], ci = id => ids.indexOf(id);
  $("rk-tbl").innerHTML = st.length ? `<thead><tr><th class="l">Raum</th><th>Temperatur</th><th>nachts</th><th>Feuchte</th><th>nachts</th><th>tagsüber</th><th>min – max</th><th>unter 40 %</th><th>ab 60 %</th><th>Tage</th></tr></thead><tbody>${
    st.map(x => `<tr><td class="l"><span class="dot" style="background:${rkColor(ci(x.id))}"></span>${esc(x.name)}</td><td>${deg(x.t)}</td><td>${deg(x.tNight)}</td><td>${nf(x.rh)} %</td><td>${x.rhNight != null ? nf(x.rhNight) + " %" : "–"}</td><td>${x.rhDay != null ? nf(x.rhDay) + " %" : "–"}</td><td>${nf(x.lo)} – ${nf(x.hi)} %</td>
      <td${x.dry >= 0.5 ? ' style="color:var(--warn);font-weight:600"' : ""}>${x.dry != null ? pct(x.dry) : "–"}</td><td${x.wet >= 0.3 ? ' style="color:var(--warn);font-weight:600"' : ""}>${x.wet != null ? pct(x.wet) : "–"}</td><td>${nf(x.days)}</td></tr>`).join("")}</tbody>` : "";
  const k = $("rk-metric").value || "rh";
  $("rk-chart-title").textContent = k === "rh" ? "Luftfeuchte je Raum" : "Temperatur je Raum";
  if (st.length) {
    const ser = C.climateSeries(P.from, P.to, k), lab = ser.ks.map(b => ser.g === "day" ? dde(b).slice(0, 6) : monthLabel(b));
    const band = v => ({ type: "line", label: v === 40 ? "40 %" : "60 %", data: ser.ks.map(() => v), borderColor: css("--muted"), borderDash: [2, 4], borderWidth: 1, pointRadius: 0, fill: false });
    chart("rk-chart", { type: "line", data: { labels: lab, datasets: [
      ...st.map(x => ({ label: x.name, data: ser.ks.map(b => ser.val[x.id]?.[b] ?? null), borderColor: rkColor(ci(x.id)), backgroundColor: rkColor(ci(x.id)), pointRadius: ser.g === "day" ? 0 : 2, borderWidth: 1.8, spanGaps: false })),
      ...(k === "t" && Object.keys(ser.tout).length ? [{ label: "außen", data: ser.ks.map(b => ser.tout[b] ?? null), borderColor: css("--muted"), borderDash: [5, 4], pointRadius: 0, borderWidth: 1.2 }] : []),
      ...(k === "rh" ? [band(40), band(60)] : [])] },
      options: { plugins: { ebTotals: false, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.parsed.y, 1)} ${k === "rh" ? "%" : "°C"}` } } },
        scales: { x: { ticks: { maxTicksLimit: 10 } }, y: { title: { display: true, text: k === "rh" ? "% relative Feuchte" : "°C" } } } } });
    const sel = $("rk-room"), cur = sel.value; sel.innerHTML = st.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("");
    sel.value = st.some(x => x.id === cur) ? cur : (st.find(x => /schlaf/i.test(x.name)) || st[0]).id;
    const pr = C.climateProfile(sel.value, P.from, P.to);
    chart("rk-prof", { type: "line", data: { labels: Array.from({ length: 24 }, (_, h) => `${h} Uhr`), datasets: [
      { label: "Feuchte %", data: pr.hours.map(x => x ? x.rh : null), borderColor: css("--grid"), backgroundColor: css("--grid"), pointRadius: 2, yAxisID: "y" },
      { label: "Temperatur °C", data: pr.hours.map(x => x ? x.t : null), borderColor: css("--heat"), backgroundColor: css("--heat"), pointRadius: 2, yAxisID: "y1" }] },
      options: { plugins: { ebTotals: false }, scales: { x: { ticks: { maxTicksLimit: 12 } }, y: { title: { display: true, text: "%" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "°C" } } } } });
    $("rk-note").innerHTML = `<p class="note">Zeitraum ${dde(P.from)} – ${dde(P.to)}; Tagesverlauf aus ${nf(pr.days)} Tagen. Steigt die Feuchte nachts deutlich an und fällt sie ab dem Einschalten der Lüftung, kommt die Feuchte von den Schlafenden und die Lüftung fehlt nachts.</p>`;
  } else { chart("rk-chart", { type: "line", data: { labels: [], datasets: [] } }); chart("rk-prof", { type: "line", data: { labels: [], datasets: [] } }); $("rk-note").innerHTML = ""; }
  $("rk-rooms").innerHTML = rooms.length ? `<thead><tr><th class="l">Raum</th><th class="l">Notiz</th><th>Tage</th></tr></thead><tbody>${rooms.map((r, i) => `<tr><td class="l"><input type="text" value="${esc(r.name)}" data-rk="${i}" data-k="name"></td><td class="l"><input type="text" value="${esc(r.note || "")}" data-rk="${i}" data-k="note" style="min-width:220px"></td><td>${nf((S.climate || []).filter(c => c.room === r.id).length)}</td></tr>`).join("")}</tbody>` : "";
}
let rkImports = null, rkMsg = "";
function renderClimImport() {
  const rooms = S.rooms || [], opt = sel => `${rooms.map(r => `<option value="${esc(r.id)}"${r.id === sel ? " selected" : ""}>${esc(r.name)}</option>`).join("")}<option value="new"${sel === "new" ? " selected" : ""}>Neuer Raum …</option>`;
  let h = S.climateError ? flag("Tabelle fehlt noch in Supabase: bitte <b>docs/UPDATE_V33.sql</b> im SQL Editor ausführen.") : "";
  if (rkImports) h += `<div class="tbl-wrap"><table><thead><tr><th class="l">Datei</th><th class="l">Raum</th><th>Tage</th><th>von – bis</th><th>vollständig</th></tr></thead><tbody>${rkImports.map((x, i) => `<tr><td class="l">${esc(x.name)}${x.source ? ` <span class="pill">${x.source === "tapo" ? "Tapo" : "Govee"}</span>` : ""}${x.skipped ? `<br><span class="note">${nf(x.skipped)} markierte Werte übersprungen</span>` : ""}</td>
      <td class="l"><select data-rki="${i}">${opt(x.room)}</select>${x.room === "new" ? ` <input type="text" data-rkn="${i}" value="${esc(x.newName || "")}" placeholder="Raumname">` : ""}</td><td>${nf(x.rows.length)}</td>
      <td>${x.rows.length ? `${dde(x.from)} – ${dde(x.to)}` : "–"}</td><td>${nf(x.rows.filter(r => r.n >= 90).length)}${x.errors.length ? `<br><span class="error">${esc(x.errors[0])}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>
    <div class="row"><button type="button" id="rki-save">Übernehmen</button><button type="button" class="ghost" id="rki-cancel">Abbrechen</button></div>`;
  $("rk-result").innerHTML = h + (rkMsg ? `<p class="note">${rkMsg}</p>` : "")
    + `<p class="note">Gespeichert: ${(S.rooms || []).map(r => `${esc(r.name)} ${nf((S.climate || []).filter(c => c.room === r.id).length)} Tage`).join(", ") || "noch nichts"}.</p>`;
}
function wireClimate() {
  $("rk-metric").addEventListener("change", () => renderClimate());
  $("rk-room").addEventListener("change", () => renderClimate());
  $("rk-rooms").addEventListener("change", e => { const el = e.target; if (el.dataset.rk === undefined) return; S.rooms[+el.dataset.rk][el.dataset.k] = el.value.trim(); persist(); rerender(); });
  $("rk-file").addEventListener("change", async e => {
    const files = [...e.target.files]; e.target.value = ""; if (!files.length) return;
    rkImports = await Promise.all(files.map(async f => ({ name: f.name, ...parseClimateCsv(await f.text()), guess: goveeRoomName(f.name) })));
    for (const x of rkImports) { const m = x.guess && (S.rooms || []).find(r => r.name.toLowerCase() === x.guess.toLowerCase() || r.id.toLowerCase() === x.guess.toLowerCase()); x.room = m ? m.id : "new"; x.newName = x.guess || ""; }
    rkMsg = ""; renderClimImport();
  });
  $("rk-result").addEventListener("change", e => {
    if (!rkImports) return; const i = e.target.dataset.rki ?? e.target.dataset.rkn; if (i === undefined) return;
    if (e.target.dataset.rki !== undefined) rkImports[+i].room = e.target.value; else rkImports[+i].newName = e.target.value.trim();
    renderClimImport();
  });
  $("rk-result").addEventListener("click", async e => {
    if (e.target.id === "rki-cancel") { rkImports = null; rkMsg = ""; renderClimImport(); return; }
    if (e.target.id !== "rki-save" || !rkImports) return;
    if (rkImports.some(x => x.room === "new" && !x.newName)) { rkMsg = "Bitte jeder Datei einen Raumnamen geben."; renderClimImport(); return; }
    e.target.disabled = true; rkMsg = "Speichert …"; renderClimImport();
    try {
      let n = 0, kept = 0, changed = false;
      for (const x of rkImports) {
        if (x.room === "new") { const ex = (S.rooms || []).find(r => r.name.toLowerCase() === x.newName.toLowerCase());
          if (ex) x.room = ex.id; else { (S.rooms = S.rooms || []).push({ id: x.newName, name: x.newName, note: "" }); x.room = x.newName; changed = true; } }
        // v0.49: vorhandenen Tag nur durch einen mit mindestens gleich vielen Messwerten ersetzen
        const have = new Map((S.climate || []).filter(c => c.room === x.room).map(c => [c.d, +c.n || 0]));
        const rows = x.rows.map(r => ({ ...r, room: x.room })).filter(r => { const k = have.get(r.day); if (k != null && k > r.n) { kept++; return false; } return true; });
        if (rows.length) { await store.saveClimate(rows);
          const key = r => r.room + "|" + r.d, map = new Map((S.climate || []).map(r => [key(r), r]));
          for (const r of rows) map.set(r.room + "|" + r.day, { room: r.room, d: r.day, n: r.n, t: r.t, rh: r.rh, lo: r.rh_min, hi: r.rh_max, dry: r.h_dry, wet: r.h_wet, hours: r.hours });
          S.climate = [...map.values()]; n += rows.length; }
      }
      if (changed) persist();
      rkMsg = `${nf(n)} Tage gespeichert.` + (kept ? ` ${nf(kept)} vorhandene Tage mit mehr Messwerten behalten.` : ""); rkImports = null; refreshCalc(); rerender();
    } catch (err) { rkMsg = "Speichern fehlgeschlagen: " + esc(err.message); renderClimImport(); }
  });
}


/* ---------- Zusammenhänge (v0.34) ---------- */
const REL_COL = ["--grid","--sun","--heat","--batt","--warn","--feed","--loss","--muted"];
function renderRelations(){
  const RS = periodSel(); let P = RS.P;
  if (RS.all) P = { from: A.dates[0], to: A.dates[A.n - 1] };
  const cards = C.relations(P.from, P.to), box = $("rel-cards");
  const price = g => { const t = C.currentTariff(g); return t ? t.ap / 100 : null; };
  const X = explainAll(cards, { pAs: price("as"), pWp: price("wp") || price("as") }), XI = Object.fromEntries(X.list.map(x => [x.id, x]));
  $("rel-top").innerHTML = X.top.length
    ? `<h2>Die wichtigsten Erkenntnisse</h2><ol class="rel-top">${X.top.map(t => `<li><b>${esc(t.title)}</b> (${t.euro >= 0 ? "" : "−"}${eur(Math.abs(t.euro))} im Jahr): ${esc(t.text || "")} <a href="#rel-${t.id}" class="note">zur Karte</a></li>`).join("")}</ol><p class="note">Nur Karten mit belastbarem Ergebnis, sortiert nach Wirkung in Euro (aktueller Arbeitspreis).</p>`
    : `<h2>Die wichtigsten Erkenntnisse</h2><p class="note">Noch keine Karte mit belastbarem Ergebnis und Euro-Wirkung im gewählten Zeitraum. Einen längeren Zeitraum wählen oder Daten nachtragen – unter jeder Karte steht, was fehlt.</p>`;
  box.innerHTML = cards.map(c => `<div class="panel" id="rel-${c.id}"><h2>${esc(c.title)} <span class="pill"${c.v === "belastbar" ? ' style="background:var(--ok);color:#fff"' : ""}>${c.v}</span></h2>
    <p class="note">${esc(c.q)}</p><div class="chart"><canvas id="rel-c-${c.id}"></canvas></div><div class="note" id="rel-t-${c.id}"></div>
    <div class="rel-x" id="rel-x-${c.id}"></div></div>`).join("");
  for (const c of cards) {
    const t = [];
    if (c.bars) {
      chart(`rel-c-${c.id}`, { type: "bar", data: { labels: c.labels, datasets: [{ label: c.y, data: c.bars, backgroundColor: css("--muted") }] },
        options: { plugins: { legend: { display: false }, tooltip: numTip("kWh", 2) }, scales: { y: { beginAtZero: true, title: { display: true, text: c.y } } } } });
      const v = c.bars.filter(x => x != null); if (v.length) { const avg = v.reduce((a, b) => a + b, 0) / v.length, mx = Math.max(...v), mi = c.bars.indexOf(mx);
        t.push(`Ø ${nf(avg, 2)} kWh pro Tag ohne die gemessenen Geräte, am höchsten am ${c.labels[mi]} (${nf(mx, 2)} kWh). Grundlage: ${nf(c.f.n)} Tage.`); }
    } else {
      const groups = [...new Set(c.pts.map(p => p.g))];
      const ds = groups.map((g, i) => ({ type: "scatter", label: g, data: c.pts.filter(p => p.g === g).map(p => ({ x: p.x, y: p.y, d: p.d })), backgroundColor: css(REL_COL[i % REL_COL.length]), pointRadius: c.monthly ? 5 : 3 }));
      if (c.f.slope != null) { const xs = c.pts.map(p => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
        ds.push({ type: "line", label: "Anpassung", data: [{ x: x0, y: c.f.icept + c.f.slope * x0 }, { x: x1, y: c.f.icept + c.f.slope * x1 }], borderColor: css("--ink"), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 }); }
      chart(`rel-c-${c.id}`, { type: "scatter", data: { datasets: ds }, options: { plugins: { ebTotals: false, tooltip: { callbacks: { label: k => `${k.raw.d ? (c.monthly ? monthLabel(k.raw.d) : dde(k.raw.d)) + ": " : ""}${nf(k.parsed.x, 1)} → ${nf(k.parsed.y, 2)}` } } },
        scales: { x: { type: "linear", title: { display: true, text: c.x } }, y: { title: { display: true, text: c.y } } } } });
      if (c.f.slope != null) t.push(`Gerade: ${c.f.slope >= 0 ? "+" : "−"}${nf(Math.abs(c.f.slope), Math.abs(c.f.slope) < 0.1 ? 3 : 2)} ${c.unit}, R² ${nf(c.f.r2, 2)}, ${nf(c.f.n)} ${c.monthly ? "Monate" : "Tage"}.`);
      else t.push(`${nf(c.f.n || 0)} ${c.monthly ? "Monate" : "Tage"} mit allen nötigen Werten.`);
      const e = c.extra || {};
      if (c.id === "freezer" && e.wash != null) t.push(`Wäschetage (${nf(e.nWash)}): Ø ${nf(e.wash, 3)} kWh, sonst ${nf(e.dry, 3)} kWh (${e.wash >= e.dry ? "+" : "−"}${pct(Math.abs(e.wash / e.dry - 1))}).`);
      if (c.id === "heat" && e.rooms) t.push("Raumtemperatur im Zeitraum: " + e.rooms.map(r => `${esc(r.name)} ${deg(r.t)}${r.tNight != null ? ` (nachts ${deg(r.tNight)})` : ""}`).join(", ") + ".");
      if (c.id === "dhw" && e.base != null && c.f.r2 != null) t.push(`Ohne Zapfung blieben rechnerisch ${nf(Math.max(0, e.base), 2)} kWh pro Tag – das ist die Bereitschaft (Speicherverlust, Zirkulation).`);
      if (c.id === "wash" && e.share != null) t.push(`Waschmaschine ≈ ${pct(e.share)} des Wassers in diesen Monaten.`);
      if (c.id === "pv" && e.full != null) t.push(`Netzbezug an Tagen mit vollem Speicher Ø ${nf(e.full, 2)} kWh (${nf(e.nFull)} Tage), sonst ${nf(e.notFull, 2)} kWh.`);
    }
    if (c.need) t.push(`<b>Fehlt:</b> ${esc(c.need)}`);
    $(`rel-t-${c.id}`).innerHTML = t.map(x => `<p class="note">${x}</p>`).join("");
    const x = XI[c.id], row = (k, v) => v ? `<div class="rel-row"><b>${k}</b><span>${esc(v)}</span></div>` : "";
    $(`rel-x-${c.id}`).innerHTML = `<h3>Was heißt das?</h3>${row("Ergebnis", x.result)}${row("Wie sicher", x.sure)}${row("Was es ausmacht", x.effect)}${row("Was tun", x.todo)}
      <details><summary>Wie lese ich die Grafik?</summary><p class="note">${esc(x.help)}</p></details>`;
  }
}

/* ---------- CO₂ (v0.40) ---------- */
const t_ = kg => Math.abs(kg) >= 1000 ? `${nf(kg/1000,kg>=10000?1:2)} t` : `${nf(kg)} kg`;
const CO_FIELDS = [["y2023","Strommix 2023 g/kWh"],["y2024","Strommix 2024 g/kWh"],["y2025","Strommix 2025 g/kWh"],["y2026","Strommix 2026 g/kWh (leer = 2025)"],
  ["cAs","Vertrag Allgemeinstrom g/kWh"],["cWp","Vertrag Wärmepumpe g/kWh"],["heatRef","Durchschnittsheizung g je kWh Wärme"],["petrol","Benzin g je Liter"],
  ["pvKgKwp","Herstellung PV kg je kWp"],["battKgKwh","Herstellung Speicher kg je kWh"],["persons","Personen im Haushalt"]];
function coVal(cfg,k){ return k.startsWith("y")?cfg.mix[k.slice(1)]:k==="cAs"?cfg.contract.as:k==="cWp"?cfg.contract.wp:cfg[k]; }
function renderOvCo2(){
  const {P}=currentPeriods(), R=C.co2Range(P.from,P.to), T=R.T;
  $("ov-co2").innerHTML = T.days ? `CO₂ im Zeitraum: <b>${t_(T.actual)}</b> (Strommix), ${t_(T.saved)} weniger als ein Haushalt ohne PV, Wärmepumpe und E-Auto. <a href="#co2">Zur CO₂-Bilanz</a>` : "";
}
// v0.47: was der Speicher fürs Klima bringt – Abend-/Nachtstunden gegen Mittagsstunden
function co2BattNote(T){
  if(!(T.pvSelf>0)) return "";
  const g=(kg,kwh)=>kwh>0?nf(kg/kwh*1000):"–", sh=T.pvSelf>0?T.pvBatt/T.pvSelf:0, extra=T.pvBattKg-T.pvBattDayKg;
  const hourly=T.netDays>0;
  return `<div class="rel-x" id="co-batt"><h3>Was bringt der Speicher?</h3>
    <div class="rel-row"><b>Ergebnis</b><span>${nf(T.pvBatt)} kWh Solarstrom kamen aus dem Speicher – ${pct(sh)} des selbst genutzten Solarstroms. Sie ersetzen Netzstrom von im Mittel <b>${g(T.pvBattKg,T.pvBatt)} g/kWh</b> und vermeiden <b>${t_(T.pvBattKg)}</b> CO₂. Direkt genutzter Solarstrom ersetzt ${g(T.pvDirectKg,T.pvDirect)} g/kWh (${t_(T.pvDirectKg)}).</span></div>
    <div class="rel-row"><b>Was es ausmacht</b><span>${hourly?`Weil der Speicher abends und nachts liefert, wenn das Netz schmutziger ist, zählt seine Kilowattstunde ${extra>=0?"mehr":"weniger"} als im Tagesmittel: ${extra>=0?"+":"−"}${t_(Math.abs(extra))} gegenüber einer Rechnung mit dem Tagesmittel.`:"Für den Zeitraum fehlen Netzwerte je Stunde; Speicher und Direktverbrauch werden deshalb mit demselben Tagesfaktor bewertet."}</span></div>
    <details><summary>Wie wird gerechnet?</summary><p class="note">Aus dem Speicher = „Speicher zu Haus“ laut Anker (höchstens der selbst genutzte Solarstrom), der Rest gilt als direkt genutzt. Verluste des Speichers sind enthalten, weil nur die entladene Menge zählt. Anker liefert nur Tageswerte: Direktverbrauch wird nach einer Sonnenkurve (6–20 Uhr, Schwerpunkt mittags) gewichtet, der Speicher gleichmäßig über 17–7 Uhr. Eingespeister Strom zählt mit den Mittagsstunden. Ohne Netzwerte je Stunde gilt der Tagesfaktor.</p></details></div>`;
}
function renderCo2(){
  const RS=periodSel(); let P=RS.P; if(RS.all) P={from:A.dates[0],to:A.dates[A.n-1]};
  const R=C.co2Range(P.from,P.to), T=R.T, cfg=R.cfg, Cp=RS.Cp?C.co2Range(RS.Cp.from,RS.Cp.to).T:null, L=RS.Cp?RS.Cp.label:"";
  const yrs=Math.max(T.days,1)/365, pp=v=>v/cfg.persons/yrs, fl=[];
  if(!T.days){ $("co-flags").innerHTML=flag("Keine Verbrauchsdaten im gewählten Zeitraum.",true); return; }
  if(T.heatEst>0) fl.push(flag(`Für ${nf(T.heatEst)} kWh Wärme fehlen Wärmepumpen-Exportdaten; dafür wird der Strom mit der mittleren Arbeitszahl ${nf(R.copAvg,1)} umgerechnet.`,true));
  if(cfg.contract.as===0&&cfg.contract.wp===0) fl.push(flag("Laut Vertrag beziehst du Ökostrom mit 0 g CO₂/kWh. Das ist eine Bilanzierung über Herkunftsnachweise; physikalisch kommt der deutsche Strommix aus der Leitung. Deshalb ist der Strommix hier der Hauptwert – er zeigt, was dein Verbrauch tatsächlich bewirkt.",true));
  $("co-flags").innerHTML=fl.join("");
  const vs=(a,b)=>b!=null?vsTxt(a,b,v=>t_(v),L):"";
  $("co-kpis").innerHTML=
     kpi(t_(T.actual),"Ausstoß (Strommix)",`Wärmepumpe ${t_(T.wpKg)}, Allgemeinstrom ${t_(T.asKg)}, Auto ${t_(T.carKg)}`+(T.netDays?`; ${nf(T.netDays)} von ${nf(T.days)} Tagen mit Netzwerten je Stunde (mit Jahresfaktor ${t_(T.actualYear)})`:"")+vs(T.actual,Cp&&Cp.actual))
    +kpi(t_(T.contract),"Ausstoß laut Vertrag",`Ökostrom ${nf(cfg.contract.as)} / ${nf(cfg.contract.wp)} g/kWh; übrig bleibt ${T.carKg>0?"das Benzin":"nichts"}`)
    +kpi(t_(T.saved),"Weniger als ohne Technik",`statt ${t_(T.cf)}: ${pct(T.cf>0?T.saved/T.cf:0)} weniger`+vs(T.saved,Cp&&Cp.saved))
    +kpi(t_(pp(T.actual)),"pro Person und Jahr",`${nf(cfg.persons)} Personen; ohne Technik ${t_(pp(T.cf))}; eingespeist zusätzlich ${t_(T.feedKg)} vermieden`);
  // Was heißt das?
  const big=[["die Wärmepumpe statt einer Durchschnittsheizung",T.cfHeatKg-T.wpKg],["der direkt genutzte Solarstrom",T.pvDirectKg],["der Solarstrom aus dem Speicher",T.pvBattKg],["das E-Auto",T.cfCarKg-T.carKg]].sort((a,b)=>b[1]-a[1]);
  const share=k=>T.actual>0?k/T.actual:0, dom=[["die Wärmepumpe",T.wpKg],["der Allgemeinstrom",T.asKg],["das Auto",T.carKg]].sort((a,b)=>b[1]-a[1])[0];
  const row=(k,v)=>v?`<div class="rel-row"><b>${k}</b><span>${v}</span></div>`:"";
  $("co-x").innerHTML=`<div class="rel-x" style="margin-top:0"><h3>Was heißt das?</h3>
    ${row("Ergebnis",`Im Zeitraum hat der Haushalt ${t_(T.actual)} CO₂ verursacht (Strommix ${nf(R.mixFrom)}${R.mixTo!==R.mixFrom?`–${nf(R.mixTo)}`:""} g/kWh). Den größten Teil macht ${dom[0]} mit ${pct(share(dom[1]))}.`)}
    ${row("Was es ausmacht",`Ohne PV, mit einer Durchschnittsheizung und nur mit dem Benziner wären es ${t_(T.cf)} gewesen – ${t_(T.saved)} oder ${pct(T.cf>0?T.saved/T.cf:0)} weniger. Am meisten bringt ${big[0][0]} (${t_(big[0][1])}). Dazu ersetzt der eingespeiste Solarstrom ${t_(T.feedKg)} im Netz.`)}
    ${row("Wie sicher",`Die Größenordnung stimmt; die Einzelwerte hängen an Faktoren mit Spannbreite (Strommix je Jahr, Durchschnittsheizung, graue Emissionen). Bilanz laut Vertrag: ${t_(T.contract)}.`)}
    ${row("Was tun",T.carKg>T.wpKg?"Größter Posten ist das Auto – mit dem E-Auto ab Dezember sinkt er deutlich, vor allem bei Laden mit Solarstrom.":"Größter Posten ist die Wärmepumpe im Winter: Raumtemperatur und Warmwasser-Bereitschaft sind die wirksamsten Stellschrauben (siehe Hebel).")}
    <details><summary>Wie wird gerechnet?</summary><p class="note">Ausstoß = Netzbezug laut Zähler × Strommix des Jahres (Allgemeinstrom und Wärmepumpe) + getankte Liter × 2,37 kg. „Ohne Technik“ = Haushaltsstrom komplett aus dem Netz (Netzbezug + selbst genutzter Solarstrom; direkt genutzter mit den Netzwerten der Mittagsstunden, Strom aus dem Speicher mit denen von Abend und Nacht), die von der Wärmepumpe erzeugte Wärme mit der Durchschnittsheizung (${nf(cfg.heatRef)} g/kWh Wärme), Fahrten des E-Autos mit dem Leon (${nf(R.l100,1)} l/100 km). Eingespeister Strom ersetzt Netzstrom anderer und wird als zusätzliche Gutschrift gezeigt, nicht verrechnet.</p></details></div>`;
  // Monatsgrafik
  const ms=R.months;
  chart("co-chart",{type:"bar",data:{labels:ms.map(m=>monthLabel(m.k)),datasets:[
    {label:"Wärmepumpe",data:ms.map(m=>m.wpKg),backgroundColor:css("--heat"),stack:"a"},
    {label:"Allgemeinstrom",data:ms.map(m=>m.asKg),backgroundColor:css("--grid"),stack:"a"},
    {label:"Auto (Benzin)",data:ms.map(m=>m.carKg),backgroundColor:css("--warn"),stack:"a"},
    {label:"Solarstrom direkt genutzt",data:ms.map(m=>-m.pvDirectKg),backgroundColor:css("--sun"),stack:"a"},
    {label:"Solarstrom aus dem Speicher",data:ms.map(m=>-m.pvBattKg),backgroundColor:css("--batt"),stack:"a"},
    {label:"Eingespeist",data:ms.map(m=>-m.feedKg),backgroundColor:css("--feed"),stack:"a"},
    {type:"line",label:"ohne Technik",data:ms.map(m=>m.cf),borderColor:css("--ink"),borderDash:[5,4],pointRadius:2,borderWidth:1.5}]},
    options:{plugins:{ebTotals:false,tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${t_(Math.abs(c.parsed.y))}`}}},scales:{x:{stacked:true},y:{stacked:true,title:{display:true,text:"kg CO₂"}}}}});
  // Vergleich
  const r=(l,a,b,n)=>`<tr><td class="l">${l}</td><td>${t_(a)}</td><td>${t_(b)}</td><td style="font-weight:600;color:${b-a>=0?"var(--ok)":"var(--warn)"}">${b-a>=0?"−":"+"}${t_(Math.abs(b-a))}</td><td class="l note">${n}</td></tr>`;
  $("co-cmp").innerHTML=`<thead><tr><th class="l">Bereich</th><th>heute</th><th>ohne Technik</th><th>Unterschied</th><th class="l">Annahme</th></tr></thead><tbody>
    ${r("Heizen und Warmwasser",T.wpKg,T.cfHeatKg,`${nf(T.heat)} kWh Wärme, Wärmepumpe gegen Durchschnittsheizung (≈ ¾ Gas/Öl)`)}
    ${r("Haushaltsstrom",T.asKg,T.cfElecKg,`${nf(T.pvSelf)} kWh selbst genutzter Solarstrom ersetzen Netzstrom (${nf(T.pvDirect)} kWh direkt, ${nf(T.pvBatt)} kWh aus dem Speicher)`)}
    ${r("Auto",T.carKg,T.cfCarKg,T.evKm>0?`${nf(T.evKm)} km elektrisch statt Benzin`:`${nf(T.fuelL)} l Benzin getankt; E-Auto ab ${S.cars?.ev?.start?dde(S.cars.ev.start):"Dezember"}`)}
    ${r("<b>Summe</b>",T.actual,T.cf,"")}</tbody>`;
  $("co-cmp-note").innerHTML=`<p class="note">Zusätzlich ersetzt eingespeister Solarstrom ${t_(T.feedKg)} CO₂ im Netz (${nf(T.feed)} kWh). Laden des E-Autos zu Hause steckt im Allgemeinstrom.</p>`+co2BattNote(T);
  // v0.44: CO₂ je Gerät
  const DVs=C.co2Devices(P.from,P.to);
  $("co-dev-panel").hidden=!DVs.length;
  if(DVs.length){ const sum=DVs.reduce((a,x)=>({kwh:a.kwh+x.kwh,grid:a.grid+x.grid,kg:a.kg+x.kg,eur:a.eur+x.eur}),{kwh:0,grid:0,kg:0,eur:0});
    $("co-dev").innerHTML=`<thead><tr><th class="l">Gerät</th><th>kWh</th><th>davon Netz</th><th>kg CO₂</th><th>g je kWh</th><th>€</th><th>Tage</th></tr></thead><tbody>${
      DVs.map(x=>`<tr><td class="l">${esc(x.name)}${x.est?` <span class="pill">${nf(x.est)} Tage ohne Anker</span>`:""}</td><td>${nf(x.kwh,1)}</td><td>${x.share!=null?pct(x.share):"–"}</td><td>${nf(x.kg,1)}</td><td>${x.perKwh!=null?nf(x.perKwh):"–"}</td><td>${eur(x.eur,2)}</td><td>${nf(x.n)}</td></tr>`).join("")}
      <tr><td class="l"><b>Summe</b></td><td><b>${nf(sum.kwh,1)}</b></td><td>${sum.kwh?pct(sum.grid/sum.kwh):"–"}</td><td><b>${nf(sum.kg,1)}</b></td><td>${sum.kwh?nf(sum.kg/sum.kwh*1000):"–"}</td><td><b>${eur(sum.eur,2)}</b></td><td></td></tr></tbody>`;
    const top=DVs[0]; $("co-dev-note").innerHTML=`<p class="note">Die gemessenen Geräte verursachen ${t_(sum.kg)} – ${T.asKg>0?pct(sum.kg/T.asKg):"–"} des Allgemeinstroms. Am meisten: ${esc(top.name)} (${nf(top.kg,1)} kg). Ein niedriger Wert „g je kWh“ heißt: das Gerät läuft oft, wenn Solarstrom da ist. Tageswerte – ob ein Gerät genau in sonnigen Stunden lief, sehen die Daten nicht.</p>`; }
  // Graue Emissionen
  const G=C.co2Grey(A.dates[A.n-1]);
  $("co-grey").innerHTML=`<div class="grid g2">${kpi(t_(G.grey),"Herstellung der Anlage",`${nf(G.kwp,2)} kWp × ${nf(cfg.pvKgKwp)} kg + ${nf(G.cap,1)} kWh Speicher × ${nf(cfg.battKgKwh)} kg`)}${kpi(G.years!=null?`${nf(G.years,1)} Jahre`:"–","CO₂-Rückzahlzeit",`PV spart ${t_(G.perYear)} im Jahr (selbst genutzt und eingespeist)`)}</div>
    <p class="note">Seit ${dde(G.since)} hat die Anlage ${t_(G.done)} CO₂ vermieden – ${G.share!=null?pct(Math.min(G.share,9.99)):"–"} ihrer Herstellung. ${G.share>=1?"Die Herstellung ist bereits ausgeglichen.":"Danach arbeitet sie klimapositiv."} Lebensdauer typischerweise 20–30 Jahre (Module), 10–15 Jahre (Speicher).</p>`;
  // Hebel
  const lev=C.co2Levers(A.dates[A.n-1]);
  $("co-lev").innerHTML=`<thead><tr><th class="l">Hebel</th><th>kg CO₂ / Jahr</th><th>€ / Jahr</th></tr></thead><tbody>${lev.map(x=>`<tr><td class="l">${esc(x.title)}<br><span class="note">${esc(x.note)}</span></td><td>${x.kg?nf(x.kg):"0"}</td><td>${x.eur!=null?eur(x.eur):"–"}</td></tr>`).join("")}</tbody>`;
  // Faktoren
  const f=$("co-form");
  if(!f.children.length) f.innerHTML=CO_FIELDS.map(([k,l])=>`<label class="f">${l}<input type="text" inputmode="decimal" data-co="${k}"></label>`).join("");
  f.querySelectorAll("[data-co]").forEach(el=>{ if(document.activeElement===el) return; const v=coVal(cfg,el.dataset.co); el.value=v==null||v===""?"":String(v).replace(".",","); });
  $("co-hourly").checked=cfg.hourly!==false;
  renderGridCo2(P); $("co-grid-msg").innerHTML=gcMsg;
}
// v0.41: Netz-CO₂ je Stunde
let gcMsg="", gcAutoDone=false;
function renderGridCo2(P){
  const fl=[]; if(S.gridCo2Error) fl.push(flag("Tabelle für Netzwerte fehlt noch in Supabase: bitte <b>docs/UPDATE_V41.sql</b> im SQL Editor ausführen. Bis dahin rechnet die Seite mit dem Jahresfaktor.",true));
  let G=C.gridProfile(P.from,P.to), lab=null;
  if(!G.nd){ const keys=Object.keys(S.gridCo2||{}).sort(); if(keys.length){ const to=keys[keys.length-1], from=addDaysIso(to,-29); G=C.gridProfile(from,to); lab=`letzte 30 Tage mit Werten (${dde(from)} – ${dde(to)})`; } }
  if(!G.nd){ fl.push(flag(S.gridCo2Error?"":"Noch keine Netzwerte gespeichert. „Netzwerte aktualisieren“ unter „Faktoren und Quellen“ holt sie ab Beginn der Anker-Daten.",true)); $("co-grid-flags").innerHTML=fl.join(""); $("co-grid-kpis").innerHTML=""; chart("co-grid-chart",{type:"bar",data:{labels:[],datasets:[]}}); return; }
  if(lab) fl.push(flag(`Im gewählten Zeitraum keine Netzwerte – gezeigt: ${lab}.`,true));
  $("co-grid-flags").innerHTML=fl.join("");
  const hl=h=>`${String(h).padStart(2,"0")}–${String((h+1)%24).padStart(2,"0")} Uhr`;
  const rg=hs=>{ const v=hs.map(h=>G.hours[h]), a=Math.round(Math.min(...v)), b=Math.round(Math.max(...v)); return a===b?`Ø ${nf(a)} g`:`Ø ${nf(a)}–${nf(b)} g`; };
  $("co-grid-kpis").innerHTML=kpi(`${nf(G.mean)} g`,"Netz-Ø je kWh",`${nf(G.nd)} Tage; Jahresfaktor ${nf(C.mixAt(P.to))} g`)
    +kpi(G.best.map(h=>String(h).padStart(2,"0")).join(", ")+" Uhr","Sauberste Stunden",G.best.length?rg(G.best):"")
    +kpi(G.worst.map(h=>String(h).padStart(2,"0")).join(", ")+" Uhr","Schmutzigste Stunden",G.worst.length?rg(G.worst):"")
    +kpi(G.spread!=null?`${nf(G.spread)} g`:"–","Unterschied je kWh",G.spread!=null&&G.mean?`${pct(G.spread/G.mean)} des Mittels – so viel spart Verschieben je kWh Netzstrom`:"");
  const mx=Math.max(...G.hours.filter(v=>v!=null)), mn=Math.min(...G.hours.filter(v=>v!=null));
  chart("co-grid-chart",{type:"bar",data:{labels:G.hours.map((_,h)=>String(h).padStart(2,"0")),datasets:[{label:"g CO₂ je kWh",data:G.hours,
    backgroundColor:G.hours.map(v=>v==null?css("--line"):v<=mn+(mx-mn)/3?css("--ok"):v>=mx-(mx-mn)/3?css("--warn"):css("--muted"))}]},
    options:{plugins:{legend:{display:false},ebTotals:false,tooltip:{callbacks:{title:c=>hl(+c[0].label),label:c=>`${nf(c.parsed.y)} g CO₂ je kWh`}}},scales:{y:{beginAtZero:false,title:{display:true,text:"g CO₂ je kWh"}}}}});
}
export async function syncGridCo2(auto){
  if(!S||!store?.saveGridCo2||!store?.gridCo2Raw||S.gridCo2Error||document.body.classList.contains("ro")) return;
  if(auto&&gcAutoDone) return; gcAutoDone=true;
  const today=iso(new Date()), yest=addDaysIso(today,-1), first=A.dates[0]||addDaysIso(today,-365), have=S.gridCo2||{}, recent=addDaysIso(today,-3);
  let from=null; for(let d=first; d<=yest; d=addDaysIso(d,1)) if(!have[d]||d>=recent){ from=d; break; }
  if(!from) return;
  gcMsg="Netzwerte werden geladen …"; if(current==="p-co2") $("co-grid-msg").innerHTML=gcMsg;
  try{
    const rows=await fetchGridCo2(from,yest,store.gridCo2Raw);
    if(rows.length) await store.saveGridCo2(rows);
    const map={...(S.gridCo2||{})}; rows.forEach(r=>map[r.day]={g:+r.g_mean,hours:r.hours});
    S.gridCo2=map; gcMsg=rows.length?`${nf(rows.length)} Tage Netzwerte gespeichert (${dde(rows[0].day)} – ${dde(rows[rows.length-1].day)}).`:"Keine neuen Netzwerte verfügbar.";
    refreshCalc(); rerender();
  }catch(e){ gcMsg=e.message==="offline"?"Offline – Netzwerte werden beim nächsten Öffnen ergänzt.":`Netzwerte konnten nicht geladen werden: ${esc(e.message)} Die Seite rechnet mit dem Jahresfaktor.`; if(current==="p-co2") $("co-grid-msg").innerHTML=gcMsg; }
}
function wireCo2(){
  $("co-hourly").addEventListener("change",e=>{ S.co2=S.co2||{}; if(e.target.checked) delete S.co2.hourly; else S.co2.hourly=false; persist(); refreshCalc(); rerender(); });
  $("co-grid-sync").addEventListener("click",()=>{ gcAutoDone=false; syncGridCo2(false); });
  $("dy-sync").addEventListener("click",()=>{ gpAutoDone=false; syncGridPrice(false); });
  $("co-form").addEventListener("change",e=>{ const k=e.target.dataset.co; if(!k) return; const raw=e.target.value.trim(), v=raw===""?null:parseNum(raw);
    if(raw!==""&&!(v>=0)){ $("co-msg").textContent="Bitte eine Zahl ≥ 0 eingeben."; return; }
    const c=S.co2=S.co2||{};
    if(k.startsWith("y")){ c.mix=c.mix||{}; if(v==null) delete c.mix[k.slice(1)]; else c.mix[k.slice(1)]=v; }
    else if(k==="cAs"||k==="cWp"){ c.contract=c.contract||{}; c.contract[k==="cAs"?"as":"wp"]=v==null?0:v; }
    else { if(v==null) delete c[k]; else c[k]=v; }
    $("co-msg").textContent="Gespeichert."; persist(); refreshCalc(); rerender(); });
}

/* ---------- Charts ---------- */
const charts = {};
// v0.15: Summe über jedem Balken (gestapelt: Gesamtwert über dem Stapel), nur wenn der Balken breit genug ist.
// Abschalten je Diagramm mit options.plugins.ebTotals = false. Linien und schwebende Balken werden ignoriert.
const ebTotals = { id: "ebTotals", afterDatasetsDraw(ch) {
  if (ch.config.type !== "bar" || ch.options.indexAxis === "y" || ch.options.plugins?.ebTotals === false) return;
  const metas = ch.getSortedVisibleDatasetMetas().filter(m => m.type === "bar" && !m.hidden);
  if (!metas.length || (metas[0].data[0]?.width || 0) < 14) return;
  const ctx = ch.ctx, stacked = !!ch.options.scales?.x?.stacked, n = ch.data.labels.length, fmt = v => nf(v, Math.abs(v) >= 10 ? 0 : 1);
  ctx.save(); ctx.font = "600 10px system-ui, sans-serif"; ctx.fillStyle = css("--ink"); ctx.textAlign = "center"; ctx.textBaseline = "bottom";
  const put = (v, x, y) => { if (v == null || !isFinite(v) || Math.abs(v) < 0.05) return; ctx.fillText(fmt(v), x, y - 2); };
  if (stacked) {   // v0.75: Summe je Stapel (mehrere Stapel nebeneinander, z. B. Jahre)
    for (let i = 0; i < n; i++) {
      const by = new Map();
      for (const m of metas) { const v = ch.data.datasets[m.index].data[i], el = m.data[i]; if (typeof v !== "number" || !el) continue;
        const k = ch.data.datasets[m.index].stack ?? "_", o = by.get(k) || { sum: 0, top: Infinity, x: null };
        o.sum += v; o.top = Math.min(o.top, el.y, el.base); o.x = el.x; by.set(k, o); }
      for (const o of by.values()) put(o.sum, o.x, o.top);
    }
  } else {
    for (const m of metas) m.data.forEach((el, i) => { const v = ch.data.datasets[m.index].data[i]; if (typeof v === "number") put(v, el.x, Math.min(el.y, el.base)); });
  }
  ctx.restore();
} };
function chart(id, cfg){
  if(charts[id]) charts[id].destroy();
  const ctx = $(id); if(!ctx || typeof Chart==="undefined") return;
  Chart.defaults.font.family = '"Public Sans", system-ui, sans-serif';
  Chart.defaults.color = css("--muted");
  Chart.defaults.borderColor = css("--line");
  cfg.options = Object.assign({responsive:true, maintainAspectRatio:false, locale:"de-DE", animation:{duration:250}, interaction:{mode:"index",intersect:false},
    plugins:{legend:{position:"bottom",labels:{boxWidth:10,boxHeight:10}}}}, cfg.options||{});
  if(cfg.type==="bar" && !cfg.options.layout) cfg.options.layout = { padding: { top: 14 } };
  cfg.plugins = [...(cfg.plugins||[]), ebTotals];
  charts[id] = new Chart(ctx, cfg);
}
const numTip = (unit,d=0) => ({callbacks:{label:c=>`${c.dataset.label}: ${nf(c.parsed.y,d)} ${unit}`}});
// v0.11: bei Tagesauflösung Wetter des Tages im Tooltip (Temperatur, Einstrahlung, Sonnenstunden)
function wxTip(tip, sr){
  if(sr.g!=="day" || !S.weather?.length) return tip;
  return {...tip, callbacks:{...tip.callbacks, footer:items=>{ const w=C.W[sr.ks[items[0]?.dataIndex]]; return w?`Wetter: Ø ${nf(w.t,1)} °C, ${nf(w.rad,1)} kWh/m²${w.sun!=null?`, ${nf(w.sun,1)} h Sonne`:""}`:""; }}};
}

/* ---------- Überblick ---------- */

function renderOverview(){
  const {P,C}=currentPeriods(), m=metrics(P.from,P.to), c=C?metrics(C.from,C.to):null;
  const {from,to}=P;
  const s2h=sumRange("s2h",from,to), lossB=m.bch-m.bdis, feed=m.feed+(m.bdis-m.b2h), gen=m.gen;
  $("ov-lead").textContent = `Zeitraum: ${P.label}. Datenbasis: Anker-Export, Zählerstände und Stromverträge.`;
  $("ov-sentence").innerHTML = gen>0 ? `Die Anlage hat <b>${kwh(gen)}</b> erzeugt. <b>${pct(m.use/gen)}</b> davon hast du selbst genutzt, das ersetzte Netzstrom im Wert von <b>${eur(m.sav)}</b>. Der Speicher hat ${kwh(lossB)} geschluckt, ohne sie wieder abzugeben.` : "Für diesen Zeitraum liegen keine Anker-Daten vor.";
  const segs = [["Direkt ins Haus",s2h,"--sun"],["Über den Speicher ins Haus",m.b2h,"--batt"],["Verlust im Speicher",lossB,"--loss"],["Eingespeist",feed,"--feed"]];
  $("ov-flow").innerHTML = gen>0 ? segs.map(([l,v,col])=>`<div style="flex:${Math.max(v,0)};background:var(${col})" title="${l}: ${kwh(v)}">${v/gen>0.09?nf(v/gen*100)+" %":""}</div>`).join("") : "";
  $("ov-legend").innerHTML = segs.map(([l,v,col])=>`<span style="--c:var(${col})">${l} ${kwh(v)}</span>`).join("");
  $("ov-flow-note").textContent = "Einspeisung wird erst seit dem Smart Meter gemessen; in den Monaten davor kann sie im Speicherverlust stecken.";
  const cost = (m.asEur!=null&&m.wpEur!=null)?m.asEur+m.wpEur:null, costC = c&&c.asEur!=null&&c.wpEur!=null?c.asEur+c.wpEur:null;
  const inv = S.invest.reduce((a,b)=>a+(+b.cost||0),0), r12=last12(), sav12=pvSavings(r12.from,r12.to).eur;
  const mm={...m,cost}, cc=c?{...c,cost:costC}:null;
  $("ov-kpis").innerHTML =
    kpiC(mm,cc,"gen","kwh",1,"PV-Erzeugung",`Genutzt ${kwh(m.use)}`) +
    kpiC(mm,cc,"sav","eur",1,"Vermiedene Netzkosten","Nur Arbeitspreis, ohne Grundpreis") +
    kpiC(mm,cc,"cost","eur",-1,"Stromkosten Haus", m.asEur!=null&&m.wpEur!=null?`Allgemein ${eur(m.asEur)}, Wärmepumpe ${eur(m.wpEur)}, inkl. Grundpreis, ohne Boni`:"Zählerdaten unvollständig") +
    (()=>{ const b=inv>0?breakEven():null; return kpi(b?monthLabel(b.be):(inv>0?"–":"offen"),"Break-even", b?`noch ${nf(b.rest,1)} Jahre, ${nf(b.total,1)} Jahre nach der ersten Investition (wie Amortisation)`:(inv>0?"Nicht innerhalb der Betrachtungsdauer":"Investitionskosten fehlen noch")); })();
  const sr = ankerSeries(["gen","use","imp","feed"],from,to), is=IMPORT_START();
  chart("ov-month",{type:"bar",data:{labels:sr.labels,datasets:[
    {label:"Erzeugung",data:sr.rows.map(r=>r.gen),backgroundColor:css("--sun-soft"),borderColor:css("--sun"),borderWidth:1,order:3},
    {type:"line",label:"Genutzt",data:sr.rows.map(r=>r.use),borderColor:css("--sun"),backgroundColor:css("--sun"),pointRadius:0,tension:.3,order:1},
    {type:"line",label:"Netzbezug",data:sr.ks.map((k,j)=>(sr.g==="day"?k:monthKey(k))>=(sr.g==="day"?is:monthKey(is))?sr.rows[j].imp:null),borderColor:css("--grid"),backgroundColor:css("--grid"),pointRadius:0,tension:.3,order:1},
    {label:"Einspeisung",data:sr.rows.map(r=>r.feed),backgroundColor:css("--feed"),order:2},
    {type:"line",label:"Netzbezug laut Zähler",data:meterGrid(sr,from,to),borderColor:css("--heat"),backgroundColor:css("--heat"),borderDash:[2,3],borderWidth:2,pointRadius:0,tension:.2,order:0}]},
    options:{plugins:{tooltip:wxTip(numTip("kWh",1),sr)},scales:{x:{ticks:{maxTicksLimit:14}},y:{title:{display:true,text:"kWh"}}}}});
  $("ov-mtitle").textContent = sr.g==="day" ? "Tagesbilanz PV-Messkreis" : "Monatsbilanz PV-Messkreis";
  $("ov-cmp-panel").hidden = !C;
  $("ov-month-panel").style.gridColumn = C ? "" : "1 / -1";
  if(C){
    const g=gran(from,to), a=ankerSeries(["gen","use"],from,to,g), b=ankerSeries(["gen","use"],C.from,C.to,g);
    const n=Math.max(a.ks.length,b.ks.length);
    $("ov-cmp-note").textContent = `Erzeugung und genutzter Solarstrom je ${g==="day"?"Tag":"Monat"}, nach Position im Zeitraum ausgerichtet.`;
    chart("ov-cmp",{type:"bar",data:{labels:[...Array(n).keys()].map(i=>a.labels[i]||b.labels[i]),datasets:[
      {label:"Erzeugung "+P.label,data:a.rows.map(r=>r.gen),backgroundColor:css("--sun")},
      {label:"Erzeugung "+C.label,data:b.rows.map(r=>r.gen),backgroundColor:css("--grid"),borderColor:css("--grid"),borderWidth:1},
      {type:"line",label:"Genutzt "+P.label,data:a.rows.map(r=>r.use),borderColor:css("--batt"),backgroundColor:css("--batt"),pointRadius:2,borderWidth:2.5,tension:.3},
      {type:"line",label:"Genutzt "+C.label,data:b.rows.map(r=>r.use),borderColor:css("--heat"),borderDash:[5,3],backgroundColor:css("--heat"),pointRadius:2,borderWidth:2.5,tension:.3}]},
      options:{plugins:{tooltip:{callbacks:{title:c=>`${a.labels[c[0].dataIndex]||"–"} ↔ ${b.labels[c[0].dataIndex]||"–"}`,label:c=>`${c.dataset.label}: ${nf(c.parsed.y,1)} kWh`}}},scales:{x:{ticks:{maxTicksLimit:14}},y:{title:{display:true,text:"kWh"}}}}});
  }
  $("ov-cmp-tbl").innerHTML = compareTable(m,c,P,C);
  const todo = [];
  if(inv===0) todo.push("Investitionskosten der PV-Anlage fehlen, deshalb keine Amortisation.");
  S.tariffs.filter(t=>t.est).forEach(t=>todo.push(`${t.name}: ${t.est}.`));
  if(!S.cars.ev.ins || !S.cars.ice.ins) todo.push("Versicherungsbeiträge beider Autos fehlen.");
  if(!S.cars.ev.transfer) todo.push("Überführungs- und Zulassungskosten des Tavascan fehlen.");
  const ev = S.events.find(e=>e.type==="geraet"); if(ev && /geschätzt/.test(ev.text)) todo.push(`Tauschdatum Wärmepumpe ist geschätzt (${dde(ev.d)}).`);
  if(!S.readings.some(r=>r.m==="as_feed")) todo.push("Einspeisezähler (2.8.0) hat noch keine Stände, Abgleich mit Anker fehlt.");
  todo.push("Wärmepumpe noch nicht wetterbereinigt (Gradtagzahlen fehlen).");
    $("ov-todo").innerHTML = `<ul style="margin:8px 0 0;padding-left:18px">${todo.map(t=>`<li style="margin:4px 0">${esc(t)}</li>`).join("")}</ul>`;
}

/* ---------- PV ---------- */
function renderPV(){
  const {P,C}=currentPeriods(), m=metrics(P.from,P.to), c=C?metrics(C.from,C.to):null, kwp=C_.kwpIn(P.from,P.to), kwpC=C?C_.kwpIn(C.from,C.to):kwp, is=IMPORT_START();   // v0.30: kWp je Stufe
  const mm={...m, spec:m.gen/kwp}, cc=c?{...c, spec:c.gen/kwpC}:null;
  $("pv-kpis").innerHTML =
    kpiC(mm,cc,"gen","kwh",1,"Erzeugung",`${nf(m.gen/kwp)} kWh je kWp bei ${nf(kwp,2)} kWp`) +
    kpiC(mm,cc,"evq","pct",1,"Eigenverbrauchsquote","Genutzter Solarstrom je erzeugter kWh") +
    kpiC(mm,cc,"aut","pct",1,"Autarkie Messkreis",m.aut==null?`Netzbezug erst ab ${dde(is)} gemessen`:"Ohne Wärmepumpe") +
    kpiC(mm,cc,"feed","kwh",0,"Eingespeist","Gemessen erst seit dem Smart Meter");
  const sr = ankerSeries(["use","imp","pv1","pv2","pv3","pv4","pv5","pv6","pv7","pv8","gen","s2h","s2b","feed"],P.from,P.to);
  const okImp = k => (sr.g==="day"?k:monthKey(k)) >= (sr.g==="day"?is:monthKey(is));
  chart("pv-aut",{type:"bar",data:{labels:sr.labels,datasets:[
    {label:"Autarkie",data:sr.ks.map((k,j)=>okImp(k)&&(sr.rows[j].use+sr.rows[j].imp)>0?sr.rows[j].use/(sr.rows[j].use+sr.rows[j].imp)*100:null),backgroundColor:css("--sun")}]},
    options:{plugins:{legend:{display:false},tooltip:wxTip(numTip("%"),sr)},scales:{x:{ticks:{maxTicksLimit:14}},y:{max:100,title:{display:true,text:"%"}}}}});
  // v0.57: PV5–PV8 = Eingänge der Solarbank 2 (ab 14.11.2026), gestrichelt und nur, wenn im Zeitraum Ertrag da ist
  const cols=["--sun","--batt","--grid","--heat"], strs=["pv1","pv2","pv3","pv4","pv5","pv6","pv7","pv8"].filter((p,i)=>i<4||sr.rows.some(r=>r[p]>0));
  chart("pv-str",{type:"line",data:{labels:sr.labels,datasets:strs.map(p=>{ const n=+p.slice(2), c=css(cols[(n-1)%4]);
    return {label:n<5?"Strang "+n:`Strang ${n} (SB2 PV${n-4})`,data:sr.rows.map(r=>r[p]),borderColor:c,backgroundColor:c,borderDash:n<5?[]:[5,4],pointRadius:sr.g==="day"?0:2,tension:.3}; })},
    options:{plugins:{tooltip:numTip("kWh",1)},scales:{x:{ticks:{maxTicksLimit:14}},y:{title:{display:true,text:"kWh"}}}}});
  chart("pv-yield",{type:"bar",data:{labels:sr.labels,datasets:[{label:"kWh je kWp",data:sr.rows.map((r,j)=>{ const k=sr.ks[j]; return r.gen/(sr.g==="day"?C_.stageAt(k).kwp:C_.kwpIn(`${k}-01`,`${k}-31`)); }),backgroundColor:css("--sun")}]},
    options:{plugins:{legend:{display:false},tooltip:wxTip(numTip("kWh/kWp",1),sr)},scales:{x:{ticks:{maxTicksLimit:14}},y:{title:{display:true,text:"kWh je kWp"}}}}});
  chart("pv-use",{type:"bar",data:{labels:sr.labels,datasets:[
    {label:"Direkt ins Haus",data:sr.rows.map(r=>r.s2h),backgroundColor:css("--sun"),stack:"s"},
    {label:"In den Speicher",data:sr.rows.map(r=>r.s2b),backgroundColor:css("--batt"),stack:"s"},
    {label:"Eingespeist",data:sr.rows.map(r=>r.feed),backgroundColor:css("--feed"),stack:"s"}]},
    options:{plugins:{tooltip:wxTip(numTip("kWh",1),sr)},scales:{x:{stacked:true,ticks:{maxTicksLimit:14}},y:{stacked:true,title:{display:true,text:"kWh"}}}}});
  $("pv-gran").textContent = sr.g==="day" ? "je Tag" : "je Monat";
  renderHeat(P);
  // v0.42: kumuliert ab Beginn des gewählten Zeitraums; Vergleichszeitraum Tag für Tag ausgerichtet (gestrichelt)
  const off=+S.pv.offset||0; let tg=off, tu=0, tf=0; A.dates.forEach((d,i)=>{ tg+=A.c.gen[i]; tu+=A.c.use[i]; tf+=A.c.feed[i]; });
  const pd=[]; for(let d=P.from; d<=P.to && d<=A.dates[A.n-1]; d=addDays(d,1)) pd.push(d);
  const cum=(from,n,key)=>{ let s=0, any=false; const out=[]; for(let i=0;i<n;i++){ const j=A.idx[addDays(from,i)]; if(j!==undefined){ s+=+A.c[key][j]||0; any=true; } out.push(any?s:null); } return out; };
  const cG=cum(P.from,pd.length,"gen"), cU=cum(P.from,pd.length,"use"), cF=cum(P.from,pd.length,"feed");
  const cmpN=C?Math.min(pd.length,diffDays(C.from,C.to)+1):0, cC=C?cum(C.from,cmpN,"gen"):null;
  const last=a=>{ for(let i=a.length-1;i>=0;i--) if(a[i]!=null) return a[i]; return 0; };
  const savAll = pvSavings(A.dates[0], A.dates[A.n-1]), pg=last(cG), cg=cC?last(cC):null;
  $("pv-cum-note").innerHTML = `Im Zeitraum (${P.label}): <b>${kwh(pg)}</b> erzeugt, ${kwh(last(cU))} selbst genutzt, ${kwh(last(cF))} eingespeist.`
    +(cC?` Vergleich ${esc(C.label)}: ${kwh(cg)} in den ersten ${nf(cmpN)} Tagen (${pg>=cg?"+":"−"}${pct(Math.abs(cg?pg/cg-1:0))}).`:"")
    +` Gesamt seit ${dde(A.dates[0])}: ${kwh(tg)}${off?` (inkl. ${kwh(off)} vor Exportbeginn)`:""}, ersetzter Netzstrom ${eur(savAll.eur)}.`;
  const po=$("pv-offset"); if(document.activeElement!==po) po.value=off;
  po.onchange=()=>{ S.pv.offset=+po.value||0; persist(); rerender(); };
  chart("pv-cum",{type:"line",data:{labels:pd.map(dde),datasets:[
    {label:"Erzeugung",data:cG,borderColor:css("--sun"),backgroundColor:css("--sun")+"30",fill:"origin",pointRadius:0,borderWidth:2.5},
    {label:"Selbst genutzt",data:cU,borderColor:css("--batt"),backgroundColor:css("--batt"),pointRadius:0,borderWidth:2},
    {label:"Eingespeist",data:cF,borderColor:css("--feed"),backgroundColor:css("--feed"),pointRadius:0,borderWidth:2},
    ...(cC?[{label:`Erzeugung ${C.label}`,data:cC,borderColor:css("--muted"),backgroundColor:"transparent",borderDash:[5,4],pointRadius:0,borderWidth:2}]:[])]},
    options:{plugins:{tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${kwh(c.parsed.y)}`}}},scales:{x:{ticks:{maxTicksLimit:8}},y:{beginAtZero:true,title:{display:true,text:"kWh seit Beginn des Zeitraums"}}}}});
}

/* ---------- Batterie ---------- */
function battParamsInit(){
  const h=$("bt-params"); h.innerHTML=""; const b=S.battery;
  const add=(key,label,step)=>{ const l=document.createElement("label"); l.className="f"; l.textContent=label; const i=document.createElement("input"); i.type="number"; i.step=step; i.value=b[key];
    i.addEventListener("input",()=>{ b[key]=+i.value||0; persist(); renderBattery(false); }); l.appendChild(i); h.appendChild(l); };
  const hasSt=(S.stages||[]).length>0;   // v0.30: Kapazität und kWp dann je Anlagenstufe (Seite PV)
  if(!hasSt) add("capGross","Kapazität brutto kWh","0.1"); add("reserve","Reserve, bleibt immer drin %","1"); add("fullThresh","Voll-Schwelle Einspeisung kWh/Tag","0.1");
  if(hasSt){ const n=document.createElement("p"); n.className="note"; n.style.gridColumn="1/-1"; n.textContent="Kapazität und PV-Leistung gelten je Anlagenstufe: Seite „PV-Anlage“ → Anlagenstufen."; h.appendChild(n); return; }
  const l=document.createElement("label"); l.className="f"; l.textContent="Installierte PV-Leistung kWp"; const i=document.createElement("input"); i.type="number"; i.step="0.01"; i.value=S.pv.kwp;
  i.addEventListener("input",()=>{ S.pv.kwp=+i.value||1; persist(); }); l.appendChild(i); h.appendChild(l);
}
function renderBattery(first){
  if(first) battParamsInit();
  const {P,C}=currentPeriods(), m=metrics(P.from,P.to), c=C?metrics(C.from,C.to):null;
  const b=S.battery, usable=C_.usableIn(P.from,P.to), is=IMPORT_START();
  const mm={...m, fullShare:m.measured?m.full/m.measured:null}, cc=c?{...c, fullShare:c.measured?c.full/c.measured:null}:null;
  $("bt-kpis").innerHTML =
    // v0.31.1: Kapazität der Stufe am Zeitraumende (bei laufenden Zeiträumen heute); Ø im Zeitraum nur noch als Hinweis
    (()=>{ const capNow=C_.stageAt(P.to<today()?P.to:today()).capGross, uNow=capNow*(1-(+b.reserve||0)/100);
      return kpi(nf(uNow,2)+" kWh","Nutzbare Kapazität",`${nf(capNow,1)} kWh brutto, ${nf(b.reserve)} % Reserve`+(Math.abs(usable-uNow)>0.005?`; Ø im Zeitraum ${nf(usable,2)} kWh (für Vollzyklen)`:"")); })() +
    kpiC(mm,cc,"fullShare","pct",0,"Tage mit vollem Speicher", m.measured?`${m.full} von ${m.measured} gemessenen Tagen`:`Erst ab ${dde(is)} messbar`) +
    kpiC(mm,cc,"cyc","n1",1,"Vollzyklen",`${kwh(m.bdis)} entladen, Wirkungsgrad ${m.eff!=null?pct(m.eff):"–"} (Entladung ÷ Ladung)`) +
    kpiC(mm,cc,"battVal","eur",1,"Wert des Speichers",`Netzstrom, den ${kwh(m.b2h)} aus dem Speicher abends und nachts ersetzt haben (Arbeitspreis)`+(m.n2b>0.005?`, abzüglich ${kwh(m.n2b)} aus dem Netz geladen`:""));
  const sr = ankerSeries(["bch","bdis","feed"],P.from,P.to);
  const fullIn = {}; A.dates.forEach((d,i)=>{ if(d<P.from||d>P.to||d<is) return; const k=bucketOf(d,sr.g); const o=fullIn[k]=fullIn[k]||{f:0,n:0}; o.n++; if(A.c.feed[i]>=b.fullThresh) o.f++; });
  chart("bt-full",{type:"bar",data:{labels:sr.labels,datasets:[
    {label:"Tage voll",data:sr.ks.map(k=>fullIn[k]?fullIn[k].f:null),backgroundColor:css("--batt"),stack:"s"},
    {label:"Tage nicht voll",data:sr.ks.map(k=>fullIn[k]?fullIn[k].n-fullIn[k].f:null),backgroundColor:css("--grid-soft"),stack:"s"}]},
    options:{plugins:{tooltip:numTip("Tage")},scales:{x:{stacked:true,ticks:{maxTicksLimit:14}},y:{stacked:true,title:{display:true,text:"Tage"}}}}});
  const idx=A.dates.map((d,i)=>i).filter(i=>A.dates[i]>=P.from&&A.dates[i]<=P.to);
  const isFull=i=>A.dates[i]>=is&&A.c.feed[i]>=b.fullThresh;
  chart("bt-daily",{type:"bar",data:{labels:idx.map(i=>dde(A.dates[i])),datasets:[
    {type:"line",label:"Speicher voll",data:idx.map(i=>isFull(i)?A.c.bch[i]:null),showLine:false,pointRadius:3,pointBackgroundColor:css("--sun"),borderColor:css("--sun"),order:0},
    // v0.31: Netzladung (neues Heimsystem) getrennt, nur wenn im Zeitraum vorhanden
    ...(idx.some(i=>A.c.n2b[i]>0)?[{label:"Geladen aus Solar",data:idx.map(i=>A.c.bch[i]-(A.c.n2b[i]||0)),backgroundColor:css("--batt"),order:1},
      {label:"Geladen aus dem Netz",data:idx.map(i=>A.c.n2b[i]||0),backgroundColor:css("--grid"),order:1}]
      :[{label:"Geladen",data:idx.map(i=>A.c.bch[i]),backgroundColor:css("--batt"),order:1}]),
    {label:"Entladen",data:idx.map(i=>-A.c.bdis[i]),backgroundColor:css("--grid-soft"),order:1}]},
    options:{plugins:{tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${nf(Math.abs(c.parsed.y),1)} kWh`}}},scales:{x:{stacked:true,ticks:{maxTicksLimit:7}},y:{stacked:true,title:{display:true,text:"kWh pro Tag"}}}}});
  chart("bt-cyc",{type:"bar",data:{labels:sr.labels,datasets:[{label:"Vollzyklen",data:sr.rows.map(r=>r.bdis/usable),backgroundColor:css("--batt")}]},
    options:{plugins:{legend:{display:false},tooltip:numTip("Zyklen",2)},scales:{x:{ticks:{maxTicksLimit:14}},y:{title:{display:true,text:"Zyklen"}}}}});
  chart("bt-loss",{type:"bar",data:{labels:sr.labels,datasets:[
    {label:"Verlust im Speicher",data:sr.rows.map(r=>r.bch-r.bdis),backgroundColor:css("--loss"),yAxisID:"y"},
    ...(sr.g==="day"?[]:[{type:"line",label:"Wirkungsgrad",data:sr.rows.map(r=>r.bch>1?r.bdis/r.bch*100:null),borderColor:css("--batt"),backgroundColor:css("--batt"),pointRadius:2,yAxisID:"y1"}])]},
    options:{scales:{x:{ticks:{maxTicksLimit:14}},y:{title:{display:true,text:"kWh"}},y1:{position:"right",min:0,max:100,grid:{drawOnChartArea:false},title:{display:true,text:"%"}}}}});
}

/* ---------- Zähler ---------- */
function renderMeters(){
  const as=groupSeries("as"), wp=groupSeries("wp");
  // v0.21: Zeitraum und Vergleich. Intervalle am Rand werden abgeschnitten; der Wert bleibt der Tagesdurchschnitt des
  // ganzen Ableseintervalls. Vergleich gestrichelt, auf die Tage des Zeitraums verschoben.
  const RS = periodSel(), sh = RS.Cp ? diffDays(RS.Cp.from, RS.P.from) : 0;
  const ivIn = (g, from, to) => RS.all ? g.intervals : g.intervals.filter(iv => iv.to > from && iv.from <= to);
  const step = (g, from, to, shift = 0) => ivIn(g, from, to).flatMap(iv => {
    const a = RS.all || iv.from >= from ? iv.from : from, b = RS.all || iv.to <= addDaysIso(to, 1) ? iv.to : addDaysIso(to, 1);
    const cap = x => shift && x > addDaysIso(RS.P.to, 1) ? addDaysIso(RS.P.to, 1) : x;   // Vergleich nicht über das Zeitraumende hinaus
    return [{ x: cap(addDaysIso(a, shift)), y: iv.rate, ...(shift ? { o: a } : {}) }, { x: cap(addDaysIso(b, shift)), y: iv.rate, ...(shift ? { o: b } : {}) }]; }).filter((q, i, arr) => !shift || q.x <= addDaysIso(RS.P.to, 1));
  const rateDs = [["as", as, "Allgemeinstrom", "--grid"], ["wp", wp, "Wärmepumpe", "--heat"]];
  const ds = rateDs.map(([, g, l, c]) => ({ label: l, data: step(g, RS.P.from, RS.P.to), borderColor: css(c), backgroundColor: css(c), pointRadius: 0, borderWidth: 2 }));
  // v0.23: gleitender 30-Tage-Durchschnitt je Zählpunkt (Tageswerte wie „Verbrauch pro Monat“), gepunktet
  const lastDaily = g => Object.keys(g.daily).sort().pop();
  const mas = rateDs.map(([gk, g, l, c], i) => {
    const pts = ds[i].data; if (pts.length < 2) return null;
    const d0 = RS.all ? pts[0].x : RS.P.from, d1 = [RS.all ? pts[pts.length - 1].x : RS.P.to, lastDaily(g)].filter(Boolean).sort()[0];
    const days = []; for (let d = d0; d <= d1; d = addDaysIso(d, 1)) days.push(d);
    const v = movingAvg(g.daily, days, 30, 15);
    ds.push({ label: `Ø 30 Tage ${l}`, data: days.map((d, j) => ({ x: d, y: v[j] })).filter(q => q.y != null), borderColor: css(c), backgroundColor: css(c), pointRadius: 0, borderWidth: 1.5, borderDash: [2, 3] });
    const ma1 = t => movingAvg(g.daily, [t], 30, 15)[0];
    return { gk, l, now: ma1(d1), prev: ma1(addDaysIso(d1, -30)), end: d1 };
  }).filter(Boolean);
  if (!RS.all && RS.Cp) rateDs.forEach(([, g, l, c]) => ds.push({ label: `${l} ${RS.Cp.label}`, data: step(g, RS.Cp.from, RS.Cp.to, sh), borderColor: css(c), backgroundColor: css(c), pointRadius: 0, borderWidth: 1.5, borderDash: [5, 4] }));
  const allD = [...new Set(ds.flatMap(d => d.data.map(p => p.x)))].sort();
  chart("mt-rate",{type:"line",data:{datasets:ds},
    options:{parsing:true,scales:{x:{type:"category",labels:allD,ticks:{maxTicksLimit:8,callback:function(v){return dde(this.getLabelForValue(v));}}},y:{title:{display:true,text:"kWh pro Tag"}}},
      plugins:{tooltip:{callbacks:{title:c=>dde(c[0].raw.o||c[0].raw.x),label:c=>`${c.dataset.label}: ${nf(c.parsed.y,1)} kWh/Tag (${dde(c.raw.o||c.raw.x)})`}}}}});
  const rn = [];
  if (!RS.all) rateDs.forEach(([gk, g, l]) => {
    const iv = ivIn(g, RS.P.from, RS.P.to), nR = S.readings.filter(r => S.meters.find(m => m.id === r.m)?.group === gk && r.d >= RS.P.from && r.d <= addDaysIso(RS.P.to, 1)).length;
    const edge = iv.filter(x => x.from < RS.P.from || x.to > addDaysIso(RS.P.to, 1));
    rn.push(`${l}: ${nR ? `${nf(nR)} Ablesung${nR === 1 ? "" : "en"} im Zeitraum` : "keine Ablesung im Zeitraum"}${edge.length ? `; ${edge.map(x => `Intervall ${dde(x.from)}–${dde(x.to)} reicht über den Rand, Wert = Durchschnitt über ${nf(x.days)} Tage`).join("; ")}` : ""}.`); });
  const chg = (a, b) => a != null && b ? ` (${a >= b ? "+" : "−"}${pct(Math.abs(a / b - 1))})` : "";
  const maTxt = mas.length ? `<p class="note">Gepunktet: gleitender Durchschnitt der letzten 30 Tage. ${mas.map(m => `${m.l}: ${m.now != null ? `${nf(m.now, 1)} kWh/Tag bis ${dde(m.end)}` : "–"}${m.prev != null ? `, 30 Tage davor ${nf(m.prev, 1)}${chg(m.now, m.prev)}` : ""}`).join("; ")}.</p>` : "";
  const wEnd = mas.find(m => m.gk === "wp")?.end, wd = wEnd ? C.wpDegreeDay(addDaysIso(wEnd, -29), wEnd) : null, wdp = wEnd ? C.wpDegreeDay(addDaysIso(wEnd, -59), addDaysIso(wEnd, -30)) : null;
  const wdTxt = !S.weather?.length ? "" : wd ? `<p class="note">Wärmepumpe wetterbereinigt (letzte 30 Tage bis ${dde(wEnd)}): ${wd.perGt != null
      ? `Heizung ${nf(wd.perGt, 2)} kWh je Gradtag bei ${nf(wd.gt)} Gradtagen${wd.base != null ? `, Grundlast ${nf(wd.base, 1)} kWh/Tag laut Wetter-Modell abgezogen` : ", ohne Abzug einer Grundlast (Wetter-Modell fehlt)"}${wdp?.perGt != null ? `; 30 Tage davor ${nf(wdp.perGt, 2)}${chg(wd.perGt, wdp.perGt)}` : ""}. Weniger kWh je Gradtag = effizienter, unabhängig vom Wetter.`
      : `nur ${nf(wd.gt)} Gradtage – außerhalb der Heizzeit ist der Wert nicht aussagekräftig.`}</p>` : "";
  $("mt-rate-note").innerHTML = rn.length ? `<p class="note">${rn.join("<br>")}${RS.Cp ? `<br>Gestrichelt: ${esc(RS.Cp.label)}, auf die Tage des Zeitraums verschoben.` : ""} Tageswerte innerhalb eines Intervalls: Grafik „Verbrauch pro Monat“ (bis 62 Tage je Tag).</p>` : "";
  $("mt-rate-note").innerHTML += maTxt + wdTxt;
  // Tabelle Ablesungen
  const mOpts = S.meters.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join("");
  const rdCur = $("rd-m").value; $("rd-m").innerHTML = mOpts; if (rdCur && S.meters.some(m => m.id === rdCur)) $("rd-m").value = rdCur;   // v0.25: Auswahl beim Neuzeichnen behalten
  renderMeterExtras();
  const RP = periodSel();   // v0.16: Ablesungen im Zeitraum, einschließlich des Stands am Tag nach dem Ende
  const rs = S.readings.map((r,i)=>({...r,i})).filter(r=>(S.ui.meterFilter||"all")==="all"||r.m===S.ui.meterFilter).filter(r=>RP.all||(r.d>=RP.P.from&&r.d<=addDaysIso(RP.P.to,1))).sort((a,b)=>b.d.localeCompare(a.d)||a.m.localeCompare(b.m));
  $("rd-tbl").innerHTML = `<thead><tr><th>Datum</th><th>Uhrzeit</th><th class="l">Zähler</th><th>Stand</th><th class="l">Quelle</th><th></th></tr></thead><tbody>${
    rs.map(r=>`<tr><td>${dde(r.d)}</td><td>${readHM(r)||"–"}</td><td class="l">${esc(S.meters.find(m=>m.id===r.m)?.name||r.m)}</td><td>${nf(r.v,meterUnit(r.m)==="m³"?3:1)} ${meterUnit(r.m)}</td><td class="l">${esc(r.src||"Eingabe")}</td><td><button class="x" data-del-rd="${r.i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`;
  // Abgleich
  const is = IMPORT_START();
  const ivs = as.intervals.map(iv=>{
    const covered = iv.from>=is; const imp = sumRange("imp",iv.from,addDays(iv.to,-1));
    return {...iv, covered, imp};
  });
  const ok = ivs.filter(x=>x.covered);
  $("mt-rec").innerHTML = (ok.length? "" : flag(`Noch kein Ablesezeitraum liegt vollständig nach dem ${dde(is)}. Ein neuer Zählerstand des Allgemeinstroms macht den Abgleich möglich.`, true)) +
    `<div class="tbl-wrap"><table><thead><tr><th>Zeitraum</th><th>Hauptzähler kWh</th><th>Anker Netzbezug kWh</th><th>Differenz</th><th class="l">Bewertung</th></tr></thead><tbody>${
      ivs.map(x=>`<tr><td>${dde(x.from)} – ${dde(x.to)}</td><td>${nf(x.kwh)}</td><td>${x.from>=A.dates[0]?nf(x.imp):"–"}</td><td>${x.covered?nf(x.kwh-x.imp):"–"}</td><td class="l">${x.covered?(Math.abs(x.kwh-x.imp)/x.kwh<0.05?"passt":"Verbraucher außerhalb des Anker-Messkreises?"):"Anker ohne Netzbezug in Teilen des Zeitraums"}</td></tr>`).join("")}</tbody></table></div>` + (()=>{
    const fs=groupSeries("feed");
    if(!fs.intervals.length) return flag("Einspeisezähler (2.8.0): mindestens zwei Stände eintragen (Zähler „Einspeisung, neuer Zähler“), dann erscheint hier der Abgleich mit der Anker-Einspeisung.",true);
    return `<h2 style="margin-top:16px">Einspeisung: Zähler gegen Anker</h2><div class="tbl-wrap"><table><thead><tr><th>Zeitraum</th><th>Zähler 2.8.0 kWh</th><th>Anker Einspeisung kWh</th><th>Differenz</th></tr></thead><tbody>${
      fs.intervals.map(iv=>{ const an=sumRange("feed",iv.from,addDays(iv.to,-1)); const ok=iv.from>=is; return `<tr><td>${dde(iv.from)} – ${dde(iv.to)}</td><td>${nf(iv.kwh,1)}</td><td>${ok?nf(an,1):"–"}</td><td>${ok?nf(iv.kwh-an,1):"vor Smart Meter"}</td></tr>`; }).join("")}</tbody></table></div>`;
  })();
}

// v0.32: eigene Seite „Wärmepumpe“ – Vergleich alt/neu nach Jahreszeit (vorher Teil von renderMeters)
function renderWpCompare(){
  const wp=groupSeries("wp");
  const sw = (S.events.find(e=>e.type==="geraet"&&e.group==="wp")||{}).d;
  if(sw){
    const bucket = (d)=>{ const m=+d.slice(5,7); return (m>=5&&m<=9)?"Sommer (Mai–Sep)":(m>=11||m<=2)?"Winter (Nov–Feb)":"Übergang"; };
    const agg = {};
    for(const [d,k] of Object.entries(wp.daily)){ const side=d<sw?"alt":"neu"; const b=bucket(d); const key=b+"|"+side; agg[key]=agg[key]||{k:0,n:0}; agg[key].k+=k; agg[key].n++; }
    const rows = ["Winter (Nov–Feb)","Übergang","Sommer (Mai–Sep)"].map(b=>{
      const a=agg[b+"|alt"], n=agg[b+"|neu"]; const ra=a?a.k/a.n:null, rn=n?n.k/n.n:null;
      return `<tr><td>${b}</td><td>${ra?nf(ra,1):"–"}</td><td>${a?a.n:0}</td><td>${rn?nf(rn,1):"–"}</td><td>${n?n.n:0}</td><td>${ra&&rn?nf((rn/ra-1)*100)+" %":"–"}</td></tr>`;}).join("");
    const l365 = last365Cost("wp");
    $("mt-wp").innerHTML = `<div class="tbl-wrap"><table><thead><tr><th>Jahreszeit</th><th>Alt kWh/Tag</th><th>Tage</th><th>Neu kWh/Tag</th><th>Tage</th><th>Veränderung</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note">Tausch am ${dde(sw)}. Der Sommer ist der belastbarere Vergleich, weil dort fast nur Warmwasser läuft. Der Winter ist nicht wetterbereinigt.</p>
      ${l365?`<p class="note">Letzte 365 Tage: ${kwh(l365.kwh)} (neue Pumpe).</p>`:""}`;
  }
  else $("mt-wp").innerHTML = "";
}

/* ---------- Abschlag-Check ---------- */

function renderAbschlag(){
  const rs=[["as","Allgemeinstrom"],["wp","Wärmepumpe"]].map(([g,l])=>({g,l,r:abschlagCheck(g)})).filter(x=>x.r);
  const col=v=>v>=0?"var(--ok)":"var(--warn)";
  const row=(label,fn)=>`<tr><td>${label}</td>${rs.map(x=>`<td>${fn(x.r)}</td>`).join("")}</tr>`;
  $("ab-tbl").innerHTML = rs.length ? `<thead><tr><th>Position</th>${rs.map(x=>`<th>${x.l}</th>`).join("")}</tr></thead><tbody>
    ${row("Vertrag",r=>`${esc(r.t.name)}${r.t.est?` <span class="pill">${esc(r.t.est)}</span>`:""}`)}
    ${row("Abrechnungsjahr",r=>`${dde(r.start)} – ${dde(r.end)}`)}
    ${row("Aktueller Abschlag",r=>eur(r.cur)+" / Monat")}
    ${row("Bisher gezahlt",r=>`${eur(r.paid)} (${r.nPaid} Abschläge, ${r.paidSource==="buch"?"laut Zahlungsbuch":"angenommen"})`)}
    ${row("Nächster Abschlag",r=>r.nextDue?`${eur(C.abschlagAt(r.t.group,r.nextDue))} am ${dde(r.nextDue)}`:"–")}
    ${row("Bisher verbraucht",r=>`${eur(r.costSo)} (${kwh(r.kwhSo)} bis ${dde(r.today)})`)}
    ${row("Stand heute",r=>`<span style="color:${col(r.paid-r.costSo)};font-weight:600">${r.paid-r.costSo>=0?"+":"−"}${eur(Math.abs(r.paid-r.costSo))}</span>`)}
    ${row("Prognose restliches Jahr",r=>`${eur(r.costRest)} (${kwh(r.kwhRest)})${r.fb?` <span class="pill">${r.fb} Tage geschätzt</span>`:""}`)}
    ${row("davon Laden Tavascan",r=>r.evK?`${kwh(r.evK)}, ${eur(r.evK*r.t.ap/100)} ab ${dde(S.cars.ev.start)}`:"–")}
    ${row("Prognose mit Trend",r=>(r.trend?`${eur(r.trend.costTrend)} <span class="pill">milder ${eur(r.trend.costMild)} · kälter ${eur(r.trend.costCold)}</span>`:"–")+` <a href="#${r.t.group==="wp"?"hp":"meter"}" class="note">Herleitung</a>`)}
    ${row("Erwartete Jahreskosten",r=>eur(r.costTotal)+(r.trend?` <span class="note">mit Trend ${eur(r.costSo+r.trend.costTrend)}</span>`:""))}
    ${row("Abschläge im Abrechnungsjahr",r=>`${eur(r.payTotal)} (12 × Ø ${eur(r.payTotal/12)})`)}
    ${row("<b>Erwartetes Ergebnis ohne Boni</b>",r=>`<b style="color:${col(r.bal)}">${r.bal>=0?"Guthaben ":"Nachzahlung "}${eur(Math.abs(r.bal))}</b>`)}
    ${row("Mit Vertragsboni",r=>`${r.bal+r.boni>=0?"Guthaben ":"Nachzahlung "}${eur(Math.abs(r.bal+r.boni))}`)}
    ${row("<b>Passender Abschlag ab jetzt</b>",r=>r.recNow!=null?`<b>${eur(Math.ceil(r.recNow))} / Monat</b>`:"–")}
    ${row("Passender Abschlag mit Trend",r=>r.trend&&r.trend.recTrend!=null?`${eur(Math.ceil(r.trend.recTrend))} / Monat (Ergebnis ${r.trend.balTrend>=0?"Guthaben":"Nachzahlung"} ${eur(Math.abs(r.trend.balTrend))})`:"–")}
    ${row("Passender Abschlag im Jahresmittel",r=>eur(Math.ceil(r.recAvg))+" / Monat")}
  </tbody>` : `<tbody><tr><td class="l" style="color:var(--muted)">Keine laufenden Verträge mit Zählerdaten.</td></tr></tbody>`;
  let fl=""; rs.forEach(x=>{ const r=x.r, over=r.cur-(r.recNow??r.recAvg);
    if(r.recNow!=null && over>5) fl+=flag(`${x.l}: Du zahlst etwa ${eur(over)} im Monat zu viel. Mit ${eur(Math.ceil(r.recNow))} statt ${eur(r.cur)} landest du am Ende des Abrechnungsjahres bei etwa null.`);
    else if(r.recNow!=null && over<-5) fl+=flag(`${x.l}: Der Abschlag reicht voraussichtlich nicht. Passend wären etwa ${eur(Math.ceil(r.recNow))} pro Monat.`);
    else if(r.recNow!=null) fl+=flag(`${x.l}: Der Abschlag passt, Abweichung unter 5 € im Monat.`,true); });
  fl+=flag("Saisonalität: Der restliche Verbrauch kommt aus denselben Kalendertagen des Vorjahres. Beim Allgemeinstrom wird der Zählerverbrauch dafür nach dem täglichen Anker-Netzbezug verteilt (weniger PV im Winter = mehr Netzbezug), vor dem Smart Meter gleichmäßig. Laden des Tavascan wird ab dem geplanten Übergabedatum (Auto-Vergleich) zum Netzstrom addiert. Weitere Annahmen: 12 Abschläge je Abrechnungsjahr, der erste einen Monat nach Lieferbeginn. Boni fließen meist mit der Jahresrechnung oder separat und sind deshalb getrennt ausgewiesen.",true);
  const abE=S.abschlaege.filter(abschlagEmpty);
  if(abE.length) fl=flag(`${abE.length===1?"Ein Abschlag hat":`${abE.length} Abschläge haben`} 0 € und keine Notiz (${abE.map(a=>`${GRP_LABEL[a.group]||a.group} ab ${dde(a.from)}`).join(", ")}): wird nicht gerechnet. Betrag eintragen oder Zeile löschen; ist 0 € gewollt (keine Zahlung mehr), eine Notiz dazuschreiben.`,true)+fl;
  $("ab-flags").innerHTML=fl;
  const ab=[...S.abschlaege].sort((a,b)=>a.group.localeCompare(b.group)||a.from.localeCompare(b.from));
  $("ab-edit").innerHTML = `<thead><tr><th class="l">Zählpunkt</th><th class="l">Gültig ab</th><th>€ pro Monat</th><th class="l">Notiz</th><th></th></tr></thead><tbody>${
    ab.map(a=>`<tr${abschlagEmpty(a)?' style="background:color-mix(in srgb, var(--sun) 18%, transparent)" title="Betrag fehlt – Zeile ausfüllen oder löschen"':""}><td class="l"><select data-ab="${a.id}" data-k="group"><option value="as" ${a.group==="as"?"selected":""}>Allgemeinstrom</option><option value="wp" ${a.group==="wp"?"selected":""}>Wärmepumpe</option></select></td><td class="l"><input type="date" value="${a.from}" data-ab="${a.id}" data-k="from" style="min-width:140px"></td><td><input type="number" step="1" value="${a.amount}" data-ab="${a.id}" data-k="amount" style="width:90px"></td><td class="l"><input type="text" value="${esc(a.note||"")}" data-ab="${a.id}" data-k="note" style="min-width:240px"></td><td><button class="x" data-del-ab="${a.id}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`;
}

/* ---------- Prognose mit Trend (v0.39) ---------- */
// v0.73: je Zählpunkt auf der Verbrauchsseite (Wärmepumpe: trw-*, Allgemeinstrom: tra-*)
function renderTrend(g){
  const P=g==="wp"?"trw":"tra", $p=k=>$(`${P}-${k}`), r=abschlagCheck(g), fl=[];
  if(!r){ $p("flags").innerHTML=flag("Kein laufender Vertrag mit Zählerdaten für diesen Zählpunkt.",true); $p("kpis").innerHTML=""; $p("note").innerHTML=""; chart(`${P}-chart`,{type:"bar",data:{labels:[],datasets:[]}}); return; }
  const best=C.bestMethod(g,r.today), tr=r.trend, m=tr&&tr.m, bt=C.trendBacktest(g,r.today,best.method), ap=r.t.ap/100;
  const sp=v=>`${v>=0?"+":"−"}${pct(Math.abs(v))}`, ML={win:"Trend der letzten 8 Wochen",season:"gleiche Jahreszeit (Monate mit gleichem Sonnenstand)",flat:"wie Vorjahr"};
  if(!tr) fl.push(flag("Für eine Trend-Prognose fehlen Vergleichsdaten aus dem Vorjahr (oder für die Wärmepumpe Wetterdaten). Bis dahin gilt die Prognose „wie Vorjahr“.",true));
  let kp="";
  if(m&&m.kind==="weather"){
    const dB=m.bPrev?m.b/m.bPrev-1:null;
    kp=kpi(`${nf(m.b,2)} kWh`,"Warmwasser und Bereitschaft je Tag",dB!=null?`Vorjahr ${nf(m.bPrev,2)} kWh (${dB>=0?"+":"−"}${pct(Math.abs(dB))})`:"aus heizfreien Tagen")
      +kpi(m.relRaw!=null&&m.heatShare>=0.05?`${m.relRaw>=1?"+":"−"}${pct(Math.abs(m.relRaw-1))}`:"noch offen","Heizung je Gradtag gegenüber Vorjahr",m.relRaw!=null&&m.heatShare>=0.05?`gleiche Wochen: ${nf(m.kNow,2)} statt ${nf(m.kSame,2)} kWh je Gradtag`:"zu wenige Heiztage für einen Vergleich; meist ab Mitte November")
      +kpi(pct(m.w),"Gewicht dieser Saison",`In die Vergleichswochen fiel ${pct(m.heatShare)} der Heizenergie des letzten Winters (volles Gewicht ab 40 %). Prognose ${nf(m.k,2)} kWh je Gradtag, letzter Winter ${nf(m.kPrev,2)}`)
      +kpi(kwh(tr.trend),"Rest des Jahres mit Trend",`Vorjahr ${kwh(tr.prev)} (${tr.trend>=tr.prev?"+":"−"}${eur(Math.abs((tr.trend-tr.prev)*ap))}); milder ${kwh(tr.mild)}, kälter ${kwh(tr.cold)}`);
    if(m.w<0.5) fl.push(flag(`Die Heizsaison hat gerade erst begonnen: Die Vergleichswochen enthalten ${pct(m.heatShare)} der Heizenergie des letzten Winters. Die Prognose stützt sich deshalb noch zu ${pct(1-m.w)} auf den letzten Winter; Einstellungsänderungen (z. B. Absenkung) wirken erst mit mehr Heiztagen voll in die Prognose – etwa ab Mitte Dezember.`,true));
  } else if(m){
    const sc=best.scores||{}, scTxt=Object.entries(sc).filter(([,v])=>v!=null).map(([k,v])=>`${ML[k]} ${pct(v)}`).join(", ");
    kp=kpi(sp(m.f-1),"Trend letzte 8 Wochen",`gegenüber denselben Wochen im Vorjahr (${nf(m.n)} Tage); Spanne über 4–12 Wochen ${sp(m.lo-1)} bis ${sp(m.hi-1)}`)
      +kpi(m.method==="flat"?"Vorjahr":m.method==="season"?"Jahreszeit":"8 Wochen","Gewählte Methode",scTxt?`treffsicherste im Rückblick (mittlere Abweichung: ${scTxt})`:"Standard, bis der Rückblick mindestens 3 Monate hat")
      +kpi(kwh(tr.trend),"Rest des Jahres mit Trend",`Vorjahr ${kwh(tr.prev)} (${tr.trend>=tr.prev?"+":"−"}${eur(Math.abs((tr.trend-tr.prev)*ap))})`)
      +kpi(eur(r.costSo+tr.costTrend),"Jahreskosten mit Trend",`wie Vorjahr ${eur(r.costTotal)}`);
  }
  $p("kpis").innerHTML=kp;
  if(bt.list.length>=3){
    const better=bt.maeTrend<bt.maePrev;
    fl.push(flag(`Rückblick (${nf(bt.list.length)} Monate, jeweils die nächsten 30 Tage vorhergesagt): mit Trend im Schnitt ${pct(bt.maeTrend)} daneben, „wie Vorjahr“ ${pct(bt.maePrev)}. ${better?"Die Trend-Prognose war treffsicherer.":"Die Vorjahres-Prognose war bisher mindestens so gut – den Trend als Zusatzinfo lesen."}`,true));
    if(Math.min(bt.maeTrend,bt.maePrev)>0.25) fl.unshift(flag(`Prognose unsicher: Auch die beste Methode lag im Rückblick um ${pct(Math.min(bt.maeTrend,bt.maePrev))} daneben. Häufigster Grund: Im Vorjahr lief die Anlage anders (PV, Speicher, Wärmepumpe, Zählertausch) oder es gab lange Abstände zwischen Ablesungen. Mit einem zweiten Jahr gleicher Anlage und regelmäßigen Ablesungen wird sie deutlich genauer.`));
  }
  $p("flags").innerHTML=fl.join("");
  const ms=C.trendMonths(g,r.start,r.end,r.today);
  chart(`${P}-chart`,{type:"bar",data:{labels:ms.map(x=>monthLabel(x.k)),datasets:[
    {label:"Vorjahr",data:ms.map(x=>x.nPrev?x.prev:null),backgroundColor:css("--line")},
    {label:"dieses Jahr gemessen",data:ms.map(x=>x.meas||null),backgroundColor:css(g==="wp"?"--heat":"--grid"),stack:"n"},
    {label:"Prognose mit Trend",data:ms.map(x=>x.fc||null),backgroundColor:`color-mix(in srgb, ${css(g==="wp"?"--heat":"--grid")} 40%, transparent)`,stack:"n"}]},
    options:{plugins:{tooltip:numTip("kWh",0)},scales:{y:{beginAtZero:true,title:{display:true,text:"kWh je Monat"}}}}});
  const bl=bt.list.length?`<div class="tbl-wrap" style="margin-top:8px"><table><thead><tr><th>Stand</th><th>gemessen 30 Tage</th><th>mit Trend</th><th>wie Vorjahr</th></tr></thead><tbody>${bt.list.map(x=>`<tr><td>${dde(x.cut)}</td><td>${kwh(x.act)}</td><td>${kwh(x.trend)} (${x.eT>=0?"+":"−"}${pct(Math.abs(x.eT))})</td><td>${kwh(x.prev)} (${x.eP>=0?"+":"−"}${pct(Math.abs(x.eP))})</td></tr>`).join("")}</tbody></table></div>`:"";
  $p("note").innerHTML=`<p class="note">Rechenstand ${dde(r.today)} (letzte Ablesung − 1 Tag). „Milder/kälter“ = 15 % weniger/mehr Gradtage als im Vorjahr${g==="as"?"; beim Allgemeinstrom die Spanne der Trends über 4–12 Wochen":""}. Neue Ablesungen aktualisieren die Prognose.</p>${bl?`<details><summary class="note">Rückblick je Monat</summary>${bl}</details>`:""}`;
}

/* ---------- Kosten ---------- */
function renderCosts(){
  const {P,C}=currentPeriods(), m=metrics(P.from,P.to), c=C?metrics(C.from,C.to):null;
  const ca=costs("as",P.from,P.to), cw=costs("wp",P.from,P.to);
  const rows = [...ca.per.map(p=>({...p,g:"Allgemeinstrom"})), ...cw.per.map(p=>({...p,g:"Wärmepumpe"}))];
  let tot={kwh:0,ap:0,gp:0,bo:0};
  $("ct-tbl").innerHTML = rows.length ? `<thead><tr><th>Tarif</th><th class="l">Zeitraum</th><th>kWh</th><th>Arbeitspreis</th><th>Grundpreis</th><th>Boni</th><th>Summe</th><th>€/kWh eff.</th></tr></thead><tbody>${
    rows.map(p=>{ const bo=p.bo||0; tot.kwh+=p.kwh; tot.ap+=p.apE; tot.gp+=p.gpE; tot.bo+=bo; const sum=p.apE+p.gpE-bo;
      return `<tr><td>${esc(p.t.name)}<br><span class="pill">${p.g}</span> ${p.t.est?`<span class="pill">${esc(p.t.est)}</span>`:""}</td><td class="l">${dde(p.from)} – ${dde(p.to)}</td><td>${nf(p.kwh)}</td><td>${eur(p.apE)}</td><td>${eur(p.gpE)}</td><td title="${esc(p.t.boniNote)}">−${eur(bo)}</td><td>${eur(sum)}</td><td>${p.kwh?nf(sum/p.kwh,3):"–"}</td></tr>`;}).join("")}</tbody>
    <tfoot><tr><td>Gesamt</td><td></td><td>${nf(tot.kwh)}</td><td>${eur(tot.ap)}</td><td>${eur(tot.gp)}</td><td>−${eur(tot.bo)}</td><td>${eur(tot.ap+tot.gp-tot.bo)}</td><td>${tot.kwh?nf((tot.ap+tot.gp-tot.bo)/tot.kwh,3):"–"}</td></tr></tfoot>` : `<tbody><tr><td class="l" style="color:var(--muted)">Keine Zähler- oder Tarifdaten in diesem Zeitraum.</td></tr></tbody>`;
  let fl="";
  if(ca.unpricedKwh>0) fl+=flag(`Allgemeinstrom: ${kwh(ca.unpricedKwh)} an ${ca.unpricedDays} Tagen ohne hinterlegten Tarif (vor dem ersten hinterlegten Tarif, vermutlich Grund- oder Ersatzversorgung).`);
  if(cw.unpricedKwh>0) fl+=flag(`Wärmepumpe: ${kwh(cw.unpricedKwh)} an ${cw.unpricedDays} Tagen ohne hinterlegten Tarif.`);
  fl+=flag("Boni werden tagesanteilig über das erste Vertragsjahr verteilt. Grundpreis tagesanteilig, nur für Tage mit Zählerdaten.",true);
  if(m.asKwh && m.use){ const effP=m.asEur/m.asKwh, infl=m.use*effP;
    fl+=flag(`<span><b>Grundpreis:</b> enthalten in den Kosten je Tarif, in „€/kWh eff.“ und in den Kacheln Allgemeinstrom und Wärmepumpe. Nicht enthalten in vermiedenen Netzkosten, Wert des Speichers, Amortisation und Autovergleich, weil er mit und ohne PV anfällt. Würde man ihn umlegen (${nf(effP*100,1)} ct/kWh statt Arbeitspreis), käme die PV-Ersparnis im Zeitraum auf ${eur(infl)} statt ${eur(m.sav)} und wäre um ${eur(infl-m.sav)} zu hoch.</span>`,true); }
  $("ct-flags").innerHTML=fl;
  const mm={...m, noPV:m.asEur!=null?m.asEur+m.sav:null}, cc=c?{...c, noPV:c.asEur!=null?c.asEur+c.sav:null}:null;
  $("ct-kpis").innerHTML =
    kpiC(mm,cc,"asEur","eur",-1,"Allgemeinstrom", m.asKwh?`${kwh(m.asKwh)} aus dem Netz, ${nf(m.asEur/m.asKwh*100,1)} ct/kWh inkl. Grundpreis`:"") +
    kpiC(mm,cc,"wpEur","eur",-1,"Wärmepumpe", m.wpKwh?`${kwh(m.wpKwh)}, ${nf(m.wpEur/m.wpKwh*100,1)} ct/kWh inkl. Grundpreis`:"") +
    kpiC(mm,cc,"sav","eur",1,"Vermiedene Netzkosten durch PV",`${kwh(m.use)} Solarstrom genutzt, nur Arbeitspreis`) +
    kpiC(mm,cc,"noPV","eur",-1,"Allgemeinstrom ohne PV","Was du ohne Anlage gezahlt hättest");
  const g=gran(P.from,P.to), mA={}, mW={};
  const det={as:{},wp:{}};   // je Monat: kWh, Arbeitspreis-, Grundpreisanteil
  const add=(grp,out)=>{ const s=groupSeries(grp); for(const [d,k] of Object.entries(s.daily)){ if(d<P.from||d>P.to) continue; const t=tariffAt(grp,d); if(!t) continue; const key=bucketOf(d,g); out[key]=(out[key]||0)+k*t.ap/100+t.gp/365;
    const o=det[grp][key]=det[grp][key]||{k:0,ap:0,gp:0,days:0}; o.k+=k; o.ap+=k*t.ap/100; o.gp+=t.gp/365; o.days++; } };
  add("as",mA); add("wp",mW);
  const ks=[...new Set([...Object.keys(mA),...Object.keys(mW)])].sort();
  chart("ct-month",{type:"bar",data:{labels:ks.map(k=>bucketLabel(k,g)),datasets:[
    {label:"Allgemeinstrom",data:ks.map(k=>mA[k]||0),backgroundColor:css("--grid"),stack:"s"},
    {label:"Wärmepumpe",data:ks.map(k=>mW[k]||0),backgroundColor:css("--heat"),stack:"s"}]},
    options:{plugins:{tooltip:{callbacks:{label:c=>{ const o=det[c.datasetIndex===0?"as":"wp"][ks[c.dataIndex]]; return o?`${c.dataset.label}: ${eur(c.parsed.y,2)} = ${kwh(o.k,0)} × Arbeitspreis (${eur(o.ap,2)}) + Grundpreis ${o.days} Tage (${eur(o.gp,2)})`:`${c.dataset.label}: –`; }}}},scales:{x:{stacked:true,ticks:{maxTicksLimit:14}},y:{stacked:true,title:{display:true,text:"€ ohne Boni"}}}}});
  $("ct-mtitle").textContent = g==="day" ? "Tägliche Kosten" : "Monatliche Kosten";
  renderAbschlag(); renderPayments(); renderBilling(); renderBoni();
  const f=(t,k,type="text",st="")=>`<input type="${type}" ${st} value="${esc(t[k])}" data-tf="${t.id}" data-k="${k}">`;
  const tfE=S.tariffs.filter(tariffEmpty);
  $("tf-flags").innerHTML = tfE.length ? flag(`${tfE.length===1?"Ein Tarif hat":`${tfE.length} Tarife haben`} keinen Arbeitspreis (${tfE.map(t=>esc(t.name||"ohne Namen")).join(", ")}): wird nicht gerechnet, bis der Preis eingetragen ist.`,true) : "";
  $("tf-tbl").innerHTML = `<thead><tr><th>Name</th><th class="l">Zählpunkt</th><th class="l">Von</th><th class="l">Bis</th><th>ct/kWh brutto</th><th>Grundpreis €/Jahr</th><th>Boni €</th><th class="l">Hinweis</th><th></th></tr></thead><tbody>${
    S.tariffs.map(t=>`<tr${tariffEmpty(t)?' style="background:color-mix(in srgb, var(--sun) 18%, transparent)" title="Arbeitspreis fehlt – ausfüllen oder löschen"':""}><td>${f(t,"name")}</td><td class="l"><select data-tf="${t.id}" data-k="group"><option value="as" ${t.group==="as"?"selected":""}>Allgemein</option><option value="wp" ${t.group==="wp"?"selected":""}>Wärmepumpe</option></select></td><td>${f(t,"from","date")}</td><td>${f(t,"to","date")}</td><td>${f(t,"ap","number",'step="0.01" style="width:80px"')}</td><td>${f(t,"gp","number",'step="0.01" style="width:90px"')}</td><td>${f(t,"boni","number",'step="0.01" style="width:80px"')}</td><td>${f(t,"est")}</td><td><button class="x" data-del-tf="${t.id}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`;
}

/* ---------- Kosten & Ersparnisse ---------- */

function renderFinance(){
  const {P,C}=currentPeriods(), f=finData(P.from,P.to), g=C?finData(C.from,C.to):null;
  const flat=x=>({cost:x.cost, net:x.net, sav:x.sav, noPV:x.noPV, battVal:x.battVal, direct:x.direct, boni:x.boni, leon:x.mob.leon, tav:x.mob.tav});
  const a=flat(f), b=g?flat(g):null;
  $("fin-kpis").innerHTML =
    kpiC(a,b,"net","eur",-1,"Stromkosten Allgemeinstrom",`Inkl. Grundpreis, abzüglich ${eur(f.boni)} Boni`) +
    kpiC(a,b,"sav","eur",1,"Ersparnis durch PV",`Davon ${eur(f.battVal)} über den Speicher`) +
    kpiC(a,b,"noPV","eur",-1,"Allgemeinstrom ohne PV","Was du ohne Anlage gezahlt hättest") +
    kpiC(a,b,"leon","eur",-1,"Cupra Leon im Zeitraum",`Leasing ${eur(f.mob.leonLease)}, Sprit ${eur(f.mob.fuel)}${f.mob.fuelIsIst?" (Tankbuch)":" (geschätzt)"}`);
  chart("fin-wf",{type:"bar",data:{labels:["Ohne PV, ohne Boni","Ersparnis PV","Boni","Tatsächlich"],datasets:[
    {label:"Betrag",data:[[0,f.cost+(f.sav||0)],[f.cost,f.cost+(f.sav||0)],[f.net,f.cost],[0,f.net]],
     backgroundColor:[css("--grid-soft"),css("--sun"),css("--feed"),css("--grid")]}]},
    options:{plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>{ const v=c.raw; return eur(Math.abs(v[1]-v[0])); }}}},scales:{y:{title:{display:true,text:"€"}}}}});
  const row=(l,va,vb,dir,cls="")=>{ const d=b!=null&&vb!==undefined?deltaHtml(va,vb,"eur",dir):null;
    return `<tr class="${cls}"><td>${l}</td><td>${fmtM(va,"eur")}</td>${g?`<td>${fmtM(vb,"eur")}</td><td style="color:${d.col}">${d.abs}</td>`:""}</tr>`; };
  const G=g||{as:{},wp:{},mob:{}};
  $("fin-tbl").innerHTML = `<thead><tr><th>Position</th><th>${esc(P.label)}</th>${g?`<th>${esc(C.label)}</th><th>Differenz</th>`:""}</tr></thead><tbody>
    <tr><td colspan="4" class="l" style="font-weight:700;padding-top:12px">Stromkosten Allgemeinstrom</td></tr>
    ${row("Allgemeinstrom Arbeitspreis",f.as.ap,G.as.ap,-1)}${row("Allgemeinstrom Grundpreis",f.as.gp,G.as.gp,-1)}
    ${row("Boni (anteilig)",-f.boni,g?-g.boni:undefined,-1)}${row("Allgemeinstrom netto",f.net,g?g.net:undefined,-1)}
    <tr><td colspan="4" class="l" style="font-weight:700;padding-top:12px">Ersparnisse</td></tr>
    ${row("Solarstrom direkt verbraucht",f.direct,g?g.direct:undefined,1)}${row("Solarstrom über den Speicher",f.battVal,g?g.battVal:undefined,1)}
    ${row("Einspeisevergütung",f.feedVal,g?g.feedVal:undefined,1)}${row("Ersparnis gesamt",f.sav,g?g.sav:undefined,1)}
    ${row("Allgemeinstrom ohne PV",f.noPV,g?g.noPV:undefined,-1)}
    <tr><td colspan="4" class="l" style="font-weight:700;padding-top:12px">Mobilität im Zeitraum</td></tr>
    ${row("Cupra Leon Leasing",f.mob.leonLease,g?G.mob.leonLease:undefined,-1)}${row(`Cupra Leon Sprit${f.mob.fuelIsIst?` (Tankbuch, ${f.mob.fuelN} Vorgänge)`:" (geschätzt)"}`,f.mob.fuel,g?G.mob.fuel:undefined,-1)}
    ${row("Cupra Leon Versicherung, Steuer, Sonstiges",f.mob.leonFix,g?G.mob.leonFix:undefined,-1)}${row("Cupra Leon gesamt",f.mob.leon,g?G.mob.leon:undefined,-1)}
    ${row("Zum Vergleich: Tavascan im selben Zeitraum",f.mob.tav,g?G.mob.tav:undefined,-1)}
    ${(()=>{ if(!S.meters.some(m=>m.group==="water")) return ""; const wa=waterStatsOf(P.from,P.to), wc=C?waterStatsOf(C.from,C.to):null;
      if(wa.cost==null||!wa.days) return "";
      return `<tr><td colspan="4" class="l" style="font-weight:700;padding-top:12px">Wasser (in den Nebenkosten)</td></tr>${row(`Wasser und Abwasser (geschätzt, ${nf(wa.m3,1)} m³)`,wa.cost,C?(wc&&wc.days?wc.cost:null):undefined,-1)}`; })()}
  </tbody>`;
  // Monatsverlauf
  const gr=gran(P.from,P.to), cA={}, cW={}, sv={};
  const addc=(grp,out)=>{ const s=groupSeries(grp); for(const [d,k] of Object.entries(s.daily)){ if(d<P.from||d>P.to) continue; const t=tariffAt(grp,d); if(!t) continue; const key=bucketOf(d,gr); out[key]=(out[key]||0)+k*t.ap/100+t.gp/365; } };
  addc("as",cA);
  A.dates.forEach((d,i)=>{ if(d<P.from||d>P.to) return; const t=tariffAt("as",d)||currentTariff("as"); const key=bucketOf(d,gr); sv[key]=(sv[key]||0)+A.c.use[i]*t.ap/100; });
  const ks=[...new Set([...Object.keys(cA),...Object.keys(cW),...Object.keys(sv)])].sort();
  chart("fin-month",{type:"bar",data:{labels:ks.map(k=>bucketLabel(k,gr)),datasets:[
    {label:"Allgemeinstrom",data:ks.map(k=>cA[k]||0),backgroundColor:css("--grid"),stack:"s"},
    {type:"line",label:"Ersparnis PV",data:ks.map(k=>sv[k]||0),borderColor:css("--sun"),backgroundColor:css("--sun"),pointRadius:2,tension:.3}]},
    options:{plugins:{tooltip:numTip("€",2)},scales:{x:{stacked:true,ticks:{maxTicksLimit:14}},y:{stacked:true,title:{display:true,text:"€"}}}}});
  // Jahre
  const f0=firstDataDay(), f1=lastDataDay(), yrs=[];
  for(let y=+f0.slice(0,4); y<=+f1.slice(0,4); y++){ const fr=`${y}-01-01`>f0?`${y}-01-01`:f0, tt=`${y}-12-31`<f1?`${y}-12-31`:f1; yrs.push({label:String(y)+(fr!==`${y}-01-01`||tt!==`${y}-12-31`?"*":""), d:finData(fr,tt)}); }
  yrs.push({label:"Gesamt", d:finData(f0,f1), tot:true});
  const yr=(l,fn,cls="")=>`<tr class="${cls}"><td>${l}</td>${yrs.map(y=>`<td style="${y.tot?"font-weight:700":""}">${fmtM(fn(y.d),"eur")}</td>`).join("")}</tr>`;
  $("fin-years").innerHTML = `<thead><tr><th>Position</th>${yrs.map(y=>`<th>${y.label}</th>`).join("")}</tr></thead><tbody>
    ${yr("Allgemeinstrom Arbeitspreis",d=>d.as.ap)}${yr("Allgemeinstrom Grundpreis",d=>d.as.gp)}${yr("Boni (anteilig)",d=>-d.boni)}${yr("Allgemeinstrom netto",d=>d.net)}
    ${yr("Ersparnis direkt verbraucht",d=>d.direct)}${yr("Ersparnis über den Speicher",d=>d.battVal)}${yr("Ersparnis gesamt",d=>d.sav)}${yr("Allgemeinstrom ohne PV",d=>d.noPV)}
    ${yr("Cupra Leon gesamt",d=>d.mob.leon)}</tbody>`;
  $("fin-years").insertAdjacentHTML("afterend", "");
  renderBalance(P, C);
  // Investition
  const inv=S.invest.reduce((x,y)=>x+(+y.cost||0),0), realized=pvSavings(A.dates[0],A.dates[A.n-1]).eur, r12=last12(), base=pvSavings(r12.from,r12.to).eur;
  const items=[...S.invest].sort((x,y)=>(x.date||"9").localeCompare(y.date||"9"));
  const invTbl = `<div class="tbl-wrap"><table><thead><tr><th>Datum</th><th class="l">Position</th><th>Betrag</th></tr></thead><tbody>${
    items.map(x=>`<tr><td>${dde(x.date)}</td><td class="l" style="white-space:normal">${esc(x.name)}</td><td style="color:${+x.cost<0?"var(--ok)":"inherit"}">${eur(+x.cost||0,2)}</td></tr>`).join("")}</tbody><tfoot><tr><td>Summe</td><td></td><td>${eur(inv,2)}</td></tr></tfoot></table></div><p class="note">Bearbeiten unter „Amortisation“. Verkäufe mindern die Investition.</p>`;
  $("fin-inv").innerHTML = invTbl + (inv>0
    ? `<div class="grid g3" style="margin-top:10px">${kpi(eur(inv),"Investition PV")}${kpi(eur(realized),"Bereits erwirtschaftet",pct(realized/inv)+" der Investition")}${(()=>{ const b=breakEven(); return kpi(realized>=inv?"erreicht":b?monthLabel(b.be):"–","Break-even",realized>=inv?"":b?`noch ${nf(b.rest,1)} Jahre bis dahin (Rechnung wie „Amortisation“: Preissteigerung und Leistungsverlust berücksichtigt); aktuell ${eur(base)} Ersparnis pro Jahr`:"Nicht innerhalb der Betrachtungsdauer"); })()}</div>`
    : flag("Investitionskosten fehlen noch. Unter „Amortisation“ eintragen, dann erscheint hier der Stand bis zum Break-even.",true)+`<p class="note">Bereits erwirtschaftet seit ${dde(A.dates[0])}: ${eur(realized)}.</p>`);
}

/* ---------- Amortisation ---------- */
function slider(host, obj, key, label, min, max, step, unit, dec=1){
  const id = "sl-"+Math.random().toString(36).slice(2,8);
  const wrap = document.createElement("div"); wrap.className="slider";
  wrap.innerHTML = `<label for="${id}">${label}</label><output>${nf(obj[key],dec)} ${unit}</output><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${obj[key]}">`;
  wrap.querySelector("input").addEventListener("input",e=>{ obj[key]=+e.target.value; wrap.querySelector("output").textContent=`${nf(obj[key],dec)} ${unit}`; persist(); rerender(); });
  host.appendChild(wrap);
}
const amortTimeline0 = () => C.amortTimeline({ carSwitch: false });
const prevMonthK = k => { const y = +k.slice(0, 4), m = +k.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
function renderAmort(first){
  const inv = C.investTotal(), nInv = S.invest.filter(x=>x.cat!=="refund").length;   // v0.18: Erstattungen zählen als Ersparnis
  const {from,to}=last12(), base=pvSavings(from,to).eur, am=S.amort;
  const realized = pvSavings(A.dates[0], to).eur, tl=amortTimeline();
  const beYears = tl.be ? (diffDays(`${tl.startK}-01`,`${tl.be}-01`)/365.25) : null;
  const hcS = h => h.saving + h.guest.margin;   // v0.58: Ersparnis gegenüber dem Vergleichstarif plus Marge aus Fremdladungen
  const wb12 = tl.wbFrom ? hcS(C.homeCharging([from,tl.wbFrom].sort()[1], to)) : 0, wbAll = tl.wbFrom ? hcS(C.homeCharging(tl.wbFrom, to)) : 0;
  const refIn = (f,t)=>tl.refunds.filter(x=>x.date>=f&&x.date<=t).reduce((a,x)=>a+(+x.cost||0),0), ref12=refIn(from,to), refAll=refIn("0000",to);
  $("am-kpis").innerHTML =
    kpi(eur(inv,2),"Investition gesamt", `${nInv} Positionen, Verkäufe abgezogen${openOffers()?`; offen aus Angeboten ${eur(openOffers(),2)} (zählt erst nach Buchung)`:""}`) +
    kpi(eur(base+wb12+ref12),"Ersparnis letzte 12 Monate", (tl.wbFrom ? `PV ${eur(base)} zum Arbeitspreis, Wallbox ${eur(wb12)} gegenüber öffentlichem Laden` : "Nur Arbeitspreis")+(ref12?`, Erstattungen ${eur(ref12)}`:"")) +
    kpi(tl.be?monthLabel(tl.be):"–","Break-even", (tl.be?`${nf(beYears,1)} Jahre nach der ersten Investition`:"Nicht innerhalb der Betrachtungsdauer")+(tl.car?(()=>{ const b0=amortTimeline0().be; return `; ohne Auto-Wechsel ${b0?monthLabel(b0):"nicht im Zeitraum"}`; })():"")) +
    kpi(eur(realized+wbAll+refAll),"Bereits erwirtschaftet",`Seit ${dde(A.dates[0])}${inv?`, ${pct((realized+wbAll+refAll)/inv)} der Investition`:""}${tl.wbFrom?`, davon Wallbox ${eur(wbAll)}`:""}${refAll?`, davon Erstattungen ${eur(refAll)}`:""}`);
  const fc=[tl.s14K?`§14a-Gutschrift ${eur(tl.s14Year)} pro Jahr ab ${monthLabel(tl.s14K)} (Wert der Ausbau-Seite)`:"", tl.thgK?`THG-Prämie ${eur(tl.thgYear)} pro Jahr ab ${monthLabel(tl.thgK)} – als Teil der Gesamtentscheidung E-Auto + Speicher + Wallbox; im Auto-Vergleich zählt sie deshalb nicht`:""].filter(Boolean);
  const nx=tl.nextAp, nxNote=nx?flag(`Prognose ab ${monthLabel(nx.from.slice(0,7))} mit ${nf(nx.ap,2)} ct/kWh statt heute ${nf(tl.apNow*100,2)} ct/kWh (${nx.src==="tariff"?`eingetragener Tarif „${esc(nx.name||"")}“`:"Annahme unter „Annahmen“"}); die Strompreissteigerung läuft ab dann von diesem Preis weiter. Gilt für PV-Ersparnis und Wallbox.`):"";
  const cr=tl.car, carNote=cr?flag(`Auto-Wechsel eingerechnet (${monthLabel(cr.startK)}–${monthLabel(prevMonthK(cr.endK))}): Leon als Gegenrechnung (Nachfolger-Verbrenner) ${eur(cr.iceM)} pro Monat${cr.iceTransfer?` plus ${eur(cr.iceTransfer)} Überführung`:""}, Tavascan im Modell ${eur(cr.evModelM)} pro Monat (Rate, Laden zum Arbeitspreis bzw. öffentlich, Versicherung/Steuer) plus einmalige Ausgaben aus dem Fahrzeugbuch${cr.measured?`; ${nf(cr.measured)} ${cr.measured===1?"Monat":"Monate"} mit gemessenem Laden`:""}. Summe über die Laufzeit ${cr.sum>=0?"+":"−"}${eur(Math.abs(cr.sum))}. Die Wallbox-Ersparnis gegenüber öffentlichem Laden zählt nicht extra (steckt in den Tavascan-Kosten), Fremdladungen weiter. Gestrichelt grau: Ersparnis ohne Auto-Wechsel.`):"";
  $("am-wb-note").innerHTML = nxNote + carNote + (fc.length ? flag(`Prognose enthält ${fc.join("; ")}. Abschaltbar unter „Annahmen“. Gebuchte Gutschriften (Kategorie „Erstattung/Gutschrift“, Name mit „14a“ bzw. „THG“) ersetzen die Prognose für die folgenden 12 Monate.`, true) : "") + (tl.wbFrom ? flag(`Wallbox ab ${dde(tl.wbFrom)}: gemessen aus den eigenen Ladevorgängen „zu Hause“ gegenüber ${esc(tl.pub.name)} (kWh × Preis − Arbeitspreis, dazu die Grundgebühr je Monat ab Übergabe), Prognose ${eur(tl.wbYear)} pro Jahr aus dem Auto-Vergleich, effektiv ${nf(tl.pubEff,2)} €/kWh öffentlich inkl. Grundgebühr. Solarstrom im Auto steckt bereits in der PV-Ersparnis; Fremdladungen zählen mit ihrer Marge (Erstattung − kWh × Arbeitspreis).`, true) : "");
  renderPub(tl); renderPayoff(tl);
  const gOk=S.invest.some(x=>"grp" in x);   // v0.64: Spalte „Gruppe“ erst nach docs/UPDATE_V64.sql
  $("am-inv").innerHTML = `<thead><tr><th class="l">Position</th><th class="l">Kategorie</th><th class="l">Datum</th><th>Kosten €</th>${gOk?`<th class="l" title="Kauf, Verkauf, Erstattung und Rücksendekosten mit gleichem Gruppennamen werden miteinander verrechnet">Gruppe</th>`:""}<th></th></tr></thead><tbody>${
    S.invest.map((x,i)=>`<tr><td class="l"><input type="text" style="min-width:200px" value="${esc(x.name)}" data-inv="${i}" data-k="name"></td><td class="l"><select data-inv="${i}" data-k="cat" style="width:auto">${INV_CATS.map(([k,l])=>`<option value="${k}" ${(x.cat||"pv")===k?"selected":""}>${l}</option>`).join("")}</select></td><td class="l"><input type="date" value="${esc(x.date)}" data-inv="${i}" data-k="date"></td><td><input type="number" step="0.01" value="${x.cost}" data-inv="${i}" data-k="cost" style="width:110px"></td>${gOk?`<td class="l"><input type="text" list="inv-grps" style="width:130px" value="${esc(x.grp||"")}" data-inv="${i}" data-k="grp" placeholder="–"></td>`:""}<td><button class="x" data-del-inv="${i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody><tfoot><tr><td>Summe Investition</td><td></td><td></td><td>${eur(inv,2)}</td>${gOk?"<td></td>":""}<td></td></tr>${tl.refunds.length?`<tr><td>Erstattungen/Gutschriften (als Ersparnis)</td><td></td><td></td><td>${eur(tl.refunds.reduce((a,x)=>a+(+x.cost||0),0),2)}</td>${gOk?"<td></td>":""}<td></td></tr>`:""}</tfoot>`
    + `<datalist id="inv-grps">${[...new Set(S.invest.map(x=>String(x.grp||"").trim()).filter(Boolean))].map(g=>`<option value="${esc(g)}">`).join("")}</datalist>`;
  renderOffers();
  if(first){
    const h=$("am-sl"); h.innerHTML="";
    slider(h,am,"priceInc","Strompreissteigerung pro Jahr",0,8,0.5,"%");
    slider(h,am,"degr","Leistungsverlust pro Jahr",0,2,0.1,"%");
    slider(h,am,"years","Betrachtungsdauer",5,25,1,"Jahre",0);
    slider(h,am,"feedin","Einspeisevergütung",0,10,0.5,"ct/kWh");
    const l=document.createElement("label"); l.className="f"; l.textContent="Einspeisevergütung gilt ab"; const i=document.createElement("input"); i.type="date"; i.value=am.feedinFrom||"";
    i.addEventListener("change",()=>{ am.feedinFrom=i.value; persist(); rerender(); }); l.appendChild(i); h.appendChild(l);
    // v0.63: neuer Arbeitspreis Allgemeinstrom für die Prognose (z. B. Folgevertrag)
    const ln=document.createElement("label"); ln.className="f"; ln.textContent="Neuer Arbeitspreis ab"; const dn=document.createElement("input"); dn.type="date"; dn.id="am-apnext-from"; dn.value=am.apNextFrom||"";
    dn.addEventListener("change",()=>{ am.apNextFrom=dn.value; persist(); rerender(); }); ln.appendChild(dn); h.appendChild(ln);
    const lp=document.createElement("label"); lp.className="f"; lp.textContent="Neuer Arbeitspreis ct/kWh (brutto)"; const pn=document.createElement("input"); pn.type="number"; pn.step="0.01"; pn.id="am-apnext"; pn.placeholder="leer = wie heute"; pn.value=am.apNext??"";
    pn.addEventListener("change",()=>{ const v=parseNum(pn.value); am.apNext=v>0?v:null; persist(); rerender(); }); lp.appendChild(pn); h.appendChild(lp);
    // v0.18: Prognose von Gutschriften an/aus
    [["s14aFc","§14a-Gutschrift in der Prognose (Wert der Ausbau-Seite)"],["thg","THG-Prämie in der Prognose (dann nicht im Auto-Vergleich – sie zählt nur einmal)"],
     ["carSwitch","Auto-Wechsel Leon → Tavascan einrechnen (36 Monate Leasing; die Wallbox-Ersparnis gegenüber öffentlichem Laden zählt dann nicht extra)"]].forEach(([k,t])=>{
      const c=document.createElement("label"); c.className="f check"; c.style.gridColumn="1/-1";
      const on = k==="carSwitch" ? am[k]===true : am[k]!==false;   // v0.66: Auto-Wechsel ist standardmäßig aus
      c.innerHTML=`<input type="checkbox" data-amc="${k}" ${on?"checked":""}> ${t}`;
      c.querySelector("input").addEventListener("change",ev=>{ am[k]=ev.target.checked; persist(); rerender(); }); h.appendChild(c); });
  }
  const tl0 = tl.car ? amortTimeline0() : null;   // v0.66: Vergleichslinie ohne Auto-Wechsel
  const lab=tl.labels.map(monthLabel), li=tl.proj.indexOf(true);
  chart("am-chart",{type:"line",data:{labels:lab,datasets:[
    {label:"Ersparnis gemessen",data:tl.cumS.map((v,j)=>tl.proj[j]?null:v),borderColor:css("--sun"),backgroundColor:css("--sun"),pointRadius:0,borderWidth:2.5},
    {label:"Ersparnis Prognose",data:tl.cumS.map((v,j)=>(tl.proj[j]||j===li-1)?v:null),borderColor:css("--sun"),borderDash:[5,4],backgroundColor:css("--sun"),pointRadius:0,borderWidth:2},
    {label:"Investition kumuliert",data:tl.cumI,borderColor:css("--ink"),backgroundColor:css("--ink"),pointRadius:0,borderWidth:1.5,stepped:true},
    ...(tl0?[{label:"Ersparnis ohne Auto-Wechsel",data:tl0.cumS,borderColor:css("--muted"),borderDash:[2,3],backgroundColor:css("--muted"),pointRadius:0,borderWidth:1.5}]:[])]},
    options:{plugins:{tooltip:numTip("€")},scales:{x:{ticks:{maxTicksLimit:12}},y:{title:{display:true,text:"€"}}}}});
}

/* ---------- Was ist schon abbezahlt? (v0.62) ---------- */
function renderPayoff(tl=C.amortTimeline()){
  const ui=S.ui, order=ui.payOrder==="cheap"?"cheap":"date", r=C.amortPayoff(order,{tl}), sel=$("am-pay-order");
  sel.value=order;
  if(!r.n||!tl.labels?.length){ $("am-pay-panel").hidden=true; return; } $("am-pay-panel").hidden=false;
  const cur=r.items.find(x=>x.state==="current"), nxt=r.byDate.find(x=>x.state==="next"||x.state==="later");
  $("am-pay-kpis").innerHTML =
    kpi(`${nf(r.nPaid)} von ${nf(r.n)}`,"Käufe abbezahlt",`Stand ${monthLabel(r.nowK)} (laufender Monat hochgerechnet)${r.settled.length?`; ${nf(r.settled.length)} durch Retoure/Verkauf erledigt`:""}`) +
    kpi(eur(r.covered),"davon gedeckt",`von ${eur(r.total)} Kaufsumme (${pct(r.total?r.covered/r.total:0)})${r.sales?`; Verkäufe ${eur(r.sales)} eingerechnet`:""}`) +
    kpi(cur?pct(cur.pct):"–","Aktuell in Abzahlung",cur?`${esc(short(cur.name))}, noch ${eur(cur.rest)}`:"kein Kauf teilweise abbezahlt") +
    kpi(nxt&&nxt.paidK?monthLabel(nxt.paidK):"–","Nächster abbezahlt",nxt?(nxt.paidK?`${esc(short(nxt.name))} (Prognose)`:`${esc(short(nxt.name))}: nicht bis ${monthLabel(r.endK)}`):"alles abbezahlt");
  const ic={paid:"✅",current:"◐",next:"○",later:"○",settled:"↩"};
  $("am-pay-list").innerHTML=r.byDate.map(x=>{
    if(x.state==="settled") return `<li class="settled"><span class="ic" aria-hidden="true">↩</span><div><div class="nm">${esc(x.name)}</div><div class="sub">Retoure/Verkauf · ${nf(x.n)} Buchungen · Kosten ${eur(x.cost,2)}</div></div><div class="st">erledigt ${monthLabel(x.paidK)}${x.result>0.005?`<div class="sub">Plus ${eur(x.result,2)}</div>`:""}</div></li>`;
    const st=x.state==="paid"?`abbezahlt ${monthLabel(x.paidK)}`:x.state==="current"?`${pct(x.pct)} · noch ${eur(x.rest)}${x.paidK?`<div class="sub">voraussichtlich ${monthLabel(x.paidK)}</div>`:""}`
      :x.paidK?`voraussichtlich ${monthLabel(x.paidK)}`:`nicht bis ${monthLabel(r.endK)}`;
    return `<li class="${x.state}"><span class="ic" aria-hidden="true">${ic[x.state]}</span><div><div class="nm">${esc(x.name)}</div><div class="sub">${x.group?`Gruppe: Kauf ${eur(x.buy,2)}, nach Verkauf/Retoure noch ${eur(x.cost,2)}`:`gekauft ${dde(x.date)} · ${eur(x.cost,2)}`}</div></div><div class="st">${st}</div>${x.state==="current"?`<div class="pbar"><i style="width:${(x.pct*100).toFixed(1)}%"></i></div>`:""}</li>`; }).join("");
}
const short=t=>{ t=String(t||""); const c=t.split(/[,–(]/)[0].trim(); return c.length>42?c.slice(0,40)+"…":c; };

/* ---------- Vergleich öffentliches Laden (v0.58) ---------- */
const PUB_FIELDS=[["name","Tarif","text"],["from","gültig ab","date"],["ap","€/kWh","0.01"],["fee","Grundgebühr €/Monat","0.01"]];
function renderPub(tl){
  const e=S.cars.ev=S.cars.ev||{}, names=C.pubNames(), lastD=A.dates[A.n-1], kY=C.evHomeYear(), choice=e.pubChoice||"auto";
  const ui=S.ui, alt=ui.pubAlt||"", altObj=alt==="custom"?{name:`eigener Preis ${nf(+ui.pubAltAp||0,2)} €`,ap:+ui.pubAltAp||0,fee:+ui.pubAltFee||0}:alt;
  const opt=(v,l,sel)=>`<option value="${esc(v)}" ${v===sel?"selected":""}>${esc(l)}</option>`;
  const yc=t=>kY>0?C.pubYearCost(t,kY):0;
  const rows=names.map(n=>{ const t=C.pubTariffAt(n,lastD); return `<tr><td class="l">${esc(n)}${t.name===tl.pub.name?" ✓":""}</td><td>${nf(+t.ap||0,2)}</td><td>${nf(+t.fee||0,2)}</td><td>${kY>0?eur(yc(t)):"–"}</td><td>${kY>0?nf(yc(t)/kY,3):"–"}</td></tr>`; }).join("");
  let altHtml="";
  if(alt&&tl.wbFrom){ const ta=C.amortTimeline({pub:altObj}), d=ta.wbYear-tl.wbYear;
    altHtml=`<div class="grid g3" style="margin-top:10px">${kpi(ta.be?monthLabel(ta.be):"–","Break-even mit "+esc(ta.pub.name),`Standard (${esc(tl.pub.name)}): ${tl.be?monthLabel(tl.be):"–"}`)}${kpi(eur(ta.wbYear),"Wallbox-Ersparnis pro Jahr",`${d>=0?"+":"−"}${eur(Math.abs(d))} gegenüber Standard, effektiv ${nf(ta.pubEff,2)} €/kWh`)}${kpi(eur(ta.cumS[ta.cumS.length-1]),"Ersparnis nach "+S.amort.years+" Jahren",`Standard: ${eur(tl.cumS[tl.cumS.length-1])}`)}</div>`; }
  $("am-pub").innerHTML=`
    <div class="form" style="margin-top:6px">
      <label class="f">Rechnen mit<select id="pub-choice" class="edit-only-input">${opt("auto","automatisch günstigster",choice)}${names.map(n=>opt(n,n,choice)).join("")}${opt("manual",`fester Preis ${nf(+e.pricePublic||0,2)} €/kWh`,choice)}</select></label>
      <label class="f">Vergleich: was wäre, wenn …<select id="pub-alt">${opt("","– aus –",alt)}${names.map(n=>opt(n,n,alt)).join("")}${opt("custom","eigener Preis",alt)}</select></label>
      ${alt==="custom"?`<label class="f">€/kWh<input type="number" step="0.01" id="pub-alt-ap" value="${esc(ui.pubAltAp??"")}"></label><label class="f">Grundgebühr €/Monat<input type="number" step="0.01" id="pub-alt-fee" value="${esc(ui.pubAltFee??"")}"></label>`:""}
    </div>
    <p class="note">Gerechnet wird mit <b>${esc(tl.pub.name)}</b>: ${nf(+tl.pub.ap||0,2)} €/kWh${+tl.pub.fee?`, ${nf(+tl.pub.fee,2)} € Grundgebühr pro Monat`:""}. ${kY>0?`Erwartet ${kwh(kY)} pro Jahr zu Hause (Auto-Vergleich).`:"Für die Wahl „automatisch“ fehlen km und Verbrauch im Auto-Vergleich."} Ohne Blockiergebühr: zu Hause fällt keine an, öffentlich würde nach dem Laden umgeparkt. Der Vergleich „was wäre, wenn“ ändert nichts an den gespeicherten Einstellungen.</p>
    ${altHtml}
    <div class="tbl-wrap"><table><thead><tr><th class="l">Tarif (aktuell gültig)</th><th>€/kWh</th><th>€/Monat</th><th>pro Jahr</th><th>effektiv €/kWh</th></tr></thead><tbody>${rows}</tbody></table></div>
    <details class="edit-only" style="margin-top:10px"><summary>Tarife bearbeiten</summary>
      <p class="note">Je Tarif mehrere Zeilen mit „gültig ab“ möglich (Preisänderung); frühere Ladungen rechnen mit dem damals gültigen Preis. Werte prüft der monatliche Check.</p>
      <div class="tbl-wrap"><table><thead><tr>${PUB_FIELDS.map(([,l])=>`<th class="l">${l}</th>`).join("")}<th></th></tr></thead><tbody>${
        C.pubList().map((t,i)=>`<tr>${PUB_FIELDS.map(([k,,st])=>`<td class="l"><input ${st==="text"?'type="text" style="min-width:110px"':st==="date"?'type="date"':`type="number" step="${st}" style="width:90px"`} value="${esc(t[k]??"")}" data-pub="${i}" data-k="${k}"></td>`).join("")}<td><button class="x" data-del-pub="${i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody></table></div>
      <button id="pub-add" style="margin-top:8px">Zeile hinzufügen</button></details>`;
  const own=()=>{ if(!Array.isArray(e.pubTariffs)||!e.pubTariffs.length) e.pubTariffs=C.pubList().map(t=>({...t})); return e.pubTariffs; };
  $("pub-choice").addEventListener("change",ev=>{ e.pubChoice=ev.target.value; persist(); rerender(); });
  $("pub-alt").addEventListener("change",ev=>{ ui.pubAlt=ev.target.value; persist(); rerender(); });
  ["ap","fee"].forEach(k=>{ const el=$("pub-alt-"+k); if(el) el.addEventListener("change",()=>{ ui[k==="ap"?"pubAltAp":"pubAltFee"]=parseNum(el.value); persist(); rerender(); }); });
  $("am-pub").querySelectorAll("[data-pub]").forEach(el=>el.addEventListener("change",()=>{ const l=own(), t=l[+el.dataset.pub], k=el.dataset.k;
    t[k]=k==="name"||k==="from"?el.value:parseNum(el.value); persist(); rerender(); }));
  $("am-pub").querySelectorAll("[data-del-pub]").forEach(el=>el.addEventListener("click",()=>{ const l=own(); l.splice(+el.dataset.delPub,1); persist(); rerender(); }));
  $("pub-add").addEventListener("click",()=>{ const l=own(), last=l[l.length-1]||{}; l.push({...last,from:iso(new Date())}); persist(); rerender(); });
}


/* ---------- Dynamischer Tarif (v0.60) ---------- */
let gpMsg="", gpAutoDone=false;
export async function syncGridPrice(auto){
  if(!S||!store?.saveGridPrice||!store?.gridPriceRaw||S.gridPriceError||document.body.classList.contains("ro")) return;
  if(auto&&gpAutoDone) return; gpAutoDone=true;
  const today=iso(new Date()), yest=addDaysIso(today,-1), have=S.gridPrice||{}, start=addDaysIso(today,-400);
  let from=null; for(let d=start; d<=yest; d=addDaysIso(d,1)) if(!have[d]){ from=d; break; }
  if(!from) return;
  gpMsg="Börsenpreise werden geladen …"; if(current==="p-dyn") $("dy-sync-msg").textContent=gpMsg;
  let saved=0;
  const onChunk=async part=>{ await store.saveGridPrice(part); const map={...(S.gridPrice||{})}; part.forEach(r=>map[r.day]=r.hours); S.gridPrice=map; saved+=part.length;
    gpMsg=`Börsenpreise werden geladen … ${nf(saved)} Tage gespeichert (bis ${dde(part[part.length-1].day)}).`; if(current==="p-dyn") $("dy-sync-msg").textContent=gpMsg; };
  try{
    const rows=await fetchGridPrice(from,yest,store.gridPriceRaw,onChunk);
    gpMsg=rows.length?`${nf(rows.length)} Tage Börsenpreise gespeichert (${dde(rows[0].day)} – ${dde(rows[rows.length-1].day)}).`:"Keine neuen Börsenpreise verfügbar.";
  }catch(e){ gpMsg=e.message==="offline"?"Offline – Börsenpreise werden beim nächsten Öffnen ergänzt.":`Börsenpreise teilweise geladen (${nf(saved)} Tage). Abbruch: ${esc(e.message)} – „Börsenpreise laden“ setzt fort.`; }
  refreshCalc(); if(current==="p-dyn") rerender();
}
const DY_FIELDS=[["fixCt","Vergleich fest: Arbeitspreis ct/kWh brutto"],["fixGp","Vergleich fest: Grundpreis €/Jahr"],["netzCt","Netzentgelt ct/kWh netto"],["taxCt","Steuern und Umlagen ct/kWh netto"],["markupCt","Aufschlag Anbieter ct/kWh netto"],["feeMonth","Grundgebühr Anbieter €/Monat"],["netzGpYear","Grundpreis Netz €/Jahr"],
  ["capKwh","Speicher nutzbar kWh"],["chgKw","Laden aus dem Netz kW"],["disKw","Entladen kW"],["eff","Wirkungsgrad Speicher %"],["ntCt","Modul 3: Niedertarif ct (0–6 Uhr)"],["htCt","Modul 3: Hochtarif ct (17–21 Uhr)"]];
const DY_CHECKS=[["gridCharge","Speicher darf aus dem Netz laden"],["ev","E-Auto einrechnen"],["mod3","§ 14a Modul 3 (zeitvariables Netzentgelt)"]];
function renderDyn(){
  S.dyn=S.dyn||{}; const d=S.dyn, R=C.dynTariff(), fl=[];
  if(S.gridPriceError) fl.push(flag(`Börsenpreise fehlen: bitte zuerst <code>docs/UPDATE_V60.sql</code> in Supabase ausführen (${esc(S.gridPriceError)}).`));
  else if(!R.n) fl.push(flag("Noch keine Börsenpreise gespeichert. Sie werden beim Öffnen der App automatisch geladen (oder unten „Börsenpreise laden“).",true));
  if(!C.houseProfile()) fl.push(flag("Kein eigenes Lastprofil hinterlegt – der Hausverbrauch wird mit einem allgemeinen Haushaltsprofil über den Tag verteilt.",true));
  $("dy-flags").innerHTML=fl.join("");
  const ev=R.cfg?.ev!==false;
  if(R.n){
    const yf=365/R.n, dEur=v=>eur(v*yf);
    $("dy-kpis").innerHTML=kpi(dEur(R.totalFix),"Fester Vertrag pro Jahr",`${nf(R.fixed.ap*100,2)} ct/kWh + ${eur(R.fixed.gpYear)} Grundpreis, Netzbezug ${kwh(R.tot.gridFix*yf)} (Modell)`)
      +kpi(dEur(R.totalDyn),"Dynamisch pro Jahr",`Ø Börse ${nf(R.avgSpot/10,1)} ct/kWh netto, Netzbezug ${kwh(R.tot.gridOpt*yf)}`)
      +kpi(`<span class="${R.saving>=0?"ok":"warn"}">${R.saving>=0?"":"−"}${dEur(Math.abs(R.saving))}</span>`,R.saving>=0?"Ersparnis pro Jahr":"Mehrkosten pro Jahr",`hochgerechnet aus ${nf(R.n)} Tagen (${dde(R.from)} – ${dde(R.to)})`)
      +kpi(nf(R.cap,1)+" kWh","Speicher in der Rechnung",`${d.gridCharge===false?"nur PV-Ladung":"PV- und Netzladung"}, ${nf(+(d.disKw??DYN_DEFAULTS.disKw),1)} kW Entladung`);
    const house=(R.tot.fix-R.tot.naive)-R.evSaving, fees=R.feesFix-R.feesDyn;
    const row=(l,v,n)=>`<tr><td class="l">${l}</td><td class="${v>=0?"ok":"warn"}">${v>=0?"+":"−"}${eur(Math.abs(v*yf))}</td><td class="l note">${n}</td></tr>`;
    $("dy-parts").innerHTML=`<thead><tr><th class="l">Baustein</th><th>pro Jahr</th><th class="l">Erklärung</th></tr></thead><tbody>`
      +row("Hausverbrauch zu Börsenpreisen",house,"gleicher Verbrauch und Speicher wie heute, nur stündlich bepreist – teuer, wenn viel am Abend verbraucht wird")
      +(ev?row("E-Auto in den günstigsten Nachtstunden",R.evSaving,`${kwh(R.tot.evKwh*yf)} pro Jahr; ohne Messung erwartete Menge laut Auto-Vergleich (${nf(R.evDay,1)} kWh/Tag)`):"")
      +row("Speicher preisgesteuert",R.storage,d.gridCharge===false?"nur Verschieben des PV-Stroms in teure Stunden":"Netzladung in billigen Stunden, Entladen in teuren (nach Ladeverlust)")
      +row("Grundgebühren",fees,`fest ${eur(R.feesFix*yf)} gegen dynamisch ${eur(R.feesDyn*yf)} pro Jahr`)
      +`</tbody><tfoot><tr><td>Summe</td><td>${R.saving>=0?"+":"−"}${eur(Math.abs(R.saving*yf))}</td><td></td></tr></tfoot>`;
    $("dy-note").innerHTML=`Modellrechnung mit perfekter Kenntnis der Day-Ahead-Preise (die gibt es am Vortag ab ~13 Uhr) und des Verbrauchsprofils – in der Praxis eher etwas weniger. Hausverbrauch je Tag gemessen, über den Tag nach ${C.houseProfile()?"deinem Lastprofil":"einem allgemeinen Profil"} verteilt (Tage mit gemessenen Stundenwerten mit ihrer echten Form); PV als Sonnenkurve. Ohne Wärmepumpe (eigener Zähler und Tarif). Einspeisung ohne Vergütung.`;
    const ks=Object.keys(R.months).sort(), fm=k=>R.months[k].n/R.n;
    chart("dy-months",{type:"bar",data:{labels:ks.map(monthLabel),datasets:[
      {label:"Fester Vertrag",data:ks.map(k=>R.months[k].fix+R.feesFix*fm(k)),backgroundColor:css("--muted")},
      {label:"Dynamisch",data:ks.map(k=>R.months[k].opt+R.feesDyn*fm(k)),backgroundColor:css("--warn")}]},
      options:{plugins:{tooltip:numTip("€",2)},scales:{y:{title:{display:true,text:"€"}}}}});
    chart("dy-hours",{data:{labels:[...Array(24).keys()].map(h=>h+" Uhr"),datasets:[
      {type:"line",label:"Ø Endpreis ct/kWh",data:R.avgPrice.map(v=>v*100),borderColor:css("--warn"),backgroundColor:css("--warn"),yAxisID:"y1",pointRadius:0,tension:.3},
      {type:"bar",label:"Ø Hausverbrauch kWh",data:R.avgLoad,backgroundColor:css("--grid"),yAxisID:"y"}]},
      options:{plugins:{ebTotals:false,tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${nf(c.parsed.y,2)}`}}},scales:{y:{title:{display:true,text:"kWh"}},y1:{position:"right",grid:{drawOnChartArea:false},title:{display:true,text:"ct/kWh"}}}}});
  }else{ $("dy-kpis").innerHTML=""; $("dy-parts").innerHTML=""; $("dy-note").textContent=""; }
  const capDef=R.cap!=null?nf(R.cap,1):"";
  $("dy-form").innerHTML=DY_FIELDS.map(([k,l])=>`<label class="f">${l}<input type="number" step="any" data-dyk="${k}" value="${d[k]??""}" placeholder="${k==="capKwh"?capDef:k==="fixCt"?nf(R.fixed?.ap*100||0,2)+" (aktuell)":k==="fixGp"?nf(R.fixed?.gpYear||0,2)+" (aktuell)":nf(DYN_DEFAULTS[k])}"></label>`).join("")
    +DY_CHECKS.map(([k,l])=>`<label class="f check"><input type="checkbox" data-dyc="${k}" ${(d[k]??DYN_DEFAULTS[k])?"checked":""}> ${l}</label>`).join("");
  $("dy-form").querySelectorAll("[data-dyk]").forEach(el=>el.addEventListener("change",()=>{ const v=el.value.trim(); if(v==="") delete d[el.dataset.dyk]; else { const n=parseNum(v); if(isFinite(n)) d[el.dataset.dyk]=n; } persist(); rerender(); }));
  $("dy-form").querySelectorAll("[data-dyc]").forEach(el=>el.addEventListener("change",()=>{ d[el.dataset.dyc]=el.checked; persist(); rerender(); }));
  $("dy-sync-msg").textContent=gpMsg||(R.n?`Börsenpreise bis ${dde(Object.keys(S.gridPrice||{}).sort().pop())}.`:"");
}

/* ---------- Angebote mit Positionen (v0.20) ---------- */
function openOffers(){ return (S.offers||[]).reduce((a,o)=>{ const s=offerSums(o); return a+Object.entries(s.due).filter(([d])=>!(o.paid||{})[d]).reduce((b,[,D])=>b+D.total,0); },0); }
function renderOffers(){
  const os=S.offers=S.offers||[], today=iso(new Date()), num=v=>v===""||v==null||!isFinite(+v)?"":nf(+v,+v%1?2:0).replace(/\./g,"");
  const opts=(list,cur)=>list.map(([k,l])=>`<option value="${k}" ${cur===k?"selected":""}>${l}</option>`).join("");
  $("of-list").innerHTML = os.length ? os.map((o,i)=>{
    const s=offerSums(o), at=(j,k)=>`data-of="${i}" data-ofi="${j}" data-k="${k}"`;
    const items=(o.items||[]).map((it,j)=>`<tr><td><input type="text" inputmode="decimal" value="${num(it.qty)}" ${at(j,"qty")} style="width:60px"></td>
      <td class="l"><input type="text" value="${esc(it.name||"")}" ${at(j,"name")} style="width:100%;min-width:280px"></td>
      <td><input type="text" inputmode="decimal" value="${num(it.price)}" ${at(j,"price")} style="width:90px"></td>
      <td>${eur((+it.qty||0)*(+it.price||0),2)}</td>
      <td class="l"><select ${at(j,"alloc")} style="width:auto">${opts(OFFER_ALLOC,it.alloc==="pv"||it.alloc==="wallbox"?it.alloc:"shared")}</select></td>
      <td class="l"><select ${at(j,"due")} style="width:auto">${opts(OFFER_DUES,it.due==="anmeldung"?"anmeldung":"montage")}</select></td>
      <td class="edit-only"><button class="x" data-of-del-item="${i}" data-i="${j}" aria-label="Position löschen">×</button></td></tr>`).join("");
    const inv=new Map(S.invest.map(x=>[x.id,x])), fl=[];
    const book=OFFER_DUES.filter(([d])=>s.due[d]).map(([d,l])=>{ const D=s.due[d], P=(o.paid||{})[d];
      if(P){ const got=(P.ids||[]).reduce((a,id)=>a+(+(inv.get(id)||{}).cost||0),0); if(Math.abs(got-D.total)>0.005) fl.push(flag(`${l}: gebucht sind ${eur(got,2)}, die Positionen ergeben ${eur(D.total,2)}. Buchung zurücknehmen und neu buchen, damit die Investitionen stimmen.`,true)); }
      return `<tr><td class="l">${l}</td><td>${eur(D.total,2)}</td><td>${eur(D.pv,2)}</td><td>${eur(D.wallbox,2)}</td><td class="l">${P
        ?`gebucht am ${dde(P.date)} <button class="ghost edit-only" data-of-unbook="${i}" data-due="${d}">Buchung zurücknehmen</button>`
        :`offen <span class="edit-only"><input type="date" value="${today}" id="of-bd-${i}-${d}" style="width:auto"> <button class="ghost" data-of-book="${i}" data-due="${d}">Als bezahlt buchen</button></span>`}</td></tr>`; }).join("");
    return `<div style="border-top:1px solid var(--line);padding-top:12px;margin-top:12px">
      <div class="form">
        <label class="f">Angebotsnummer<input type="text" value="${esc(o.no||"")}" data-of="${i}" data-k="no"></label>
        <label class="f">Datum<input type="date" value="${esc(o.date||"")}" data-of="${i}" data-k="date"></label>
        <label class="f">Firma<input type="text" value="${esc(o.vendor||"")}" data-of="${i}" data-k="vendor"></label>
        <label class="f">PV-Anteil gemeinsamer Positionen %<input type="text" inputmode="decimal" value="${num(offerShare(o))}" data-of="${i}" data-k="sharePv"></label>
        <label class="f check wide"><input type="checkbox" data-of="${i}" data-k="ausbau" ${o.ausbau?"checked":""}> Für die Ausbau-Seite verwenden (Handwerkerkosten)</label>
      </div>
      <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>Menge</th><th class="l">Artikel</th><th>Einzelpreis €</th><th>Summe</th><th class="l">Zuordnung</th><th class="l">Fällig</th><th class="edit-only"></th></tr></thead>
        <tbody>${items}</tbody><tfoot><tr><td></td><td class="l">Summe brutto</td><td></td><td>${eur(s.total,2)}</td><td colspan="3"></td></tr></tfoot></table></div>
      <div class="row edit-only" style="margin-top:8px"><button class="ghost" data-of-add-item="${i}">Position hinzufügen</button><button class="ghost" data-of-del="${i}">Angebot löschen</button></div>
      <p class="note">Aufteilung: PV/Speicher ${eur(s.pvAll,2)}, Wallbox ${eur(s.wbAll,2)}${s.shared?` (gemeinsame Positionen ${eur(s.shared,2)}, davon ${nf(offerShare(o))} % PV/Speicher)`:""}.</p>
      <div class="tbl-wrap"><table><thead><tr><th class="l">Fällig</th><th>Betrag</th><th>PV/Speicher</th><th>Wallbox</th><th class="l">Status</th></tr></thead><tbody>${book}</tbody></table></div>${fl.join("")}
    </div>`; }).join("") : `<p class="note">Noch kein Angebot erfasst.</p>`;
}

/* ---------- Auto ---------- */

function numField(host,obj,key,label,step="any"){
  const d=document.createElement("label"); d.className="f"; d.textContent=label;
  const inp=document.createElement("input"); inp.type="number"; inp.step=step; inp.value=obj[key];
  inp.addEventListener("input",()=>{ obj[key]=inp.value===""?0:+inp.value; persist(); renderCar(false); });
  d.appendChild(inp); host.appendChild(d);
}
function renderCar(first){
  const i=S.cars.ice, e=S.cars.ev;
  if(first){
    const hi=$("car-ice"); hi.innerHTML="";
    numField(hi,i,"rate","Leasingrate €/Monat","0.01"); numField(hi,i,"km","km pro Jahr","100");
    numField(hi,i,"l100","Verbrauch l/100 km","0.1");
    const sl=document.createElement("label"); sl.className="f"; sl.textContent="Spritpreis-Quelle";
    const ss=document.createElement("select"); ss.innerHTML=`<option value="manual">Manuell</option><option value="all">Ø alle Tankvorgänge</option><option value="lastN">Ø letzte N Tankvorgänge</option>`; ss.value=i.priceSrc;
    ss.addEventListener("change",()=>{ i.priceSrc=ss.value; persist(); renderCar(false); }); sl.appendChild(ss); hi.appendChild(sl);
    numField(hi,i,"priceN","N Tankvorgänge","1"); numField(hi,i,"price","Spritpreis manuell €/l","0.01");
    const info=document.createElement("div"); info.id="car-price-info"; info.style.gridColumn="1/-1"; info.className="note"; info.style.fontSize="13px"; info.style.color="var(--muted)"; hi.appendChild(info);
    numField(hi,i,"transfer","Überführung Nachfolger € (leer = aus Fahrzeugbuch)","1"); numField(hi,i,"ins","Versicherung €/Jahr","1"); numField(hi,i,"tax","Kfz-Steuer €/Jahr","1");
    numField(hi,i,"other","Sonstiges €/Jahr","1");
    const cb=document.createElement("label"); cb.className="f"; cb.style.flexDirection="row"; cb.style.alignItems="center"; cb.style.color="var(--ink)";
    cb.innerHTML=`<input type="checkbox" ${i.useLog?"checked":""}> Verbrauch aus Tankbuch`; cb.querySelector("input").addEventListener("change",ev=>{i.useLog=ev.target.checked;persist();renderCar(false);}); hi.appendChild(cb);
    const cb2=document.createElement("label"); cb2.className="f"; cb2.style.flexDirection="row"; cb2.style.alignItems="center"; cb2.style.color="var(--ink)";
    cb2.innerHTML=`<input type="checkbox" ${i.useLedger?"checked":""}> Versicherung, Steuer, Räder, Sonstiges aus Fahrzeugbuch (12 Monate)`; cb2.querySelector("input").addEventListener("change",ev=>{i.useLedger=ev.target.checked;persist();renderCar(false);}); hi.appendChild(cb2);
    const he=$("car-ev"); he.innerHTML="";
    { const l=document.createElement("label"); l.className="f"; l.textContent="Übergabe geplant"; const i=document.createElement("input"); i.type="date"; i.value=e.start||"";
      i.addEventListener("change",()=>{ e.start=i.value; persist(); }); l.appendChild(i); he.appendChild(l); }
    numField(he,e,"rate","Leasingrate €/Monat","0.01"); numField(he,e,"km","km pro Jahr","100");
    numField(he,e,"kwh100","Verbrauch kWh/100 km","0.1"); numField(he,e,"loss","Ladeverluste %","1");
    numField(he,e,"shHome","Anteil Laden zu Hause %","1"); numField(he,e,"shPV","davon aus PV %","1");
    { const ss=C.evSolarShare(); if(ss){ const n=document.createElement("p"); n.className="note"; n.style.gridColumn="1/-1"; n.textContent=`„davon aus PV“ gemessen: ${pct(ss.share,1)} (${nf(ss.n)} Ladungen ${dde(ss.from)} – ${dde(ss.to)}, ${nf(ss.sol,1)} von ${nf(ss.kwh,0)} kWh). Der Wert oben bleibt die Annahme fürs Jahr, bis ein ganzes Jahr gemessen ist.`; he.appendChild(n); } }
    numField(he,e,"pricePublic","Öffentlich unterwegs €/kWh","0.01"); numField(he,e,"ins","Versicherung €/Jahr","1");
    numField(he,e,"tax","Kfz-Steuer €/Jahr","1"); numField(he,e,"thg","THG-Prämie €/Jahr","1");
    numField(he,e,"transfer","Überführung/Zulassung € (leer = aus Fahrzeugbuch)","1");
  }
  const r=carCalc(), dI=r.iceCum[36], dE=r.evCum[36];
  const pa=fuelPrice(0), pn=fuelPrice(Math.max(1,+i.priceN||20)), pi=$("car-price-info");
  if(pi) pi.innerHTML = pa.count ? `Tankbuch: Ø alle ${nf(pa.price,3)} €/l (${pa.count} Vorgänge, ${dde(pa.from)} bis ${dde(pa.to)}), Ø letzte ${pn.count}: ${nf(pn.price,3)} €/l. Gewichtet nach Litern.` : "Tankbuch ist noch leer, deshalb gilt der manuelle Preis.";
  $("car-kpis").innerHTML =
    kpi(eur(dI),"Cupra Leon, 36 Monate",`${nf(r.l100,1)} l/100 km${i.useLog&&r.fs.l100?" (Tankbuch)":""}, ${nf(r.ip.v,3)} €/l ${r.ip.label}, Sprit ${eur(r.iceFuelY)}/Jahr`) +
    kpi(eur(dE),"Cupra Tavascan, 36 Monate",`${kwh(r.kwhY)}/Jahr, Strom ${eur(r.evEnergyY)}/Jahr (zu Hause nur Arbeitspreis)`) +
    kpi((dE<dI?"Tavascan ":"Leon ")+eur(Math.abs(dE-dI)),"günstiger über 36 Monate",`${eur(Math.abs(dE-dI)/36)} pro Monat${r.thgInAmort?`; ohne THG-Prämie (${eur(+e.thg)}/Jahr zählt in der Amortisation)`:""}`);
  chart("car-cum",{type:"line",data:{labels:r.iceCum.map((_,m)=>"Monat "+m),datasets:[
    {label:"Vorteil Tavascan",data:r.iceCum.map((v,m)=>v-r.evCum[m]),borderColor:css("--batt"),backgroundColor:"transparent",pointRadius:0,borderWidth:2,fill:{target:"origin",above:css("--batt")+"33",below:css("--warn")+"33"}},
    {label:"Nulllinie",data:r.iceCum.map(()=>0),borderColor:css("--muted"),pointRadius:0,borderWidth:1,borderDash:[4,3]}]},
    options:{plugins:{legend:{display:false},tooltip:numTip("€")},scales:{x:{ticks:{maxTicksLimit:7}},y:{title:{display:true,text:"€"}}}}});
  const keys=Object.keys(r.blocks.ice), cols=["--grid","--sun","--heat","--muted","--batt","--loss","--feed","--ok"];   // v0.17: Räder, Überführung, THG-Prämie getrennt
  chart("car-bar",{type:"bar",data:{labels:["Leon","Tavascan"],datasets:keys.map((k,j)=>({label:k,data:[r.blocks.ice[k],r.blocks.ev[k]],backgroundColor:css(cols[j]),stack:"s"}))},
    options:{indexAxis:"y",plugins:{tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${eur(c.parsed.x)}`}}},scales:{x:{stacked:true,title:{display:true,text:"€"}},y:{stacked:true}}}});
}

/* ---------- Tanken & Laden ---------- */
// v0.51: Leasing-Kilometer Tavascan
const LK_FIELDS=[["start","Übernahme","date"],["months","Laufzeit Monate","1"],["kmYear","km pro Jahr laut Vertrag","1"],["kmStart","Kilometerstand bei Übergabe","1"],
  ["kmFree","Freigrenze ± km (ohne Berechnung)","1"],["ctMore","Mehrkilometer ct/km","0.01"],["ctLess","Minderkilometer ct/km","0.01"]];
function renderLease(){
  const ev=S.cars.ev=S.cars.ev||{}, today=iso(new Date()), L=C.leaseKm(today), fl=[];
  const f=$("lk-form"); if(!f.children.length){ f.innerHTML=LK_FIELDS.map(([k,l,t])=>`<label class="f">${l}<input id="lk-${k}" type="${t==="date"?"date":"number"}"${t!=="date"?` step="${t}" min="0"`:""}></label>`).join("");
    f.addEventListener("change",e=>{ const k=e.target.id?.slice(3); if(!LK_FIELDS.some(x=>x[0]===k)) return; const v=e.target.value;
      if(k==="start") ev.start=v||""; else if(v==="") delete ev[k]; else ev[k]=+v; persist(); refreshCalc(); rerender(); }); }
  for(const [k] of LK_FIELDS){ const el=$("lk-"+k); if(document.activeElement!==el) el.value = k==="kmYear" ? (ev.kmYear ?? ev.km ?? "") : (ev[k] ?? ""); }
  if(!L){ $("lk-flags").innerHTML=flag("Übernahmedatum und km pro Jahr unter „Vertragsdaten“ eintragen.",true); $("lk-kpis").innerHTML=""; $("lk-note").innerHTML=""; chart("lk-chart",{type:"line",data:{datasets:[]}}); return; }
  if(!L.started) fl.push(flag(`Übernahme am ${dde(L.start)}${L.daysToStart?` (in ${nf(L.daysToStart)} Tagen)`:""}. Ab dann regelmäßig den Kilometerstand erfassen – am besten einmal im Monat.`,true));
  else if(!L.last) fl.push(flag("Noch kein Kilometerstand seit der Übernahme. Unter „Erfassen → Kilometerstand“ eintragen.",true));
  else if(!L.reliable) fl.push(flag(`Erst ${nf(L.used)} Tage seit der Übernahme – Tempo und Prognose werden ab etwa 30 Tagen aussagekräftig.`,true));
  if(!(L.ctMore>0)) fl.push(flag("Mehr- und Minderkilometer-Satz fehlen noch (Vertragsdaten) – die Prognose zeigt dann auch Euro.",true));
  $("lk-flags").innerHTML=fl.join("");
  const km=v=>`${nf(Math.round(v))} km`, sg=v=>(v>=0?"+":"−")+nf(Math.abs(Math.round(v)));
  const PS=periodSel(); if(!PS.all&&L.last) return renderLeaseWin(L,PS,km,sg);
  if(L.last){
    const ahead=L.diff>0, endTxt=L.over==null?"–":(L.over>=0?`${km(L.over)} über dem Budget`:`${km(-L.over)} unter dem Budget`);
    $("lk-kpis").innerHTML=
       kpi(km(L.last.km),"Gefahren seit Übernahme",`Stand ${dde(L.last.d)} · ${pct(L.share)} der ${km(L.total)} nach ${pct(L.timeShare)} der Laufzeit`)
      +kpi(`<span style="color:${ahead?"var(--warn)":"var(--ok)"}">${sg(L.diff)} km</span>`,ahead?"über dem Budget bis heute":"unter dem Budget bis heute",`Budget bis ${dde(L.last.d)}: ${km(L.budget)} · ${ahead?"":"Puffer "}${nf(Math.abs(L.diffDays))} Tage ${ahead?"voraus":""}`)
      +kpi(L.pace!=null?`${nf(Math.round(L.pace/100)*100)} km`:"–","Tempo pro Jahr",`Vertrag ${km(L.kmYear)}${L.reliable?"":" · noch wenig Daten"}`)
      +kpi(L.proj!=null?km(L.proj):"–","Prognose Rückgabe",`${dde(L.end)}: ${endTxt}${L.eurEnd?` · ${L.eurEnd>0?"Nachzahlung":"Erstattung"} ca. ${eur(Math.abs(L.eurEnd))}`:(L.eurEnd===0&&L.free?" · innerhalb der Freigrenze":"")}`);
    $("lk-note").innerHTML=`<p class="note">Bis zum Vertragsende bleiben <b>${km(Math.max(0,L.total-L.last.km))}</b> in ${nf(L.restDays)} Tagen – also <b>${km(Math.max(0,L.restPerMonth))} pro Monat</b> (${nf(Math.max(0,L.restPerDay),1)} km/Tag), um genau bei ${km(L.total)} zu landen${L.free?`; mit Freigrenze bis ${km(L.total+L.free)} ohne Kosten`:""}. Prognose = bisheriges Tempo bis zur Rückgabe, ohne Jahreszeiten.</p>`;
  } else { $("lk-kpis").innerHTML=kpi(km(L.total),"Budget gesamt",`${km(L.kmYear)} × ${nf(L.months)} Monate`)+kpi(dde(L.start),"Übernahme","")+kpi(dde(L.end),"Rückgabe",""); $("lk-note").innerHTML=""; }
  // Grafik: x = Tage seit Übernahme, Achse in Monaten
  const T=L.termDays, line=(lab,data,col,dash,extra={})=>({label:lab,data,borderColor:css(col),backgroundColor:css(col),borderDash:dash||[],pointRadius:0,borderWidth:1.8,tension:0,...extra});
  const ds=[line("Budget laut Vertrag",[{x:0,y:0},{x:T,y:L.total}],"--ink",[6,4])];
  if(L.free) ds.push(line("Freigrenze (ohne Kosten)",[{x:0,y:L.free},{x:T,y:L.total+L.free}],"--muted",[2,3],{borderWidth:1,pointRadius:0}),
    line("Freigrenze unten",[{x:0,y:Math.max(0,-L.free)},{x:T,y:L.total-L.free}],"--muted",[2,3],{borderWidth:1,fill:"-1",backgroundColor:`color-mix(in srgb, ${css("--muted")} 12%, transparent)`}));
  if(L.pts.length) ds.push(line("Gefahren",[{x:0,y:0},...L.pts.map(p=>({x:p.day,y:p.km}))],"--batt",[],{pointRadius:3,borderWidth:2.5}));
  if(L.proj!=null) ds.push(line("Prognose",[{x:L.used,y:L.last.km},{x:T,y:L.proj}],L.over>L.free?"--warn":"--batt",[4,4],{borderWidth:2}));
  const lbl=x=>monthLabel(addDaysV(L.start,Math.round(x)).slice(0,7));
  chart("lk-chart",{type:"line",data:{datasets:ds},options:{parsing:true,plugins:{ebTotals:false,tooltip:{mode:"nearest",intersect:false,callbacks:{title:c=>dde(addDaysV(L.start,Math.round(c[0].parsed.x))),label:c=>`${c.dataset.label}: ${km(c.parsed.y)}`}},
    legend:{labels:{filter:i=>i.text!=="Freigrenze unten"}}},
    scales:{x:{type:"linear",min:0,max:T,ticks:{stepSize:T/(L.months/3),callback:v=>lbl(v)}},y:{beginAtZero:true,title:{display:true,text:"km seit Übernahme"}}}}});
}
// v0.67: Leasing-km im gewählten Zeitraum (Kennzahlen, Grafik ab 0 am Zeitraumanfang); Prognose und Gesamtstand bleiben vertragsbezogen
function renderLeaseWin(L,PS,km,sg){
  const W=C.leaseKmIn(L,PS.P.from,PS.P.to), WC=PS.Cp?C.leaseKmIn(L,PS.Cp.from,PS.Cp.to):null;
  const endTxt=L.over==null?"":` · Prognose Rückgabe ${dde(L.end)}: ${L.over>=0?`${km(L.over)} über`:`${km(-L.over)} unter`} dem Budget${L.eurEnd?`, ${L.eurEnd>0?"Nachzahlung":"Erstattung"} ca. ${eur(Math.abs(L.eurEnd))}`:""}`;
  const tot=`<p class="note">Seit Übernahme: <b>${km(L.last.km)}</b>, ${sg(L.diff)} km zum Budget (Stand ${dde(L.last.d)})${endTxt}.</p>`;
  if(!W||W.none){
    $("lk-flags").innerHTML+=flag(W&&W.none==="out"?"Der gewählte Zeitraum liegt außerhalb der Leasinglaufzeit.":"Für den gewählten Zeitraum gibt es noch keinen Kilometerstand.",true);
    $("lk-kpis").innerHTML=""; $("lk-note").innerHTML=tot; chart("lk-chart",{type:"line",data:{datasets:[]}}); return;
  }
  const ap=W.est?"≈ ":"", ahead=W.diff>0, cmp=(f)=>WC&&!WC.none?`<br>Vergleich: ${f(WC)}`:"";
  $("lk-kpis").innerHTML=
     kpi(ap+km(W.driven),"Gefahren im Zeitraum",`${dde(W.from)} – ${dde(W.to)} · ${nf(W.days)} Tage${W.partial?" (bis zum letzten Kilometerstand)":""}${cmp(w=>`${w.est?"≈ ":""}${km(w.driven)}`)}`)
    +kpi(km(W.budget),"Budget im Zeitraum",`${km(L.kmYear)} pro Jahr, anteilig${cmp(w=>km(w.budget))}`)
    +kpi(`<span style="color:${ahead?"var(--warn)":"var(--ok)"}">${ap}${sg(W.diff)} km</span>`,ahead?"über dem Budget im Zeitraum":"unter dem Budget im Zeitraum",`${W.rel!=null?`${W.rel>=0?"+":"−"}${pct(Math.abs(W.rel),1)}`:""}${cmp(w=>`${sg(w.diff)} km`)}`)
    +kpi(W.pace!=null?`${ap}${nf(Math.round(W.pace/100)*100)} km`:"–","Tempo pro Jahr im Zeitraum",`Vertrag ${km(L.kmYear)}${W.days<30?" · weniger als 30 Tage":""}${cmp(w=>w.pace!=null?`${nf(Math.round(w.pace/100)*100)} km`:"–")}`);
  $("lk-note").innerHTML=tot+(W.est?`<p class="note">≈: Am Zeitraumrand liegt kein Kilometerstand, der Wert ist zwischen den beiden nächsten Einträgen linear geschätzt.</p>`:"");
  const line=(lab,data,col,dash,extra={})=>({label:lab,data,borderColor:css(col),backgroundColor:css(col),borderDash:dash||[],pointRadius:0,borderWidth:1.8,tension:0,...extra});
  const ds=[line("Budget im Zeitraum",[{x:W.dayA,y:0},{x:W.dayEnd,y:W.perDay*(W.dayEnd-W.dayA)}],"--ink",[6,4]),
    line("Gefahren",[{x:W.dayA,y:0},...W.pts.map(p=>({x:p.day,y:p.km-W.kmA})),{x:W.dayB,y:W.driven}],"--batt",[],{pointRadius:3,borderWidth:2.5})];
  const span=W.dayEnd-W.dayA, lbl=x=>{ const d=addDaysV(L.start,Math.round(x)); return span>92?monthLabel(d.slice(0,7)):dde(d); };
  chart("lk-chart",{type:"line",data:{datasets:ds},options:{parsing:true,plugins:{ebTotals:false,tooltip:{mode:"nearest",intersect:false,callbacks:{title:c=>dde(addDaysV(L.start,Math.round(c[0].parsed.x))),label:c=>`${c.dataset.label}: ${km(c.parsed.y)}`}}},
    scales:{x:{type:"linear",min:W.dayA,max:W.dayEnd,ticks:{maxTicksLimit:8,callback:v=>lbl(v)}},y:{beginAtZero:true,title:{display:true,text:"km im Zeitraum"}}}}});
}
// v0.68: Akkustand (Ladebuch) prüfen und anzeigen
function socIn(a,b){
  const t=x=>String(x??"").trim(), f=t(a), z=t(b);
  if(!f&&!z) return {v:{}};
  const sf=f?parseNum(f):null, st=z?parseNum(z):null;
  if([sf,st].some(v=>v!=null&&!(v>=0&&v<=100))) return {err:"Akkustand bitte in Prozent zwischen 0 und 100."};
  if(sf!=null&&st!=null&&!(st>sf)) return {err:"Akku nachher muss höher sein als vorher."};
  return {v:{sf,st}};
}
// v0.70: Akku % beim Kilometerstand – nur Tavascan, nur mit Kilometerstand
function odoSocIn(a,x){
  const t=String(a??"").trim(); if(!t) return {v:null};
  const v=parseNum(t); if(!(v>=0&&v<=100)) return {err:"Akku bitte in Prozent zwischen 0 und 100."};
  if(x.car!=="tavascan") return {err:"Akku % gibt es nur beim Tavascan."};
  if(!(x.km>0)) return {err:"Akku % nur zusammen mit einem Kilometerstand."};
  return {v:Math.round(v)};
}
// v0.71: Ladedauer „h:mm“ oder Minuten → Minuten
function durIn(a){
  const t=String(a??"").trim(); if(!t) return {v:null};
  let m; if((m=t.match(/^(\d{1,2})\s*[:h]\s*(\d{1,2})\s*(min)?$/i))) { const h=+m[1], mi=+m[2]; if(mi>=60) return {err:"Ladedauer: Minuten bitte unter 60 (z. B. 3:16)."}; return {v:h*60+mi}; }
  const v=parseNum(t.replace(/\s*min$/i,"")); if(!(v>0&&v<6000)) return {err:"Ladedauer bitte als h:mm (z. B. 3:16) oder in Minuten angeben."};
  return {v:Math.round(v)};
}
// v0.73: „davon Solar kWh“ – nicht mehr als geladen
function solIn(a,k){ const t=String(a??"").trim(); if(!t) return {v:null}; const v=parseNum(t); if(!(v>=0)) return {err:"Solar kWh bitte als Zahl ab 0 angeben."}; if(k>0&&v>k+0.001) return {err:"Solar kWh kann nicht größer sein als die geladenen kWh."}; return {v:Math.round(v*1000)/1000}; }
const durTxt=m=>`${Math.floor(m/60)}:${String(Math.round(m%60)).padStart(2,"0")} h`;
const socTxt=x=>x.sf!=null||x.st!=null?`${x.sf!=null?nf(x.sf):"?"} → ${x.st!=null?nf(x.st):"?"}`:"–";
// v0.68: Verbrauch Tavascan – Abschnitte, Temperatur, Kalendermonate, Abgleich mit dem Modell
function renderEvCons(){
  const e=S.cars.ev=S.cars.ev||{}, M=C.evConsumption(), mod=+e.kwh100||18, modLoss=+e.loss||0, f1=v=>v==null?"–":`${nf(v,1)} kWh`;
  const fl=[], ok=M.segs.filter(g=>!g.out), est=ok.filter(g=>g.est).length;
  if(!ok.length) fl.push(flag(`Für den Verbrauch braucht es zwei Messpunkte mit Kilometerstand: Ladungen oder Kilometerstände mit Akku % (ab ${nf(M.minPct)} % Unterschied).`,true));
  if(est) fl.push(flag(`${nf(est)} von ${nf(ok.length)} Abschnitten geschätzt (≈): Akkustand vorher und nachher aus der Cupra-App eintragen, dann rechnet die App genau.`,true));
  if(M.segs.some(g=>g.out)) fl.push(flag("Mindestens ein Abschnitt ist unplausibel (unter 5 oder über 60 kWh/100 km) und zählt nicht – Kilometerstand oder Akkustand prüfen.",false));
  if(ok.length&&!M.fit) fl.push(flag(`Temperaturkurve noch nicht berechnet: ${M.fitWhy}. Bis dahin zählen für das Jahresmittel nur Monate mit mindestens ${nf(M.minMonthKm)} km Messung.`,true));
  if(M.year100!=null&&Math.abs(M.year100/mod-1)>0.1) fl.push(flag(`Gemessenes Jahresmittel ${f1(M.year100)}/100 km weicht ${pct(Math.abs(M.year100/mod-1))} vom Modell (${f1(mod)}) ab.${e.useMeasured?"":" Unten „Modell aus Messung“ einschalten oder den Wert im Auto-Vergleich anpassen."}`,false));
  $("ec-flags").innerHTML=fl.join("");
  const dev=v=>v==null?"":` · ${v>=mod?"+":"−"}${pct(Math.abs(v/mod-1))} zum Modell`;
  const K=(o,l,extra="")=>kpi(o?f1(o.c100):"–",l,o?`${nf(Math.round(o.km))} km${dev(o.c100)}${extra}`:"noch keine Messung");
  $("ec-kpis").innerHTML=K(M.last30,"Letzte 30 Tage · je 100 km")+K(M.winter,"Winter (Nov–Feb)")+K(M.summer,"Sommer (Mai–Aug)")
    +kpi(f1(M.year100),"Jahresmittel je 100 km",M.year100!=null?`aus ${M.fit?"Monaten und Temperaturkurve":"gemessenen Monaten"}${dev(M.year100)}`:`Modell ${f1(mod)} · ${M.fit?"Monatstemperaturen fehlen":"Kurve oder 12 Monate nötig"}`)
    +(()=>{ const K=M.kmPct, a=K.last30||K.all, w=K.winter, su=K.summer, r=v=>`${nf(Math.round(v))} km`;
      return kpi(a?`${nf(a.v,2)} km`:"–","je 1 % Akku",a?`${K.last30?"letzte 30 Tage":"alle"} · ${nf(Math.round(a.pct))} % über ${nf(Math.round(a.km))} km${w?` · Winter ${nf(w.v,2)}`:""}${su?` · Sommer ${nf(su.v,2)}`:""}`:`Kilometerstand mit Akku % oder Ladungen mit Akkustand, Abschnitte ab ${nf(M.minPct)} %`)
        +(()=>{ const t=socTarget(e), rs=socReserve(e), u=t-rs;  // v0.74: Reichweite mit einstellbarem Ladeziel und Reserve
          return kpi(a?r(a.v*u):"–",`Reichweite ${nf(t)} → ${nf(rs)} %`,a?`100 → 0 %: ${r(a.v*100)}${w?` · Winter ${r(w.v*u)}`:""}${su?` · Sommer ${r(su.v*u)}`:""}`:"aus km je % Akku"); })(); })()
    +kpi(M.lossAvg!=null?pct(M.lossAvg,1):"–","Ladeverlust",`${nf(M.lossN)} Ladung${M.lossN===1?"":"en"} mit Akkustand · Modell ${nf(modLoss)} %${M.lossN&&M.lossN<3?" · ab 3 im Modell nutzbar":""}${M.lossHi?` · über 7 kW ${pct(M.lossHi.v,1)} (${nf(M.lossHi.n)})`:""}${M.lossLo?` · bis 7 kW ${pct(M.lossLo.v,1)} (${nf(M.lossLo.n)})`:""}`);
  // Grafik Temperatur
  const pt=g=>({x:+g.t.toFixed(1),y:+g.c100.toFixed(1),g});
  const ds=[{type:"scatter",label:"gemessen",data:ok.filter(g=>g.t!=null&&!g.est).map(pt),backgroundColor:css("--batt"),borderColor:css("--batt"),pointRadius:5},
    {type:"scatter",label:"geschätzt (≈)",data:ok.filter(g=>g.t!=null&&g.est).map(pt),backgroundColor:"transparent",borderColor:css("--batt"),pointRadius:5,borderWidth:1.5}];
  const tx=ok.filter(g=>g.t!=null).map(g=>g.t), lo=Math.min(-5,...tx)-1, hi=Math.max(25,...tx)+1;
  if(M.fit) ds.push({type:"line",label:"Temperaturkurve",data:[lo,Math.min(hi,M.fit.heat),M.fit.heat,hi].filter((v,i,a)=>a.indexOf(v)===i).sort((a,b)=>a-b).map(t=>({x:t,y:M.fit.a+M.fit.b*Math.max(0,M.fit.heat-t)})),borderColor:css("--ink"),pointRadius:0,borderWidth:1.8});
  ds.push({type:"line",label:`Modell ${nf(mod,1)}`,data:[{x:lo,y:mod},{x:hi,y:mod}],borderColor:css("--muted"),borderDash:[6,4],pointRadius:0,borderWidth:1.5});
  chart("ec-temp",{type:"scatter",data:{datasets:ds},options:{plugins:{ebTotals:false,tooltip:{callbacks:{label:c=>{ const g=c.raw.g; return g?`${dde(g.from)} – ${dde(g.to)}: ${nf(g.c100,1)} kWh/100 km bei ${nf(g.t,1)} °C (${nf(g.km)} km)${g.est?" ≈":""}`:`${c.dataset.label}: ${nf(c.parsed.y,1)} kWh/100 km`; }}}},
    scales:{x:{type:"linear",min:lo,max:hi,title:{display:true,text:"Ø Außentemperatur im Abschnitt °C"}},y:{beginAtZero:true,title:{display:true,text:"kWh/100 km (im Akku)"}}}}});
  // Grafik Monate
  chart("ec-month",{type:"bar",data:{labels:MON,datasets:[
    {type:"bar",label:"gemessen",data:M.months.map(m=>m.c100==null?null:+m.c100.toFixed(1)),backgroundColor:css("--batt")},
    {type:"line",label:"angesetzt (Messung/Kurve)",data:M.months.map(m=>m.val==null?null:+m.val.toFixed(1)),borderColor:css("--ink"),backgroundColor:css("--ink"),pointRadius:3,borderWidth:1.8,spanGaps:false},
    {type:"line",label:`Modell ${nf(mod,1)}`,data:M.months.map(()=>mod),borderColor:css("--muted"),borderDash:[6,4],pointRadius:0,borderWidth:1.5}]},
    options:{plugins:{ebTotals:false,tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${c.parsed.y==null?"–":nf(c.parsed.y,1)} kWh/100 km`}}},scales:{y:{beginAtZero:true,title:{display:true,text:"kWh/100 km"}}}}});
  $("ec-months").innerHTML=`<thead><tr><th class="l">Monat</th><th>gefahren</th><th>gemessen kWh/100 km</th><th>Reichweite 100 %</th><th>Ø Temperatur</th><th>Temperaturkurve</th><th>angesetzt</th></tr></thead><tbody>${
    M.months.map(m=>`<tr><td class="l">${MON[m.m-1]}</td><td>${m.km?`${nf(Math.round(m.km))} km`:"–"}</td><td>${m.c100!=null?nf(m.c100,1):"–"}</td><td>${m.range100!=null?`${nf(Math.round(m.range100))} km`:"–"}</td><td>${m.normT!=null?`${nf(m.normT,1)} °C`:"–"}</td><td>${m.fitV!=null?nf(m.fitV,1):"–"}</td><td>${m.val!=null?`${nf(m.val,1)} <span class="note">${m.src}</span>`:"–"}</td></tr>`).join("")}</tbody>`;
  $("ec-mnote").innerHTML=`<p class="note">Kilometer und kWh eines Abschnitts sind gleichmäßig auf seine Tage verteilt; „Reichweite 100 %“ nur aus Abschnitten mit Akku-Messpunkten. „Angesetzt“ = Messung ab ${nf(M.minMonthKm)} km im Monat, sonst Temperaturkurve mit der mittleren Monatstemperatur aus den Wetterdaten${M.fit?` (Kurve: ${nf(M.fit.a,1)} kWh + ${nf(M.fit.b,2)} kWh je Grad unter ${M.fit.heat} °C, ${nf(M.fit.n)} Abschnitte, ${nf(M.fit.tMin,1)} bis ${nf(M.fit.tMax,1)} °C)`:""}. Jahresmittel erst, wenn alle zwölf Monate einen Wert haben.</p>`;
  $("ec-segs").innerHTML=M.segs.length?`<thead><tr><th class="l">Abschnitt</th><th class="l">Messpunkte</th><th>km</th><th>% Akku</th><th>km je %</th><th>kWh im Akku</th><th>kWh/100 km</th><th>Ø °C</th><th class="l"></th></tr></thead><tbody>${
    [...M.segs].reverse().map(g=>`<tr><td class="l">${dde(g.from)} – ${dde(g.to)}</td><td class="l">${esc(g.src||"")}</td><td>${nf(g.km)}</td><td>${g.pct!=null?nf(g.pct):"–"}</td><td>${g.kmPct!=null?nf(g.kmPct,2):"–"}</td><td>${g.est?"≈ ":""}${nf(g.kwh,1)}</td><td>${g.est?"≈ ":""}${nf(g.c100,1)}</td><td>${g.t!=null?nf(g.t,1):"–"}</td><td class="l">${g.out?"unplausibel, zählt nicht":g.est?"geschätzt":""}</td></tr>`).join("")}</tbody>`:"";
  $("ec-loss").innerHTML=M.losses.length?`<thead><tr><th>Datum</th><th class="l">Ort</th><th>Akku</th><th>geladen</th><th>im Akku</th><th>Ø Leistung</th><th>Außen</th><th>Ladeverlust</th></tr></thead><tbody>${
    [...M.losses].reverse().map(x=>`<tr><td>${dde(x.d)}</td><td class="l">${esc(x.o||"")}</td><td>${nf(x.sf)} → ${nf(x.st)} %</td><td>${nf(x.kwh,1)} kWh</td><td>${nf(x.bat,1)} kWh</td><td>${x.kw!=null?`${nf(x.kw,1)} kW<br><span class="note">${durTxt(x.du)}</span>`:"–"}</td><td>${x.t!=null?`${nf(x.t,1)} °C${x.tSrc==="WP"?' <span class="note">WP</span>':""}`:"–"}</td><td>${pct(x.loss,1)} <span class="note">± ${nf(x.unc*100,1)}</span></td></tr>`).join("")}</tbody>`:"";
  // v0.71: Ladeverlust gegen Ø Leistung, Farbe nach Außentemperatur
  const LP=M.losses.filter(x=>x.kw!=null), tc=[["unter 5 °C",x=>x.t!=null&&x.t<5,"--grid"],["5–15 °C",x=>x.t!=null&&x.t>=5&&x.t<15,"--batt"],["ab 15 °C",x=>x.t!=null&&x.t>=15,"--sun"],["ohne Temperatur",x=>x.t==null,"--muted"]];
  chart("ec-loss-chart",{type:"scatter",data:{datasets:tc.map(([l,f,c])=>({label:l,data:LP.filter(f).map(x=>({x:+x.kw.toFixed(2),y:+(x.loss*100).toFixed(1),r:x})),backgroundColor:css(c),borderColor:css(c),pointRadius:5})).filter(d=>d.data.length)},
    options:{plugins:{ebTotals:false,tooltip:{callbacks:{label:c=>{ const x=c.raw.r; return `${dde(x.d)}: ${pct(x.loss,1)} ± ${nf(x.unc*100,1)} bei ${nf(x.kw,1)} kW${x.t!=null?`, ${nf(x.t,1)} °C`:""}`; }}}},
      scales:{x:{type:"linear",min:0,suggestedMax:11.5,title:{display:true,text:"Ø Ladeleistung kW"}},y:{beginAtZero:true,suggestedMax:20,title:{display:true,text:"Ladeverlust %"}}}}});
  $("ec-loss-note").innerHTML=`<p class="note">Ladeverlust = Wallbox-kWh gegen die Akku-Differenz × Netto-Kapazität. „±“: Die Cupra-App zeigt ganze Prozent, je Akkuwert also ± 0,5 % – bei kleinen Ladungen macht das mehrere Prozentpunkte aus. Außentemperatur: Tagesmittel, zu Hause von der Wärmepumpe („WP“), sonst Open-Meteo. Ø Leistung aus der Ladedauer (aktive Ladezeit, ohne Standzeit danach)${M.losses.length>LP.length?`; ${nf(M.losses.length-LP.length)} Ladung${M.losses.length-LP.length===1?"":"en"} ohne Ladedauer fehlen in der Grafik`:""}.</p>`;
  const cfg=$("ec-cfg");
  cfg.innerHTML=`<label class="f">Netto-Kapazität Akku kWh<input type="number" step="0.1" min="10" id="ec-cap" value="${esc(e.capNet??"")}" placeholder="77"></label>
    <label class="f">Ladeziel %<input type="number" step="1" min="50" max="100" id="ec-tgt" value="${esc(e.socTarget??"")}" placeholder="100"></label>
    <label class="f">Reserve vor dem Laden %<input type="number" step="1" min="0" max="40" id="ec-res" value="${esc(e.socReserve??"")}" placeholder="10"></label>
    <label class="f check"><input type="checkbox" id="ec-use" ${e.useMeasured?"checked":""} ${M.model?"":"disabled"}> Modell aus Messung verwenden (Auto-Vergleich, Amortisation, Wallbox)${M.model?` – ${f1(M.model.kwh100)}/100 km, Ladeverlust ${M.model.loss!=null?`${nf(M.model.loss,1)} %`:`${nf(modLoss)} % (Einstellung)`}`:" – erst wenn das Jahresmittel steht"}</label>`;
  $("ec-cap").addEventListener("change",ev=>{ const v=ev.target.value; if(v==="") delete e.capNet; else if(+v>=10) e.capNet=+v; persist(); refreshCalc(); rerender(); });
  const socSet=(k,lo,hi,ok)=>ev=>{ const v=ev.target.value; if(v===""){ delete e[k]; }
    else { const n=Math.round(+v); if(!(n>=lo&&n<=hi)||!ok(n)){ alert(`Bitte einen Wert zwischen ${lo} und ${hi} % eingeben; das Ladeziel muss über der Reserve liegen.`); ev.target.value=e[k]??""; return; } e[k]=n; }
    persist(); rerender(); };
  $("ec-tgt").addEventListener("change",socSet("socTarget",50,100,n=>n>socReserve(e)));
  $("ec-res").addEventListener("change",socSet("socReserve",0,40,n=>n<socTarget(e)));
  $("ec-use").addEventListener("change",ev=>{ e.useMeasured=ev.target.checked; persist(); refreshCalc(); rerender(); });
}
// v0.74: Ladeziel und Reserve für die Reichweite (Standard 100 % → 10 %)
const socTarget=e=>{ const n=+e?.socTarget; return n>=50&&n<=100?n:100; };
const socReserve=e=>{ const n=+e?.socReserve; return n>=0&&n<=40&&n<socTarget(e)?n:10; };
// v0.72: Außentemperatur Wärmepumpe gegen Open-Meteo, Kennlinie Arbeitszahl je gemessener Außentemperatur
function renderOutTemp(){
  const PS=periodSel(), O=C.outTempCompare(), K=PS.all?C.hpCurve():C.hpCurve(PS.P.from,PS.P.to), fl=[];
  const k1=v=>`${v>=0?"+":"−"}${nf(Math.abs(v),1)} K`;
  if(!O.all) fl.push(flag(S.weather?.length?"Noch keine Tage mit Stundenwerten der Wärmepumpe und Wetterdaten zugleich (Import unter „Daten“).":"Wetterdaten fehlen (Standort unter „Daten → Wetter“).",true));
  if(O.alert!=null) fl.push(flag(`Der Abstand der letzten 7 Tage (${k1(O.recent.bias)}) weicht um ${k1(O.alert)} vom üblichen (${k1(O.ref.bias)}) ab – Fühler der Wärmepumpe oder Wetterstandort prüfen.`,false));
  $("ot-flags").innerHTML=fl.join("");
  const sK=(o,l,sub)=>kpi(o?k1(o.bias):"–",l,o?sub(o):"keine Tage");
  $("ot-kpis").innerHTML=!O.all?"":
     sK(O.all,"Wärmepumpe − Open-Meteo, Ø",o=>`${nf(o.n)} Tage (${dde(o.from)} – ${dde(o.to)}) · ${k1(o.min)} bis ${k1(o.max)}${o.r!=null?` · Gleichlauf ${nf(o.r,3)}`:""}`)
    +sK(O.cold,"bei Kälte (unter 5 °C)",o=>`${nf(o.n)} Tage`)
    +sK(O.warm,"bei Wärme (ab 15 °C)",o=>`${nf(o.n)} Tage`)
    +sK(O.recent,"letzte 7 Tage",o=>O.ref?`davor ${k1(O.ref.bias)} (${nf(O.ref.n)} Tage)`:`${nf(o.n)} Tage`);
  const D=O.days;
  chart("ot-chart",{type:"bar",data:{labels:D.map(x=>x.d),datasets:[
    {type:"line",label:"Wärmepumpe",data:D.map(x=>+x.hp.toFixed(1)),borderColor:css("--heat"),backgroundColor:css("--heat"),pointRadius:0,borderWidth:1.8,yAxisID:"y"},
    {type:"line",label:"Open-Meteo",data:D.map(x=>+x.wx.toFixed(1)),borderColor:css("--grid"),backgroundColor:css("--grid"),pointRadius:0,borderWidth:1.8,yAxisID:"y"},
    {type:"bar",label:"Abstand",data:D.map(x=>+x.diff.toFixed(1)),backgroundColor:css("--muted"),yAxisID:"y1"}]},
    options:{plugins:{ebTotals:false,tooltip:{callbacks:{title:c=>dde(c[0].label),label:c=>`${c.dataset.label}: ${c.dataset.label==="Abstand"?k1(c.parsed.y):`${nf(c.parsed.y,1)} °C`}`}}},
      scales:{x:{ticks:{maxTicksLimit:10,callback:function(v){return dde(this.getLabelForValue(v)).slice(0,6);}}},y:{title:{display:true,text:"°C"}},y1:{position:"right",grid:{drawOnChartArea:false},title:{display:true,text:"Abstand K"}}}}});
  const lab=b=>`${b.lo<0?"−"+Math.abs(b.lo):b.lo} bis ${b.hi<0?"−"+Math.abs(b.hi):b.hi} °C`;
  chart("ot-cop",{type:"bar",data:{labels:K.map(lab),datasets:[
    {type:"bar",label:"Heizung",data:K.map(b=>b.copH==null?null:+b.copH.toFixed(2)),backgroundColor:css("--heat")},
    {type:"bar",label:"Warmwasser",data:K.map(b=>b.copD==null?null:+b.copD.toFixed(2)),backgroundColor:css("--batt")}]},
    options:{plugins:{ebTotals:false,tooltip:{callbacks:{label:c=>`${c.dataset.label}: Arbeitszahl ${c.parsed.y==null?"–":nf(c.parsed.y,2)}`}}},scales:{y:{beginAtZero:true,title:{display:true,text:"Arbeitszahl"}}}}});
  $("ot-tbl").innerHTML=K.length?`<thead><tr><th class="l">Außentemperatur (Wärmepumpe)</th><th>Stunden</th><th>Heizstunden</th><th>Strom Heizung</th><th>Wärme Heizung</th><th>Arbeitszahl Heizung</th><th>Arbeitszahl Warmwasser</th><th>Zuheizer</th></tr></thead><tbody>${
    K.map(b=>`<tr><td class="l">${lab(b)}</td><td>${nf(b.hours)}</td><td>${nf(b.hH)}</td><td>${kwh(b.elHeat,1)}</td><td>${kwh(b.heatHeat,1)}</td><td>${b.copH!=null?nf(b.copH,2):"–"}</td><td>${b.copD!=null?nf(b.copD,2):"–"}</td><td>${b.aux>0.05?kwh(b.aux,1):"–"}</td></tr>`).join("")}</tbody>`
    :`<tbody><tr><td class="l" style="color:var(--muted)">Keine Stundenwerte der Wärmepumpe im Zeitraum.</td></tr></tbody>`;
  $("ot-note").innerHTML=`<p class="note">Arbeitszahl = Wärme ÷ Strom (inklusive Zuheizer) aller Stunden im 2-K-Band, erst ab 0,5 kWh Strom. Abtauphasen stecken in den Stunden, in denen sie anfallen – deshalb fällt die Kennlinie um 0 bis +4 °C oft am stärksten ab. Die Außentemperatur der Wärmepumpe liegt im Mittel ${O.all?k1(O.all.bias):"–"} gegenüber Open-Meteo – die Bänder hier sind also etwas „wärmer“ als die Wetterdaten.</p>`;
}
const addDaysV=(d,n)=>iso(new Date(Date.parse(d+"T00:00:00Z")+n*864e5));
function renderLog(){
  if(!$("cl-cat").options.length) $("cl-cat").innerHTML=CAR_CATS.map(c=>`<option>${c}</option>`).join("");
  renderCarAnalytics();
  const PS=periodSel();
  if(!PS.all){ renderLogPeriod(PS); return; }
  const fs=fuelStats(); renderLogKpis(PS);
  $("lg-leon-kpis").innerHTML =
    kpi(fs.l100?nf(fs.l100,2)+" l":"–","Ø Verbrauch je 100 km",fs.intervals.length?`${fs.intervals.length} Volltank-Intervalle`:"Zwei Volltankungen nötig") +
    kpi(fs.avgPrice?nf(fs.avgPrice,3)+" €/l":"–","Ø Spritpreis, alle",(()=>{ const p=fuelPrice(20); return `${nf(fs.L,1)} l getankt${p.count?`, letzte ${p.count}: ${nf(p.price,3)} €/l`:""}`; })()) +
    kpi(eur(fs.E,2),"Tankkosten gesamt",`${fs.n} Einträge`);
  const ivMap = new Map(fs.intervals.map(iv=>[iv.to,iv]));
  const fr=S.fuel.map((x,i)=>({...x,i})).sort((a,b)=>b.d.localeCompare(a.d));
  $("fu-tbl").innerHTML = fr.length? `<thead><tr><th>Datum</th><th>km</th><th>Liter</th><th>Betrag</th><th>€/l</th><th class="l">Sorte</th><th>voll</th><th>l/100 km</th><th></th></tr></thead><tbody>${
    fr.map(x=>{ if(isLE("fuel",x.i)) return fuelEditRow(x); const iv=ivMap.get(S.fuel[x.i]); return `<tr><td>${dde(x.d)}</td><td>${nf(x.km)}</td><td>${nf(x.l,2)}</td><td>${eur(x.e,2)}</td><td>${nf(x.e/x.l,3)}</td><td class="l">${esc(x.s)}</td><td>${x.full?"ja":"nein"}</td><td>${iv?nf(iv.l100,2):""}</td><td style="white-space:nowrap">${leBtn("fuel",x.i)}<button class="x" data-del-fu="${x.i}" aria-label="Löschen">×</button></td></tr>`;}).join("")}</tbody>` : `<tbody><tr><td class="l" style="color:var(--muted)">Noch keine Tankvorgänge. Der erste Eintrag mit „voll getankt“ ist der Startpunkt für die Verbrauchsrechnung.</td></tr></tbody>`;
  const cr=S.charges.map((x,i)=>({...x,i})).sort((a,b)=>b.d.localeCompare(a.d));
  $("ch-tbl").innerHTML = cr.length? `<thead><tr><th>Datum</th><th>km</th><th>kWh</th><th>Betrag</th><th>€/kWh</th><th>Akku %</th><th class="l">Ort</th><th></th></tr></thead><tbody>${
    cr.map(x=>isLE("charge",x.i)?chargeEditRow(x):`<tr><td>${dde(x.d)}</td><td>${x.km?nf(x.km):"–"}</td><td>${nf(x.k,1)}${x.du?`<br><span class="note">${durTxt(x.du)} · ${nf(x.k/(x.du/60),1)} kW</span>`:""}${x.sol!=null?`<br><span class="note">Solar ${nf(x.sol,x.sol<1?3:1)} kWh</span>`:""}</td><td>${eur(x.e,2)}</td><td>${x.k?nf(x.e/x.k,3):"–"}</td><td>${socTxt(x)}</td><td class="l">${esc(x.o)}${x.g?" · <b>Fremdladung</b> (Betrag erhalten)":""}${x.n?`<br><span class="note">${esc(x.n)}</span>`:""}</td><td style="white-space:nowrap">${leBtn("charge",x.i)}<button class="x" data-del-ch="${x.i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>` : `<tbody><tr><td class="l" style="color:var(--muted)">Ladevorgänge erfassen, sobald der Tavascan da ist. Laden zu Hause kommt später aus Wallbox- oder Zählerdaten.</td></tr></tbody>`;
}

/* ---------- Daten ---------- */

const PAGES=[["p-quick","--ok"],["p-overview","--sun"],["p-fin","--ok"],["p-pv","--sun"],["p-batt","--batt"],["p-meter","--grid"],["p-hp","--heat"],["p-rel","--feed"],["p-co2","--ok"],["p-cost","--grid"],["p-tarif","--warn"],["p-dyn","--warn"],["p-amort","--sun"],["p-ausbau","--batt"],["p-car","--warn"],["p-log","--muted"],["p-data","--loss"]];
let current="p-overview"; const rendered={};
// v0.48: Navigation oben in Gruppen (Aufklappmenüs), am Handy ein Menüknopf; "|Text" = Zwischenüberschrift
const NAV=[["","p-quick"],["","p-overview"],["Energie",["p-pv","p-batt","p-hp","p-meter"]],["Geld",["p-fin","p-cost","p-amort","|Planung","p-tarif","p-dyn","p-ausbau"]],
  ["Auswertung",["p-co2","p-rel"]],["Auto",["p-log","p-car"]],["⚙",["p-data"]]];
// v0.48: je Seite ab diesem Block (Index der direkten Kinder) eingeklappt unter „Mehr anzeigen“; fehlt = nichts einklappen
const MORE_FROM={"p-overview":5,"p-fin":4,"p-pv":4,"p-batt":4,"p-meter":7,"p-hp":4,"p-co2":5,"p-cost":4,"p-ausbau":4,"p-data":6};
const pageTitle=id=>document.getElementById(id).dataset.title, pageColor=id=>(PAGES.find(p=>p[0]===id)||[])[1]||"--muted";
const navLink=(id,cls="")=>`<a href="#${id.slice(2)}" data-p="${id}"${cls?` class="${cls}"`:""}><span class="dot" style="background:var(${pageColor(id)})"></span>${pageTitle(id)}</a>`;
function buildNav(){
  const sn=$("snav"), mn=$("mnav");
  for(const [g,x] of NAV){
    if(!Array.isArray(x)){ sn.insertAdjacentHTML("beforeend",navLink(x,"tl")); mn.insertAdjacentHTML("beforeend",navLink(x)); continue; }
    const gear=g==="⚙", items=x.map(i=>i.startsWith("|")?`<div class="dd-sub">${i.slice(1)}</div>`:navLink(i)).join("");
    sn.insertAdjacentHTML("beforeend",`<details class="dd${gear?" dd-gear":""}" data-pages="${x.filter(i=>!i.startsWith("|")).join(" ")}"><summary${gear?' aria-label="Weitere"':""}>${g}</summary><div class="dd-menu"${gear?' id="snav-gear"':""}>${items}</div></details>`);
    mn.insertAdjacentHTML("beforeend",`<div class="mg"${gear?' id="mnav-gear"':""}><div class="grp">${gear?"Weitere":g}</div>${items}</div>`);
  }
  // Menüs schließen: nach Auswahl, Klick daneben, Escape; immer nur ein Menü offen
  const closeAll=(except)=>document.querySelectorAll("details.dd[open],details.mnav[open]").forEach(d=>{ if(d!==except) d.open=false; });
  document.addEventListener("click",e=>{ const d=e.target.closest("details.dd,details.mnav"); if(e.target.closest("a[data-p]")) closeAll(); else closeAll(d); });
  document.addEventListener("keydown",e=>{ if(e.key==="Escape") closeAll(); });
  buildMore(); buildFolds();
}
// v0.48: Details je Seite einklappen; offen/zu je Seite im Gerät merken; ?unfold öffnet alles (Prüfskripte)
const UNFOLD=/[?&]unfold\b/.test(location.search);
function buildMore(){
  for(const [id,from] of Object.entries(MORE_FROM)){
    const sec=document.getElementById(id); if(!sec) continue;
    const kids=[...sec.children].slice(from); if(!kids.length) continue;
    const d=document.createElement("details"); d.className="more"; d.dataset.more=id;
    let open=UNFOLD; try{ if(!open) open=localStorage.getItem("eb_more_"+id)==="1"; }catch(e){ /* egal */ }
    d.open=open; d.innerHTML=`<summary><span class="more-t"></span><span class="more-l"></span></summary>`;
    kids[0].before(d); kids.forEach(k=>d.appendChild(k));
    d.addEventListener("toggle",()=>{ try{ localStorage.setItem("eb_more_"+id,d.open?"1":"0"); }catch(e){ /* egal */ } updMore(d);
      // im zugeklappten Teil gezeichnete Grafiken haben 0 Breite gemessen → beim Öffnen neu vermessen
      if(d.open) requestAnimationFrame(()=>Object.values(charts).forEach(c=>{ if(c?.canvas && d.contains(c.canvas)) c.resize(); })); });
  }
}
// v0.69: benannte, einklappbare Bereiche (details.fold[data-fold]); Zustand je Gerät, ?unfold öffnet alles
function buildFolds(){
  document.querySelectorAll("details.fold[data-fold]").forEach(d=>{
    let open=UNFOLD; try{ if(!open) open=localStorage.getItem("eb_fold_"+d.dataset.fold)==="1"; }catch(e){ /* egal */ }
    d.open=open;
    d.addEventListener("toggle",()=>{ try{ localStorage.setItem("eb_fold_"+d.dataset.fold,d.open?"1":"0"); }catch(e){ /* egal */ }
      if(d.open) requestAnimationFrame(()=>Object.values(charts).forEach(c=>{ if(c?.canvas && d.contains(c.canvas)) c.resize(); })); });
  });
}
function updMore(d){
  const vis=[...d.children].filter(k=>k.tagName!=="SUMMARY"&&!k.hidden), titles=vis.map(k=>k.querySelector("h2")?.textContent.trim()).filter(Boolean);
  d.hidden=!vis.length;
  d.querySelector(".more-t").textContent=d.open?"Weniger anzeigen":`Mehr anzeigen (${vis.length} ${vis.length===1?"Abschnitt":"Abschnitte"})`;
  d.querySelector(".more-l").textContent=d.open?"":titles.join(" · ");
}
function show(id){
  current=id; PAGES.forEach(([p])=>document.getElementById(p).hidden=p!==id);
  document.querySelectorAll("[data-p]").forEach(a=>{ if(a.dataset.p===id) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current"); });
  document.querySelectorAll("details.dd").forEach(d=>d.classList.toggle("on",d.dataset.pages.split(" ").includes(id)));
  const mc=$("mnav-cur"); if(mc) mc.textContent="☰ "+pageTitle(id);
  rerender(!rendered[id]); rendered[id]=true; window.scrollTo(0,0);
}
function rerender(first=false){
  try{ renderPeriodBar(); }catch(err){ console.error(err); }
  try{
    ({ "p-quick":renderQuick, "p-overview":()=>{ renderOverview(); renderOvWeather(); renderOvCo2(); }, "p-fin":renderFinance, "p-pv":()=>{ renderPV(); renderWxPv(); renderStages(); renderPvForecast(); }, "p-batt":()=>renderBattery(first), "p-meter":()=>{ renderMeters(); renderDevices(); renderHouseDay(); renderPowerDay(); renderPrograms(); renderWater(); renderTrend("as"); }, "p-hp":()=>{ renderWpCompare(); renderHp(); renderHpDay(); renderWxWp(); renderTrend("wp"); renderOutTemp(); renderClimate(); }, "p-rel":renderRelations, "p-co2":renderCo2, "p-cost":()=>{ renderCosts(); renderEvHome(); }, "p-tarif":renderTarif,
       "p-amort":()=>renderAmort(first), "p-dyn":renderDyn, "p-ausbau":renderAusbau, "p-car":()=>renderCar(first), "p-log":()=>{ renderLease(); renderEvCons(); renderLog(); }, "p-data":()=>{ renderData(); renderWxData(); renderHpImport(); renderDevImport(); renderClimImport(); } })[current]();
  }catch(err){ console.error(err); $("main").insertAdjacentHTML("afterbegin",flag("Fehler bei der Berechnung: "+esc(err.message))); }
  afterRender();
}
function route(){ const h=location.hash.slice(1)||"overview"; const id="p-"+h; show(PAGES.some(p=>p[0]===id)?id:"p-overview"); }

/* ---------- Daten-Seite: Ereignisse (v0.37: erfassen, ändern, löschen) ---------- */
const EV_GRP = [["wp","Wärmepumpe"],["as","Allgemeinstrom"],["pv","PV und Batterie"],["car","Auto"],["","ohne Bereich"]];
const EV_TYPE = [["einstellung","Einstellung geändert"],["geraet","Gerätetausch"],["zaehler","Zählertausch"],["daten","Datenbeginn"],["sonstig","Sonstiges"]];
// Diese Ereignisse steuern die Rechnung (Beginn Anker-Daten, Wechsel Wärmepumpe, Zählertausch)
const evCritical = e => (e.type==="daten"&&e.group==="pv")||(e.type==="geraet"&&e.group==="wp")||e.type==="zaehler";
const evOpts = (list,sel) => list.map(([v,l])=>`<option value="${v}"${v===(sel||"")?" selected":""}>${l}</option>`).join("")+(sel&&!list.some(x=>x[0]===sel)?`<option value="${esc(sel)}" selected>${esc(sel)}</option>`:"");
let evMsg="";
function renderData(){
  if(!$("ev-g").options.length){ $("ev-g").innerHTML=evOpts(EV_GRP,"wp"); $("ev-t").innerHTML=evOpts(EV_TYPE,"einstellung"); }
  if(!$("ev-d").value) $("ev-d").value=iso(new Date());
  $("ev-msg").innerHTML=evMsg;
  const list=[...S.events].sort((a,b)=>b.d.localeCompare(a.d));
  $("ev-tbl").innerHTML = list.length?`<thead><tr><th>Datum</th><th class="l">Bereich</th><th class="l">Art</th><th class="l">Ereignis</th><th></th></tr></thead><tbody>${
    list.map(e=>`<tr><td><input type="date" value="${e.d}" data-ev="${e.id}" data-k="d"></td><td class="l"><select data-ev="${e.id}" data-k="group">${evOpts(EV_GRP,e.group)}</select></td>
      <td class="l"><select data-ev="${e.id}" data-k="type">${evOpts(EV_TYPE,e.type)}</select>${evCritical(e)?` <span class="pill">steuert Rechnung</span>`:""}</td>
      <td class="l"><input type="text" value="${esc(e.text||"")}" data-ev="${e.id}" data-k="text" style="min-width:260px"></td>
      <td><button class="x" data-ev-del="${e.id}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`:"";
}
function wireTrend(){ /* v0.73: kein Zählpunkt-Wähler mehr */
  $("am-pay-order").addEventListener("change",ev=>{ S.ui.payOrder=ev.target.value; persist(); renderPayoff(); }); }
function wireEvents(){
  $("ev-add").addEventListener("click",()=>{
    const d=$("ev-d").value, text=$("ev-text").value.trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!text){ evMsg="Bitte Datum und Text angeben."; renderData(); return; }
    const e={d,group:$("ev-g").value||null,type:$("ev-t").value||null,text};
    if(evCritical(e)&&!confirm("Dieses Ereignis steuert die Berechnung (Beginn Anker-Daten, Wechsel Wärmepumpe oder Zählertausch). Trotzdem speichern?")) return;
    S.events.push(e); write("event",e); $("ev-text").value=""; evMsg=`Gespeichert: ${dde(d)} – ${esc(text)}`; rerender();
  });
  $("ev-tbl").addEventListener("change",e=>{
    const el=e.target, id=el.dataset.ev; if(!id) return; const ev=S.events.find(x=>x.id===id); if(!ev) return;
    const v=el.value.trim(), next={...ev,[el.dataset.k]:v||(el.dataset.k==="d"?ev.d:null)};
    if(el.dataset.k==="d"&&!/^\d{4}-\d{2}-\d{2}$/.test(v)){ renderData(); return; }
    if((evCritical(ev)||evCritical(next))&&!confirm("Dieses Ereignis steuert die Berechnung. Wirklich ändern?")){ renderData(); return; }
    Object.assign(ev,next); write("event",ev); evMsg=""; rerender();
  });
  $("ev-tbl").addEventListener("click",e=>{
    const id=e.target.dataset.evDel; if(!id) return; const i=S.events.findIndex(x=>x.id===id); if(i<0) return; const ev=S.events[i];
    if(!confirm(`Ereignis vom ${dde(ev.d)} „${ev.text||""}“ löschen?${evCritical(ev)?" Es steuert die Berechnung.":""}`)) return;
    S.events.splice(i,1); remove("event",ev); evMsg=""; rerender();
  });
}

/* ---------- Nach jedem Rendern ---------- */
// Nur lesen (body.ro, ab v0.14 Gastzugang): alle Eingaben in den Seiten sperren, außer Zeitraum und Anzeige-Auswahl
const GUEST_DENY = new Set(["hp-file","csv-file","seed-file","seed-replace","dv-file","rk-file"]);   // Importe sind Schreiben
const VIEW_INPUTS = new Set(["am-pay-order","tp-day","tp-avg","hpd-a","hpd-b","hp-file","dv-file","rk-file","rk-metric","rk-room","pb-mode","pb-key","pb-from","pb-to","pb-cmp","pb-cfrom","pb-cto","rd-filter","mt-yoy-g","lg-car","lg-gran","tr-g","pg-dev","pg-metric","csv-file","seed-file","seed-replace"]);
function afterRender(){
  document.querySelectorAll("[data-sm]").forEach(e=>e.textContent=dde(IMPORT_START()));
  document.querySelectorAll("details.more").forEach(updMore);
  if(!document.body.classList.contains("ro")) return;
  document.querySelectorAll("#main input, #main select, #main button").forEach(el=>{
    if(VIEW_INPUTS.has(el.id) && !GUEST_DENY.has(el.id)) return;
    el.disabled = true;
  });
  document.querySelectorAll("#main button.x").forEach(el=>el.hidden=true);
}

/* ---------- Ansicht: Zeitraum und Auswahl (je Gerät gespeichert) ---------- */
let wired = false;
export function startViews(){
  if(!wired){
    wired = true;
    buildNav();
    $("rd-filter").addEventListener("change",e=>{ S.ui.meterFilter=e.target.value; persist(); rerender(); });
    $("mt-yoy-g").addEventListener("change",e=>{ S.ui.yoyGroup=e.target.value; persist(); rerender(); });
    $("lg-car").addEventListener("change",e=>{ S.ui.logCar=e.target.value; persist(); rerender(); });
    $("lg-gran").addEventListener("change",e=>{ S.ui.logGran=e.target.value; persist(); rerender(); });
    const pbSet=(k,v)=>{ S.view[k]=v; persist(); rerender(); };
    $("pb-mode").addEventListener("change",e=>{ S.view.mode=e.target.value; S.view.key=""; if(e.target.value==="custom"&&!S.view.from){ const p=periodOf("r12"); S.view.from=p.from; S.view.to=p.to; } persist(); rerender(); });
    $("pb-key").addEventListener("change",e=>pbSet("key",e.target.value));
    $("pb-cmp").addEventListener("change",e=>{ S.view.cmp=e.target.value; if(e.target.value==="custom"&&!S.view.cfrom){ const {P}=currentPeriods(); S.view.cfrom=shiftYear(P.from); S.view.cto=shiftYear(P.to); } persist(); rerender(); });
    ["from","to","cfrom","cto"].forEach(k=>$("pb-"+k).addEventListener("change",e=>pbSet(k,e.target.value)));
    wireEditing();
    wireWeather();
    wireHpImport(); wireDevImport(); wireDevices(); wirePrograms(); wireClimate(); wireEvents(); wireTrend(); wireCo2();
    $("hpd-a").addEventListener("change",e=>{ hpdSel.a=e.target.value; renderHpDay(); });
    $("hpd-b").addEventListener("change",e=>{ hpdSel.b=e.target.value; renderHpDay(); });
    window.addEventListener("hashchange",route);
    if(window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change",()=>rerender());
  }
  Object.keys(rendered).forEach(k=>delete rendered[k]);
  route();
}
export { route, rerender };

/* ---------- v0.65: Einträge in Tank-, Lade- und Fahrzeugbuch bearbeiten (✎ je Zeile) ---------- */
let LE = { kind: null, i: -1 };
const LE_ARR = { fuel: () => S.fuel, charge: () => S.charges, carlog: () => S.carlog };
const isLE = (kind, i) => LE.kind === kind && LE.i === i;
const leBtn = (kind, i) => `<button class="x" data-ed-log="${kind}" data-i="${i}" aria-label="Bearbeiten" title="Bearbeiten">✎</button>`;
const leNum = v => (v == null || v === "" ? "" : String(v).replace(".", ","));
const leIn = (k, v, w = 80, type = "text") => `<input type="${type}" ${type === "text" ? 'inputmode="decimal" autocomplete="off"' : ""} data-le="${k}" value="${esc(type === "text" ? leNum(v) : (v ?? ""))}" style="width:${w}px">`;
const leSel = (k, opts, v) => `<select data-le="${k}" style="width:auto">${[...new Set([...(v != null && v !== "" && !opts.some(o => (Array.isArray(o) ? o[0] : o) === v) ? [v] : []), ...opts])].map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${val === v ? "selected" : ""}>${esc(lab)}</option>`; }).join("")}</select>`;
const leActs = `<button type="button" data-le-save>Speichern</button> <button type="button" class="ghost" data-le-cancel>Abbrechen</button>`;
function fuelEditRow(x) {
  return `<tr class="le-row"><td>${leIn("d", x.d, 140, "date")}</td><td>${leIn("km", x.km)}</td><td>${leIn("l", x.l, 70)}</td><td>${leIn("e", x.e)}</td><td></td>
    <td class="l">${leSel("s", ["Super E10", "Super E5", "Super Plus", "Diesel"], x.s)}</td><td><input type="checkbox" data-le="full" ${x.full ? "checked" : ""} aria-label="voll getankt"></td><td colspan="2" style="white-space:nowrap">${leActs}</td></tr>`;
}
function chargeEditRow(x) {
  return `<tr class="le-row"><td>${leIn("d", x.d, 140, "date")}</td><td>${leIn("km", x.km)}</td><td>${leIn("k", x.k, 70)}</td><td>${leIn("e", x.e)}</td><td></td><td style="white-space:nowrap">${leIn("sf", x.sf ?? "", 50)} → ${leIn("st", x.st ?? "", 50)}<br><span class="note">Dauer</span> <input type="text" inputmode="numeric" data-le="du" value="${x.du != null ? durTxt(x.du).replace(" h", "") : ""}" placeholder="h:mm" style="width:60px"><br><span class="note">Solar kWh</span> ${leIn("sol", x.sol ?? "", 60)}</td>
    <td class="l">${leSel("o", ["zu Hause", "öffentlich AC", "öffentlich DC", "Arbeitgeber", "Sonstiges"], x.o)}<br><input type="text" data-le="n" maxlength="500" value="${esc(x.n || "")}" placeholder="Kommentar" style="width:180px;margin-top:4px">
    <br><label class="check" style="margin-top:4px"><input type="checkbox" data-le="g" ${x.g ? "checked" : ""}> Fremdladung</label></td><td style="white-space:nowrap">${leActs}</td></tr>`;
}
function carlogEditRow(x) {
  return `<tr class="le-row"><td>${leIn("d", x.d, 140, "date")}</td><td class="l">${leSel("car", Object.entries(CARS), x.car)}</td><td class="l">${leSel("cat", CAR_CATS, x.cat)}</td>
    <td>${leIn("km", x.km)}<br><span class="note">Akku %</span> ${leIn("soc", x.soc ?? "", 50)}</td><td>${leIn("e", x.e)}</td><td class="l"><input type="text" data-le="note" value="${esc(x.note || "")}" style="min-width:160px"></td><td style="white-space:nowrap">${leActs}</td></tr>`;
}
// Werte prüfen, Kilometerstand gegen die übrigen Stände des Fahrzeugs abgleichen, speichern
function saveLogEdit() {
  const kind = LE.kind, arr = LE_ARR[kind] && LE_ARR[kind](), x = arr && arr[LE.i], row = document.querySelector("tr.le-row");
  if (!x || !row) { LE = { kind: null, i: -1 }; rerender(); return; }
  const el = k => row.querySelector(`[data-le="${k}"]`), v = k => (el(k) ? (el(k).type === "checkbox" ? el(k).checked : el(k).value) : "");
  const n = k => { const t = String(v(k)).trim(); return t === "" ? null : parseNum(t); };
  const d = v("d"); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { alert("Bitte ein Datum angeben."); return; }
  const y = { d };
  if (kind === "fuel") { const km = n("km"), l = n("l"), e = n("e");
    if (!(km > 0 && l > 0 && e > 0)) { alert("Kilometerstand, Liter und Betrag angeben."); return; }
    Object.assign(y, { km, l, e, s: v("s"), full: !!v("full") }); }
  else if (kind === "charge") { const k = n("k"), e = n("e"), km = n("km"), o = v("o"), note = String(v("n")).trim();
    if (!(k > 0)) { alert("kWh angeben."); return; }
    if (e != null && !(e >= 0)) { alert("Betrag prüfen."); return; }
    if (o === "Sonstiges" && !note) { alert("Bei „Sonstiges“ bitte einen Kommentar angeben."); return; }
    const sc = socIn(v("sf"), v("st")); if (sc.err) { alert(sc.err); return; }
    const dd = durIn(v("du")); if (dd.err) { alert(dd.err); return; }
    const so = solIn(v("sol"), k); if (so.err) { alert(so.err); return; }
    Object.assign(y, { k, e: e ?? 0, km: km > 0 ? km : null, o, n: note, nClr: true, g: !!v("g"), gk: true, sf: sc.v.sf ?? null, st: sc.v.st ?? null, du: dd.v, sol: so.v }); }
  else { const km = n("km"), e = n("e");
    if (e != null && !isFinite(e)) { alert("Betrag prüfen."); return; }
    Object.assign(y, { car: v("car"), cat: v("cat"), km: km > 0 ? km : null, e: e ?? 0, note: String(v("note")).trim() });
    const sc = odoSocIn(v("soc"), y); if (sc.err) { alert(sc.err); return; } y.soc = sc.v; }
  const car = kind === "fuel" ? "leon" : kind === "charge" ? (y.g ? null : "tavascan") : y.car;
  if (car && y.km) {
    const pts = odoPoints(car).filter(p => !(p.d === x.d && p.km === +x.km));
    const bad = pts.find(p => (p.d < y.d && p.km > y.km) || (p.d > y.d && p.km < y.km));
    if (bad && !confirm(`Der Kilometerstand ${nf(y.km)} km passt nicht zu ${nf(bad.km)} km am ${dde(bad.d)}. Trotzdem speichern?`)) return;
  }
  Object.assign(x, y); LE = { kind: null, i: -1 }; write(kind, x); rerender();
}

/* ---------- Bearbeiten (Referenz: Ereignisse-Block), Schreiben nach Supabase ---------- */
function wireEditing(){
  const today=iso(new Date()); ["rd-d","fu-d","ch-d","cl-d"].forEach(i=>$(i).value=today); $("rd-t").value=nowHM(); if(!S.readAtOk) $("rd-t").closest("label").hidden=true;
  document.addEventListener("click",e=>{
    const t=e.target.closest("#main button"); if(!t) return;
    const del=(key,kind,arr)=>{ const i=+t.dataset[key]; if(confirm("Eintrag löschen?")){ const [x]=arr.splice(i,1); LE={kind:null,i:-1}; remove(kind,x); rerender(); } };
    if(t.dataset.edLog!==undefined){ LE={kind:t.dataset.edLog,i:+t.dataset.i}; rerender(); requestAnimationFrame(()=>document.querySelector("tr.le-row input")?.focus()); }
    else if(t.dataset.leSave!==undefined) saveLogEdit();
    else if(t.dataset.leCancel!==undefined){ LE={kind:null,i:-1}; rerender(); }
    else if(t.dataset.delRd!==undefined) del("delRd","reading",S.readings);
    else if(t.dataset.delFu!==undefined) del("delFu","fuel",S.fuel);
    else if(t.dataset.delCh!==undefined) del("delCh","charge",S.charges);
    else if(t.dataset.delInv!==undefined) del("delInv","investment",S.invest);
    else if(t.dataset.delCl!==undefined) del("delCl","carlog",S.carlog);
    else if(t.dataset.delPay!==undefined){ if(confirm("Zahlung löschen?")){ const x=S.payments.find(p=>p.id===t.dataset.delPay); S.payments=S.payments.filter(p=>p!==x); remove("payment",x); rerender(); } }
    else if(t.dataset.boniParse!==undefined){ const tf=S.tariffs.find(x=>x.id===t.dataset.boniParse); const its=parseBoniNote(tf.boniNote);
      if(!its.length){ tf.boniItems=[{name:"Bonus",amount:+tf.boni||0}]; } else tf.boniItems=its;
      tf.boni=tf.boniItems.reduce((a,i)=>a+(+i.amount||0),0); write("tariff",tf); rerender(); }
    else if(t.dataset.biAdd!==undefined){ const tf=S.tariffs.find(x=>x.id===t.dataset.biAdd); tf.boniItems=[...(tf.boniItems||[]),{name:"Bonus",amount:0}]; write("tariff",tf); rerender(); }
    else if(t.dataset.biDel!==undefined){ const tf=S.tariffs.find(x=>x.id===t.dataset.biDel); tf.boniItems=tf.boniItems.filter((_,i)=>i!==+t.dataset.i); tf.boni=tf.boniItems.reduce((a,i)=>a+(+i.amount||0),0); write("tariff",tf); rerender(); }
    else if(t.dataset.stLive!==undefined){ const x=S.stages[+t.dataset.stLive]; x.status="live"; x.from=iso(new Date()); persist(); rerender(); }
    else if(t.dataset.stDel!==undefined){ const i=+t.dataset.stDel; if(confirm(`Stufe „${S.stages[i].name||""}“ löschen?`)){ S.stages.splice(i,1); persist(); rerender(); } }
    else if(t.dataset.ofAddItem!==undefined){ const o=S.offers[+t.dataset.ofAddItem]; (o.items=o.items||[]).push({qty:1,name:"",price:0,alloc:"shared",due:"montage"}); persist(); rerender(); }
    else if(t.dataset.ofDelItem!==undefined){ S.offers[+t.dataset.ofDelItem].items.splice(+t.dataset.i,1); persist(); rerender(); }
    else if(t.dataset.ofDel!==undefined){ const o=S.offers[+t.dataset.ofDel];
      if(Object.values(o.paid||{}).some(Boolean)){ alert("Erst die Buchungen zurücknehmen."); return; }
      if(confirm("Angebot löschen?")){ S.offers.splice(+t.dataset.ofDel,1); persist(); rerender(); } }
    else if(t.dataset.ofBook!==undefined){ const i=+t.dataset.ofBook, o=S.offers[i], due=t.dataset.due, date=$(`of-bd-${i}-${due}`).value;
      if(!date){ alert("Zahlungsdatum angeben."); return; }
      const rows=offerBookingRows(o,due,date); rows.forEach(x=>{ x.id=crypto.randomUUID(); S.invest.push(x); write("investment",x); });
      o.paid={...(o.paid||{}),[due]:{date,ids:rows.map(x=>x.id)}}; persist(); rerender(); }
    else if(t.dataset.ofUnbook!==undefined){ const o=S.offers[+t.dataset.ofUnbook], due=t.dataset.due, P=(o.paid||{})[due];
      if(!P||!confirm("Buchung zurücknehmen? Die dabei angelegten Investitionen werden gelöscht.")) return;
      const ids=new Set(P.ids||[]), del=S.invest.filter(x=>ids.has(x.id)); S.invest=S.invest.filter(x=>!ids.has(x.id)); del.forEach(x=>remove("investment",x));
      delete o.paid[due]; persist(); rerender(); }
    else if(t.dataset.troDel!==undefined){ S.tarif.offers.splice(+t.dataset.troDel,1); persist(); rerender(); }
    else if(t.dataset.delAb!==undefined){ if(confirm("Abschlag löschen?")){ const x=S.abschlaege.find(x=>x.id===t.dataset.delAb); S.abschlaege=S.abschlaege.filter(y=>y!==x); remove("installment",x); rerender(); } }
    else if(t.dataset.delTf!==undefined){ if(confirm("Tarif löschen?")){ const x=S.tariffs.find(x=>x.id===t.dataset.delTf); S.tariffs=S.tariffs.filter(y=>y!==x); remove("tariff",x); rerender(); } }
  });
  document.addEventListener("change",e=>{
    const el=e.target, d=el.dataset;
    if(!el.closest("#main")) return;
    if(d.tf){ const t=S.tariffs.find(x=>x.id===d.tf); t[d.k]=el.type==="number"?+el.value:el.value; write("tariff",t); rerender(); }
    else if(d.inv!==undefined){ const x=S.invest[+d.inv]; x[d.k]=d.k==="cost"?+el.value:el.value; write("investment",x); rerender(); }
    else if(d.ab){ const a=S.abschlaege.find(x=>x.id===d.ab); a[d.k]=d.k==="amount"?+el.value:el.value; write("installment",a); rerender(); }
    else if(d.ev!==undefined){ const x=S.events[+d.ev]; x[d.k]=el.value; write("event",x); }
    else if(d.bi){ const tf=S.tariffs.find(x=>x.id===d.bi), it=tf.boniItems[+d.i];
      if(d.k==="name") it.name=el.value; else { const v=parseNum(el.value); if(isFinite(v)) it[d.k]=v; else delete it[d.k]; }
      tf.boni=tf.boniItems.reduce((a,i)=>a+(+i.amount||0),0); write("tariff",tf); rerender(); }
    else if(d.tr){ S.tarif=S.tarif||{}; const v=parseNum(el.value); if(isFinite(v)) S.tarif[d.tr]=v; else delete S.tarif[d.tr]; persist(); rerender(); }
    else if(d.wb){ S.ausbau=S.ausbau||{}; const k=d.wb;
      if(el.type==="checkbox") S.ausbau[k]=el.checked; else if(el.tagName==="SELECT"||el.type==="date") S.ausbau[k]=el.value;
      else { const v=parseNum(el.value); if(el.value.trim()==="") delete S.ausbau[k]; else if(isFinite(v)) S.ausbau[k]=v; }
      persist(); rerender(); }
    else if(d.st!==undefined){ const x=S.stages[+d.st]; if(["kwp","capGross","maxW"].includes(d.k)){ const v=parseNum(el.value); if(el.value.trim()==="") delete x[d.k]; else if(isFinite(v)&&v>=0) x[d.k]=v; } else x[d.k]=el.value; persist(); rerender(); }
    else if(d.wt){ S.water=S.water||{}; const v=parseNum(el.value); if(el.value.trim()==="") delete S.water[d.wt]; else if(isFinite(v)&&v>=0) S.water[d.wt]=v; persist(); rerender(); }
    else if(d.of!==undefined){ const o=S.offers[+d.of];
      if(d.ofi!==undefined){ const it=o.items[+d.ofi]; if(d.k==="qty"||d.k==="price"){ const v=parseNum(el.value); it[d.k]=isFinite(v)?v:0; } else it[d.k]=el.value; }
      else if(d.k==="ausbau") o.ausbau=el.checked;
      else if(d.k==="sharePv"){ const v=parseNum(el.value); if(el.value.trim()==="") delete o.sharePv; else if(isFinite(v)) o.sharePv=Math.min(100,Math.max(0,v)); }
      else o[d.k]=el.value;
      persist(); rerender(); }
    else if(d.tro!==undefined){ const o=S.tarif.offers[+d.tro]; o[d.k]=["name","grp"].includes(d.k)?el.value:parseNum(el.value); persist(); rerender(); }
  });
  $("rd-add").addEventListener("click",()=>{ const m=$("rd-m").value, d=$("rd-d").value, v=parseFloat($("rd-v").value);
    if(!d||!isFinite(v)){ alert("Datum und Stand angeben."); return; }
    const t=readAtIso(d,$("rd-t").value);
    let r=S.readings.find(r=>r.m===m&&r.d===d); if(r){ r.v=v; if(t) r.t=t; } else { r={m,d,v,src:"Eingabe",...(t?{t}:{})}; S.readings.push(r); }
    $("rd-v").value=""; $("rd-t").value=nowHM(); write("reading",r); refreshCalc(); rerender(); });
  $("fu-add").addEventListener("click",()=>{ const x={d:$("fu-d").value,km:+$("fu-km").value,l:+$("fu-l").value,e:+$("fu-e").value,s:$("fu-s").value,full:$("fu-full").checked};
    if(!x.d||!x.km||!x.l||!x.e){ alert("Datum, Kilometerstand, Liter und Betrag angeben."); return; }
    S.fuel.push(x); ["fu-km","fu-l","fu-e"].forEach(i=>$(i).value=""); write("fuel",x); rerender(); });
  $("ch-add").addEventListener("click",()=>{ const x={d:$("ch-d").value,km:+$("ch-km").value||null,k:+$("ch-k").value,e:+$("ch-e").value,o:$("ch-o").value,n:$("ch-n").value.trim()};
    if(!x.d||!x.k){ alert("Datum und kWh angeben."); return; }
    { const sc=socIn($("ch-sf").value,$("ch-st").value); if(sc.err){ alert(sc.err); return; } Object.assign(x,sc.v); }   // v0.68
    { const dd=durIn($("ch-du").value); if(dd.err){ alert(dd.err); return; } if(dd.v!=null) x.du=dd.v; }   // v0.71
    { const so=solIn($("ch-sol").value,x.k); if(so.err){ alert(so.err); return; } if(so.v!=null) x.sol=so.v; }   // v0.73
    if($("ch-g").checked){ if(x.o!=="zu Hause"){ alert("Fremdladung gibt es nur an der Wallbox („zu Hause“)."); return; } x.g=true; x.km=null; }   // v0.58
    if(x.o==="Sonstiges"&&!x.n){ alert("Bei „Sonstiges“ bitte im Kommentar angeben, wo geladen wurde."); return; }
    S.charges.push(x); ["ch-km","ch-k","ch-e","ch-n","ch-sf","ch-st","ch-du","ch-sol"].forEach(i=>$(i).value=""); $("ch-g").checked=false; write("charge",x); rerender(); });
  $("st-init").addEventListener("click",()=>{ if((S.stages||[]).length) return; S.stages=[{id:crypto.randomUUID(),name:"Bestand",from:A.dates[0],status:"live",kwp:+S.pv.kwp||null,capGross:+S.battery.capGross||null,maxW:800,note:""}]; persist(); rerender(); });
  $("st-add").addEventListener("click",()=>{ const l=(S.stages||[]).slice(-1)[0]||{}; (S.stages=S.stages||[]).push({id:crypto.randomUUID(),name:"Neue Stufe",from:"",status:"planned",kwp:l.kwp??null,capGross:l.capGross??null,maxW:l.maxW??null,note:""}); persist(); rerender(); });
  $("wt-create").addEventListener("click",()=>{ if(S.meters.some(m=>m.group==="water")) return;
    const m={id:"water",name:"Wasser",group:"water",order:0}; S.meters.push(m); refreshCalc(); track(store.saveRow("meter",toDb.meter(m))); rerender(); });
  $("of-add").addEventListener("click",()=>{ (S.offers=S.offers||[]).push({id:crypto.randomUUID(),no:"",date:iso(new Date()),vendor:"",ausbau:false,items:[{qty:1,name:"",price:0,alloc:"shared",due:"montage"}],paid:{}}); persist(); rerender(); });
  $("am-add").addEventListener("click",()=>{ const x={name:"Neue Position",date:"",cost:0}; S.invest.push(x); write("investment",x); rerender(); });
  $("cl-add").addEventListener("click",()=>{ const x={d:$("cl-d").value, car:$("cl-car").value, cat:$("cl-cat").value, km:+$("cl-km").value||null, e:+$("cl-e").value||0, note:$("cl-n").value};
    if(!x.d || (!x.km && !x.e)){ alert("Datum und Kilometerstand oder Betrag angeben."); return; }
    { const sc=odoSocIn($("cl-soc").value,x); if(sc.err){ alert(sc.err); return; } if(sc.v!=null) x.soc=sc.v; }   // v0.70
    S.carlog.push(x); ["cl-km","cl-e","cl-n","cl-soc"].forEach(i=>$(i).value=""); write("carlog",x); rerender(); });
  $("ab-add").addEventListener("click",()=>{ const x={group:"as",from:iso(new Date()),amount:0,note:""}; S.abschlaege.push(x); write("installment",x); rerender(); });
  $("pay-g").addEventListener("change",renderPayments); $("pay-k").addEventListener("change",renderPayments);
  $("pay-d").value=today;
  $("pay-add").addEventListener("click",()=>{ const k=$("pay-k").value; let a=parseNum($("pay-a").value); if(!isFinite(a)&&k==="abschlag") a=parseNum($("pay-a").placeholder);
    const d=$("pay-d").value; if(!d||!(a>0)){ alert("Datum und Betrag angeben."); return; }
    const note=k==="bonus"?[$("pay-bonus").value,$("pay-n").value].filter(Boolean).join(" – "):$("pay-n").value;
    const x={group:$("pay-g").value,d,amount:a,kind:k,note}; (S.payments=S.payments||[]).push(x); ["pay-a","pay-n"].forEach(i=>$(i).value=""); write("payment",x); rerender(); });
  $("pay-suggest").addEventListener("click",()=>{ const sug=C.paymentSuggestions(iso(new Date())); if(!sug.length) return;
    if(!confirm(`${sug.length} Abschläge laut Abschlagsplan anlegen (${sug.map(x=>dde(x.d)).slice(0,3).join(", ")}${sug.length>3?" …":""})? Abweichungen danach einzeln korrigieren.`)) return;
    for(const x of sug){ (S.payments=S.payments||[]).push(x); write("payment",x); } rerender(); });
  $("tr-withev").addEventListener("change",e=>{ S.tarif=S.tarif||{}; S.tarif.withEv=e.target.checked; persist(); rerender(); });
  $("tr-add").addEventListener("click",()=>{ S.tarif=S.tarif||{}; (S.tarif.offers=S.tarif.offers||[]).push({name:"Neues Angebot",grp:"as",ap:30,gp:150,boni:0}); persist(); rerender(); });
  $("tf-add").addEventListener("click",()=>{ const x={group:"as",name:"Neuer Tarif",from:iso(new Date()),to:"",ap:0,gp:0,boni:0,boniNote:"",est:""};   /* v0.29: leer statt Platzhalterpreise */ S.tariffs.push(x); write("tariff",x); rerender(); });
}

// Für den Seitenvergleich im Test (tests/…/compare): Diagrammdaten lesbar machen
window.__ebCharts = charts;

/* ---------- Schnell erfassen (Handy): Zählerstand, Tanken, Laden, Fahrzeugbuch ---------- */
const Q_KINDS = {
  reading: { title: "Zählerstand", btn: "Zählerstand" },
  fuel: { title: "Tankvorgang", btn: "Tanken" },
  charge: { title: "Ladevorgang", btn: "Laden" },
  odo: { title: "Kilometerstand", btn: "Kilometerstand" },
  carlog: { title: "Fahrzeugbuch", btn: "Fahrzeugbuch" },
  payment: { title: "Zahlung", btn: "Zahlung" },
};
const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* egal */ } };
function lastReading(m, before) {
  return S.readings.filter(r => r.m === m && (!before || r.d < before)).sort((a, b) => b.d.localeCompare(a.d))[0] || null;
}
function lastOdo(car, before) { const o = odoPoints(car).filter(x => !before || x.d <= before); return o.length ? o[o.length - 1] : null; }
function quickSub(kind) {
  if (kind === "reading") { const am = C.activeMeters(), m0 = lsGet("eb_q_meter", "wp"), m = am.some(x => x.id === m0) ? m0 : (am[0] || {}).id, r = lastReading(m); const mm = S.meters.find(x => x.id === m);
    return r ? `${esc(mm?.name || m)}: ${nf(r.v)} kWh am ${dde(r.d)}` : "Noch kein Stand"; }
  if (kind === "fuel") { const f = [...S.fuel].sort((a, b) => b.d.localeCompare(a.d))[0]; return f ? `Zuletzt ${dde(f.d)} · ${nf(f.km)} km` : "Noch kein Tankvorgang"; }
  if (kind === "charge") { const c = [...S.charges].sort((a, b) => b.d.localeCompare(a.d))[0]; return c ? `Zuletzt ${dde(c.d)} · ${nf(c.k, 1)} kWh` : "Noch kein Ladevorgang"; }
  if (kind === "odo") { const o = lastOdo("tavascan"), L = C.leaseKm(iso(new Date()));
    if (!o) return "Tavascan: noch kein Stand";
    return `Tavascan ${nf(o.km)} km am ${dde(o.d)}` + (L && L.last && L.reliable ? ` · ${L.diff >= 0 ? "+" : "−"}${nf(Math.abs(Math.round(L.diff)))} km zum Budget` : ""); }
  if (kind === "payment") { const q = [...(S.payments || [])].sort((a, b) => b.d.localeCompare(a.d))[0]; return q ? `Zuletzt ${dde(q.d)} · ${KIND_LABEL[q.kind]} ${eur(q.amount, 2)}` : "Abschlag, Erstattung, Bonus"; }
  const l = [...S.carlog].sort((a, b) => b.d.localeCompare(a.d))[0]; return l ? `Zuletzt ${dde(l.d)} · ${esc(l.cat)}` : "Noch kein Eintrag";
}
// v0.46: Ablesezeit – „HH:MM“ jetzt, ISO-Zeitpunkt aus Datum + Uhrzeit (Ortszeit), Anzeige HH:MM
const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const readAtIso = (d, hm) => (S.readAtOk && d && /^\d{2}:\d{2}$/.test(hm || "")) ? new Date(`${d}T${hm}:00`).toISOString() : null;
const readHM = r => { if (!r.t) return ""; const x = new Date(r.t); return iso(new Date(x.getTime() - x.getTimezoneOffset() * 6e4)) === r.d ? `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}` : ""; };
function renderQuick() {
  // v0.65: Tanken nur, solange der Leon aktiv ist; Kacheln neu aufbauen, wenn sich die Auswahl ändert
  const kinds = Object.entries(Q_KINDS).filter(([k]) => k !== "fuel" || C.activeCars(iso(new Date())).includes("leon")), sig = kinds.map(([k]) => k).join();
  if ($("q-grid").dataset.sig !== sig) {
    $("q-grid").dataset.sig = sig;
    $("q-grid").innerHTML = kinds.map(([k, q]) => `<button type="button" class="qbtn" data-q="${k}"><span class="qt">${q.btn}</span><span class="qs" data-qs="${k}"></span></button>`).join("");
    if (!$("q-grid").dataset.wired) { $("q-grid").dataset.wired = "1"; $("q-grid").addEventListener("click", e => { const b = e.target.closest("[data-q]"); if (b) openQuick(b.dataset.q); }); }
  }
  Object.keys(Q_KINDS).forEach(k => { const el = document.querySelector(`[data-qs="${k}"]`); if (el) el.innerHTML = quickSub(k); });
}
const fld = (label, html, cls = "") => `<label class="f ${cls}">${label}${html}</label>`;
const num = (id, ph = "", mode = "decimal") => `<input type="text" inputmode="${mode}" autocomplete="off" id="${id}" placeholder="${ph}">`;
function openQuick(kind) {
  const f = $("q-form"), today = iso(new Date());
  $("q-msg").innerHTML = "";
  let body = "";
  if (kind === "reading") {
    const am = C.activeMeters(), m0 = lsGet("eb_q_meter", "wp"), m = am.some(x => x.id === m0) ? m0 : (am[0] || {}).id;
    body = fld("Zähler", `<select id="q-m">${am.map(x => `<option value="${x.id}" ${x.id === m ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>`, "wide")
      + fld("Datum", `<input type="date" id="q-d" value="${today}">`) + (S.readAtOk ? fld("Uhrzeit", `<input type="time" id="q-t" value="${nowHM()}">`) : "") + fld(`Stand in <span id="q-unit">${meterUnit(m)}</span>`, num("q-v", meterUnit(m) === "m³" ? "z. B. 123,456" : "z. B. 12530", "decimal"));
  } else if (kind === "fuel") {
    const lastS = ([...S.fuel].sort((a, b) => b.d.localeCompare(a.d))[0] || {}).s || "Super E10";
    body = fld("Datum", `<input type="date" id="q-d" value="${today}">`) + fld("Kilometerstand", num("q-km", "", "numeric"))
      + fld("Liter", num("q-l", "z. B. 38,5")) + fld("Betrag in €", num("q-e", "z. B. 68,40"))
      + fld("Sorte", `<select id="q-s">${["Super E10", "Super E5", "Super Plus", "Diesel"].map(x => `<option ${x === lastS ? "selected" : ""}>${x}</option>`).join("")}</select>`)
      + `<label class="f check-row"><span><input type="checkbox" id="q-full" checked> voll getankt</span></label>`;
  } else if (kind === "charge") {
    const lastO = ([...S.charges].sort((a, b) => b.d.localeCompare(a.d))[0] || {}).o || "zu Hause";
    body = fld("Datum", `<input type="date" id="q-d" value="${today}">`) + fld("kWh", num("q-k", "z. B. 42,5"))
      + fld("Betrag in € (optional)", num("q-e")) + fld("Kilometerstand (optional)", num("q-km", "", "numeric"))
      + fld("Akku vorher % (optional)", num("q-sf", "z. B. 35", "numeric")) + fld("Akku nachher % (optional)", num("q-st", "z. B. 80", "numeric"))
      + fld("Ladedauer (optional, h:mm)", `<input type="text" inputmode="numeric" id="q-du" placeholder="z. B. 3:16">`)
      + fld("davon Solar kWh (optional)", num("q-sol", "Anker: Erneuerbare Energie"))
      + fld("Ort", `<select id="q-o">${["zu Hause", "öffentlich AC", "öffentlich DC", "Arbeitgeber", "Sonstiges"].map(x => `<option ${x === lastO ? "selected" : ""}>${x}</option>`).join("")}</select>`)
      + fld("Kommentar (bei „Sonstiges“ Pflicht)", `<input type="text" id="q-n" maxlength="500" placeholder="z. B. Hotel, Freunde">`, "wide")
      + `<label class="f check-row"><span><input type="checkbox" id="q-g"> Fremdladung (Gast an der Wallbox, Betrag = erhalten)</span></label>`;
  } else if (kind === "odo") {
    body = fld("Datum", `<input type="date" id="q-d" value="${today}">`)
      + fld("Fahrzeug", `<select id="q-car">${C.activeCars(today).map(k => `<option value="${k}" ${k === "tavascan" ? "selected" : ""}>${CARS[k]}</option>`).join("")}</select>`)
      + fld("Kilometerstand", num("q-km", "z. B. 1250", "numeric")) + fld("Akku % (optional, Tavascan)", num("q-soc", "z. B. 64", "numeric"));
  } else if (kind === "payment") {
    body = quickPaymentFields(today);
  } else {
    body = fld("Datum", `<input type="date" id="q-d" value="${today}">`)
      + fld("Fahrzeug", `<select id="q-car">${C.activeCars(today).map(k => `<option value="${k}" ${k === S.ui.logCar ? "selected" : ""}>${CARS[k]}</option>`).join("")}</select>`)
      + fld("Kategorie", `<select id="q-cat">${CAR_CATS.map(c => `<option>${c}</option>`).join("")}</select>`)
      + fld("Kilometerstand", num("q-km", "", "numeric")) + fld("Betrag in €", num("q-e")) + fld("Notiz", `<input type="text" id="q-n">`, "wide");
  }
  f.innerHTML = `<h2>${Q_KINDS[kind].title}</h2><div class="q-fields">${body}</div><p class="note" id="q-hint"></p><p class="error" id="q-err" hidden></p>
    <div class="q-actions"><button type="button" id="q-save">Speichern</button><button type="button" class="ghost" id="q-cancel">Abbrechen</button></div>`;
  f.hidden = false; f.dataset.kind = kind;
  const hint = () => { $("q-hint").innerHTML = quickHint(kind); };
  f.querySelectorAll("input,select").forEach(el => el.addEventListener("input", hint));
  f.querySelectorAll("select,input[type=date]").forEach(el => el.addEventListener("change", hint));
  hint();
  $("q-cancel").onclick = () => { f.hidden = true; };
  $("q-save").onclick = () => saveQuick(kind);
  f.scrollIntoView({ behavior: "smooth", block: "start" });
  const first = f.querySelector('input[inputmode]'); if (first) first.focus({ preventScroll: true });
}
function quickHint(kind) {
  const d = $("q-d")?.value;
  if (kind === "reading") { const r = lastReading($("q-m").value, d), v = parseNum($("q-v").value);
    if (!r) return "Erster Stand für diesen Zähler.";
    const u = meterUnit($("q-m").value); if ($("q-unit")) $("q-unit").textContent = u;
    if (u === "m³") { let s = `Vorheriger Stand: ${nf(r.v, 3)} m³ am ${dde(r.d)}.`;
      if (isFinite(v) && d > r.d) s += ` Verbrauch seitdem ${nf((v - r.v) * 1000)} l (${nf((v - r.v) * 1000 / diffDays(r.d, d))} l/Tag).`; return s; }
    let s = `Vorheriger Stand: ${nf(r.v)} kWh am ${dde(r.d)}.`;
    if (isFinite(v) && d > r.d) s += ` Verbrauch seitdem ${nf(v - r.v)} kWh (${nf((v - r.v) / diffDays(r.d, d), 1)} kWh/Tag).`;
    return s; }
  if (kind === "odo") { const car = $("q-car").value, o = lastOdo(car, d), km = parseNum($("q-km").value);
    let t = o ? `Letzter Stand: ${nf(o.km)} km am ${dde(o.d)}${isFinite(km) && km > o.km ? ` (+${nf(km - o.km)} km, ${nf((km - o.km) / Math.max(1, diffDays(o.d, d)), 1)} km/Tag)` : ""}.` : "Erster Stand für dieses Fahrzeug.";
    const L = car === "tavascan" ? C.leaseKm(d) : null;
    if (L && d >= L.start && isFinite(km)) { const used = diffDays(L.start, d), drv = km - L.kmStart, bud = L.total * used / L.termDays;
      t += ` Leasing: ${nf(Math.round(drv))} km gefahren, Budget bis heute ${nf(Math.round(bud))} km (${drv >= bud ? "+" : "−"}${nf(Math.abs(Math.round(drv - bud)))} km).`; }
    return t; }
  if (kind === "fuel") { const o = lastOdo("leon", d), l = parseNum($("q-l").value), e = parseNum($("q-e").value), km = parseNum($("q-km").value);
    const parts = []; if (o) parts.push(`Letzter Kilometerstand: ${nf(o.km)} km am ${dde(o.d)}${isFinite(km) && km > o.km ? ` (+${nf(km - o.km)} km)` : ""}.`);
    if (isFinite(l) && isFinite(e) && l > 0) parts.push(`${nf(e / l, 3)} €/l.`); return parts.join(" "); }
  if (kind === "charge") { const k = parseNum($("q-k").value), e = parseNum($("q-e").value), o = lastOdo("tavascan", d);
    const parts = []; if (o) parts.push(`Letzter Kilometerstand: ${nf(o.km)} km am ${dde(o.d)}.`);
    if (isFinite(k) && isFinite(e) && k > 0) parts.push(`${nf(e / k, 3)} €/kWh.`); return parts.join(" "); }
  if (kind === "payment") { const g = $("q-pg").value, a = C.abschlagAt(g, d || today()); if ($("q-pk").value === "abschlag" && !$("q-pa").value) $("q-pa").placeholder = String(a || ""); return $("q-pk").value === "abschlag" ? `Laut Abschlagsplan: ${eur(a, 2)} pro Monat.` : ""; }
  const o = lastOdo($("q-car").value, d); return o ? `Letzter Kilometerstand: ${nf(o.km)} km am ${dde(o.d)}.` : "";
}
async function saveQuick(kind) {
  const err = t => { $("q-err").textContent = t; $("q-err").hidden = false; };
  $("q-err").hidden = true;
  const d = $("q-d").value; if (!d) return err("Datum angeben.");
  let obj, label;
  if (kind === "reading") {
    const m = $("q-m").value, v = parseNum($("q-v").value);
    if (!isFinite(v) || v < 0) return err("Stand als Zahl angeben.");
    const r = lastReading(m, d);
    if (r && v < r.v && !confirm(`Der Stand ist kleiner als der vorherige (${nf(r.v)} ${meterUnit(m)} am ${dde(r.d)}). Zählertausch oder Tippfehler? Trotzdem speichern?`)) return;
    lsSet("eb_q_meter", m);
    const t = readAtIso(d, $("q-t")?.value);
    obj = S.readings.find(x => x.m === m && x.d === d);
    if (obj) { obj.v = v; if (t) obj.t = t; } else { obj = { m, d, v, src: "Eingabe", ...(t ? { t } : {}) }; S.readings.push(obj); }
    label = `${esc(S.meters.find(x => x.id === m)?.name || m)}: ${nf(v, meterUnit(m) === "m³" ? 3 : 0)} ${meterUnit(m)}`;
  } else if (kind === "fuel") {
    const km = parseNum($("q-km").value), l = parseNum($("q-l").value), e = parseNum($("q-e").value);
    if (!(km > 0) || !(l > 0) || !(e > 0)) return err("Kilometerstand, Liter und Betrag angeben.");
    const o = lastOdo("leon", d); if (o && km <= o.km && !confirm(`Kilometerstand ist nicht höher als der letzte (${nf(o.km)} km am ${dde(o.d)}). Trotzdem speichern?`)) return;
    obj = { d, km, l, e, s: $("q-s").value, full: $("q-full").checked }; S.fuel.push(obj);
    label = `Tankvorgang ${nf(l, 2)} l · ${nf(e, 2)} €`;
  } else if (kind === "charge") {
    const k = parseNum($("q-k").value), e = parseNum($("q-e").value), km = parseNum($("q-km").value);
    if (!(k > 0)) return err("kWh angeben.");
    const o = $("q-o").value, n = ($("q-n")?.value || "").trim();
    if (o === "Sonstiges" && !n) return err("Bei „Sonstiges“ bitte im Kommentar angeben, wo geladen wurde.");
    const g = !!$("q-g")?.checked; if (g && o !== "zu Hause") return err("Fremdladung gibt es nur an der Wallbox („zu Hause“).");
    const sc = g ? { v: {} } : socIn($("q-sf")?.value, $("q-st")?.value); if (sc.err) return err(sc.err);
    const dd = durIn($("q-du")?.value); if (dd.err) return err(dd.err);
    const so = solIn($("q-sol")?.value, k); if (so.err) return err(so.err);
    obj = { d, km: km > 0 && !g ? km : null, k, e: isFinite(e) ? e : 0, o, n, ...(g ? { g: true } : {}), ...sc.v, ...(dd.v != null ? { du: dd.v } : {}), ...(so.v != null ? { sol: so.v } : {}) }; S.charges.push(obj);
    label = g ? `Fremdladung ${nf(k, 1)} kWh` : `Ladevorgang ${nf(k, 1)} kWh`;
  } else if (kind === "odo") {
    const km = parseNum($("q-km").value), car = $("q-car").value;
    if (!(km > 0)) return err("Kilometerstand angeben.");
    const o = lastOdo(car, d); if (o && km < o.km && !confirm(`Kilometerstand ist kleiner als der letzte (${nf(o.km)} km am ${dde(o.d)}). Trotzdem speichern?`)) return;
    obj = { d, car, cat: "Kilometerstand", km, e: 0, note: "" };
    const sc = odoSocIn($("q-soc")?.value, obj); if (sc.err) return err(sc.err); if (sc.v != null) obj.soc = sc.v;
    S.carlog.push(obj);
    label = `Kilometerstand ${CARS[car]} ${nf(km)} km${obj.soc != null ? ` · Akku ${nf(obj.soc)} %` : ""}`;
  } else if (kind === "payment") {
    let a = parseNum($("q-pa").value); if (!isFinite(a) && $("q-pk").value === "abschlag") a = parseNum($("q-pa").placeholder);
    if (!(a > 0)) return err("Betrag angeben.");
    obj = { group: $("q-pg").value, d, amount: a, kind: $("q-pk").value, note: $("q-pn").value }; (S.payments = S.payments || []).push(obj);
    label = `${KIND_LABEL[obj.kind]} ${GRP_LABEL[obj.group]} ${nf(a, 2)} €`;
  } else {
    const km = parseNum($("q-km").value), e = parseNum($("q-e").value);
    if (!(km > 0) && !isFinite(e)) return err("Kilometerstand oder Betrag angeben.");
    obj = { d, car: $("q-car").value, cat: $("q-cat").value, km: km > 0 ? km : null, e: isFinite(e) ? e : 0, note: $("q-n").value }; S.carlog.push(obj);
    label = `Fahrzeugbuch: ${esc(obj.cat)}`;
  }
  $("q-save").disabled = true;
  const r = await write(kind === "odo" ? "carlog" : kind, obj);
  $("q-form").hidden = true;
  $("q-msg").innerHTML = r === "error" ? "" : flag(r === "queued" ? `Offline gespeichert: ${label}. Wird gesendet, sobald wieder Netz da ist.` : `Gespeichert: ${label}.`, true);
  renderQuick();
}

/* ---------- v0.7: Zahlungsbuch, Abrechnung prüfen, Boni-Posten, Gesamtbilanz, Tarifrechner, Zähler-Linie ---------- */
const KIND_LABEL = { abschlag: "Abschlag", erstattung: "Erstattung", bonus: "Bonus", nachzahlung: "Nachzahlung" };
const GRP_LABEL = { as: "Allgemeinstrom", wp: "Wärmepumpe" };

// Netzbezug laut Allgemeinstrom-Zähler je Balken der Überblick-Grafik (Tageswerte aus den Ablesungen, siehe Zählerlogik)
function meterGrid(sr, from, to) {
  const out = {}; let any = false;
  for (const [d, k] of Object.entries(C.groupSeries("as").daily)) { if (d < from || d > to) continue; const key = bucketOf(d, sr.g); out[key] = (out[key] || 0) + k; any = true; }
  return sr.ks.map(k => (any && out[k] != null ? out[k] : null));
}

function bonusOptions(g) {
  return S.tariffs.filter(t => t.group === g).flatMap(t => { const its = C.boniInfo(t).items; return (its.length ? its : [{ name: "Bonus" }]).map(i => `${t.name}: ${i.name}`); });
}
function renderPayments() {
  const g = $("pay-g").value || "as", k = $("pay-k").value;
  $("pay-bonus").innerHTML = bonusOptions(g).map(o => `<option>${esc(o)}</option>`).join("");
  $("pay-bonus-wrap").hidden = k !== "bonus";
  $("pay-a").placeholder = k === "abschlag" ? String(C.abschlagAt(g, today()) || "") : "";
  const PS = periodSel(), rows = [...(S.payments || [])].filter(x => PS.inP(x.d)).sort((a, b) => b.d.localeCompare(a.d));
  $("pay-tbl").innerHTML = rows.length
    ? `<thead><tr><th>Datum</th><th class="l">Zählpunkt</th><th class="l">Art</th><th>Betrag</th><th class="l">Notiz</th><th></th></tr></thead><tbody>${
      rows.map(p => `<tr><td>${dde(p.d)}</td><td class="l">${GRP_LABEL[p.group] || esc(p.group)}</td><td class="l">${KIND_LABEL[p.kind] || esc(p.kind)}</td><td>${eur(p.amount, 2)}</td><td class="l">${esc(p.note || "")}</td><td><button class="x" data-del-pay="${p.id}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">Noch keine Zahlungen. „Vorschlag übernehmen“ legt die geplanten Abschläge aus dem Abschlagsplan an; danach nur Abweichungen korrigieren.</td></tr></tbody>`;
  const sug = C.paymentSuggestions(today());
  $("pay-suggest").textContent = sug.length ? `Vorschlag übernehmen (${sug.length} Abschläge, ${eur(sug.reduce((a, x) => a + x.amount, 0))})` : "Keine offenen Vorschläge";
  $("pay-suggest").disabled = !sug.length;
}
function renderBilling() {
  const t0 = today(), rows = [];
  for (const g of ["as", "wp"]) for (const P of C.billingPeriods(g, t0)) rows.push({ g, P });
  const res = P => {
    if (P.settled) { const d = P.diff; return Math.abs(d) < 5 ? `<span class="ok">passt (${d >= 0 ? "+" : "−"}${eur(Math.abs(d), 2)})</span>` : `<span class="warn">${eur(Math.abs(d), 2)} ${d > 0 ? "mehr gezahlt" : "weniger gezahlt"} als berechnet</span>`; }
    if (!P.closed) return "läuft";
    if (!P.nAbschlag) return "Zahlungen fehlen";
    return `erwartet: ${P.expectedSettlement >= 0 ? "Erstattung" : "Nachzahlung"} ${eur(Math.abs(P.expectedSettlement))}`;
  };
  $("bill-tbl").innerHTML = rows.length ? `<thead><tr><th>Abrechnungsjahr</th><th class="l">Vertrag</th><th>kWh</th><th>Kosten</th><th>Boni</th><th>Kosten netto</th><th>Abschläge</th><th>Erstattung</th><th>Nachzahlung</th><th>Boni erhalten</th><th class="l">Ergebnis</th></tr></thead><tbody>${
    rows.map(({ g, P }) => `<tr><td>${dde(P.from)} – ${dde(P.to)}</td><td class="l">${GRP_LABEL[g]}: ${esc(P.t.name)}</td><td>${nf(P.kwh)}</td><td>${eur(P.cost)}</td><td>−${eur(P.boniContract)}</td><td>${eur(P.netCost)}</td><td>${eur(P.abschlag)} (${P.nAbschlag})</td><td>${P.erstattung ? eur(P.erstattung) : "–"}</td><td>${P.nachzahlung ? eur(P.nachzahlung) : "–"}</td><td>${P.bonus ? eur(P.bonus) : "–"}</td><td class="l">${res(P)}</td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">Keine Tarife hinterlegt.</td></tr></tbody>`;
}
function renderBoni() {
  const ts = [...S.tariffs].sort((a, b) => a.group.localeCompare(b.group) || a.from.localeCompare(b.from));
  const got = (t, i) => (S.payments || []).filter(p => p.kind === "bonus" && p.group === t.group && (p.note || "").startsWith(`${t.name}: ${i.name}`));
  const inp = (t, k, key, v, w, mode = "decimal", ph = "") => `<input type="text" inputmode="${mode}" value="${esc(v ?? "")}" data-bi="${t.id}" data-i="${k}" data-k="${key}" style="width:${w}px" placeholder="${ph}">`;
  $("boni-tbl").innerHTML = `<thead><tr><th class="l">Vertrag</th><th class="l">Bonus</th><th>Betrag €</th><th class="l">Bedingung im 1. Vertragsjahr</th><th>Wirksam</th><th class="l">Erhalten</th><th></th></tr></thead><tbody>${ts.map(t => {
    const bi = C.boniInfo(t);
    if (!bi.items.length) return `<tr><td class="l">${esc(t.name)}</td><td class="l" style="white-space:normal">${esc(t.boniNote || "–")}</td><td>${eur(+t.boni || 0, 2)}</td><td class="l">–</td><td>${eur(bi.effective, 2)}</td><td class="l">–</td><td><button type="button" class="ghost" data-boni-parse="${t.id}">In Posten aufteilen</button></td></tr>`;
    return bi.items.map((i, k) => { const r = got(t, i), sum = r.reduce((a, p) => a + p.amount, 0);
      return `<tr><td class="l">${k === 0 ? esc(t.name) : ""}</td><td class="l"><input type="text" value="${esc(i.name)}" data-bi="${t.id}" data-i="${k}" data-k="name" style="min-width:150px"></td><td>${inp(t, k, "amount", i.amount, 80)}</td>
        <td class="l">ab ${inp(t, k, "minKwh", i.minKwh || "", 70, "numeric", "–")} kWh, sonst ${inp(t, k, "amountBelow", i.amountBelow ?? "", 60, "decimal", "–")} €${i.cond ? ` <span class="pill">${i.met ? "erfüllt" : "nicht erfüllt"}: ${nf(bi.kwh)} kWh</span>` : ""}</td>
        <td>${eur(i.effective, 2)}</td><td class="l">${r.length ? `${eur(sum, 2)} am ${r.map(p => dde(p.d)).join(", ")}` : "offen"}</td><td><button type="button" class="x" data-bi-del="${t.id}" data-i="${k}" aria-label="Löschen">×</button></td></tr>`; }).join("")
      + `<tr><td></td><td class="l" colspan="6"><button type="button" class="ghost" data-bi-add="${t.id}">Posten hinzufügen</button> <span class="note">Summe ${eur(bi.total, 2)}, wirksam ${eur(bi.effective, 2)}</span></td></tr>`;
  }).join("")}</tbody>`;
}
function renderBalance(P, Cp) {
  const a = C.energyBalance(P.from, P.to), b = Cp ? C.energyBalance(Cp.from, Cp.to) : null;
  const rows = [["Ersparnis durch PV (vermiedene Netzkosten)", "pv"], ["Tarifwechsel Allgemeinstrom (ggü. Vorvertrag)", "switchAs"], ["Tarifwechsel Wärmepumpe (ggü. Vorvertrag)", "switchWp"],
    ["Boni Allgemeinstrom (anteilig)", "boniAs"], ["Boni Wärmepumpe (anteilig)", "boniWp"], ["Gesamt", "total"]];
  $("bal-tbl").innerHTML = `<thead><tr><th>Position</th><th>${esc(P.label)}</th>${b ? `<th>${esc(Cp.label)}</th>` : ""}</tr></thead><tbody>${
    rows.map(([l, k]) => `<tr${k === "total" ? ' style="font-weight:700"' : ""}><td>${l}</td><td>${fmtM(a[k], "eur")}</td>${b ? `<td>${fmtM(b[k], "eur")}</td>` : ""}</tr>`).join("")}</tbody>`;
}

const TR_FIELDS = [["m1Eur", "Modul 1: Pauschale €/Jahr"], ["neAp", "Netzentgelt Arbeitspreis ct/kWh (Modul 2)"], ["m2MeterEur", "Modul 2: Kosten eigener Zähler €/Jahr"],
  ["neHt", "Modul 3: Netzentgelt Hochtarif ct/kWh"], ["neSt", "Modul 3: Standardtarif ct/kWh"], ["neNt", "Modul 3: Niedertarif ct/kWh"],
  ["shNt", "Anteil Laden im Niedertarif %"], ["shHt", "Anteil Laden im Hochtarif %"], ["imsysNew", "Intelligentes Messsystem €/Jahr"], ["imsysOld", "Bisheriger Zähler €/Jahr"]];
function renderTarif() {
  const p = S.tarif = S.tarif || {}; if (p.withEv === undefined) p.withEv = true; p.offers = p.offers || [];
  // v0.16: Jahr, Quartal, Monat, frei → Verbrauch des Zeitraums aufs Jahr hochgerechnet; gesamt/12 Monate → letzte 365 Tage
  const { P: TP } = currentPeriods(), useP = !["all", "r12"].includes(S.view.mode);
  const base = useP ? C.tariffBase(TP.from, TP.to) : C.tariffBase(), cur = { as: C.currentTariff("as"), wp: C.currentTariff("wp") }, r = tarifRechner(base, cur, p), ev = S.cars.ev || {};
  const basisTxt = useP ? `${esc(TP.label)}, aufs Jahr hochgerechnet (${nf(base.days)} Tage)` : (base.to ? `365 Tage bis ${dde(base.to)}` : "");
  $("tr-base").innerHTML = (useP && base.days < 300 ? flag(`Hochgerechnet aus ${nf(base.days)} Tagen: Winter und Sommer verzerren das Ergebnis. Für Tarifvergleiche besser ein ganzes Jahr oder „12 Monate“ wählen.`, true) : "")
    + kpi(kwh(base.asKwh), "Allgemeinstrom aus dem Netz pro Jahr", basisTxt)
    + kpi(kwh(base.wpKwh), "Wärmepumpe pro Jahr", useP ? basisTxt : "365 Tage laut Zähler")
    + kpi(kwh(base.evGrid), "E-Auto zu Hause aus dem Netz", `aus „Auto-Vergleich“: ${kwh(base.evYear)} im Jahr, ${nf(+ev.shHome || 0)} % zu Hause, davon ${nf(+ev.shPV || 0)} % aus PV`);
  $("tr-withev").checked = !!p.withEv;
  const row = (g, o, isCur) => `<tr><td class="l">${isCur ? `<b>${esc(o.name)}</b> <span class="pill">aktuell</span>` : `<input type="text" value="${esc(o.name || "")}" data-tro="${o.idx}" data-k="name" style="min-width:150px">`}</td>
    <td class="l">${isCur ? GRP_LABEL[g] : `<select data-tro="${o.idx}" data-k="grp"><option value="as" ${g === "as" ? "selected" : ""}>Allgemeinstrom</option><option value="wp" ${g === "wp" ? "selected" : ""}>Wärmepumpe</option></select>`}</td>
    ${["ap", "gp", "boni"].map(k => `<td>${isCur ? nf(+cur[g][k] || 0, 2) : `<input type="text" inputmode="decimal" value="${esc(o[k] ?? "")}" data-tro="${o.idx}" data-k="${k}" style="width:80px">`}</td>`).join("")}
    <td>${eur(o.y1)}</td><td>${eur(o.y2)}</td><td>${isCur ? "–" : `<span style="color:${o.diffY2 < 0 ? "var(--ok)" : "var(--warn)"}">${o.diffY2 < 0 ? "−" : "+"}${eur(Math.abs(o.diffY2))}</span>`}</td>
    <td>${isCur ? "" : `<button type="button" class="x" data-tro-del="${o.idx}" aria-label="Löschen">×</button>`}</td></tr>`;
  $("tr-offers").innerHTML = `<thead><tr><th class="l">Tarif</th><th class="l">Zählpunkt</th><th>ct/kWh</th><th>Grundpreis €/Jahr</th><th>Boni €</th><th>Jahr 1 (mit Boni)</th><th>ab Jahr 2</th><th>ggü. aktuell ab Jahr 2</th><th></th></tr></thead><tbody>${
    ["as", "wp"].map(g => { const G = r.groups[g]; return (G.current ? row(g, { ...G.current, idx: -1 }, true) : "") + G.offers.map(o => row(g, o, false)).join(""); }).join("")}</tbody>`;
  $("tr-note").textContent = `Verbrauchsbasis: Allgemeinstrom ${kwh(r.kwh.as)}${p.withEv ? " inkl. E-Auto" : ""}, Wärmepumpe ${kwh(r.kwh.wp)} pro Jahr. Boni zählen nur im ersten Jahr.`;
  if (!$("tr-params").children.length) $("tr-params").innerHTML = TR_FIELDS.map(([k, l]) => `<label class="f">${l}<input type="text" inputmode="decimal" data-tr="${k}"></label>`).join("");
  $("tr-params").querySelectorAll("[data-tr]").forEach(el => { if (document.activeElement !== el) el.value = p[el.dataset.tr] ?? ""; });
  $("tr-wallbox").innerHTML = `<thead><tr><th class="l">Variante</th><th>Kosten Laden €/Jahr</th><th>ggü. ohne §14a</th><th class="l">Hinweis</th></tr></thead><tbody>${
    r.wallbox.map(w => `<tr${w.key === r.best.key ? ' style="font-weight:700"' : ""}><td class="l">${w.name}${w.key === r.best.key ? ' <span class="pill">günstigste</span>' : ""}</td><td>${eur(w.eur)}</td><td>${w.key === "none" ? "–" : Math.abs(w.vsNone) < 0.5 ? "±0 €" : `${w.vsNone < 0 ? "−" : "+"}${eur(Math.abs(w.vsNone))}`}</td><td class="l" style="white-space:normal">${w.note}</td></tr>`).join("")}</tbody>`;
  const missing = ["m1Eur", "neAp", "neSt", "neNt"].some(k => !+p[k]);
  $("tr-hint").innerHTML = (missing ? flag("Für ein belastbares Ergebnis die Werte deines Netzbetreibers eintragen (Preisblatt „Netzentgelte“, Abschnitt steuerbare Verbrauchseinrichtungen nach §14a EnWG). Solange Felder leer sind, zählen sie als 0.", true) : "")
    + (r.imsysBreakEven != null ? `<p class="note">Das intelligente Messsystem kostet ${eur(r.imsysExtra)} pro Jahr mehr; Modul 3 spart durch zeitvariable Netzentgelte ${eur(r.m3Shift)} pro Jahr.</p>` : "");
}

/* Zahlung auf der Seite „Erfassen“ */
function quickPaymentFields(today) {
  return `<label class="f">Zählpunkt<select id="q-pg"><option value="as">Allgemeinstrom</option><option value="wp">Wärmepumpe</option></select></label>`
    + `<label class="f">Art<select id="q-pk">${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>`
    + `<label class="f">Datum<input type="date" id="q-d" value="${today}"></label>`
    + `<label class="f">Betrag in €<input type="text" inputmode="decimal" autocomplete="off" id="q-pa"></label>`
    + `<label class="f wide">Notiz<input type="text" id="q-pn"></label>`;
}

/* ---------- Ausbau-Szenario „Weg B“ (v0.8) ---------- */
const WB_FIELDS = {
  "wb-cost": [["hwSrc", "Hardware aus", [["manual", "Eigene Werte"], ["invest", "Gebuchte Investitionen ab Datum"]]], ["hwFrom", "Investitionen ab", "date"],
    ["craftSrc", "Handwerker aus", [["manual", "Eigene Werte"], ["offer", "Angeboten (Seite Amortisation)"]]],
    ["hwTotal", "Hardware gesamt € (inkl. Wallbox)"], ["hwWallbox", "davon Wallbox €"], ["craftPv", "Handwerker PV/Speicher €"],
    ["craftWallbox", "Handwerker Wallbox inkl. Anmeldung €"], ["start", "Inbetriebnahme", "date"],
    ["alt", "Alternative ohne Wallbox", [["public", "Öffentlich laden"], ["socket", "Steckdose in der Garage"]]], ["socketEur", "Kosten Steckdose € (nur Alternative Steckdose)"]],
  "wb-plant": [["pvAddWp", "Zusätzliche PV-Leistung Wp"], ["yieldPct", "Ertrag neue Module % (Ausrichtung)"], ["storeAddKwh", "Zusätzlicher Speicher kWh"],
    ["storeUsablePct", "Davon nutzbar %"]],
  "wb-use": [["acKwh", "Klimaanlage kWh pro Sommer (Jun–Aug)"], ["feedCt", "Einspeisevergütung ct/kWh"],
    ["apPvCt", "Wert Solarstrom im Haus ct/kWh (leer = aktueller Arbeitspreis)"], ["apEvCt", "Preis Laden zu Hause ct/kWh (leer = aktueller Arbeitspreis; dynamisch: Ø der Ladestunden)"],
    ["evDayPct", "Auto tagsüber zu Hause: Anteil Laden aus Überschuss %"], ["battEv", "Auto abends aus dem Speicher laden (Phasenumschaltung, Speicher-Steuerung)", "check"],
    ["dayLoadPct", "Anteil Hauslast tagsüber %"], ["years", "Betrachtungsdauer Jahre"]],
  "wb-14a": [["s14a", "§14a einrechnen", "check"], ["s14aMod", "Quelle", [["manual", "Eigener Betrag"], ["m1", "Modul 1 aus Tarifrechner"], ["m2", "Modul 2 aus Tarifrechner"], ["m3", "Modul 1 + 3 aus Tarifrechner"]]],
    ["s14aEur", "Eigener Betrag €/Jahr"]],
};
function renderAusbau() {
  // v0.16: Basisjahr – bei „Jahr“ das gewählte Kalenderjahr, wenn es vollständig in den Anker-Daten liegt, sonst die letzten 365 Tage
  const yk = S.view.mode === "year" ? S.view.key : null, yFull = yk && A.dates[0] <= `${yk}-01-01` && A.dates[A.n - 1] >= `${yk}-12-31`;
  const p = S.ausbau = S.ausbau || {}, today = iso(new Date()), base = yFull ? C.ausbauBase(`${yk}-01-01`, `${yk}-12-31`) : C.ausbauBase(), v = k => (p[k] ?? AUSBAU_DEFAULTS[k]);
  for (const [host, fields] of Object.entries(WB_FIELDS)) {
    const h = $(host);
    if (!h.children.length) h.innerHTML = fields.map(([k, l, t]) => t === "check" ? `<label class="f check wide"><input type="checkbox" data-wb="${k}"> ${l}</label>`
      : Array.isArray(t) ? `<label class="f">${l}<select data-wb="${k}">${t.map(([o, ol]) => `<option value="${o}">${ol}</option>`).join("")}</select></label>`
      : `<label class="f">${l}<input type="${t === "date" ? "date" : "text"}" ${t === "date" ? "" : 'inputmode="decimal"'} data-wb="${k}"></label>`).join("");
    h.querySelectorAll("[data-wb]").forEach(el => { if (document.activeElement === el) return; const k = el.dataset.wb;
      if (el.type === "checkbox") el.checked = !!v(k); else if (el.type === "date") el.value = v(k) || (k === "hwFrom" ? "" : today);
      else if (el.tagName === "SELECT") el.value = v(k); else { const x = v(k); el.value = x === "" || x == null ? "" : nf(+x, +x % 1 ? 2 : 0).replace(/\./g, ""); } });
  }
  $("wb-cost").querySelector('[data-wb="socketEur"]').closest("label").hidden = v("alt") !== "socket";
  // v0.20: Kosten aus gebuchten Investitionen bzw. Angeboten statt eigener Werte
  const cst = C.ausbauCosts(p), pe = { ...p, hwTotal: cst.hwTotal, hwWallbox: cst.hwWallbox, craftPv: cst.craftPv, craftWallbox: cst.craftWallbox };
  const hide = (k, h) => $("wb-cost").querySelector(`[data-wb="${k}"]`).closest("label").hidden = h;
  hide("hwFrom", v("hwSrc") !== "invest"); ["hwTotal", "hwWallbox"].forEach(k => hide(k, !!cst.hw)); ["craftPv", "craftWallbox"].forEach(k => hide(k, !!cst.craft));
  $("wb-cost-src").innerHTML = [
    v("hwSrc") === "invest" && !v("hwFrom") ? flag("Datum „Investitionen ab“ fehlt: bis dahin gelten die eigenen Werte.", true) : "",
    cst.hw ? `<p class="note">Hardware aus ${nf(cst.hw.n)} Investitionen ab ${dde(cst.hw.from)}: ${eur(cst.hwTotal, 2)}, davon Wallbox ${eur(cst.hwWallbox, 2)} (ohne Erstattungen und ohne Buchungen aus Angeboten).</p>` : "",
    cst.craft ? (cst.craft.n ? `<p class="note">Handwerker aus ${cst.craft.n === 1 ? "Angebot" : `${nf(cst.craft.n)} Angeboten`} ${esc(cst.craft.nos.join(", "))}: PV/Speicher ${eur(cst.craftPv, 2)}, Wallbox ${eur(cst.craftWallbox, 2)}.</p>`
      : flag("Kein Angebot für die Ausbau-Rechnung markiert (Seite „Amortisation“ → Angebote → „Für die Ausbau-Seite verwenden“).", true)) : ""].join("");
  $("wb-14a").querySelectorAll('[data-wb="s14aMod"],[data-wb="s14aEur"]').forEach(el => el.closest("label").hidden = !v("s14a"));
  $("wb-14a").querySelector('[data-wb="s14aEur"]').closest("label").hidden = !v("s14a") || v("s14aMod") !== "manual";
  // §14a-Ersparnis je Modul mit dem Netzladen des Szenarios (Werte des Netzbetreibers aus dem Tarifrechner)
  const r0 = ausbauRechner(base, pe, today);
  const tr = tarifRechner({ ...C.tariffBase(), evGrid: r0.kwh.evGrid }, { as: C.currentTariff("as"), wp: C.currentTariff("wp") }, S.tarif || {});
  const m14a = Object.fromEntries(tr.wallbox.filter(w => w.key !== "none").map(w => [w.key, -w.vsNone]));
  const r = ausbauRechner(base, pe, today, m14a), y = r.year, nc = r.noCar, N = +v("years") || 20;
  const pb = (h, inv) => h ? `${nf(h.years, 1)} Jahre` : "–";
  const pbSub = (h, inv) => h ? `${monthLabel(h.date.slice(0, 7))}, Investition ${eur(inv)}` : `nicht innerhalb von ${N} Jahren (Investition ${eur(inv)})`;
  $("wb-kpis").innerHTML = kpi(pb(r.payback.total), "Paket amortisiert nach", pbSub(r.payback.total, r.invest.total))
    + kpi(eur(y.total), "Vorteil pro Jahr mit E-Auto", `vor Übergabe des Autos ${eur(nc.total)} pro Jahr`)
    + kpi(pb(r.payback.pv), "Anteil PV und Speicher", pbSub(r.payback.pv, r.invest.pv))
    + kpi(pb(r.payback.wallbox), "Anteil Wallbox", pbSub(r.payback.wallbox, r.invest.wallbox));
  const alt = v("alt") === "public" ? "öffentlich" : "per Steckdose";
  const rows = [
    ["Solarstrom im Haus (inkl. Klimaanlage)", r.kwh.house, nc.houseKwh, nc.house, y.house],
    ["E-Auto lädt Solarstrom", r.kwh.pvEv, null, null, y.carPv],
    [`Wallbox: zu Hause statt ${alt} laden`, r.kwh.evHome, null, null, y.wallbox],
    ["§14a Netzentgelt-Reduzierung", null, null, null, y.s14a],
    ["Mehr Einspeisung", r.kwh.feed, nc.feedKwh, nc.feed, y.feed],
  ];
  const k0 = x => x == null ? "–" : kwh(x);
  $("wb-tbl").innerHTML = `<thead><tr><th>Posten</th><th>kWh/Jahr mit Auto</th><th>vor Übergabe Auto</th><th>mit E-Auto</th></tr></thead><tbody>${
    rows.map(([l, k, , a, b]) => `<tr><td>${l}</td><td>${k0(k)}</td><td>${a == null ? "–" : eur(a)}</td><td>${eur(b)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Gesamt</td><td></td><td>${eur(nc.total)}</td><td>${eur(y.total)}</td></tr></tfoot>`;
  const fl = [];
  if (S.view.mode !== "all" && S.view.mode !== "r12" && !yFull) fl.push(flag(`Das Modell braucht ein ganzes Jahr: ${yk ? `das Jahr ${yk} ist in den Anker-Daten nicht vollständig, daher` : "gerechnet wird mit"} den letzten 365 Tagen. Ein vollständiges Kalenderjahr lässt sich über „Jahr“ wählen.`, true));
  if (!(r.invest.total > 0)) fl.push(flag("Noch keine Kosten eingetragen: unten unter „Kosten“ Hardware und Handwerker aus dem Angebot eintragen, sonst ist die Amortisation 0 Jahre."));
  if (v("s14a") && v("s14aMod") !== "manual" && !(m14a[v("s14aMod")] > 0)) fl.push(flag("§14a: Im Tarifrechner fehlen die Werte deines Netzbetreibers, deshalb zählt das Modul mit 0 €. Werte dort eintragen oder „Eigener Betrag“ wählen."));
  if (v("s14a") && v("s14aMod") === "manual") fl.push(flag("§14a mit eigenem Betrag: Schätzwert, bis die Werte des Netzbetreibers im Tarifrechner stehen.", true));
  if (v("alt") === "socket") fl.push(flag("Alternative Steckdose: Laden zu Hause wäre auch ohne Wallbox möglich, der Wallbox-Anteil bringt dann nur noch §14a. Die Kosten der Steckdose sind von der Wallbox-Investition abgezogen.", true));
  fl.push(flag("Nach dem Einbau verfolgt die Seite „Amortisation“ die echten Werte: Rechnungen dort mit Kategorie PV/Speicher bzw. Wallbox eintragen, Laden zu Hause unter „Erfassen → Laden“ (Ort „zu Hause“).", true));
  $("wb-flags").innerHTML = fl.join("");
  const lab = r.months.map(m => monthLabel(m.d.slice(0, 7)));
  const line = (label, data, c, dash, w = 2) => ({ label, data, borderColor: css(c), backgroundColor: css(c), pointRadius: 0, borderWidth: w, ...(dash ? { borderDash: [5, 4] } : {}) });
  chart("wb-chart", { type: "line", data: { labels: lab, datasets: [
    line("Vorteil Paket", r.months.map(m => m.cum), "--sun", false, 2.5), line("Investition Paket", lab.map(() => r.invest.total), "--ink", false, 1.5),
    line("Vorteil PV/Speicher", r.months.map(m => m.cumPv), "--batt", false), line("Investition PV/Speicher", lab.map(() => r.invest.pv), "--batt", true, 1.5),
    line("Vorteil Wallbox", r.months.map(m => m.cumWb), "--grid", false), line("Investition Wallbox", lab.map(() => r.invest.wallbox), "--grid", true, 1.5)] },
    options: { plugins: { tooltip: numTip("€") }, scales: { x: { ticks: { maxTicksLimit: 12 } }, y: { title: { display: true, text: "€" } } } } });
  $("wb-method").innerHTML = `<p class="note">Grundlage: ${dde(base.from)} bis ${dde(base.to)}. Tageslast = genutzter Solarstrom + Netzbezug Allgemeinstrom laut Zähler; ${nf(+v("dayLoadPct"))} % davon tagsüber, der Rest abends und nachts.
    Solarstrom geht zuerst ins Haus, dann in die Klimaanlage (Juni–August), dann ins Auto, dann in den Speicher (Wirkungsgrad ${pct(r.eta)} aus den Anker-Daten), der Rest wird eingespeist.
    PV-Erzeugung skaliert mit Faktor ${nf(r.scale, 2)}, nutzbarer Speicher ${nf(r.usable, 1)} kWh. Das Modell der heutigen Anlage liegt um ${pct(Math.abs(1 - r.K))} ${r.K < 1 ? "über" : "unter"} dem gemessenen genutzten Solarstrom; alle Mehrwerte sind damit korrigiert (Faktor ${nf(r.K, 2)}).</p>
    <p class="note">Nicht abgebildet: Stundenverläufe (es gibt nur Tageswerte), Abregelung bei hoher Leistung, negative Börsenpreise (Solarspitzengesetz: keine Vergütung, ohne Smart Meter Einspeisung auf 60 % begrenzt), Alterung des Speichers, Ladeverluste. Die Wallbox braucht einphasiges Laden bzw. Phasenumschaltung, damit der Speicher mit seiner begrenzten Ausgangsleistung das Auto nennenswert laden kann. THG-Prämie nicht enthalten.</p>`;
}

/* ---------- E-Auto zu Hause und Abschlag-Hinweis (v0.9) ---------- */
const INV_CATS = [["pv", "PV/Speicher"], ["wallbox", "Wallbox"], ["other", "Sonstiges"], ["refund", "Erstattung/Gutschrift"]];
function renderEvHome() {
  const tb = C.tariffBase(), e = S.cars.ev || {}, h = tb.to ? C.homeCharging(tb.from, tb.to) : { kwh: 0, saving: 0 }, all = C.homeCharging("0000", "9999");
  $("evh-kpis").innerHTML = kpi(kwh(h.kwh), "Geladen zu Hause", tb.to ? `365 Tage bis ${dde(tb.to)}, laut Ladebuch` : "")
    + (() => { const so = tb.homeSol, nM = so?.n || 0, nE = so?.estN || 0;
      return kpi(kwh(tb.homeGrid), nE ? (nM ? "davon aus dem Netz (teils geschätzt)" : "davon aus dem Netz (geschätzt)") : "davon aus dem Netz (gemessen)",
        `${nM ? `${nf(nM)} Ladung${nM === 1 ? "" : "en"} gemessen: Solar ${nf(so.sol, so.sol < 10 ? 1 : 0)} von ${kwh(so.kwh)}` : ""}${nM && nE ? "; " : ""}${nE ? `${nf(nE)} Ladung${nE === 1 ? "" : "en"} mit PV-Anteil ${nf(+e.shPV || 0)} % laut Auto-Vergleich geschätzt` : ""}`); })()
    + kpi(kwh(tb.asKwh), "Allgemeinstrom ohne E-Auto", `Zähler ${kwh(tb.asMeter)} minus Netzanteil Auto`)
    + kpi(eur(all.saving), "Ersparnis gegenüber öffentlich", `alle ${kwh(all.kwh)} zu Hause gegenüber ${esc(C.pubTariff(tb.to || iso(new Date())).name)}, effektiv ${nf(C.pubEff(tb.to || iso(new Date())), 2)} €/kWh` + (all.guest.n ? `; Fremdladungen ${kwh(all.guest.kwh)}, Marge ${eur(all.guest.margin)}` : ""));
  // v0.59: Wallbox laut Anker-Export (Power Dock) gegen Ladebuch, gleicher Zeitraum
  const wbA = tb.to ? C.sumRange("wb", tb.from, tb.to) : 0;
  if (wbA > 0 || h.kwh > 0) $("evh-kpis").innerHTML += kpi(kwh(wbA), "Wallbox laut Anker", `Ladebuch ${kwh(h.kwh + (h.guest?.kwh || 0))} im selben Zeitraum${h.kwh + (h.guest?.kwh || 0) > 0 && wbA > 0 ? `, Abweichung ${pct(Math.abs(wbA / (h.kwh + (h.guest?.kwh || 0)) - 1))}` : ""}`);
  const hint = C.evAbschlagHint();
  $("ab-ev").innerHTML = hint ? flag(`E-Auto ab ${dde(hint.from)}: Es lädt über den Allgemeinstrom, voraussichtlich etwa ${kwh(hint.kwhMonth)} pro Monat aus dem Netz, rund ${eur(hint.eurMonth)} pro Monat mehr. Die Hochrechnung oben enthält das erst, wenn Zählerstände nach der Übergabe vorliegen – Abschlag rechtzeitig um diesen Betrag erhöhen.`) : "";
}

/* ---------- Wetter (v0.10) ---------- */
const deg = (v, d = 1) => v == null ? "–" : nf(v, d) + " °C";
let wxMsg = "", wxAutoDone = false, wxHits = [];
function renderWxData() {
  const c = S.wx || {}, w = S.weather || [];
  if (document.activeElement !== $("wx-q")) $("wx-q").value = c.name || "";
  [["wx-hl", "heatLimit", 15], ["wx-room", "room", 20]].forEach(([id, k, d]) => { if (document.activeElement !== $(id)) $(id).value = nf(c[k] ?? d, 1).replace(/,0$/, ""); });
  $("wx-pick-wrap").hidden = !wxHits.length;
  $("wx-status").innerHTML = (S.weatherError ? flag("Wetter-Tabelle fehlt noch in Supabase: bitte <b>docs/UPDATE_V10.sql</b> im SQL Editor ausführen. Bis dahin läuft die App ohne Wetter.") : "")
    + `<p class="note">${c.lat != null ? `Standort: <b>${esc(c.name || "")}</b> (${nf(c.lat, 2)} / ${nf(c.lon, 2)}). ` : "Noch kein Standort gewählt. "}${w.length ? `${nf(w.length)} Wettertage gespeichert, ${dde(w[0].d)} bis ${dde(w[w.length - 1].d)}.` : "Noch keine Wetterdaten."}</p>`
    + (wxMsg ? `<p class="note">${wxMsg}</p>` : "");
}
function wireWeather() {
  $("wx-search").addEventListener("click", async () => {
    const q = $("wx-q").value.trim(); if (!q) return;
    try { wxHits = await geocode(q); wxMsg = wxHits.length ? "" : "Kein Ort gefunden."; }
    catch (e) { wxHits = []; wxMsg = "Ortssuche fehlgeschlagen: " + esc(e.message); }
    $("wx-pick").innerHTML = `<option value="">Bitte wählen …</option>` + wxHits.map((h, i) => `<option value="${i}">${esc(h.name)}</option>`).join("");
    renderWxData();
  });
  $("wx-pick").addEventListener("change", e => { const h = wxHits[+e.target.value]; if (!h) return;
    S.wx = { ...(S.wx || {}), name: h.name, lat: h.lat, lon: h.lon }; wxHits = []; persist(); rerender(); syncWeather(false); });
  [["wx-hl", "heatLimit"], ["wx-room", "room"]].forEach(([id, k]) => $(id).addEventListener("change", e => {
    const v = parseNum(e.target.value); S.wx = S.wx || {}; if (isFinite(v)) S.wx[k] = v; else delete S.wx[k]; persist(); rerender(); }));
  $("wx-sync").addEventListener("click", () => syncWeather(false));
}
// Fehlende Tage seit dem frühesten Datum (Anker oder Zählerstand Wärmepumpe) bis gestern holen und speichern
export async function syncWeather(auto) {
  if (!S || !store?.saveWeather) return;
  const c = S.wx || {}; if (c.lat == null || S.weatherError || document.body.classList.contains('ro')) return;
  if (auto && wxAutoDone) return; wxAutoDone = true;
  const today = iso(new Date()), yest = addDaysIso(today, -1);
  const wpFirst = C.groupSeries("wp").first, first = [A.dates[0], wpFirst].filter(Boolean).sort()[0];
  const have = new Set((S.weather || []).map(w => w.d)), recent = addDaysIso(today, -10);
  let from = null; for (let d = first; d <= yest; d = addDaysIso(d, 1)) if (!have.has(d) || d >= recent) { from = d; break; }
  if (!from) return;
  wxMsg = "Wetter wird geladen …"; if (current === "p-data") renderWxData();
  try {
    const rows = await fetchDays(c.lat, c.lon, from, yest, today);
    if (rows.length) await store.saveWeather(rows);
    const map = new Map((S.weather || []).map(w => [w.d, w]));
    rows.forEach(r => map.set(r.day, { d: r.day, t: +r.temp_mean, rad: +r.rad_kwh, sun: r.sun_h == null ? null : +r.sun_h }));
    S.weather = [...map.values()].sort((a, b) => a.d.localeCompare(b.d));
    wxMsg = `${nf(rows.length)} Tage aktualisiert (${dde(from)} bis ${dde(yest)}).`;
    refreshCalc(); rerender();
  } catch (e) { wxMsg = (e.message === "offline" ? "Offline – Wetter wird beim nächsten Öffnen ergänzt." : "Wetter konnte nicht geladen werden: " + esc(e.message)); if (current === "p-data") renderWxData(); }
}
const addDaysIso = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const noWx = () => flag("Noch keine Wetterdaten: unter „Daten → Wetter“ den Standort wählen.", true);

function renderWxWp() {
  const r = C.wpWeather();
  if (!r) { $("wx-wp").innerHTML = noWx(); $("wx-wp-tbl").innerHTML = ""; chart("wx-wp-chart", { type: "bar", data: { labels: [], datasets: [] } }); return; }
  const G = r.groups, lab = { alt: "Alte Wärmepumpe", neu: "Neue Wärmepumpe", alle: "Wärmepumpe" };
  const kp = Object.entries(G).map(([k, g]) => g ? kpi(kwh(g.year), `${lab[k]}: Jahresverbrauch bei gleichem Wetter`, `Grundlast ${nf(g.base, 1)} kWh/Tag, ${nf(g.k, 2)} kWh je Gradtag, ${g.n} Intervalle${g.r2 != null ? `, R² ${nf(g.r2, 2)}` : ""}`)
    : kpi("–", `${lab[k]}`, "Zu wenige Ableseintervalle mit Wetterdaten (mindestens 3 mit unterschiedlichem Wetter)")).join("");
  const cmp = G.alt?.year && G.neu?.year ? kpi(`${G.neu.year < G.alt.year ? "−" : "+"}${pct(Math.abs(G.neu.year / G.alt.year - 1))}`, "Neu gegenüber alt, wetterbereinigt", `Heizarbeit je Gradtag ${G.neu.k < G.alt.k ? "−" : "+"}${pct(Math.abs(G.neu.k / G.alt.k - 1))}, Grundlast ${G.neu.base < G.alt.base ? "−" : "+"}${pct(Math.abs(G.neu.base / G.alt.base - 1))}`) : "";
  $("wx-wp").innerHTML = `<div class="grid g3" style="margin-top:10px">${kp}${cmp}</div><p class="note">Bezugswetter: ${nf(r.ref.gt)} Gradtage vom ${dde(r.ref.from)} bis ${dde(r.ref.to)} (Heizgrenze ${nf(+r.cfg.heatLimit, 1)} °C, Raum ${nf(+r.cfg.room, 1)} °C).</p>`;
  const { P: WP } = currentPeriods(), inP = x => x.to > WP.from && x.from <= WP.to;   // v0.13: Anzeige im Zeitraum, Modell mit allen Daten
  const iv = r.intervals.filter(x => x.ok && inP(x));
  chart("wx-wp-chart", { type: "bar", data: { labels: iv.map(x => dde(x.to)), datasets: [
    { label: "Verbrauch kWh/Tag", data: iv.map(x => x.kwh / x.days), backgroundColor: css("--heat"), yAxisID: "y" },
    { type: "line", label: "Gradtage je Tag", data: iv.map(x => x.gt / x.days), borderColor: css("--grid"), backgroundColor: css("--grid"), pointRadius: 2, yAxisID: "y1" }] },
    options: { plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.parsed.y, 1)}` } } }, scales: { y: { title: { display: true, text: "kWh/Tag" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Gradtage/Tag" } } } } });
  const model = x => { const g = G[x.side] || G.alle; return g ? g.base * x.days + g.k * x.gt : null; };
  $("wx-wp-tbl").innerHTML = `<thead><tr><th>Zeitraum</th><th>Tage</th><th>kWh</th><th>kWh/Tag</th><th>Gradtage</th><th>Ø Temperatur</th><th>Modell kWh</th><th class="l">Gerät</th></tr></thead><tbody>${
    [...r.intervals].filter(inP).reverse().map(x => `<tr><td>${dde(x.from)} – ${dde(x.to)}</td><td>${nf(x.days)}</td><td>${nf(x.kwh)}</td><td>${nf(x.kwh / x.days, 1)}</td><td>${x.ok ? nf(x.gt) : "–"}</td><td>${x.ok ? deg(x.tMean) : "–"}</td><td>${x.ok && model(x) != null ? nf(model(x)) : "–"}</td><td class="l">${{ alt: "alt", neu: "neu", gemischt: "Tausch im Intervall", alle: "" }[x.side]}</td></tr>`).join("")}</tbody>`;
}

function renderWxPv() {
  if (!S.weather?.length) { $("wx-pv").innerHTML = noWx(); $("wx-pv-odd").innerHTML = ""; chart("wx-pv-chart", { type: "bar", data: { labels: [], datasets: [] } }); return; }
  const { P } = currentPeriods(), r = C.pvWeather(P.from, P.to), n = C.weatherNote(), y = n?.yoy;
  const sg = v => `${v < 0 ? "−" : "+"}${pct(Math.abs(v))}`;
  $("wx-pv").innerHTML = `<div class="grid g3" style="margin-top:10px">`
    + kpi(r.factor != null ? nf(r.factor, 2) : "–", "Ertragsfaktor im Zeitraum", `kWh je kWp (${nf(r.kwp, 2)}) und kWh/m² Einstrahlung, ${nf(r.days)} Tage`)
    + (y ? kpi(sg(y.gen), "Erzeugung letzte 365 Tage ggü. Vorjahr", `Sonne ${sg(y.rad)}, Anlage (Ertragsfaktor) ${sg(y.f)}`) : kpi("–", "Jahresvergleich", "Braucht zwei volle Jahre mit Anker- und Wetterdaten"))
    + kpi(nf(r.odd.length), "Auffällige Sonnentage", "Sonnig, aber Ertrag unter 75 % des Monatsüblichen")
    + `</div>`;
  // bis 62 Tage je Tag (wie die übrigen Grafiken), sonst je Monat
  const byDay = diffDaysIso(P.from, P.to) <= 62, pts = byDay ? r.list : r.months;
  const lab = byDay ? r.list.map(x => dde(x.d).slice(0, 6)) : r.months.map(m => monthLabel(m.k));
  $("wx-pv-gran").textContent = byDay ? "je Tag" : "je Monat";
  chart("wx-pv-chart", { type: "bar", data: { labels: lab, datasets: [
    { label: "Erzeugung kWh", data: pts.map(m => m.gen), backgroundColor: css("--sun"), yAxisID: "y" },
    { type: "line", label: "Einstrahlung kWh/m²", data: pts.map(m => m.rad), borderColor: css("--grid"), backgroundColor: css("--grid"), pointRadius: 2, yAxisID: "y1" },
    { type: "line", label: "Ertragsfaktor × 100", data: pts.map(m => m.f * 100), borderColor: css("--batt"), backgroundColor: css("--batt"), borderDash: [5, 4], pointRadius: 2, yAxisID: "y1" }] },
    options: { plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.parsed.y, c.datasetIndex === 2 ? 0 : 1)}` } } }, scales: { y: { title: { display: true, text: "kWh" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "kWh/m² bzw. Faktor × 100" } } } } });
  const top = r.odd.slice(0, 8);
  $("wx-pv-odd").innerHTML = top.length ? `<h2 style="margin-top:18px;font-size:15px">Auffällige Sonnentage</h2><div class="tbl-wrap"><table><thead><tr><th>Tag</th><th>Einstrahlung</th><th>Erzeugung</th><th>Erwartet</th><th>Fehlt</th><th class="l">Hinweis</th></tr></thead><tbody>${
    top.map(x => `<tr><td>${dde(x.d)}</td><td>${nf(x.rad, 1)} kWh/m²</td><td>${kwh(x.gen, 1)}</td><td>${kwh(x.expected, 1)}</td><td>${kwh(x.lost, 1)}</td><td class="l">${x.full ? "Speicher voll – vermutlich Abregelung" : "Wolkenlücken, Verschattung oder Ausfall prüfen"}</td></tr>`).join("")}</tbody></table></div>` : "";
}

/* ---------- Anlagenstufen (v0.30) ---------- */
function renderStages(){
  const st=S.stages=S.stages||[], today=iso(new Date());
  $("st-init").hidden=st.length>0; $("st-add").hidden=!st.length;
  const fld=(i,k,type="text",w="")=>`<input type="${type}" ${type==="text"&&k!=="name"&&k!=="note"?'inputmode="decimal"':""} value="${esc(st[i][k]??"")}" data-st="${i}" data-k="${k}" ${w}>`;
  $("st-tbl").innerHTML = st.length ? `<thead><tr><th class="l">Stufe</th><th class="l">ab</th><th class="l">Status</th><th>PV kWp</th><th>Speicher kWh brutto</th><th>max. Ausgang W</th><th class="l">Notiz</th><th class="edit-only"></th></tr></thead><tbody>${
    st.map((x,i)=>`<tr${x.status==="planned"?' style="color:var(--muted)"':""}><td class="l">${fld(i,"name","text",'style="min-width:170px"')}</td><td class="l">${fld(i,"from","date")}</td>
      <td class="l"><select data-st="${i}" data-k="status" style="width:auto"><option value="live" ${x.status!=="planned"?"selected":""}>live</option><option value="planned" ${x.status==="planned"?"selected":""}>geplant</option></select></td>
      <td>${fld(i,"kwp","text",'style="width:70px"')}</td><td>${fld(i,"capGross","text",'style="width:70px"')}</td><td>${fld(i,"maxW","text",'style="width:80px"')}</td>
      <td class="l">${fld(i,"note","text",'style="min-width:200px"')}</td>
      <td class="edit-only" style="white-space:nowrap">${x.status==="planned"?`<button class="ghost" data-st-live="${i}">Live ab heute</button> `:""}${i>0?`<button class="x" data-st-del="${i}" aria-label="Stufe löschen">×</button>`:""}</td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">Noch keine Stufen. „Bestand anlegen“ übernimmt die heutige Anlage (${nf(+S.pv.kwp||0,2)} kWp, ${nf(+S.battery.capGross||0,1)} kWh) ab dem ${dde(A.dates[0])}.</td></tr></tbody>`;
  const fl=[], live=st.filter(x=>x.status!=="planned");
  if(st.some(x=>x.status!=="planned"&&!x.from)) fl.push(flag("Eine live geschaltete Stufe hat kein Datum und zählt nicht.",true));
  if(st.some(x=>!(+x.kwp>0))) fl.push(flag("Eine Stufe hat keine PV-Leistung (kWp): dafür gilt der Wert der Batterie-Seite.",true));
  if(live.some(x=>x.from>today)) fl.push(flag("Eine live geschaltete Stufe beginnt in der Zukunft und zählt erst ab ihrem Datum.",true));
  $("st-flags").innerHTML=fl.join("");
  const E=C.stageEffects(), pc=(a,b)=>a!=null&&b?` (${a>=b?"+":"−"}${pct(Math.abs(a/b-1))})`:"";
  $("st-eff").innerHTML = E.length ? `<thead><tr><th class="l">Stufe</th><th class="l">Zeitraum</th><th>Tage</th><th>kWh/Tag</th><th>Ertrag je kWp und kWh/m²</th><th>Netzbezug/Tag</th><th>Eigenverbrauch</th><th>Speicher voll</th></tr></thead><tbody>${
    E.map((e,j)=>{ const p=j?E[j-1]:null, few=e.nW<14;
      return `<tr><td class="l">${esc(e.st.name||"Stufe")}${few?` <span class="pill">${e.n<14?"noch zu wenige Tage":"zu wenige Tage mit Wetterdaten"}</span>`:""}</td><td class="l">${dde(e.from)} – ${e.n?dde(e.to):"…"}</td><td>${nf(e.n)}</td>
        <td>${e.kwhDay!=null?nf(e.kwhDay,1):"–"}</td><td>${e.f!=null?nf(e.f,2):"–"}${p&&e.f!=null&&!few?pc(e.f,p.f):""}</td><td>${e.impDay!=null?kwh(e.impDay,1):"–"}${p&&e.impDay!=null&&!few?pc(e.impDay,p.impDay):""}</td>
        <td>${e.evq!=null?pct(e.evq):"–"}</td><td>${e.fullShare!=null?pct(e.fullShare):"–"}</td></tr>`; }).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">Noch keine live geschaltete Stufe.</td></tr></tbody>`;
  $("st-note").innerHTML = E.length>1 ? `<p class="note">Vergleichbar ist vor allem der <b>Ertrag je kWp und kWh/m² Einstrahlung</b>: Er rechnet Wetter und Anlagengröße heraus, aber nicht die Jahreszeit (tiefe Sonne, Verschattung im Winter). kWh pro Tag und Netzbezug hängen stark von Jahreszeit und Wetter ab. Veränderungen gegenüber der Vorstufe erst ab 14 Tagen mit Wetterdaten; belastbar nach etwa 6–8 Wochen.</p>` : "";
}

/* ---------- PV-Prognose (v0.27) ---------- */
// Vorhersage einmal je Tag und Gerät holen; gespeichert wird die Prognose je Tag (Erstellungstag heute) für die Trefferquote
const pvFc = { day: null, rows: [], err: "", loading: false };
async function loadPvForecast() {
  const c = S.wx || {}, today = iso(new Date());
  if (c.lat == null || pvFc.loading || pvFc.day === today) return;
  pvFc.loading = true;
  try {
    pvFc.rows = await fetchForecast(c.lat, c.lon, 14); pvFc.day = today; pvFc.err = "";
    const r = C.pvForecast(pvFc.rows, today);
    if (r.days.length && !document.body.classList.contains("ro") && store?.savePvForecast && !S.pvForecastError) {
      const rows = r.days.map(x => ({ day: x.d, made_on: today, kwh: +x.kwh.toFixed(3), lo: x.lo == null ? null : +x.lo.toFixed(3), hi: x.hi == null ? null : +x.hi.toFixed(3), rad_kwh: x.rad, factor: +x.f.toFixed(4) }));
      try { const res = await store.savePvForecast(rows);
        if (res !== "readonly") { const keep = (S.pvForecasts || []).filter(s => s.made !== today); S.pvForecasts = [...keep, ...rows.map(x => ({ d: x.day, made: today, kwh: x.kwh, lo: x.lo, hi: x.hi, rad: x.rad_kwh, f: x.factor }))]; refreshCalc(); } }
      catch (e) { pvFc.err = e.message === "offline" ? "" : "Prognose konnte nicht gespeichert werden: " + e.message; }
    }
  } catch (e) { pvFc.err = "Wettervorhersage nicht verfügbar: " + e.message; }
  pvFc.loading = false;
  if (current === "p-pv") renderPvForecast();
}
function renderPvForecast() {
  if (S.wx?.lat == null) { $("pvf-flags").innerHTML = noWx(); ["pvf-kpis", "pvf-months", "pvf-acc-note", "pvf-method"].forEach(id => $(id).innerHTML = "");
    chart("pvf-days", { type: "bar", data: { labels: [], datasets: [] } }); chart("pvf-acc", { type: "bar", data: { labels: [], datasets: [] } }); return; }
  const today = iso(new Date()), ro = document.body.classList.contains("ro");
  // Gast (v0.14: kein Wetter-Abruf aus dem Gast-Browser): zuletzt gespeicherte Vorhersage des Eigentümers
  let rows = pvFc.rows;
  if (ro) { const last = (S.pvForecasts || []).map(x => x.made).sort().pop();
    rows = last ? (S.pvForecasts || []).filter(x => x.made === last && x.d >= today && x.rad != null).map(x => ({ day: x.d, rad_kwh: x.rad })).sort((a, b) => a.day.localeCompare(b.day)) : []; }
  else if (pvFc.day !== today) loadPvForecast();
  const r = C.pvForecast(rows, today), F = r.F, d0 = r.days.find(x => x.d === today), d1 = r.days.find(x => x.d === addDaysIso(today, 1));
  const w7 = r.days.filter(x => x.d >= today && x.d <= addDaysIso(today, 6)), s7 = w7.reduce((a, x) => a + x.kwh, 0);
  const fl = [];
  if (pvFc.err) fl.push(flag(esc(pvFc.err), true));
  if (pvFc.loading && !r.days.length) fl.push(flag("Wettervorhersage wird geladen …", true));
  if (ro) fl.push(flag(r.days.length ? "Gastzugang: Vorhersage vom letzten Öffnen durch den Eigentümer." : "Gastzugang: noch keine gespeicherte Vorhersage.", true));
  if (S.pvForecastError) fl.push(flag("Prognosen werden noch nicht gespeichert: SQL-Update v0.27 ausführen (docs/UPDATE_V27.sql). Die Anzeige funktioniert trotzdem.", true));
  if (!F.overall) fl.push(flag("Zu wenige Tage mit Anker- und Wetterdaten für einen Ertragsfaktor (mindestens 10).", true));
  $("pvf-flags").innerHTML = fl.join("");
  const band = x => x && x.lo != null ? `${nf(x.lo, 1)}–${nf(x.hi, 1)} kWh` : "";
  const acc = r.acc;
  $("pvf-kpis").innerHTML = kpi(d0 ? kwh(d0.kwh, 1) : "–", "Heute erwartet", d0 ? `${band(d0)}, ${nf(d0.rad, 1)} kWh/m² vorhergesagt` : "")
    + kpi(d1 ? kwh(d1.kwh, 1) : "–", "Morgen erwartet", d1 ? `${band(d1)}, ${nf(d1.rad, 1)} kWh/m²` : "")
    + kpi(w7.length ? kwh(s7) : "–", "Nächste 7 Tage", w7.length ? `Ø ${nf(s7 / w7.length, 1)} kWh pro Tag` : "")
    + kpi(acc.mape != null ? `± ${pct(acc.mape)}` : r.back.mape != null ? `± ${pct(r.back.mape)}` : "–", acc.mape != null ? "Trefferquote Prognose (Ø Abweichung)" : "Trefferquote Modell (Ø Abweichung)",
      (acc.n ? `Prognose: ${nf(acc.n)} Tage, insgesamt ${acc.bias >= 0 ? "+" : "−"}${pct(Math.abs(acc.bias))} ggü. Messung` : "Prognose: noch kein Tag mit Messung")
      + (r.back.mape != null ? `; Modell mit gemessenem Wetter ± ${pct(r.back.mape)} (${nf(r.back.n)} Tage)` : ""));
  const lab = r.days.map(x => `${["So","Mo","Di","Mi","Do","Fr","Sa"][new Date(x.d + "T12:00:00Z").getUTCDay()]} ${dde(x.d).slice(0, 6)}`);
  chart("pvf-days", { type: "bar", data: { labels: lab, datasets: [
    { label: "Erwartet kWh", data: r.days.map(x => x.kwh), backgroundColor: css("--sun"), order: 1 },
    { label: "Bandbreite", data: r.days.map(x => x.lo != null ? [x.lo, x.hi] : null), backgroundColor: `color-mix(in srgb, ${css("--sun")} 25%, transparent)`, grouped: false, order: 2 }] },
    options: { plugins: { tooltip: { callbacks: { label: c => c.datasetIndex === 1 ? `Bandbreite: ${nf(c.raw[0], 1)}–${nf(c.raw[1], 1)} kWh` : `Erwartet: ${nf(c.parsed.y, 1)} kWh (${nf(r.days[c.dataIndex].rad, 1)} kWh/m²)` } } },
      scales: { y: { beginAtZero: true, title: { display: true, text: "kWh" } } } } });
  // v0.28: Rückblick 30 Tage – Messung (Balken), Modell mit gemessenem Wetter (gestrichelt), gespeicherte Prognose (Punkte)
  const B = r.back.pairs, fcBy = Object.fromEntries(acc.pairs.map(x => [x.d, x.fc]));
  chart("pvf-acc", { type: "bar", data: { labels: B.map(x => dde(x.d).slice(0, 6)), datasets: [
    { label: "Gemessen kWh", data: B.map(x => x.act), backgroundColor: css("--sun"), order: 2 },
    { type: "line", label: "Modell (gemessenes Wetter)", data: B.map(x => x.model), borderColor: css("--muted"), backgroundColor: css("--muted"), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, order: 1 },
    { type: "line", label: "Prognose (Vorhersage)", data: B.map(x => fcBy[x.d] ?? null), borderColor: css("--panel"), backgroundColor: css("--grid"), pointRadius: 5, pointBorderWidth: 1.5, showLine: false, order: 0 }] },
    options: { plugins: { ebTotals: false, tooltip: numTip("kWh", 1) }, scales: { y: { beginAtZero: true, title: { display: true, text: "kWh" } } } } });
  const op = r.open;
  $("pvf-acc-note").innerHTML = `<p class="note">Gestrichelt: was das Modell mit dem <b>gemessenen</b> Wetter des Tages erwartet hätte (Faktor nur aus den Tagen davor) – zeigt, wie gut der Ertragsfaktor die Anlage trifft. Punkte: echte Prognosen, die vor dem Tag mit der Wettervorhersage erstellt wurden; der Abstand zwischen beiden ist der Fehler der Wettervorhersage. Tage unter 0,5 kWh zählen nicht. Messung bis ${dde(r.lastData)} (Anker-Daten).</p>`
    + (!acc.n && op ? `<p class="note">Erster echter Vergleich: ${dde(op.d)} (Prognose vom ${dde(op.made)}: ${kwh(op.kwh, 1)}), sobald die Anker-Daten dieses Tages importiert sind.</p>` : "");
  $("pvf-months").innerHTML = `<thead><tr><th class="l">Monat</th><th>Erwartet</th><th class="l">davon</th><th>Ertragsfaktor</th><th>typ. Einstrahlung/Tag</th><th>Vorjahr gemessen</th></tr></thead><tbody>${
    r.months.map(m => `<tr><td class="l">${monthLabel(m.k)}</td><td>${m.kwh != null ? kwh(m.kwh) : "–"}</td><td class="l" style="white-space:normal">${[m.measured ? `${kwh(m.measured)} gemessen` : "", m.fc ? `${kwh(m.fc)} Vorhersage` : "", m.typical ? `${kwh(m.typical)} typisch (${nf(m.nTyp)} Tage)` : ""].filter(Boolean).join(", ") || "–"}</td><td>${m.f != null ? nf(m.f, 2) : "–"}</td><td>${m.typDay != null ? `${nf(m.typDay, 2)} kWh/m²` : "–"}</td><td>${m.prevYear != null ? kwh(m.prevYear) : "–"}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td class="l">12 Monate</td><td>${kwh(r.months.reduce((a, m) => a + (m.kwh || 0), 0))}</td><td colspan="4"></td></tr></tfoot>`;
  const f30 = F.f30, mNow = F.month[today.slice(5, 7)];
  $("pvf-method").innerHTML = `<p class="note">Anlage für die Prognose: ${nf(r.kwpNow, 2)} kWp${r.stage ? ` (Stufe „${esc(r.stage.name || "")}“ seit ${dde(r.stage.from)}; die letzten 30 Tage zählen nur innerhalb dieser Stufe)` : ""}. Ertragsfaktor je kWp (kWh je kWp und kWh/m² Einstrahlung) diesen Monat ${mNow ? `${nf(mNow.f, 2)} aus ${nf(mNow.n)} gemessenen Tagen, Streuung ± ${pct(mNow.cv)}` : "noch ohne eigene Daten"}${f30 ? `; letzte 30 Tage ${nf(f30.f, 2)}` : ""}. Bandbreite = ± Streuung des Monats.
    Typische Einstrahlung: Ø der vollständigen Monate in deinen Wetterdaten. Nicht berücksichtigt: Abregelung bei vollem Speicher, Schnee, der geplante Ausbau (folgt später).</p>`;
}

function renderOvWeather() {
  const n = C.weatherNote(); if (!n || !n.cur.n) { $("ov-weather").textContent = ""; return; }
  const m = monthLabel(n.month);
  $("ov-weather").textContent = n.prev ? `${m} bis ${dde(A.dates[A.n - 1])}: ${n.cur.rad >= n.prev.rad ? pct(n.cur.rad / n.prev.rad - 1) + " mehr" : pct(1 - n.cur.rad / n.prev.rad) + " weniger"} Sonne als im Vorjahreszeitraum (${nf(n.cur.rad)} gegenüber ${nf(n.prev.rad)} kWh/m²), Ø ${deg(n.cur.t)} (Vorjahr ${deg(n.prev.t)}).`
    : `${m}: ${nf(n.cur.rad)} kWh/m² Sonneneinstrahlung, Ø ${deg(n.cur.t)}.`;
}

const diffDaysIso = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

/* ---------- Wärmepumpe laut Gerät (v0.11) ---------- */
let hpParsed = null, hpMsg = "";
function renderHpImport() {
  const n = (S.hp || []).length, rng = g => { const r = C.hpRows(g); return r.length ? `${r.length} (${r[0].ts.replace("T", " ")} bis ${r[r.length - 1].ts.replace("T", " ")})` : "0"; };
  $("hp-result").innerHTML = (S.hpError ? flag("Tabelle fehlt noch in Supabase: bitte <b>docs/UPDATE_V11.sql</b> im SQL Editor ausführen.") : "")
    + (hpParsed ? `<p class="note">Datei gelesen: ${hpParsed.month.n} Monate, ${hpParsed.day.n} Tage, ${hpParsed.hour.n} Stunden${hpParsed.skipped.empty ? `, ${hpParsed.skipped.empty} leere Zeilen übersprungen` : ""}.</p>
        <div class="row"><button type="button" id="hp-save">${nf(hpParsed.rows.length)} Zeilen speichern</button><button type="button" class="ghost" id="hp-cancel">Abbrechen</button></div>` : "")
    + (hpMsg ? `<p class="note">${hpMsg}</p>` : "")
    + `<p class="note">Gespeichert: Monate ${rng("month")}, Tage ${rng("day")}, Stunden ${rng("hour")}.</p>`;
}
function wireHpImport() {
  $("hp-file").addEventListener("change", async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try { hpParsed = parseHpCsv(await f.text()); hpMsg = ""; } catch (err) { hpParsed = null; hpMsg = esc(err.message); }
    renderHpImport();
  });
  $("hp-result").addEventListener("click", async e => {
    if (e.target.id === "hp-cancel") { hpParsed = null; $("hp-file").value = ""; renderHpImport(); }
    if (e.target.id !== "hp-save" || !hpParsed) return;
    e.target.disabled = true; hpMsg = "Speichert …"; 
    try {
      await store.saveHp(hpParsed.rows);
      const key = r => r.grain + "|" + r.ts, map = new Map((S.hp || []).map(r => [key(r), r]));
      hpParsed.rows.forEach(r => map.set(key(r), r)); S.hp = [...map.values()];
      hpMsg = `${nf(hpParsed.rows.length)} Zeilen gespeichert.`; hpParsed = null; $("hp-file").value = "";
      refreshCalc(); rerender();
    } catch (err) { hpMsg = "Speichern fehlgeschlagen: " + esc(err.message); renderHpImport(); }
  });
}
function renderHp() {
  // v0.13: Kennzahlen, Grafiken und Tabelle für den oben gewählten Zeitraum, Vergleich falls gewählt
  const { P, C: Cp } = currentPeriods(), all = C.hpMonths();
  const noData = () => { $("hp-kpis").innerHTML = ""; $("hp-tbl").innerHTML = ""; $("hp-day-note").textContent = "";
    chart("hp-month", { type: "bar", data: { labels: [], datasets: [] } }); chart("hp-day", { type: "bar", data: { labels: [], datasets: [] } }); };
  if (!all.length) { $("hp-flags").innerHTML = flag("Noch keine Gerätedaten: unter „Daten → Wärmepumpe: App-Export importieren“ die CSV-Datei hochladen.", true); noData(); return; }
  const p = C.hpPeriod(P.from, P.to), c = Cp ? C.hpPeriod(Cp.from, Cp.to) : null;
  if (!p) { $("hp-flags").innerHTML = flag(`Keine Gerätedaten im gewählten Zeitraum. Vorhanden: ${monthLabel(all[0].k)} bis ${monthLabel(all[all.length - 1].k)}.`, true); noData(); return; }
  const cov = q => q.days < q.total || q.estDays ? `Gerätedaten für ${nf(q.days)} von ${nf(q.total)} Tagen${q.estDays ? `, davon ${nf(q.estDays)} aus Monatswerten gleichmäßig verteilt` : ""}.` : "";
  $("hp-flags").innerHTML = [cov(p), c ? (cov(c) ? `Vergleich: ${cov(c)}` : "") : ""].filter(Boolean).map(t => flag(t, true)).join("")
    + (Cp && !c ? flag(`Für den Vergleichszeitraum (${esc(Cp.label)}) gibt es keine Gerätedaten.`, true) : "");
  const dhwDay = q => q.days ? q.elDhw / q.days : null, sh = q => q.el ? q.elDhw / q.el : null;
  const vs = (a, b, f, rel = true) => (c && b != null && a != null) ? ` · ${esc(Cp.label)}: ${f(b)}${rel && b ? ` (${a >= b ? "+" : "−"}${pct(Math.abs(a / b - 1))})` : ""}` : "";
  $("hp-kpis").innerHTML = kpi(kwh(p.el), "Strom Wärmepumpe", `${esc(P.label)}${p.aux ? `, davon Zuheizer ${kwh(p.aux)}` : ""}${vs(p.el, c?.el, kwh)}`)
    + kpi(kwh(p.heat), "Erzeugte Wärme", `Heizung ${kwh(p.heatHeat)}, Warmwasser ${kwh(p.heatDhw)}${vs(p.heat, c?.heat, kwh)}`)
    + kpi(p.cop != null ? nf(p.cop, 2) : "–", "Arbeitszahl", `Wärme ÷ Strom (ohne Kühlung)${vs(p.cop, c?.cop, v => nf(v, 2))}`)
    + kpi(nf(dhwDay(p), 1) + " kWh", "Warmwasser-Strom pro Tag", `Anteil am Strom ${pct(sh(p))}${vs(dhwDay(p), c ? dhwDay(c) : null, v => nf(v, 1) + " kWh")}`);
  const mFrom = P.from.slice(0, 7), mTo = P.to.slice(0, 7), months = all.filter(m => m.k >= mFrom && m.k <= mTo);
  const lab = months.map(m => monthLabel(m.k));
  chart("hp-month", { type: "bar", data: { labels: lab, datasets: [
    { label: "Heizung", data: months.map(m => m.elHeat), backgroundColor: css("--heat"), stack: "s", yAxisID: "y" },
    { label: "Warmwasser", data: months.map(m => m.elDhw), backgroundColor: css("--grid"), stack: "s", yAxisID: "y" },
    { label: "Kühlung", data: months.map(m => m.elCool), backgroundColor: css("--batt"), stack: "s", yAxisID: "y" },
    { type: "line", label: "Zähler", data: months.map(m => m.meter), borderColor: css("--ink"), backgroundColor: css("--ink"), borderDash: [2, 3], pointRadius: 2, yAxisID: "y" },
    { type: "line", label: "Arbeitszahl", data: months.map(m => m.cop), borderColor: css("--sun"), backgroundColor: css("--sun"), pointRadius: 2, yAxisID: "y1" }] },
    options: { plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.parsed.y, c.dataset.yAxisID === "y1" ? 2 : 0)}${c.dataset.yAxisID === "y1" ? "" : " kWh"}` } } },
      scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: "kWh" } }, y1: { position: "right", min: 0, grid: { drawOnChartArea: false }, title: { display: true, text: "Arbeitszahl" } } } } });
  // Tage: ganzer Zeitraum bis 92 Tage, sonst die letzten 90 Tage des Zeitraums mit Daten
  const dEnd = p.to < P.to ? p.to : P.to, dFrom = diffDaysIso(P.from, P.to) <= 92 ? P.from : addDaysIso(dEnd, -89);
  const days = C.hpDayRows(dFrom, dEnd);
  $("hp-day-note").textContent = days.length ? `(${dde(days[0].d)} bis ${dde(days[days.length - 1].d)}${days.some(x => x.est) ? ", teils aus Monatswerten" : ""})` : "(keine Tageswerte)";
  const one = x => ({ ...x, s: hpSumOne(x) });
  const dd = days.map(one);
  chart("hp-day", { type: "bar", data: { labels: dd.map(x => dde(x.d).slice(0, 6)), datasets: [
    { label: "Heizung", data: dd.map(x => x.s.elHeat), backgroundColor: dd.map(x => x.est ? css("--loss") : css("--heat")), stack: "s", yAxisID: "y" },
    { label: "Warmwasser", data: dd.map(x => x.s.elDhw), backgroundColor: dd.map(x => x.est ? css("--grid-soft") : css("--grid")), stack: "s", yAxisID: "y" },
    { type: "line", label: "Außentemperatur", data: dd.map(x => C.W[x.d]?.t ?? x.t_out), borderColor: css("--sun"), backgroundColor: css("--sun"), pointRadius: 0, yAxisID: "y1" }] },
    options: { plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.parsed.y, 1)} ${c.dataset.yAxisID === "y1" ? "°C" : "kWh"}`,
      footer: items => dd[items[0]?.dataIndex]?.est ? "aus Monatswert gleichmäßig verteilt" : "" } } },
      scales: { x: { stacked: true, ticks: { maxTicksLimit: 12 } }, y: { stacked: true, title: { display: true, text: "kWh" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "°C" } } } } });
  $("hp-tbl").innerHTML = `<thead><tr><th>Monat</th><th>Strom</th><th>Heizung</th><th>Warmwasser</th><th>Zuheizer</th><th>Wärme</th><th>Arbeitszahl</th><th>Gradtage</th><th>Heizung je Gradtag</th><th>Zähler</th><th>Ø außen</th></tr></thead><tbody>${
    [...months].reverse().map(m => `<tr><td>${monthLabel(m.k)}${m.partial ? " <span class=\"pill\">bis " + dde(C.hpRows("day").filter(d => d.ts.startsWith(m.k)).pop()?.ts || "") + "</span>" : ""}</td><td>${kwh(m.el)}</td><td>${nf(m.elHeat)}</td><td>${nf(m.elDhw)}</td><td>${m.aux ? nf(m.aux, 1) : "–"}</td><td>${kwh(m.heat)}</td><td>${m.cop != null ? nf(m.cop, 2) : "–"}</td><td>${m.gt != null ? nf(m.gt) : "–"}</td><td>${m.heatPerGt != null ? nf(m.heatPerGt, 2) + " kWh" : "–"}</td><td>${m.meter != null ? kwh(m.meter) : "–"}</td><td>${deg(m.tOut)}</td></tr>`).join("")}</tbody>`;
}

// v0.69: Kennzahlen Tavascan oben (gesamt oder Zeitraum mit Vergleich): km, geladen, Ø Ladepreis, Ø Verbrauch aus den Abschnitten
function renderLogKpis(PS) {
  const kd = C.kmDaily("tavascan"), M = C.evConsumption(), ok = M.segs.filter(g => !g.out);
  const st = (inR) => { const km = Object.entries(kd).filter(([d]) => inR(d)).reduce((a, [, v]) => a + v, 0);
    const ch = S.charges.filter(x => !x.g && inR(x.d)), kW = ch.reduce((a, b) => a + (+b.k || 0), 0), cE = ch.reduce((a, b) => a + (+b.e || 0), 0);
    const sg = ok.filter(g => inR(g.to)), sk = sg.reduce((a, g) => a + g.km, 0), sw = sg.reduce((a, g) => a + g.kwh, 0);
    return { km, n: ch.length, kW, cE, price: kW ? cE / kW : null, c100: sk ? sw / sk * 100 : null, segs: sg.length, est: sg.some(g => g.est) }; };
  const a = st(PS.inP), c = PS.Cp ? st(PS.inC) : null, lab = PS.Cp?.label, scope = PS.all ? "gesamt" : "im Zeitraum";
  const vs = (x, y, f) => c ? vsTxt(x, y, f, lab) : "";
  $("lg-kpis").innerHTML =
    kpi(`${nf(Math.round(a.km))} km`, `Tavascan gefahren ${scope}`, `aus Kilometerständen, zwischen zwei Ständen verteilt` + vs(a.km, c?.km, v => `${nf(Math.round(v))} km`))
    + kpi(`${nf(a.kW, 1)} kWh`, `geladen ${scope}`, `${eur(a.cE, 2)} · ${nf(a.n)} Ladung${a.n === 1 ? "" : "en"} (ohne Fremdladungen)` + vs(a.cE, c?.cE, v => eur(v, 2)))
    + kpi(a.price != null ? `${nf(a.price, 3)} €/kWh` : "–", `Ø Ladepreis ${scope}`, `zu Hause und öffentlich` + vs(a.price, c?.price, v => `${nf(v, 3)} €/kWh`))
    + kpi(a.c100 != null ? `${a.est ? "≈ " : ""}${nf(a.c100, 1)} kWh` : "–", `Ø Verbrauch je 100 km ${scope}`, (a.segs ? `${nf(a.segs)} Abschnitt${a.segs === 1 ? "" : "e"} zwischen Ladungen, im Akku` : "noch kein Abschnitt (zwei Ladungen mit Kilometerstand)") + vs(a.c100, c?.c100, v => `${nf(v, 1)} kWh`));
}
/* ---------- Tanken & Laden im gewählten Zeitraum (v0.16) ---------- */
const vsTxt = (a, b, f, label) => (b == null || a == null) ? "" : ` · ${esc(label)}: ${f(b)}${b ? ` (${a >= b ? "+" : "−"}${pct(Math.abs(a / b - 1))})` : ""}`;
function renderLogPeriod(PS) {
  const { P, Cp } = PS, fs = C.fuelStatsIn(P.from, P.to), fc = Cp ? C.fuelStatsIn(Cp.from, Cp.to) : null;
  renderLogKpis(PS);
  $("lg-leon-kpis").innerHTML =
    kpi(fs.l100 ? nf(fs.l100, 2) + " l" : "–", "Ø Verbrauch je 100 km", (fs.intervals.length ? `${fs.intervals.length} Volltank-Intervalle im Zeitraum` : "Keine Volltank-Intervalle im Zeitraum") + (Cp ? vsTxt(fs.l100, fc.l100, v => nf(v, 2) + " l", Cp.label) : "")) +
    kpi(fs.avgPrice ? nf(fs.avgPrice, 3) + " €/l" : "–", "Ø Spritpreis im Zeitraum", `${nf(fs.L, 1)} l getankt` + (Cp ? vsTxt(fs.avgPrice, fc.avgPrice, v => nf(v, 3) + " €/l", Cp.label) : "")) +
    kpi(eur(fs.E, 2), "Tankkosten im Zeitraum", `${fs.n} Einträge, ${esc(P.label)}` + (Cp ? vsTxt(fs.E, fc.E, v => eur(v, 2), Cp.label) : ""));
  const all = fuelStats(), ivMap = new Map(all.intervals.map(iv => [iv.to, iv]));
  const fr = S.fuel.map((x, i) => ({ ...x, i })).filter(x => PS.inP(x.d)).sort((a, b) => b.d.localeCompare(a.d));
  $("fu-tbl").innerHTML = fr.length ? `<thead><tr><th>Datum</th><th>km</th><th>Liter</th><th>Betrag</th><th>€/l</th><th class="l">Sorte</th><th>voll</th><th>l/100 km</th><th></th></tr></thead><tbody>${
    fr.map(x => { if (isLE("fuel", x.i)) return fuelEditRow(x); const iv = ivMap.get(S.fuel[x.i]); return `<tr><td>${dde(x.d)}</td><td>${nf(x.km)}</td><td>${nf(x.l, 2)}</td><td>${eur(x.e, 2)}</td><td>${nf(x.e / x.l, 3)}</td><td class="l">${esc(x.s)}</td><td>${x.full ? "ja" : "nein"}</td><td>${iv ? nf(iv.l100, 2) : ""}</td><td style="white-space:nowrap">${leBtn("fuel",x.i)}<button class="x" data-del-fu="${x.i}" aria-label="Löschen">×</button></td></tr>`; }).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">Keine Tankvorgänge im Zeitraum.</td></tr></tbody>`;
  const cr = S.charges.map((x, i) => ({ ...x, i })).filter(x => PS.inP(x.d)).sort((a, b) => b.d.localeCompare(a.d));
  $("ch-tbl").innerHTML = cr.length ? `<thead><tr><th>Datum</th><th>km</th><th>kWh</th><th>Betrag</th><th>€/kWh</th><th>Akku %</th><th class="l">Ort</th><th></th></tr></thead><tbody>${
    cr.map(x => isLE("charge", x.i) ? chargeEditRow(x) : `<tr><td>${dde(x.d)}</td><td>${x.km ? nf(x.km) : "–"}</td><td>${nf(x.k, 1)}${x.du ? `<br><span class="note">${durTxt(x.du)} · ${nf(x.k / (x.du / 60), 1)} kW</span>` : ""}${x.sol != null ? `<br><span class="note">Solar ${nf(x.sol, x.sol < 1 ? 3 : 1)} kWh</span>` : ""}</td><td>${eur(x.e, 2)}</td><td>${x.k ? nf(x.e / x.k, 3) : "–"}</td><td>${socTxt(x)}</td><td class="l">${esc(x.o)}${x.g?" · <b>Fremdladung</b> (Betrag erhalten)":""}${x.n?`<br><span class="note">${esc(x.n)}</span>`:""}</td><td style="white-space:nowrap">${leBtn("charge",x.i)}<button class="x" data-del-ch="${x.i}" aria-label="Löschen">×</button></td></tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="l" style="color:var(--muted)">Keine Ladevorgänge im Zeitraum.</td></tr></tbody>`;
}
function renderCarPeriodKpis(car, kd, items, PS) {
  const { P, Cp } = PS, lease = car === "leon" ? S.cars.ice.rate : S.cars.ev.rate;
  const sum = (f, t) => { const km = Object.entries(kd).filter(([d]) => d >= f && d <= t).reduce((s, [, v]) => s + v, 0);
    const span = Object.keys(kd).filter(d => d >= f && d <= t).length, cost = items.filter(x => x.d >= f && x.d <= t).reduce((s, x) => s + x.e, 0);
    return { km, span, cost, perKm: km ? cost / km * 100 : null, perKmL: km ? (cost + lease * span / 30.4375) / km * 100 : null }; };
  const a = sum(P.from, P.to), c = Cp ? sum(Cp.from, Cp.to) : null, L = Cp ? Cp.label : "";
  $("lg-car-kpis").innerHTML =
    kpi(a.km ? nf(a.km) + " km" : "–", "Gefahren im Zeitraum", (a.km ? esc(P.label) : "Kilometerstände fehlen") + (c ? vsTxt(a.km, c.km, v => nf(v) + " km", L) : "")) +
    kpi(eur(a.cost, 0), "Kosten ohne Leasing", "Sprit bzw. Laden und Fahrzeugbuch" + (c ? vsTxt(a.cost, c.cost, v => eur(v, 0), L) : "")) +
    kpi(a.perKm != null ? nf(a.perKm, 1) + " ct" : "–", "Je km ohne Leasing", c ? vsTxt(a.perKm, c.perKm, v => nf(v, 1) + " ct", L).replace(/^ · /, "") : "") +
    kpi(a.perKmL != null ? nf(a.perKmL, 1) + " ct" : "–", "Je km mit Leasing", `Leasing ${eur(lease, 2)} pro Monat, anteilig für ${nf(a.span)} Tage mit Kilometerdaten`);
}

/* ---------- Tagesprofil Wärmepumpe aus Stundenwerten (v0.19) ---------- */
// v0.26: Auswahl nur bis zum nächsten App-Start; beim Start der neueste Tag mit Stundenwerten, ohne Vergleich
const hpdSel = { a: null, b: "" };
function renderHpDay() {
  const days = C.hpHourDays();
  if (!days.length) { $("hpd-a").innerHTML = ""; $("hpd-b").innerHTML = ""; $("hpd-tbl").innerHTML = "";
    $("hpd-flags").innerHTML = flag("Noch keine Stundenwerte: in der Wärmepumpen-App den Export „letzte 3 Tage“ wählen und unter „Daten“ hochladen.", true);
    chart("hp-hours", { type: "bar", data: { labels: [], datasets: [] } }); return; }
  const a = days.includes(hpdSel.a) ? hpdSel.a : days[days.length - 1], b = days.includes(hpdSel.b) && hpdSel.b !== a ? hpdSel.b : "";
  const opt = d => `<option value="${d}">${dde(d)}</option>`;
  $("hpd-a").innerHTML = [...days].reverse().map(opt).join(""); $("hpd-a").value = a;
  $("hpd-b").innerHTML = `<option value="">kein Vergleich</option>` + [...days].reverse().filter(d => d !== a).map(opt).join(""); $("hpd-b").value = b;
  const A_ = C.hpDayProfile(a), B_ = b ? C.hpDayProfile(b) : null;
  // v0.26: Referenz Ø der letzten 7 vollständigen Tage vor dem gewählten Tag (ohne Desinfektionstage), gleiche Stunden wie der Tag
  const hrsA = A_.n < 24 ? new Set(A_.hours.map((r, h) => r ? h : null).filter(h => h != null)) : null, R_ = C.hpDayAverage(a, 7, hrsA);
  $("hpd-flags").innerHTML = [A_, B_].filter(Boolean).filter(x => x.n < 24).map(x => flag(`${dde(x.d)}: nur ${x.n} von 24 Stunden im Export.`, true)).join("");
  const lab = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")} h`), val = (p, f) => p.hours.map(r => r ? (+r[f] || 0) : null);
  const ds = [];
  const bars = (p, st, alpha) => [["Heizung", r => r ? (+r.el_heat || 0) : null, "--heat"], ["Warmwasser", r => r ? (+r.el_dhw || 0) : null, "--grid"], ["Zuheizer", r => r ? (+r.el_aux || 0) : null, "--warn"]]
    .forEach(([l, f, c]) => ds.push({ label: `${l} ${dde(p.d).slice(0, 6)}`, data: p.hours.map(f), backgroundColor: alpha ? `color-mix(in srgb, ${css(c)} 45%, transparent)` : css(c), stack: st, yAxisID: "y" }));
  bars(A_, "a", false); if (B_) bars(B_, "b", true);
  const line = (p, f, l, c, dash, hidden) => ds.push({ type: "line", label: `${l} ${dde(p.d).slice(0, 6)}`, data: p.hours.map(r => r && r[f] != null ? +r[f] : null), borderColor: css(c), backgroundColor: css(c), pointRadius: 0, borderWidth: 2, yAxisID: "y1", spanGaps: true, ...(dash ? { borderDash: [5, 4] } : {}), ...(hidden ? { hidden: true } : {}) });
  line(A_, "t_dhw", "Warmwasser °C", "--batt", false); line(A_, "t_out", "Außen °C", "--sun", false); line(A_, "t_flow", "Vorlauf °C", "--muted", false, true);
  if (B_) { line(B_, "t_dhw", "Warmwasser °C", "--batt", true); line(B_, "t_out", "Außen °C", "--sun", true); }
  if (R_) { const g = css("--muted");
    ds.push({ type: "line", label: `Ø Strom (${R_.n} Tage)`, data: R_.elH, borderColor: g, backgroundColor: g, pointRadius: 0, borderWidth: 2, borderDash: [6, 4], yAxisID: "y", stack: "avg", spanGaps: true });
    ds.push({ type: "line", label: `Ø Warmwasser °C (${R_.n} Tage)`, data: R_.tDhwH, borderColor: g, backgroundColor: g, pointRadius: 0, borderWidth: 1.5, borderDash: [2, 3], yAxisID: "y1", spanGaps: true }); }
  chart("hp-hours", { type: "bar", data: { labels: lab, datasets: ds },
    options: { plugins: { ebTotals: false, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${nf(c.parsed.y, 1)} ${c.dataset.yAxisID === "y1" ? "" : "kWh"}` } } },
      scales: { x: { stacked: true, ticks: { maxTicksLimit: 12 } }, y: { stacked: true, title: { display: true, text: "kWh Strom" } }, y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "°C" } } } } });
  const hh = h => `${String(h).padStart(2, "0")}:00`;
  const loads = p => p.loads.length ? p.loads.map(l => `${hh(l.from)}${l.to > l.from ? "–" + hh(l.to + 1) : ""} (${nf(l.kwh, 1)} kWh)`).join(", ") : "keine";
  const rows = [
    ["Strom gesamt", p => kwh(p.el, 1)], ["davon Heizung", p => kwh(p.elHeat, 1)], ["davon Warmwasser", p => kwh(p.elDhw, 1)],
    ["Zuheizer", p => p.aux >= 0.05 ? `<b>${kwh(p.aux, 1)}</b>` : "nein"], ["Erzeugte Wärme", p => kwh(p.heat, 1)], ["Arbeitszahl", p => p.cop != null ? nf(p.cop, 2) : "–"],
    ["Warmwasser-Ladungen", p => `${p.loads.length}: ${loads(p)}`],
    ["Höchste Warmwassertemperatur", p => p.peakDhw ? `${nf(p.peakDhw.t, 1)} °C um ${hh(p.peakDhw.h)}${p.disinfection ? " – Desinfektion/Hochtemperatur" : ""}` : "–"],
    ["Laufstunden", p => `${p.runH} h`], ["Außentemperatur", p => p.tOutMin != null ? `${nf(p.tOutMin, 1)} bis ${nf(p.tOutMax, 1)} °C` : "–"],
    ["Stunden im Export", p => `${p.n} von 24`]];
  const avg = R_ ? [kwh(R_.el, 1), kwh(R_.elHeat, 1), kwh(R_.elDhw, 1), R_.aux >= 0.05 ? kwh(R_.aux, 1) : "nein", kwh(R_.heat, 1), R_.cop != null ? nf(R_.cop, 2) : "–",
    R_.loads != null ? `Ø ${nf(R_.loads, 1)}` : "–", R_.peak != null ? `Ø ${nf(R_.peak, 1)} °C` : "–", R_.runH != null ? `Ø ${nf(R_.runH, 1)} h` : "–",
    R_.tOutMin != null ? `${nf(R_.tOutMin, 1)} bis ${nf(R_.tOutMax, 1)} °C` : "–", hrsA ? `gleiche ${A_.n} Stunden` : "24 von 24"] : null;
  $("hpd-tbl").innerHTML = `<thead><tr><th class="l">Auswertung</th><th class="l">${dde(a)}</th>${B_ ? `<th class="l">${dde(b)}</th>` : ""}${R_ ? `<th class="l">Ø ${R_.n} Tage</th>` : ""}</tr></thead><tbody>${
    rows.map(([l, f], i) => `<tr><td class="l">${l}</td><td class="l" style="white-space:normal">${f(A_)}</td>${B_ ? `<td class="l" style="white-space:normal">${f(B_)}</td>` : ""}${avg ? `<td class="l" style="white-space:normal;color:var(--muted)">${avg[i]}</td>` : ""}</tr>`).join("")}</tbody>`;
  $("hpd-ref").innerHTML = R_ ? `<p class="note">Ø (grau gestrichelt): ${R_.n} vollständige Tage vor dem ${dde(a)} (${dde(R_.days[R_.days.length - 1])}–${dde(R_.days[0])})${R_.skipped.length ? `, ohne Desinfektionstage ${R_.skipped.map(dde).join(", ")}` : ""}${hrsA ? `; Tabelle nur für die ${A_.n} Stunden, die der ${dde(a)} enthält` : ""}.</p>`
    : `<p class="note">Für einen Durchschnitt fehlen vollständige Tage (24 Stunden) vor dem ${dde(a)}.</p>`;
}
