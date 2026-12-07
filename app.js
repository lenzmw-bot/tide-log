/* Tide Log: fishing diary. Local-first; optional shared sync (see sync.js). */
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const H=3600e3, MIN=60e3;
const SPECIES=["Snapper","Kahawai","Trevally","Gurnard","John Dory","Kingfish","Tarakihi","Flounder","Parore","Mullet","Shark"];
const DEFAULT_PIN={lat:-35.8366,lon:174.4889}; // Marsden Point
const ls={get:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};

/* ---------- storage (IndexedDB, falls back to memory) ---------- */
let dbp=null;
function idb(){if(dbp)return dbp;dbp=new Promise((res,rej)=>{try{const r=indexedDB.open('tidelog',1);r.onupgradeneeded=()=>r.result.createObjectStore('catches',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}catch(e){rej(e)}});return dbp}
const mem=new Map();
async function putLocal(c){try{const d=await idb();await new Promise((res,rej)=>{const t=d.transaction('catches','readwrite');t.objectStore('catches').put(c);t.oncomplete=res;t.onerror=()=>rej(t.error)})}catch{mem.set(c.id,c)}}
async function all(){try{const d=await idb();return await new Promise(res=>{const r=d.transaction('catches').objectStore('catches').getAll();r.onsuccess=()=>res(r.result)})}catch{return[...mem.values()]}}
const live=async()=>(await all()).filter(c=>!c.deleted);
const hooks={push:null}; // set by sync.js
async function put(c){c.updated=Date.now();await putLocal(c);if(hooks.push)hooks.push(c).catch(()=>{})}
async function del(c){c.deleted=true;c.photo=null;await put(c)}

/* ---------- astronomy (after SunCalc, V. Agafonkin, BSD-2) ---------- */
const rad=Math.PI/180,dayMs=864e5,J1970=2440588,J2000=2451545,ob=rad*23.4397;
const {sin,cos,tan,asin,atan2,acos,PI}=Math;
const toDays=t=>t/dayMs-0.5+J1970-J2000;
const ra=(l,b)=>atan2(sin(l)*cos(ob)-tan(b)*sin(ob),cos(l));
const dec=(l,b)=>asin(sin(b)*cos(ob)+cos(b)*sin(ob)*sin(l));
const alt=(h,phi,d)=>asin(sin(phi)*sin(d)+cos(phi)*cos(d)*cos(h));
const sid=(d,lw)=>rad*(280.16+360.9856235*d)-lw;
function sunC(d){const M=rad*(357.5291+0.98560028*d);const L=M+rad*(1.9148*sin(M)+0.02*sin(2*M)+0.0003*sin(3*M))+rad*102.9372+PI;return{dec:dec(L,0),ra:ra(L,0)}}
function moonC(d){const L=rad*(218.316+13.176396*d),M=rad*(134.963+13.064993*d),F=rad*(93.272+13.229350*d);const l=L+rad*6.289*sin(M),b=rad*5.128*sin(F);return{ra:ra(l,b),dec:dec(l,b),dist:385001-20905*cos(M)}}
function moonAlt(t,lat,lon){const d=toDays(t),c=moonC(d);return alt(sid(d,rad*-lon)-c.ra,rad*lat,c.dec)/rad}
function sunAlt(t,lat,lon){const d=toDays(t),c=sunC(d);return alt(sid(d,rad*-lon)-c.ra,rad*lat,c.dec)/rad}
function moonIllum(t){const d=toDays(t),s=sunC(d),m=moonC(d),sd=149598000;const ph=acos(sin(s.dec)*sin(m.dec)+cos(s.dec)*cos(m.dec)*cos(s.ra-m.ra));const inc=atan2(sd*sin(ph),m.dist-sd*cos(ph));const ang=atan2(cos(s.dec)*sin(s.ra-m.ra),sin(s.dec)*cos(m.dec)-cos(s.dec)*sin(m.dec)*cos(s.ra-m.ra));return{frac:(1+cos(inc))/2,phase:0.5+0.5*inc*(ang<0?-1:1)/PI}}
const PHASES=["New moon","Waxing crescent","First quarter","Waxing gibbous","Full moon","Waning gibbous","Last quarter","Waning crescent"];
const phaseName=p=>PHASES[Math.round(p*8)%8];
function solunar(t,lat,lon){
  const ev=[],a=[];for(let x=t-16*H;x<=t+16*H;x+=5*MIN)a.push([x,moonAlt(x,lat,lon),sunAlt(x,lat,lon)]);
  for(let i=1;i<a.length-1;i++){const m=a[i][1];
    if(m>a[i-1][1]&&m>=a[i+1][1])ev.push({t:a[i][0],k:'major',n:'Moon overhead'});
    if(m<a[i-1][1]&&m<=a[i+1][1])ev.push({t:a[i][0],k:'major',n:'Moon underfoot'})}
  for(let i=1;i<a.length;i++){
    if((a[i-1][1]-0.133)*(a[i][1]-0.133)<0)ev.push({t:a[i][0],k:'minor',n:a[i][1]>0.133?'Moonrise':'Moonset'});
    if((a[i-1][2]+0.833)*(a[i][2]+0.833)<0)ev.push({t:a[i][0],k:'sun',n:a[i][2]>-0.833?'Sunrise':'Sunset'})}
  ev.sort((p,q)=>p.t-q.t);
  const maj=ev.find(e=>e.k==='major'&&Math.abs(e.t-t)<=H),mnr=ev.find(e=>e.k==='minor'&&Math.abs(e.t-t)<=30*MIN),sunE=ev.find(e=>e.k==='sun'&&Math.abs(e.t-t)<=H);
  const il=moonIllum(t);
  return{period:maj?'Major':mnr?'Minor':'None',near:(maj||mnr)?.n||'',light:sunE?(sunE.n==='Sunrise'?'Dawn':'Dusk'):(sunAlt(t,lat,lon)>0?'Day':'Night'),
    phase:+il.phase.toFixed(3),illum:Math.round(il.frac*100),phaseName:phaseName(il.phase),events:ev};
}

/* ---------- tides: LINZ tables (default Marsden Point), Open-Meteo model as fallback ---------- */
function nzOffset(t){const p=Object.fromEntries(new Intl.DateTimeFormat('en-NZ',{timeZone:'Pacific/Auckland',hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(new Date(t)).map(x=>[x.type,x.value]));return Date.UTC(+p.year,p.month-1,+p.day,+p.hour,+p.minute)-Math.floor(t/MIN)*MIN}
function nzToUtc(y,m,d,hh,mm){const g=Date.UTC(y,m-1,d,hh,mm);let u=g-nzOffset(g);u=g-nzOffset(u);return u}
function parseLinz(txt){const out=[];
  for(const line of txt.split(/\r?\n/)){const c=line.split(',').map(s=>s.trim().replace(/^"|"$/g,''));
    const d=+c[0],m=+c[2],y=+c[3];if(!(d>=1&&d<=31&&m>=1&&m<=12&&y>2000))continue;
    for(let i=4;i+1<c.length;i+=2){const tm=c[i],h=parseFloat(c[i+1]);if(!/^\d{1,2}:\d{2}$/.test(tm)||!Number.isFinite(h))continue;const[hh,mm]=tm.split(':').map(Number);out.push({t:nzToUtc(y,m,d,hh,mm),h})}}
  out.sort((a,b)=>a.t-b.t);
  out.forEach((e,i)=>{const n=out[i+1]||out[i-1];e.k=n&&e.h>n.h?'High':'Low'});return out}
let PORTS=null;const portData=new Map();
async function ports(){if(PORTS)return PORTS;try{PORTS=await(await fetch('tides/index.json',{cache:'no-cache'})).json()}catch{PORTS=[]}return PORTS}
const km=(a,b,c,d)=>Math.hypot(a-c,(b-d)*cos(a*rad))*111.2;
async function pickPort(lat,lon){const ps=(await ports()).filter(p=>Object.keys(p.files||{}).length);if(!ps.length)return null;
  const mp=ps.find(p=>p.default)||ps[0];
  if(km(lat,lon,mp.lat,mp.lon)<=30)return mp; // whole of Whangārei Harbour and Bream Bay use Marsden Point
  let best=mp,bd=km(lat,lon,mp.lat,mp.lon);for(const p of ps){const d=km(lat,lon,p.lat,p.lon);if(d<bd){bd=d;best=p}}return bd<=60?best:null}
async function linzExtremes(port,t){const out=[];for(const y of new Set([new Date(t-2*dayMs).getUTCFullYear(),new Date(t+2*dayMs).getUTCFullYear()])){const f=port.files[y];if(!f)continue;
  if(!portData.has(f))portData.set(f,fetch('tides/'+encodeURIComponent(f)).then(r=>{if(!r.ok)throw new Error('missing table');return r.text()}).then(parseLinz));out.push(...await portData.get(f))}
  return out.filter(e=>Math.abs(e.t-t)<2*dayMs)}
const cosH=(p,n,t)=>{const f=(t-p.t)/(n.t-p.t);return p.h+(n.h-p.h)*(1-cos(PI*f))/2};
function tideAt(ex,t,src){const prev=[...ex].reverse().find(e=>e.t<=t),next=ex.find(e=>e.t>t);if(!prev||!next)throw new Error('no tide data for this time');
  const f=(t-prev.t)/(next.t-prev.t),rising=next.k==='High';
  const stage=f<1/6?prev.k:f>5/6?next.k:(rising?(f<.5?'Early rising':'Late rising'):(f<.5?'Early falling':'Late falling'));
  const curve=[];for(let x=t-13*H;x<=t+13*H;x+=20*MIN){const p=[...ex].reverse().find(e=>e.t<=x),n=ex.find(e=>e.t>x);if(p&&n)curve.push([x,+cosH(p,n,x).toFixed(2)])}
  return{h:+cosH(prev,next,t).toFixed(2),state:rising?'Rising':'Falling',stage,prev,next,range:+Math.abs(next.h-prev.h).toFixed(2),src,curve,ex:ex.filter(e=>Math.abs(e.t-t)<14*H)}}
function extremes(ts,vs){const e=[];for(let i=1;i<vs.length-1;i++){const a=vs[i-1],b=vs[i],c=vs[i+1];if(a==null||b==null||c==null)continue;
  const hi=b>a&&b>=c,lo=b<a&&b<=c;if(!hi&&!lo)continue;const den=a-2*b+c,off=den?0.5*(a-c)/den:0;
  e.push({t:ts[i]+off*(ts[i+1]-ts[i]),h:+(b-0.25*(a-c)*off).toFixed(2),k:hi?'High':'Low'})}return e}
const ymd=t=>new Date(t).toISOString().slice(0,10);
async function getJSON(u){const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}
async function tide(t,lat,lon){
  const port=await pickPort(lat,lon);
  if(port){try{return tideAt(await linzExtremes(port,t),t,'LINZ '+port.name)}catch(e){}}
  const j=await getJSON(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=sea_level_height_msl&timeformat=unixtime&timezone=GMT&cell_selection=sea&start_date=${ymd(t-26*H)}&end_date=${ymd(t+26*H)}`);
  return tideAt(extremes(j.hourly.time.map(x=>x*1000),j.hourly.sea_level_height_msl),t,'Open-Meteo model (estimate)')}

/* ---------- weather: 48 h pressure trend ---------- */
function interp(ts,vs,t){for(let i=1;i<ts.length;i++)if(ts[i]>=t){if(vs[i-1]==null||vs[i]==null)return vs[i]??vs[i-1];return vs[i-1]+(vs[i]-vs[i-1])*(t-ts[i-1])/(ts[i]-ts[i-1])}return null}
async function weather(t,lat,lon){
  const q=`latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=pressure_msl,wind_speed_10m,wind_direction_10m,temperature_2m,cloud_cover&timeformat=unixtime&timezone=GMT&start_date=${ymd(t-50*H)}&end_date=${ymd(t+2*H)}`;
  let j;try{j=await getJSON('https://api.open-meteo.com/v1/forecast?'+q)}catch{j=await getJSON('https://archive-api.open-meteo.com/v1/archive?'+q)}
  const ts=j.hourly.time.map(x=>x*1000),h=j.hourly,P=x=>interp(ts,h.pressure_msl,x);
  const p=P(t),p48=P(t-48*H),p3=P(t-3*H);if(p==null||p48==null)throw new Error('no pressure data');
  const d48=p-p48,series=[];for(let k=48;k>=0;k--)series.push(+(P(t-k*H)??NaN).toFixed(1));
  return{pres:{now:+p.toFixed(1),d48:+d48.toFixed(1),d3:+(p-p3).toFixed(1),trend:d48>2?'Rising':d48<-2?'Falling':'Steady',series},
    wx:{wind:Math.round(interp(ts,h.wind_speed_10m,t)),dir:Math.round(interp(ts,h.wind_direction_10m,t)),temp:+interp(ts,h.temperature_2m,t).toFixed(1),cloud:Math.round(interp(ts,h.cloud_cover,t))}}}
async function conditions(t,lat,lon){
  const out={sol:solunar(t,lat,lon),fetchedAt:Date.now(),errors:[]};
  const[w,td]=await Promise.allSettled([weather(t,lat,lon),tide(t,lat,lon)]);
  if(w.status==='fulfilled')Object.assign(out,w.value);else out.errors.push('pressure: '+w.reason.message);
  if(td.status==='fulfilled')out.tide=td.value;else out.errors.push('tide: '+td.reason.message);
  return out}

/* ---------- formatting ---------- */
const fT=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const fD=t=>new Date(t).toLocaleDateString([],{weekday:'short',day:'numeric',month:'short',...(new Date(t).getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});
const dur=ms=>{const m=Math.round(Math.abs(ms)/MIN);return(m>=60?Math.floor(m/60)+' h ':'')+(m%60)+' min'};
const sgn=v=>(v>0?'+':v<0?'−':'±')+Math.abs(v).toFixed(1);
const compass=d=>["N","NE","E","SE","S","SW","W","NW"][Math.round(d/45)%8];
function chips(c){const x=c.cond||{},o=[];
  if(x.tide)o.push([x.tide.stage+' tide',0]);
  if(x.sol)o.push([x.sol.phaseName,0],[x.sol.period==='None'?'No solunar period':x.sol.period+' period',x.sol.period!=='None'],[x.sol.light,x.sol.light==='Dawn'||x.sol.light==='Dusk']);
  if(x.pres)o.push(['Pressure '+x.pres.trend.toLowerCase()+' '+sgn(x.pres.d48)+' hPa',0]);
  if(x.wx)o.push([x.wx.wind+' km/h '+compass(x.wx.dir),0]);
  return'<div class="chips">'+o.map(([s,h])=>`<span class="chip${h?' hot':''}">${esc(s)}</span>`).join('')+'</div>'}

/* ---------- charts ---------- */
function tideChart(svg,curve,ex,t,label){const W=svg.clientWidth||320,Hh=svg.clientHeight||130;if(!curve?.length){svg.innerHTML=`<text x="8" y="60" fill="currentColor" font-size="14">Tide curve unavailable</text>`;return}
  const x0=curve[0][0],x1=curve[curve.length-1][0],vs=curve.map(p=>p[1]),lo=Math.min(...vs)-.15,hi=Math.max(...vs)+.15;
  const X=x=>(x-x0)/(x1-x0)*W,Y=v=>16+(1-(v-lo)/(hi-lo))*(Hh-42);
  const d=curve.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1)).join('');
  const lab=ex.filter(e=>e.t>x0+H&&e.t<x1-H).map(e=>`<circle cx="${X(e.t)}" cy="${Y(e.h)}" r="3" fill="var(--sea2)"/><text x="${Math.min(Math.max(X(e.t),52),W-52)}" y="${Y(e.h)-7}" text-anchor="middle" font-size="12" fill="currentColor">${e.k} ${fT(e.t)} · ${e.h} m</text>`).join('');
  svg.innerHTML=`<path d="${d}L${X(x1)} ${Hh-18}L0 ${Hh-18}Z" fill="var(--sea2)" opacity=".18"/><path d="${d}" fill="none" stroke="var(--sea2)" stroke-width="2.5"/>${lab}<line class="now" x1="${X(t)}" x2="${X(t)}" y1="8" y2="${Hh-18}" stroke="var(--acc)" stroke-width="2"/><text x="${Math.min(Math.max(X(t),20),W-20)}" y="${Hh-3}" text-anchor="middle" font-size="12" fill="var(--acc)">${label||'now'}</text>`}
function sparkChart(svg,series){const W=svg.clientWidth||320,Hh=svg.clientHeight||54,v=(series||[]).filter(Number.isFinite);if(v.length<2){svg.innerHTML='';return}
  const lo=Math.min(...v)-.5,hi=Math.max(...v)+.5,X=i=>i/(series.length-1)*(W-64),Y=p=>6+(1-(p-lo)/(hi-lo))*(Hh-22);
  const d=series.map((p,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(p).toFixed(1)).join('');
  svg.innerHTML=`<path d="${d}" fill="none" stroke="var(--acc)" stroke-width="2"/><text x="0" y="${Hh-2}" font-size="12" fill="currentColor" opacity=".7">48 h ago ${v[0]}</text><text x="${W}" y="${Y(v[v.length-1])+4}" font-size="12" text-anchor="end" fill="currentColor">${v[v.length-1]} hPa</text>`}

/* ---------- spots, pin and map ---------- */
let spots=ls.get('spots')||[];                       // [{id,name,lat,lon}]
let pin=ls.get('pin')||{...DEFAULT_PIN,src:'map'};   // {lat,lon,src:'gps'|'map'|'spot',spotId}
let gps=null,map=null,marker=null,nowCond=null;
const saveSpots=()=>{ls.set('spots',spots);if(hooks.pushSpots)hooks.pushSpots(spots).catch(()=>{})};
function locate(){return new Promise(res=>{if(!navigator.geolocation)return res(null);navigator.geolocation.getCurrentPosition(p=>{gps={lat:p.coords.latitude,lon:p.coords.longitude,acc:Math.round(p.coords.accuracy)};res(gps)},()=>res(null),{enableHighAccuracy:true,timeout:15000,maximumAge:120000})})}
const spotById=id=>spots.find(s=>s.id===id);
function nearSpot(lat,lon){let b=null,bd=0.4;for(const s of spots){const d=km(lat,lon,s.lat,s.lon);if(d<bd){bd=d;b=s}}return b}
function renderSpotSel(){const sel=$('#spotSel');
  sel.innerHTML=`<option value="gps">Where I am now (GPS)</option><option value="map">Pin dropped on the map</option>`+(spots.length?`<optgroup label="My spots">${spots.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</optgroup>`:'');
  sel.value=pin.src==='spot'&&spotById(pin.spotId)?pin.spotId:pin.src==='gps'?'gps':'map';
  $('#saveRow').hidden=pin.src==='spot';
  $('#spotList').innerHTML=spots.length?spots.map(s=>`<li><span>${esc(s.name)} <span class="note">${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}</span></span><button class="sm" data-del="${esc(s.id)}">Remove</button></li>`).join(''):'<li class="note">No saved spots yet. Drop a pin on the Log tab and tap Save spot.</li>'}
function pinLabel(){const s=pin.src==='spot'&&spotById(pin.spotId);return s?s.name:pin.src==='gps'?`Your location${gps?.acc?` ±${gps.acc} m`:''}`:`Pin at ${pin.lat.toFixed(4)}, ${pin.lon.toFixed(4)}`}
let refreshTimer=0;
function setPin(p,move){pin=p;ls.set('pin',pin);
  if(map){marker.setLatLng([pin.lat,pin.lon]);if(move)map.setView([pin.lat,pin.lon],Math.max(map.getZoom(),13))}
  $('#where').textContent=pinLabel();$('#pinMsg').textContent=pin.src==='map'?'Pin dropped. Tap Save spot if you fish here often.':'Tap the map to move the pin.';
  renderSpotSel();clearTimeout(refreshTimer);refreshTimer=setTimeout(refreshNow,700)}
function initMap(){if(!window.L){$('#map').innerHTML='<p class="note" style="padding:12px">Map could not load (offline?). Pick a saved spot or use GPS.</p>';return}
  map=L.map('map',{zoomControl:true,attributionControl:true}).setView([pin.lat,pin.lon],13);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'© OpenStreetMap'}).addTo(map);
  marker=L.circleMarker([pin.lat,pin.lon],{radius:10,color:'#fff',weight:3,fillColor:'#ff6b4a',fillOpacity:1}).addTo(map);
  map.on('click',e=>setPin({lat:e.latlng.lat,lon:e.latlng.lng,src:'map'}))}
$('#spotSel').onchange=async e=>{const v=e.target.value;
  if(v==='gps'){$('#where').textContent='Finding you…';const g=await locate();if(g)setPin({lat:g.lat,lon:g.lon,src:'gps'},true);else{$('#pinMsg').textContent='Location is off for this site. Tap the map instead.';setPin({...pin,src:'map'})}}
  else if(v==='map')setPin({...pin,src:'map'});
  else{const s=spotById(v);if(s)setPin({lat:s.lat,lon:s.lon,src:'spot',spotId:s.id},true)}};
$('#saveSpot').onclick=()=>{const name=$('#spotName').value.trim();if(!name){$('#spotName').focus();$('#pinMsg').textContent='Type a name for this spot first.';return}
  const s={id:'s'+Date.now().toString(36),name,lat:+pin.lat.toFixed(5),lon:+pin.lon.toFixed(5)};spots.push(s);spots.sort((a,b)=>a.name.localeCompare(b.name));saveSpots();$('#spotName').value='';setPin({lat:s.lat,lon:s.lon,src:'spot',spotId:s.id})};
$('#spotList').onclick=e=>{const id=e.target.dataset.del;if(!id)return;if(e.target.dataset.sure){spots=spots.filter(s=>s.id!==id);saveSpots();if(pin.spotId===id)pin.src='map';renderSpotSel()}else{e.target.dataset.sure=1;e.target.textContent='Tap again'}};

async function refreshNow(){
  const t=Date.now();nowCond=await conditions(t,pin.lat,pin.lon);const c=nowCond;
  if(c.tide){$('#nTide').textContent=c.tide.state;$('#nTide2').textContent=`${c.tide.next.k} ${fT(c.tide.next.t)} · ${c.tide.src.replace(' (estimate)','')}`}else{$('#nTide').textContent='—';$('#nTide2').textContent='Tide data unavailable'}
  tideChart($('#tideSvg'),c.tide?.curve,c.tide?.ex||[],t);
  $('#nMoon').textContent=c.sol.phaseName.replace(' moon','');$('#nMoon2').textContent=c.sol.illum+'% lit';
  if(c.pres){$('#nPres').textContent=c.pres.trend;$('#nPres2').textContent=`${c.pres.now} hPa · ${sgn(c.pres.d48)} in 48 h`;sparkChart($('#presSvg'),c.pres.series)}else{$('#nPres').textContent='—';$('#nPres2').textContent='No data';$('#presSvg').innerHTML=''}
  const nx=c.sol.events.filter(e=>e.k!=='sun'&&e.t>t).slice(0,3).map(e=>`${e.k==='major'?'Major':'Minor'} ${fT(e.t)}`);
  $('#nSol').textContent=(c.sol.period!=='None'?`In a ${c.sol.period.toLowerCase()} solunar period now. `:'')+'Next solunar: '+nx.join(' · ')+(c.errors.length?'. Could not fetch: '+c.errors.join('; '):'')}

/* ---------- saving catches ---------- */
async function shrink(file){if(!file)return null;try{const bmp=await createImageBitmap(file);const s=Math.min(1,900/Math.max(bmp.width,bmp.height));const cv=document.createElement('canvas');cv.width=Math.round(bmp.width*s);cv.height=Math.round(bmp.height*s);cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);return await new Promise(r=>cv.toBlob(r,'image/jpeg',.72))}catch{return file}}
const localDay=t=>{const d=new Date(t);return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
async function save(blank){
  const msg=$('#saveMsg');msg.hidden=false;
  const species=blank?'No catch':$('#species').value.trim();if(!species){msg.textContent='Add a species first.';$('#species').focus();return}
  msg.textContent='Saving…';
  if(pin.src==='gps'){const g=await locate();if(g){pin.lat=g.lat;pin.lon=g.lon}}
  const when=$('#when').value?new Date($('#when').value).getTime():Date.now();
  const sp=pin.src==='spot'?spotById(pin.spotId):nearSpot(pin.lat,pin.lon);
  const c={id:'c'+when.toString(36)+Math.random().toString(36).slice(2,6),t:when,lat:+pin.lat.toFixed(5),lon:+pin.lon.toFixed(5),spot:sp?.name||'',blank:!!blank,
    species,len:parseFloat($('#len').value)||null,wt:parseFloat($('#wt').value)||null,fate:blank?'':$('#fate').value,bait:$('#bait').value.trim(),
    notes:$('#notes').value.trim(),photo:blank?null:await shrink($('#photo').files[0]),by:hooks.who?hooks.who():'',status:'pending'};
  await putLocal(c);msg.textContent='Saved. Adding tide, moon and pressure…';
  await fill(c);
  msg.textContent=c.status==='ok'?`Saved ${c.species}: ${c.cond.tide.stage.toLowerCase()} tide, ${c.cond.sol.phaseName.toLowerCase()}, pressure ${c.cond.pres.trend.toLowerCase()}.`:'Saved. Some conditions could not be fetched (no signal?). The app will add them next time it is online.';
  ['species','len','wt','notes','photo','when'].forEach(i=>$('#'+i).value='');
  ls.set('lastBait',c.bait);render()}
async function fill(c){try{c.cond=await conditions(c.t,c.lat,c.lon);c.status=c.cond.errors.length?'partial':'ok'}catch{c.status='pending'}await put(c)}
async function retryPending(){if(!navigator.onLine)return;const p=(await live()).filter(c=>c.status!=='ok'&&(!c.by||!hooks.who||c.by===hooks.who()));for(const c of p)await fill(c);if(p.length)render()}

/* ---------- list ---------- */
const urls=new Map();
function photoURL(c){if(!c.photo)return'';if(typeof c.photo==='string')return c.photo.startsWith('data:image/')?c.photo:'';if(!urls.has(c.id))urls.set(c.id,URL.createObjectURL(c.photo));return urls.get(c.id)}
async function render(){
  const cs=(await live()).sort((a,b)=>b.t-a.t),q=$('#search').value.toLowerCase();
  $('#speciesList').innerHTML=[...new Set([...SPECIES,...cs.filter(c=>!c.blank).map(c=>c.species)])].map(s=>`<option value="${esc(s)}">`).join('');
  $('#baitList').innerHTML=[...new Set(cs.map(c=>c.bait).filter(Boolean))].map(s=>`<option value="${esc(s)}">`).join('');
  const shown=cs.filter(c=>!q||[c.species,c.spot,c.bait,c.notes,c.by].join(' ').toLowerCase().includes(q));
  $('#count').textContent=`${cs.filter(c=>!c.blank).length} fish · ${new Set(cs.map(c=>localDay(c.t))).size} days`;
  $('#list').innerHTML=shown.length?shown.map(c=>{const x=c.cond||{},u=photoURL(c);return`<div class="catch" data-id="${esc(c.id)}">
    <div class="thumb" style="${u?`background-image:url('${esc(u)}')`:''}">${u?'':esc((c.species||'?')[0])}</div>
    <div><strong>${esc(c.species)}</strong>${c.len?` · ${esc(c.len)} cm`:''}${c.wt?` · ${esc(c.wt)} kg`:''}${c.fate?` · ${esc(c.fate.toLowerCase())}`:''}
      <div class="note">${fD(c.t)}, ${fT(c.t)}${c.spot?' · '+esc(c.spot):''}${c.by?' · '+esc(c.by):''}${c.status!=='ok'?' · conditions pending':''}</div>${chips(c)}</div>
    <div class="detail">${u?`<img src="${esc(u)}" alt="Photo of the catch">`:''}
      ${x.tide?`<div class="fig"><svg data-tide></svg></div><p class="note">Tide ${x.tide.h} m, ${x.tide.state.toLowerCase()}: ${dur(c.t-x.tide.prev.t)} after ${x.tide.prev.k.toLowerCase()} (${fT(x.tide.prev.t)}), next ${x.tide.next.k.toLowerCase()} ${fT(x.tide.next.t)}. Range ${x.tide.range} m. Source: ${esc(x.tide.src)}.</p>`:''}
      ${x.pres?`<div class="fig spark"><svg data-pres></svg></div><p class="note">Pressure ${x.pres.now} hPa: ${sgn(x.pres.d48)} over 48 h, ${sgn(x.pres.d3)} over the last 3 h.</p>`:''}
      ${x.sol?`<p class="note">${esc(x.sol.phaseName)}, ${x.sol.illum}% lit. Solunar: ${x.sol.period==='None'?'outside major and minor periods':esc(x.sol.period)+' ('+esc(x.sol.near.toLowerCase())+')'}. ${x.wx?`Wind ${x.wx.wind} km/h ${compass(x.wx.dir)}, air ${x.wx.temp} °C, cloud ${x.wx.cloud}%.`:''}</p>`:''}
      ${c.bait?`<p class="note">Bait: ${esc(c.bait)}</p>`:''}${c.notes?`<p>${esc(c.notes)}</p>`:''}
      <p class="note">${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}</p>
      <div class="row"><button class="sm" data-act="refetch">Refetch conditions</button><button class="sm" data-act="del">Delete</button></div></div></div>`}).join(''):'<p class="note">No catches yet. Your first one goes on the Log tab.</p>';
  trends(cs)}
$('#list').addEventListener('click',async e=>{const row=e.target.closest('.catch');if(!row)return;const act=e.target.dataset.act;
  const c=(await all()).find(x=>x.id===row.dataset.id);if(!c)return;
  if(act==='del'){if(e.target.dataset.sure){await del(c);render()}else{e.target.dataset.sure=1;e.target.textContent='Tap again to delete'}return}
  if(act==='refetch'){e.target.textContent='Fetching…';await fill(c);render();return}
  row.classList.toggle('open');
  if(row.classList.contains('open')&&c.cond){const ts=row.querySelector('[data-tide]'),ps=row.querySelector('[data-pres]');if(ts)tideChart(ts,c.cond.tide.curve,c.cond.tide.ex,c.t,'catch');if(ps)sparkChart(ps,c.cond.pres.series)}});
$('#search').addEventListener('input',render);

/* ---------- trends ---------- */
const DIMS=[
 ['Tide stage',c=>c.cond?.tide?.stage,['Low','Early rising','Late rising','High','Early falling','Late falling']],
 ['Solunar period',c=>c.cond?.sol?.period,['Major','Minor','None']],
 ['Moon phase',c=>c.cond?.sol?.phaseName,PHASES],
 ['Pressure over 48 h',c=>c.cond?.pres?.trend,['Falling','Steady','Rising']],
 ['Light',c=>c.cond?.sol?.light,['Dawn','Day','Dusk','Night']],
 ['Wind',c=>c.cond?.wx?(c.cond.wx.wind<10?'Under 10 km/h':c.cond.wx.wind<20?'10–20 km/h':'Over 20 km/h'):null,['Under 10 km/h','10–20 km/h','Over 20 km/h']],
 ['Month',c=>new Date(c.t).toLocaleDateString([],{month:'short'}),null]];
let trendMode='fish';
function trends(cs){
  const opt=(sel,vals)=>{const v=sel.value;sel.innerHTML='<option value="">All</option>'+vals.map(s=>`<option>${esc(s)}</option>`).join('');sel.value=vals.includes(v)?v:''};
  opt($('#fSp'),[...new Set(cs.filter(c=>!c.blank).map(c=>c.species))].sort());opt($('#fSpot'),[...new Set(cs.map(c=>c.spot).filter(Boolean))].sort());
  const sp=$('#fSp').value,spot=$('#fSpot').value,trips=cs.filter(c=>!spot||c.spot===spot),fish=trips.filter(c=>!c.blank&&(!sp||c.species===sp));
  if(!fish.length){$('#trends').innerHTML='<p class="note">Trends appear once you have logged a few catches. Logging trips with no catch keeps them honest.</p>';return}
  $('#trends').innerHTML=`<div class="seg" role="group" style="margin:12px 0"><button type="button" data-m="fish" aria-pressed="${trendMode==='fish'}">Number of fish</button><button type="button" data-m="size" aria-pressed="${trendMode==='size'}">Average length</button></div>
   <p class="note">${fish.length} fish over ${new Set(trips.map(c=>localDay(c.t))).size} fishing days, ${trips.filter(c=>c.blank).length} blank trips logged. Small samples mislead, so read these as hints until you have a season of data.</p>`+
  DIMS.map(([name,f,order])=>{const g=new Map();for(const c of fish){const k=f(c);if(!k)continue;if(!g.has(k))g.set(k,[]);g.get(k).push(c)}if(!g.size)return'';
    const keys=order||[...g.keys()];
    const val=k=>{const a=g.get(k)||[];if(trendMode==='fish')return a.length;const l=a.map(c=>c.len).filter(Boolean);return l.length?l.reduce((s,x)=>s+x,0)/l.length:0};
    const mx=Math.max(...keys.map(val),1);
    return`<h3>${name}</h3><div class="bars">`+keys.map(k=>{const v=val(k);return`<div class="bar"><span>${esc(k)}</span><i style="width:${(v/mx*100).toFixed(1)}%;${v===mx&&v?'background:var(--acc)':''}"></i><span class="n">${trendMode==='fish'?v+' fish':v?v.toFixed(1)+' cm':'—'}</span></div>`}).join('')+'</div>'}).join('')}
$('#trends').addEventListener('click',e=>{const m=e.target.dataset.m;if(m){trendMode=m;render()}});
$('#fSp').onchange=render;$('#fSpot').onchange=render;

/* ---------- backup ---------- */
const b64=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.append(a);a.click();a.remove()}
$('#expJson').onclick=async()=>{const cs=await live(),out=[];for(const c of cs)out.push({...c,photo:c.photo&&typeof c.photo!=='string'?await b64(c.photo):c.photo});download(`tide-log-${localDay(Date.now())}.json`,JSON.stringify({app:'tidelog',v:1,spots,catches:out}),'application/json');$('#bkMsg').textContent=`Exported ${cs.length} entries.`};
$('#expCsv').onclick=async()=>{const cs=(await live()).sort((a,b)=>a.t-b.t);
  const cols=['date','time','angler','species','length_cm','weight_kg','fate','bait','spot','lat','lon','tide_stage','tide_state','tide_m','tide_source','solunar','moon_phase','moon_lit_pct','light','pressure_hpa','pressure_change_48h','pressure_change_3h','pressure_trend','wind_kmh','wind_dir','air_c','notes'];
  const q=v=>v==null?'':/[",\n]/.test(String(v))?'"'+String(v).replace(/"/g,'""')+'"':v;
  const rows=cs.map(c=>{const x=c.cond||{};return[localDay(c.t),new Date(c.t).toTimeString().slice(0,5),c.by,c.species,c.len,c.wt,c.fate,c.bait,c.spot,c.lat,c.lon,x.tide?.stage,x.tide?.state,x.tide?.h,x.tide?.src,x.sol?.period,x.sol?.phaseName,x.sol?.illum,x.sol?.light,x.pres?.now,x.pres?.d48,x.pres?.d3,x.pres?.trend,x.wx?.wind,x.wx?compass(x.wx.dir):'',x.wx?.temp,c.notes].map(q).join(',')});
  download('tide-log.csv',[cols.join(','),...rows].join('\n'),'text/csv')};
$('#imp').onchange=async e=>{try{const j=JSON.parse(await e.target.files[0].text());let n=0;
  for(const s of j.spots||[])if(!spots.some(x=>x.id===s.id))spots.push(s);saveSpots();
  for(const c of j.catches||[]){if(typeof c.photo==='string'&&c.photo.startsWith('data:image/'))c.photo=await(await fetch(c.photo)).blob();else c.photo=null;await put(c);n++}
  $('#bkMsg').textContent=`Imported ${n} entries.`;renderSpotSel();render()}catch{$('#bkMsg').textContent='That file could not be read as a Tide Log backup.'}};

/* ---------- wiring ---------- */
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.setAttribute('aria-selected',x===b));document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+b.dataset.v));scrollTo(0,0);if(b.dataset.v==='log'&&map)map.invalidateSize()});
$('#form').addEventListener('submit',e=>{e.preventDefault();save(false)});
$('#blank').onclick=()=>save(true);
$('#refresh').onclick=refreshNow;
$('#bait').value=ls.get('lastBait')||'';
const redraw=()=>{if(nowCond){tideChart($('#tideSvg'),nowCond.tide?.curve,nowCond.tide?.ex||[],nowCond.fetchedAt);sparkChart($('#presSvg'),nowCond.pres?.series)}};
const ro=new ResizeObserver(redraw);ro.observe($('#tideSvg'));
addEventListener('online',retryPending);
ports().then(ps=>{$('#tideFiles').textContent=ps.length?'Tide tables loaded: '+ps.map(p=>p.name+' '+Object.keys(p.files||{}).join(', ')).join('; ')+'.':'No LINZ tide tables found; using the Open-Meteo model.'});
window.TideLog={conditions,solunar,parseLinz,tideAt,extremes,nzToUtc,putLocal,all,render,hooks,setSpots:s=>{spots=s;ls.set('spots',s);renderSpotSel()},getSpots:()=>spots};
initMap();renderSpotSel();
{const tb=document.querySelector(`.tab[data-v="${location.hash.slice(1)}"]`);if(tb)tb.click()}
$('#where').textContent=pinLabel();
if(pin.src==='gps')locate().then(g=>{if(g)setPin({lat:g.lat,lon:g.lon,src:'gps'},true);else refreshNow()});else refreshNow();
render();setTimeout(retryPending,3000);
}
