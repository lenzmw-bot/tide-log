/* Fishing Journal: fishing trip diary. Local-first; trips live on this phone (IndexedDB). */
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const H=3600e3, MIN=60e3;
const METHODS=['Soft baits','Jigs','Bait'];
const MAIN_FISH=["Snapper","Trevally","Kahawai"];
const MORE_FISH=["Gurnard","John Dory","Kingfish","Tarakihi","Flounder","Parore","Mullet","Shark","Other"];
const DEFAULT_PIN={lat:-35.8366,lon:174.4889}; // Marsden Point
const ls={get:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}if(SYNC_KEYS.includes(k))window.FJsyncSoon?.()}};
const SYNC_KEYS=['spots','boats','fishers','bigFish'];

/* ---------- storage ---------- */
let dbp=null;
function idb(){if(dbp)return dbp;dbp=new Promise((res,rej)=>{try{const r=indexedDB.open('tidelog',3);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('trips'))r.result.createObjectStore('trips',{keyPath:'id'});if(!r.result.objectStoreNames.contains('photos'))r.result.createObjectStore('photos',{keyPath:'id'})};r.onblocked=()=>dbBlocked(true);r.onsuccess=()=>{dbBlocked(false);const d=r.result;d.onversionchange=()=>{d.close();dbBlocked('reload')};res(d)};r.onerror=()=>rej(r.error)}catch(e){rej(e)}});return dbp}
function dbBlocked(on){let b=document.getElementById('dbWarn');if(!on){b?.remove();return}if(!b){b=document.createElement('div');b.id='dbWarn';b.style.cssText='position:sticky;top:0;z-index:50;background:#ff6b4a;color:#fff;padding:12px 16px;font:600 16px/1.4 Barlow,sans-serif';document.body.prepend(b)}b.innerHTML=on==='reload'?'The app was updated in another tab. <a href="" style="color:#fff">Reload this page</a> to keep saving.':'The app is open in another tab or window with an older version, which is stopping it saving. Close the other Fishing Journal tabs, then <a href="" style="color:#fff">reload this page</a>.'}
const mem=new Map();
/* photos: data URLs keyed 'a:<angler>' (profile) or 'f:<fish id>' (fish on the board); kept in memory too */
const PH=new Map();
async function photoPut(id,data,raw){PH.set(id,data);if(!raw)window.FJsyncMark?.('photo',id,data);try{const d=await idb();await new Promise((res,rej)=>{const t=d.transaction('photos','readwrite');t.objectStore('photos').put({id,data});t.oncomplete=res;t.onerror=()=>rej(t.error)})}catch{}}
async function photoDel(id,raw){PH.delete(id);if(!raw)window.FJsyncMark?.('photo',id,null);try{const d=await idb();await new Promise(res=>{const t=d.transaction('photos','readwrite');t.objectStore('photos').delete(id);t.oncomplete=res})}catch{}}
async function photoLoad(){try{const d=await idb();const rs=await new Promise(res=>{const r=d.transaction('photos').objectStore('photos').getAll();r.onsuccess=()=>res(r.result)});for(const x of rs)PH.set(x.id,x.data)}catch{}}
function shrink(file,max,square){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{let w=im.naturalWidth,h=im.naturalHeight,sx=0,sy=0,sw=w,sh=h;
  if(square){const m=Math.min(w,h);sx=(w-m)/2;sy=(h-m)/2;sw=sh=m;w=h=Math.min(max,m)}else{const k=Math.min(1,max/Math.max(w,h));w=Math.round(w*k);h=Math.round(h*k)}
  const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(im,sx,sy,sw,sh,0,0,w,h);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',0.72))};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('bad image'))};im.src=u})}
async function putLocal(c,raw){if(!raw){c.updated=Date.now();window.FJsyncMark?.('trip',c.id,c)}try{const d=await idb();await new Promise((res,rej)=>{const t=d.transaction('trips','readwrite');t.objectStore('trips').put(c);t.oncomplete=res;t.onerror=()=>rej(t.error)})}catch{mem.set(c.id,c)}}
async function delLocal(id,raw){if(!raw)window.FJsyncMark?.('trip',id,null);try{const d=await idb();await new Promise(res=>{const t=d.transaction('trips','readwrite');t.objectStore('trips').delete(id);t.oncomplete=res})}catch{mem.delete(id)}}
async function all(){try{const d=await idb();return await new Promise(res=>{const r=d.transaction('trips').objectStore('trips').getAll();r.onsuccess=()=>res(r.result)})}catch{return[...mem.values()]}}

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
const km=(a,b,c,d)=>Math.hypot(a-c,(b-d)*Math.cos(a*Math.PI/180))*111.2;
async function pickPort(lat,lon){const ps=(await ports()).filter(p=>Object.keys(p.files||{}).length);if(!ps.length)return null;
  const mp=ps.find(p=>p.default)||ps[0];
  if(km(lat,lon,mp.lat,mp.lon)<=30)return mp; // whole of Whangārei Harbour and Bream Bay use Marsden Point
  let best=mp,bd=km(lat,lon,mp.lat,mp.lon);for(const p of ps){const d=km(lat,lon,p.lat,p.lon);if(d<bd){bd=d;best=p}}return bd<=60?best:null}
async function linzExtremes(port,t0,t1){const out=[],ys=new Set();for(let t=t0-dayMs;t<=t1+dayMs;t+=dayMs/2)ys.add(new Date(t).getUTCFullYear());
  for(const y of ys){const f=port.files[y];if(!f)continue;
    if(!portData.has(f))portData.set(f,fetch('tides/'+encodeURIComponent(f)).then(r=>{if(!r.ok)throw new Error('missing table');return r.text()}).then(parseLinz));
    out.push(...await portData.get(f))}
  return out.filter(e=>e.t>t0-dayMs&&e.t<t1+dayMs)}
function extremes(ts,vs){const e=[];for(let i=1;i<vs.length-1;i++){const a=vs[i-1],b=vs[i],c=vs[i+1];if(a==null||b==null||c==null)continue;
  const hi=b>a&&b>=c,lo=b<a&&b<=c;if(!hi&&!lo)continue;const den=a-2*b+c,off=den?0.5*(a-c)/den:0;
  e.push({t:ts[i]+off*(ts[i+1]-ts[i]),h:+(b-0.25*(a-c)*off).toFixed(2),k:hi?'High':'Low'})}return e}
const ymd=t=>new Date(t).toISOString().slice(0,10);
async function getJSON(u){const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}
/* extremes covering [t0,t1] plus a day either side, from LINZ or the model */
async function tideExtremes(t0,t1,lat,lon){
  const port=await pickPort(lat,lon);
  if(port){try{const ex=await linzExtremes(port,t0,t1);if(ex.some(e=>e.t<t0)&&ex.some(e=>e.t>t1))return{ex,src:'LINZ '+port.name}}catch{}}
  const j=await getJSON(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=sea_level_height_msl&timeformat=unixtime&timezone=GMT&cell_selection=sea&start_date=${ymd(t0-dayMs)}&end_date=${ymd(t1+dayMs)}`);
  return{ex:extremes(j.hourly.time.map(x=>x*1000),j.hourly.sea_level_height_msl),src:'Open-Meteo model (estimate)'}}
const cosH=(p,n,t)=>p.h+(n.h-p.h)*(1-Math.cos(Math.PI*(t-p.t)/(n.t-p.t)))/2;
function tideAt(ex,t){const prev=[...ex].reverse().find(e=>e.t<=t),next=ex.find(e=>e.t>t);if(!prev||!next)return null;
  const f=(t-prev.t)/(next.t-prev.t),rising=next.k==='High';
  const stage=f<1/6?prev.k:f>5/6?next.k:(rising?(f<.5?'Early incoming':'Late incoming'):(f<.5?'Early outgoing':'Late outgoing'));
  return{t,h:+cosH(prev,next,t).toFixed(2),state:rising?'Incoming':'Outgoing',stage,prev,next,range:+Math.abs(next.h-prev.h).toFixed(2)}}
function tideCurve(ex,a,b){const c=[];for(let x=a;x<=b;x+=15*MIN){const p=[...ex].reverse().find(e=>e.t<=x),n=ex.find(e=>e.t>x);if(p&&n)c.push([x,+cosH(p,n,x).toFixed(2)])}return c}

/* ---------- weather: 48 h pressure trend to the start of the trip, wind over the trip ---------- */
function interp(ts,vs,t){for(let i=1;i<ts.length;i++)if(ts[i]>=t){if(vs[i-1]==null||vs[i]==null)return vs[i]??vs[i-1];return vs[i-1]+(vs[i]-vs[i-1])*(t-ts[i-1])/(ts[i]-ts[i-1])}return null}
async function weather(t0,t1,lat,lon){
  const q=`latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=pressure_msl,wind_speed_10m,wind_direction_10m,temperature_2m,cloud_cover,precipitation&timeformat=unixtime&timezone=GMT&start_date=${ymd(t0-50*H)}&end_date=${ymd(t1+2*H)}`;
  let j;try{j=await getJSON('https://api.open-meteo.com/v1/forecast?'+q)}catch{j=await getJSON('https://archive-api.open-meteo.com/v1/archive?'+q)}
  const ts=j.hourly.time.map(x=>x*1000),h=j.hourly,P=x=>interp(ts,h.pressure_msl,x);
  const p=P(t0),p48=P(t0-48*H),p24=P(t0-24*H),p3=P(t0-3*H);if(p==null||p48==null)throw new Error('no pressure data');
  const d48=p-p48,series=[];for(let k=48;k>=0;k--)series.push(+(P(t0-k*H)??NaN).toFixed(1));
  const rainSum=(a,b)=>{let s=0,n=0;for(let i=0;i<ts.length;i++)if(ts[i]>a&&ts[i]<=b&&h.precipitation?.[i]!=null){s+=h.precipitation[i];n++}return n?+s.toFixed(1):null};
  const rain={r24:rainSum(t0-24*H,t0),r48:rainSum(t0-48*H,t0),trip:rainSum(t0,t1)};
  const mid=(t0+t1)/2,ws=[];for(let x=t0;x<=t1;x+=30*MIN)ws.push(interp(ts,h.wind_speed_10m,x));
  const wind=Math.round(ws.reduce((s,v)=>s+(v||0),0)/ws.length);
  return{rain,pres:{now:+p.toFixed(1),d48:+d48.toFixed(1),d24:+(p-(p24??p)).toFixed(1),trend24:(p-(p24??p))>1.5?'Rising':(p-(p24??p))<-1.5?'Falling':'Steady',d3:+(p-p3).toFixed(1),d_trip:+((P(t1)??p)-p).toFixed(1),trend:d48>2?'Rising':d48<-2?'Falling':'Steady',series},
    wx:{wind,gust:Math.round(Math.max(...ws.filter(Number.isFinite))),dir:Math.round(interp(ts,h.wind_direction_10m,mid)),temp:+interp(ts,h.temperature_2m,mid).toFixed(1),cloud:Math.round(interp(ts,h.cloud_cover,mid))}}}

/* ---------- conditions for a time window ---------- */
const overlap=(a0,a1,b0,b1)=>Math.max(0,Math.min(a1,b1)-Math.max(a0,b0));
function solWindow(t0,t1,lat,lon){
  const mid=(t0+t1)/2,s=solunar(mid,lat,lon),evs=s.events.filter(e=>e.t>t0-26*H&&e.t<t1+26*H);
  const majors=evs.filter(e=>e.k==='major'),minors=evs.filter(e=>e.k==='minor');
  const majMin=Math.round(majors.reduce((a,e)=>a+overlap(t0,t1,e.t-H,e.t+H),0)/MIN);
  const minMin=Math.round(minors.reduce((a,e)=>a+overlap(t0,t1,e.t-30*MIN,e.t+30*MIN),0)/MIN);
  const sunE=evs.filter(e=>e.k==='sun');
  const dawn=sunE.some(e=>e.n==='Sunrise'&&overlap(t0,t1,e.t-H,e.t+H)>0),dusk=sunE.some(e=>e.n==='Sunset'&&overlap(t0,t1,e.t-H,e.t+H)>0);
  return{phaseName:s.phaseName,illum:s.illum,phase:s.phase,majMin,minMin,period:majMin?'Major':minMin?'Minor':'None',
    light:dawn&&dusk?'Dawn and dusk':dawn?'Dawn':dusk?'Dusk':(sunAlt(mid,lat,lon)>0?'Day':'Night'),events:evs.filter(e=>e.k!=='sun'||Math.abs(e.t-mid)<14*H)}}
function tideSummary(ex,src,t0,t1){const mid=(t0+t1)/2,m=tideAt(ex,mid),a=tideAt(ex,t0),b=tideAt(ex,t1);if(!m)return null;
  const turns=ex.filter(e=>e.t>=t0&&e.t<=t1);
  return{src,stage:m.stage,state:m.state,h:m.h,range:m.range,start:a&&{h:a.h,state:a.state,stage:a.stage},end:b&&{h:b.h,state:b.state,stage:b.stage},
    turns:turns.map(e=>({t:e.t,k:e.k,h:e.h})),movement:turns.length?'Turned during trip':m.state,
    ex:ex.filter(e=>e.t>t0-14*H&&e.t<t1+14*H).map(e=>({t:e.t,k:e.k,h:e.h}))}}
async function conditions(t0,t1,lat,lon){
  const out={sol:solWindow(t0,t1,lat,lon),fetchedAt:Date.now(),errors:[]};
  const[w,td]=await Promise.allSettled([weather(t0,t1,lat,lon),tideExtremes(t0,t1,lat,lon)]);
  if(w.status==='fulfilled')Object.assign(out,w.value);else out.errors.push('pressure: '+w.reason.message);
  if(td.status==='fulfilled'){out.tide=tideSummary(td.value.ex,td.value.src,t0,t1);if(!out.tide)out.errors.push('tide: no data for this time')}
  else out.errors.push('tide: '+td.reason.message);
  return out}

/* ---------- formatting ---------- */
const fT=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
const fD=t=>new Date(t).toLocaleDateString([],{weekday:'short',day:'numeric',month:'short',...(new Date(t).getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});
const fDur=ms=>{const m=Math.round(Math.abs(ms)/MIN);return((m>=60?Math.floor(m/60)+' h ':'')+(m%60?m%60+' min':'')).trim()||'0 min'};
const sgn=v=>(v>0?'+':v<0?'−':'±')+Math.abs(v).toFixed(1);
const compass=d=>["N","NE","E","SE","S","SW","W","NW"][Math.round(d/45)%8];
const total=c=>Object.values(c.counts||{}).reduce((a,b)=>a+b,0);
const countTxt=c=>{const e=Object.entries(c.counts||{}).filter(([,n])=>n>0);return e.length?e.map(([s,n])=>`${n} ${s.toLowerCase()}${s==='Snapper'&&c.snapSize?` (${c.snapSize[0]===c.snapSize[1]?c.snapSize[0]:c.snapSize.join('–')} cm)`:''}`).join(', '):'No fish'};
function chips(c){const x=c.cond||{},o=[];
  if(x.tide)o.push([x.tide.movement==='Turned during trip'?'Tide turned ('+x.tide.turns.map(e=>e.k.toLowerCase()).join(', ')+')':x.tide.state+' tide',0]);
  if(x.sol)o.push([x.sol.phaseName,0],[x.sol.period==='None'?'No solunar period':x.sol.period+' period',x.sol.period!=='None'],[x.sol.light,/Dawn|Dusk/.test(x.sol.light)]);
  if(x.pres)o.push(['Barometer '+x.pres.trend.toLowerCase()+' '+sgn(x.pres.d48)+' hPa',0]);
  if(x.wx)o.push([x.wx.wind+' km/h '+compass(x.wx.dir),0]);
  return'<div class="chips">'+o.map(([s,h])=>`<span class="chip${h?' hot':''}">${esc(s)}</span>`).join('')+'</div>'}

/* ---------- charts ---------- */
/* tide curve between a and b; optional window [w0,w1] shaded, optional "now" line, solunar bands */
function tideChart(svg,ex,a,b,o={}){const W=svg.clientWidth||320,Hh=svg.clientHeight||130,curve=ex?tideCurve(ex,a,b):[];
  if(curve.length<2){svg.innerHTML=`<text x="8" y="50" fill="currentColor" font-size="14">Tide curve unavailable${o.why?': '+esc(o.why):''}</text>`;return}
  const vs=curve.map(p=>p[1]),lo=Math.min(...vs)-.15,hi=Math.max(...vs)+.15,base=Hh-(o.sol?26:18);
  const X=x=>(x-a)/(b-a)*W,Y=v=>18+(1-(v-lo)/(hi-lo))*(base-22);
  const d=curve.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1)).join('');
  let g='';
  g+=`<path d="${d}L${X(curve[curve.length-1][0])} ${base}L${X(curve[0][0])} ${base}Z" fill="var(--sea2)" opacity=".2"/><path d="${d}" fill="none" stroke="var(--sea2)" stroke-width="2.5"/>`;
  if(o.win){const x0=X(Math.max(o.win[0],a)),x1=X(Math.min(o.win[1],b));g+=`<rect x="${x0}" y="0" width="${Math.max(2,x1-x0)}" height="${base}" fill="var(--acc)" opacity=".22"/><line x1="${x0}" x2="${x0}" y1="0" y2="${base}" stroke="var(--acc)" stroke-width="2"/><line x1="${x1}" x2="${x1}" y1="0" y2="${base}" stroke="var(--acc)" stroke-width="2"/>`}
  g+=ex.filter(e=>e.t>a+20*MIN&&e.t<b-20*MIN).map(e=>`<circle cx="${X(e.t)}" cy="${Y(e.h)}" r="3" fill="var(--sea2)"/><text x="${Math.min(Math.max(X(e.t),40),W-40)}" y="${Y(e.h)-7}" text-anchor="middle" font-size="12" fill="currentColor">${e.k==='High'?'H':'L'} ${fT(e.t)}</text>`).join('');
  if(o.sol)for(const e of o.sol){if(e.k==='sun')continue;const w=e.k==='major'?H:30*MIN,x0=X(Math.max(e.t-w,a)),x1=X(Math.min(e.t+w,b));if(x1<=0||x0>=W||x1<=x0)continue;
    g+=`<rect x="${x0}" y="${base+6}" width="${x1-x0}" height="8" rx="3" fill="var(--sea)" opacity="${e.k==='major'?.85:.4}"/>`;
    if(x1-x0>34)g+=`<text x="${(x0+x1)/2}" y="${Hh-1}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".75">${e.k==='major'?'Major':'Minor'}</text>`}
  if(o.now&&o.now>a&&o.now<b){const x=X(o.now);g+=`<line class="now" x1="${x}" x2="${x}" y1="8" y2="${base}" stroke="var(--acc)" stroke-width="2" ${o.win?'stroke-dasharray="3 3"':''}/>${o.win?'':`<text x="${Math.min(Math.max(x,16),W-16)}" y="10" text-anchor="middle" font-size="11" fill="var(--acc)">now</text>`}`}
  svg.innerHTML=g}
function sparkChart(svg,series){const W=svg.clientWidth||320,Hh=svg.clientHeight||54,v=(series||[]).filter(Number.isFinite);if(v.length<2){svg.innerHTML='';return}
  const lo=Math.min(...v)-.5,hi=Math.max(...v)+.5,X=i=>i/(series.length-1)*(W-64),Y=p=>6+(1-(p-lo)/(hi-lo))*(Hh-22);
  const d=series.map((p,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(p).toFixed(1)).join('');
  svg.innerHTML=`<path d="${d}" fill="none" stroke="var(--acc)" stroke-width="2"/><text x="0" y="${Hh-2}" font-size="12" fill="currentColor" opacity=".7">48 h before ${v[0]}</text><text x="${W}" y="${Y(v[v.length-1])+4}" font-size="12" text-anchor="end" fill="currentColor">${v[v.length-1]} hPa</text>`}

/* ---------- spots, pin and map ---------- */
let spots=ls.get('spots')||[];
let pin=ls.get('pin')||{...DEFAULT_PIN,src:'map'};
let gps=null,map=null,marker=null,nowCond=null;
const saveSpots=()=>ls.set('spots',spots);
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
  renderSpotSel();clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{refreshNow();loadDay()},600)}
function initMap(){if(!window.L){$('#map').innerHTML='<p class="note" style="padding:12px">Map could not load (offline?). Pick a saved spot or use GPS.</p>';return}
  map=L.map('map').setView([pin.lat,pin.lon],13);
  const aerial=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagery © Esri, Maxar, Earthstar Geographics'});
  const street=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'});
  (ls.get('baseMap')==='Map'?street:aerial).addTo(map);
  L.control.layers({'Aerial':aerial,'Map':street},null,{position:'topright'}).addTo(map);
  map.on('baselayerchange',e=>ls.set('baseMap',e.name));
  marker=L.circleMarker([pin.lat,pin.lon],{radius:10,color:'#fff',weight:3,fillColor:'#ff6b4a',fillOpacity:1}).addTo(map);
  map.on('click',e=>setPin({lat:e.latlng.lat,lon:e.latlng.lng,src:'map'}))}
$('#spotSel').onchange=async e=>{const v=e.target.value;
  if(v==='gps'){$('#where').textContent='Finding you…';const g=await locate();if(g)setPin({lat:g.lat,lon:g.lon,src:'gps'},true);else{$('#pinMsg').textContent='Location is off for this site. Tap the map instead.';setPin({...pin,src:'map'})}}
  else if(v==='map')setPin({...pin,src:'map'});
  else{const s=spotById(v);if(s)setPin({lat:s.lat,lon:s.lon,src:'spot',spotId:s.id},true)}};
$('#saveSpot').onclick=()=>{const name=$('#spotName').value.trim();if(!name){$('#spotName').focus();$('#pinMsg').textContent='Type a name for this spot first.';return}
  const s={id:'s'+Date.now().toString(36),name,lat:+pin.lat.toFixed(5),lon:+pin.lon.toFixed(5)};spots.push(s);spots.sort((a,b)=>a.name.localeCompare(b.name));saveSpots();$('#spotName').value='';setPin({lat:s.lat,lon:s.lon,src:'spot',spotId:s.id})};
$('#spotList').onclick=e=>{const id=e.target.dataset.del;if(!id)return;if(e.target.dataset.sure){spots=spots.filter(s=>s.id!==id);saveSpots();if(pin.spotId===id)pin.src='map';renderSpotSel()}else{e.target.dataset.sure=1;e.target.textContent='Tap again'}};

/* ---------- conditions now ---------- */
async function refreshNow(){
  const t=Date.now(),t1=t+3*H,sol=solunar(t,pin.lat,pin.lon);
  const[w,td]=await Promise.allSettled([weather(t,t1,pin.lat,pin.lon),tideExtremes(t-13*H,t+13*H,pin.lat,pin.lon)]);
  nowCond={t,sol,w:w.value,td:td.value};
  const m=td.value&&tideAt(td.value.ex,t);
  if(m){$('#nTide').textContent=m.state;$('#nTide2').textContent=`${m.next.k} ${fT(m.next.t)} · ${td.value.src.replace(' (estimate)','')}`}else{$('#nTide').textContent='—';$('#nTide2').textContent='Tide data unavailable'}
  drawNow();
  $('#nMoon').textContent=sol.phaseName.replace(' moon','');$('#nMoon2').textContent=sol.illum+'% lit';
  if(w.value){const p=w.value.pres,x=w.value.wx;$('#nPres').textContent=p.trend;$('#nPres2').textContent=`${p.now} hPa · ${sgn(p.d24)} in 24 h, ${sgn(p.d48)} in 48 h`;const r=w.value.rain;$('#nRain').textContent=r&&r.r48!=null?`${r.r24} mm`:'—';$('#nRain2').textContent=r&&r.r48!=null?`in the last 24 h, ${r.r48} mm in 48 h`:'No data';
    $('#nWind').innerHTML=`<svg viewBox="-10 -10 20 20" width="26" height="26" style="vertical-align:-3px;margin-right:4px" aria-hidden="true"><path d="M0 -8 L5 6 L0 3 L-5 6Z" fill="var(--acc)" transform="rotate(${(x.dir+180)%360})"/></svg>${compass(x.dir)} ${x.wind}`;
    $('#nWind2').textContent=`km/h from the ${compass(x.dir)}, average for the next 3 h, up to ${x.gust}`}
  else{$('#nPres').textContent='—';$('#nPres2').textContent='No data';$('#nWind').textContent='—';$('#nWind2').textContent='No data'}
  const nx=sol.events.filter(e=>e.k!=='sun'&&e.t>t).slice(0,3).map(e=>`${e.k==='major'?'Major':'Minor'} ${fT(e.t)}`);
  const errs=[w.status==='rejected'&&'weather',td.status==='rejected'&&'tide'].filter(Boolean);
  $('#nSol').textContent=(sol.period!=='None'?`In a ${sol.period.toLowerCase()} solunar period now. `:'')+'Next solunar: '+nx.join(' · ')+(errs.length?`. Could not fetch ${errs.join(' or ')} (offline?).`:'');
  const ahead={sol:solWindow(t,t1,pin.lat,pin.lon),pres:w.value?.pres,wx:w.value?.wx,tide:td.value&&tideSummary(td.value.ex,td.value.src,t,t1)};
  suggest(ahead)}

/* ---------- spot suggestion: which saved spots fished best in conditions like the next 3 hours ---------- */
const windBand=w=>w<10?0:w<20?1:2;
const angDiff=(a,b)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d};
function similarity(a,b){const why=[];let s=0;
  if(a.tide&&b.tide){if(a.tide.movement===b.tide.movement){s+=2;why.push(a.tide.movement==='Turned during trip'?'tide turning':a.tide.state.toLowerCase()+' tide')}if(a.tide.stage===b.tide.stage)s+=1}
  if(a.pres&&b.pres&&a.pres.trend===b.pres.trend){s+=2;why.push('pressure '+a.pres.trend.toLowerCase())}
  if(a.wx&&b.wx){const d=angDiff(a.wx.dir,b.wx.dir);if(a.wx.wind<5||b.wx.wind<5||d<=45){s+=2;why.push(compass(a.wx.dir)+' wind')}else if(d<=90)s+=1;if(windBand(a.wx.wind)===windBand(b.wx.wind))s+=1}
  if(a.sol&&b.sol){if(a.sol.period===b.sol.period)s+=1;if(a.sol.light===b.sol.light)s+=1;const p=Math.abs(PHASES.indexOf(a.sol.phaseName)-PHASES.indexOf(b.sol.phaseName));if(Math.min(p,8-p)<=1)s+=1}
  return{w:(s/11)**2,why}}
let lastAhead=null;
async function suggest(ahead){if(ahead)lastAhead=ahead;ahead=lastAhead;const box=$('#suggest');if(!ahead||!box)return;
  const trips=(await all()).filter(c=>c.cond&&c.spot&&spots.some(s=>s.name===c.spot));
  if(trips.length<3||!spots.length){$('#sugTop').textContent='Needs a few trips';box.innerHTML='<p class="note">Once you have logged a few trips at your saved spots, this suggests the spot that fished best in conditions like right now.</p>';return}
  const rate=c=>total(c)/((c.t1-c.t0)/H*(c.anglers||1));
  const mean=trips.reduce((a,c)=>a+rate(c),0)/trips.length,k=0.6;
  const rows=spots.map(sp=>{const ts=trips.filter(c=>c.spot===sp.name).map(c=>({c,...similarity(ahead,c.cond)}));
    const W=ts.reduce((a,x)=>a+x.w,0),score=(ts.reduce((a,x)=>a+x.w*rate(x.c),0)+k*mean)/(W+k);
    const best=ts.sort((p,q)=>q.w-p.w)[0];return{sp,score,n:ts.filter(x=>x.w>=0.25).length,all:ts.length,best}}).filter(r=>r.all).sort((p,q)=>q.score-p.score).slice(0,3);
  $('#sugTop').textContent=rows[0]?rows[0].sp.name:'';
  box.innerHTML='<div class="bars">'+rows.map((r,i)=>`<div class="sug${i?'':' top'}"><div><strong>${esc(r.sp.name)}</strong> <span class="note">about ${r.score.toFixed(1)} fish per person per hour</span>
    <div class="note">${r.n?`${r.n} of ${r.all} trips here were in similar conditions${r.best?.why.length?' ('+esc(r.best.why.slice(0,3).join(', '))+')':''}.`:`${r.all} trip${r.all>1?'s':''} here, none in conditions like these yet.`}</div></div></div>`).join('')+'</div><p class="note">From your logged trips, matched on tide, pressure trend, wind, solunar period, light and moon over the next 3 hours.</p>'}
$('#suggest')?.addEventListener('click',e=>{const id=e.target.dataset.use;if(!id)return;const s=spotById(id);if(s){setPin({lat:s.lat,lon:s.lon,src:'spot',spotId:s.id},true);suggest()}});
function drawNow(){if(!nowCond)return;const t=nowCond.t;tideChart($('#tideSvg'),nowCond.td?.ex,t-12*H,t+12*H,{now:t,sol:nowCond.sol.events});sparkChart($('#presSvg'),nowCond.w?.pres.series)}

/* ---------- trip form: date, time window, fish sliders ---------- */
const Q=15*MIN;
const localDay=t=>{const d=new Date(t);return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const dayStart=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d).getTime()};
let editing=null,dayEx=null,dayKey='';
function win(){const s=dayStart($('#date').value||localDay(Date.now()));let a=+$('#t0').value,b=+$('#t1').value;if(a>b)[a,b]=[b,a];return[s+a*Q,s+b*Q]}
function showWin(){const[t0,t1]=win(),a=+$('#t0').value,b=+$('#t1').value,lo=Math.min(a,b),hi=Math.max(a,b);
  $('#winTxt').textContent=`${fT(t0)} – ${fT(t1)}`;$('#winDur').textContent=t1>t0?fDur(t1-t0):'Slide the two handles apart';
  const f=$('.dual i');f.style.left=`calc(15px + (100% - 30px) * ${lo/96})`;f.style.width=`calc((100% - 30px) * ${(hi-lo)/96})`;drawDay()}
function drawDay(){const s=dayStart($('#date').value),sol=solunar(s+12*H,pin.lat,pin.lon).events;
  tideChart($('#daySvg'),dayEx?.ex,s,s+24*H,{win:win(),sol,now:localDay(Date.now())===$('#date').value?Date.now():0,why:dayEx===false?'offline':''})}
async function loadDay(){const s=dayStart($('#date').value),key=$('#date').value+pin.lat.toFixed(3)+pin.lon.toFixed(3);if(key===dayKey&&dayEx)return drawDay();dayKey=key;dayEx=null;drawDay();
  try{dayEx=await tideExtremes(s,s+24*H,pin.lat,pin.lon)}catch{dayEx=false}if(key===dayKey)drawDay()}
function setDate(str,keepTimes){$('#date').value=str;$('#date').max=localDay(Date.now());
  if(!keepTimes&&str===localDay(Date.now())){const end=Math.floor((Date.now()-dayStart(str))/Q),dur=ls.get('lastDur')||12;$('#t1').value=Math.max(end,1);$('#t0').value=Math.max(0,end-dur)}
  showWin();loadDay()}
$('#date').onchange=e=>{if(e.target.value)setDate(e.target.value,true)};
document.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>setDate(localDay(Date.now()-b.dataset.day*dayMs),b.dataset.day!=='0'));
['t0','t1'].forEach(id=>$('#'+id).addEventListener('input',showWin));
function setRange(id,v){$('#'+id).value=v;$('#'+id).dispatchEvent(new Event('input'))}
/* boat and crew: picking a boat suggests its usual crew (same names as the leaderboard) */
let boats=ls.get('boats')||[],boat=ls.get('lastBoat')||'',crew=ls.get('lastCrew')||[];
const saveBoats=()=>ls.set('boats',boats);
function crewRender(){if(boat&&!boats.some(b=>b.name===boat))boat='';crew=crew.filter(n=>fishers.includes(n));
  $('#boatSel').innerHTML=boats.map(b=>`<button type="button" class="sm" data-boat="${esc(b.name)}" aria-pressed="${b.name===boat}">${esc(b.name)}</button>`).join('')+`<button type="button" class="sm" data-boat="+" aria-pressed="false">+ Add boat</button>`;
  $('#crewSel').innerHTML=fishers.map(n=>`<button type="button" class="sm who" data-crew="${esc(n)}" aria-pressed="${crew.includes(n)}">${av(n)}${esc(n)}</button>`).join('')+`<button type="button" class="sm" data-crew="+" aria-pressed="false">+ Add name</button>`;
  $('#crewN').textContent=crew.length?`(${crew.length} fishing)`:'(tap who was fishing)';
  for(const[r,i,l]of[['#boatNewRow','#boatNew',boats],['#crewNewRow','#crewNew',fishers]]){if(!l.length)$(r).hidden=false;else if(!$(i).value&&document.activeElement!==$(i))$(r).hidden=true}
  const b2=$('#boats2');if(b2)b2.innerHTML=boats.length?boats.map(b=>`<div class="sug"><span style="flex:1"><strong>${esc(b.name)}</strong><span class="note" style="display:block;margin:0">${b.crew?.length?'Usual crew: '+esc(b.crew.join(', ')):'No crew yet'}</span></span><button type="button" class="sm" data-rmb="${esc(b.name)}">Remove</button></div>`).join(''):'<p class="note">No boats yet. Add one on the Log tab.</p>'}
function addBoat(){const n=$('#boatNew').value.trim();if(!n)return;if(!boats.some(b=>b.name.toLowerCase()===n.toLowerCase()))boats.push({name:n,crew:[...crew]});saveBoats();boat=boats.find(b=>b.name.toLowerCase()===n.toLowerCase()).name;$('#boatNew').value='';$('#boatNewRow').hidden=true;crewRender()}
function addCrew(){const n=$('#crewNew').value.trim();if(!n)return;let f=fishers.find(x=>x.toLowerCase()===n.toLowerCase());if(!f){fishers.push(n);ls.set('fishers',fishers);f=n}if(!crew.includes(f))crew.push(f);$('#crewNew').value='';$('#crewNewRow').hidden=true;crewRender();bfRender()}
$('#boatAdd').onclick=addBoat;$('#crewAdd').onclick=addCrew;
$('#boatNew').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addBoat()}});
$('#crewNew').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();addCrew()}});
$('#boatSel').onclick=e=>{const t=e.target.closest('button');if(!t)return;const v=t.dataset.boat;
  if(v==='+'){$('#boatNewRow').hidden=false;$('#boatNew').focus();return}
  if(v===boat){boat='';crewRender();return}
  boat=v;const b=boats.find(x=>x.name===v);if(b?.crew?.length)crew=[...b.crew];crewRender()};
$('#crewSel').onclick=e=>{const t=e.target.closest('button');if(!t)return;const v=t.dataset.crew;
  if(v==='+'){$('#crewNewRow').hidden=false;$('#crewNew').focus();return}
  crew=crew.includes(v)?crew.filter(x=>x!==v):[...crew,v];crewRender()};
$('#method').addEventListener('input',e=>$('#methodN').textContent=METHODS[e.target.value]);
let extra=ls.get('extraFish')||[];
function fishList(){return[...MAIN_FISH,...extra]}
function renderFish(counts={}){const keep={};document.querySelectorAll('#fishRows .fish input').forEach(i=>keep[i.dataset.sp]=+i.value);const c={...keep,...counts};
  $('#fishRows').innerHTML=fishList().map(sp=>`<div class="fish"><span>${esc(sp)}${extra.includes(sp)?` <button type="button" class="sm" data-rm="${esc(sp)}" aria-label="Remove ${esc(sp)}" style="min-height:32px;padding:0 8px">×</button>`:''}</span><input type="range" min="0" max="15" step="1" value="${c[sp]||0}" data-sp="${esc(sp)}" aria-label="${esc(sp)} caught"><b>${c[sp]||0}</b></div>`).join('');
  $('#addSp').innerHTML='<option value="">+ Add another fish</option>'+MORE_FISH.filter(s=>!extra.includes(s)).map(s=>`<option>${esc(s)}</option>`).join('')}
$('#fishRows').addEventListener('input',e=>{if(e.target.dataset.sp){e.target.nextElementSibling.textContent=e.target.value;if(e.target.dataset.sp==='Snapper')snapShow()}});
function snapVals(){let a=+$('#s0').value,b=+$('#s1').value;return a>b?[b,a]:[a,b]}
function snapShow(){const n=+(document.querySelector('.fish input[data-sp="Snapper"]')?.value||0);$('#snapBox').hidden=!n;const[a,b]=snapVals();$('#snapTxt').textContent=n===1||a===b?`${a} cm`:`${a}–${b} cm`;const f=$('#snapDual i');f.style.left=`calc(15px + (100% - 30px) * ${(a-30)/40})`;f.style.width=`calc((100% - 30px) * ${(b-a)/40})`}
['s0','s1'].forEach(id=>$('#'+id).addEventListener('input',snapShow));
$('#fishRows').addEventListener('click',e=>{const sp=e.target.dataset.rm;if(!sp)return;extra=extra.filter(x=>x!==sp);ls.set('extraFish',extra);renderFish()});
$('#addSp').onchange=e=>{const sp=e.target.value;if(sp&&!extra.includes(sp)){extra.push(sp);ls.set('extraFish',extra)}renderFish()};

async function save(){
  const msg=$('#saveMsg');msg.hidden=false;const[t0,t1]=win();
  if(t1-t0<Q){msg.textContent='Slide the time handles to when you were out.';$('#daySvg').scrollIntoView({behavior:'smooth',block:'center'});return}
  if(!crew.length){msg.textContent='Tap who was fishing (under On board), then Save trip again.';const cs=$('#crewSel');cs.scrollIntoView({behavior:'smooth',block:'center'});cs.classList.remove('flash');void cs.offsetWidth;cs.classList.add('flash');$('#crewN').textContent=fishers.length?'(tap who was fishing)':'(add who was fishing)';if(!fishers.length){$('#crewNewRow').hidden=false;setTimeout(()=>$('#crewNew').focus(),400)}return}
  if(pin.src==='gps'){const g=await locate();if(g){pin.lat=g.lat;pin.lon=g.lon}}
  const counts={};document.querySelectorAll('#fishRows .fish input').forEach(i=>{if(+i.value)counts[i.dataset.sp]=+i.value});
  const sp=pin.src==='spot'?spotById(pin.spotId):nearSpot(pin.lat,pin.lon);
  const c={id:editing||'t'+t0.toString(36)+Math.random().toString(36).slice(2,6),date:$('#date').value,t0,t1,lat:+pin.lat.toFixed(5),lon:+pin.lon.toFixed(5),spot:sp?.name||'',counts,snapSize:counts.Snapper?snapVals():null,anglers:Math.max(1,crew.length),crew:[...crew],boat,method:METHODS[+$('#method').value],notes:$('#notes').value.trim(),status:'pending'};
  ls.set('lastCrew',crew);ls.set('lastBoat',boat);{const b=boats.find(x=>x.name===boat);if(b&&crew.length){b.crew=[...crew];saveBoats()}}crewRender();ls.set('lastMethod',+$('#method').value);
  ls.set('lastDur',Math.round((t1-t0)/Q));
  msg.textContent='Saving…';await putLocal(c);msg.textContent='Saved. Adding tide, moon and pressure…';await fill(c);
  msg.textContent=c.status==='ok'?`Saved ${fD(t0)}: ${countTxt(c).toLowerCase()} in ${fDur(t1-t0)}. ${c.cond.tide.movement==='Turned during trip'?'Tide turned':c.cond.tide.state+' tide'}, ${c.cond.sol.phaseName.toLowerCase()}, pressure ${c.cond.pres.trend.toLowerCase()}.`:'Saved. Some conditions could not be fetched (no signal?). They will be added next time the app is online.';
  editing=null;suggest();$('#form .pri').textContent='Save trip';$('#notes').value='';document.querySelectorAll('#fishRows .fish input[data-sp]').forEach(i=>{i.value=0;i.nextElementSibling.textContent=0});snapShow();render()}
async function fill(c){try{c.cond=await conditions(c.t0,c.t1,c.lat,c.lon);c.status=c.cond.errors.length?'partial':'ok'}catch{c.status='pending'}await putLocal(c)}
async function retryPending(){if(!navigator.onLine)return;const p=(await all()).filter(c=>c.status!=='ok');for(const c of p)await fill(c);if(p.length)render()}

/* ---------- trips list ---------- */
async function render(){
  const cs=(await all()).sort((a,b)=>b.t0-a.t0),q=$('#search').value.toLowerCase();
  const shown=cs.filter(c=>!q||[c.spot,countTxt(c),c.notes,fD(c.t0),c.boat,...(c.crew||[])].join(' ').toLowerCase().includes(q));
  const hrs=cs.reduce((a,c)=>a+(c.t1-c.t0)/H,0),fish=cs.reduce((a,c)=>a+total(c),0);
  $('#count').textContent=`${cs.length} trips · ${fish} fish · ${hrs.toFixed(0)} h`;
  $('#list').innerHTML=shown.length?shown.map(c=>{const x=c.cond||{},n=total(c);return`<div class="catch" data-id="${esc(c.id)}">
    <div class="thumb"><span>${n}</span></div>
    <div><strong>${fD(c.t0)}</strong> · ${fT(c.t0)} – ${fT(c.t1)}
      <div>${esc(countTxt(c))}${n?` <span class="note">(${(n/((c.t1-c.t0)/H)/(c.anglers||1)).toFixed(1)} per person/h)</span>`:''}</div>
      <div class="note">${c.crew?.length?esc(c.crew.join(', ')):(c.anglers||1)+' fishing'}${c.boat?' on '+esc(c.boat):''} · ${esc(c.method||'')}${c.spot?' · '+esc(c.spot):''}${c.status!=='ok'?' · conditions pending':''}</div>${chips(c)}</div>
    <div class="detail">
      ${x.tide?`<div class="fig"><svg data-tide></svg></div><p class="note">Tide ${x.tide.start?x.tide.start.h+' m '+x.tide.start.state.toLowerCase()+' at the start':''}${x.tide.end?', '+x.tide.end.h+' m '+x.tide.end.state.toLowerCase()+' at the finish':''}.${x.tide.turns.length?' '+x.tide.turns.map(e=>`${e.k} ${fT(e.t)} (${e.h} m)`).join(', ')+' during the trip.':''} Range ${x.tide.range} m. Source: ${esc(x.tide.src)}.</p>`:''}
      ${x.pres?`<div class="fig spark"><svg data-pres></svg></div><p class="note">Barometric pressure ${x.pres.now} hPa at the start: ${sgn(x.pres.d48)} over the 48 h before,${x.pres.d24!=null?` ${sgn(x.pres.d24)} over the 24 h before,`:''} ${sgn(x.pres.d3)} over the 3 h before, ${sgn(x.pres.d_trip)} during the trip.</p>`:''}
      ${x.rain&&x.rain.r48!=null?`<p class="note">Rain: ${x.rain.r24} mm in the 24 h before, ${x.rain.r48} mm in the 48 h before, ${x.rain.trip??0} mm during the trip.</p>`:''}
      ${x.sol?`<p class="note">${esc(x.sol.phaseName)}, ${x.sol.illum}% lit. Solunar: ${x.sol.majMin?x.sol.majMin+' min in a major period':''}${x.sol.majMin&&x.sol.minMin?', ':''}${x.sol.minMin?x.sol.minMin+' min in a minor period':''}${x.sol.period==='None'?'no major or minor period during the trip':''}. ${x.wx?`Wind ${x.wx.wind} km/h ${compass(x.wx.dir)} (up to ${x.wx.gust}), air ${x.wx.temp} °C, cloud ${x.wx.cloud}%.`:''}</p>`:''}
      ${c.notes?`<p>${esc(c.notes)}</p>`:''}
      <div class="row"><button class="sm" data-act="edit">Edit</button><button class="sm" data-act="refetch">Refetch conditions</button><button class="sm" data-act="del">Delete</button></div></div></div>`}).join(''):'<p class="note">No trips yet. Log your first one on the Log tab when you get home.</p>';
  trends(cs)}
$('#list').addEventListener('click',async e=>{const row=e.target.closest('.catch');if(!row)return;const act=e.target.dataset.act;
  const c=(await all()).find(x=>x.id===row.dataset.id);if(!c)return;
  if(act==='del'){if(e.target.dataset.sure){await delLocal(c.id);render()}else{e.target.dataset.sure=1;e.target.textContent='Tap again to delete'}return}
  if(act==='refetch'){e.target.textContent='Fetching…';await fill(c);render();return}
  if(act==='edit'){editing=c.id;const s=dayStart(c.date);$('#t0').value=Math.round((c.t0-s)/Q);$('#t1').value=Math.round((c.t1-s)/Q);
    for(const sp of Object.keys(c.counts))if(!fishList().includes(sp)){extra.push(sp);ls.set('extraFish',extra)}
    document.querySelectorAll('#fishRows .fish input').forEach(i=>i.value=0);renderFish(Object.fromEntries(fishList().map(sp=>[sp,c.counts[sp]||0])));
    crew=(c.crew||[]).filter(n=>fishers.includes(n));boat=c.boat||'';crewRender();if(c.snapSize){$('#s0').value=c.snapSize[0];$('#s1').value=c.snapSize[1]}snapShow();setRange('method',Math.max(0,METHODS.indexOf(c.method)));$('#notes').value=c.notes||'';const sp=spots.find(s=>s.name===c.spot);setPin(sp?{lat:sp.lat,lon:sp.lon,src:'spot',spotId:sp.id}:{lat:c.lat,lon:c.lon,src:'map'},true);
    setDate(c.date,true);$('#form .pri').textContent='Save changes';$('#saveMsg').hidden=false;$('#saveMsg').textContent=`Editing the trip on ${fD(c.t0)}.`;
    document.querySelector('.tab[data-v=log]').click();$('#form').scrollIntoView();return}
  row.classList.toggle('open');
  if(row.classList.contains('open')&&c.cond){const ts=row.querySelector('[data-tide]'),ps=row.querySelector('[data-pres]');
    if(ts)tideChart(ts,c.cond.tide.ex,c.t0-6*H,c.t1+6*H,{win:[c.t0,c.t1],sol:c.cond.sol.events});if(ps)sparkChart(ps,c.cond.pres.series)}});
$('#search').addEventListener('input',render);

/* ---------- trends: catch rate by condition ---------- */
const p24=c=>{const p=c.cond?.pres;if(!p)return null;if(p.trend24)return p.trend24;const s=p.series||[],d=s[48]-s[24];return Number.isFinite(d)?(d>1.5?'Rising':d<-1.5?'Falling':'Steady'):null};
const LIGHT=['Night','Before sunrise','First 2 h after sunrise','Daytime','2–3 h before sunset','1–2 h before sunset','Last hour before sunset','First hour after sunset','1–3 h after sunset'];
const sunCache=new Map();
function sunTimes(c){if(sunCache.has(c.id))return sunCache.get(c.id);const mid=(c.t0+c.t1)/2,ev=(c.cond?.sol?.events||[]).filter(e=>e.k==='sun');
  const use=ev.length>=2?ev:solunar(mid,c.lat,c.lon).events.filter(e=>e.k==='sun');
  const near=n=>use.filter(e=>e.n===n).sort((p,q)=>Math.abs(p.t-mid)-Math.abs(q.t-mid))[0]?.t;const r={mid,ss:near('Sunset'),sr:near('Sunrise')};sunCache.set(c.id,r);return r}
const sunEvCache=new Map();
function sunEv(c){if(sunEvCache.has(c.id))return sunEvCache.get(c.id);let ev=(c.cond?.sol?.events||[]).filter(e=>e.k==='sun');if(ev.length<2)ev=solunar((c.t0+c.t1)/2,c.lat,c.lon).events.filter(e=>e.k==='sun');sunEvCache.set(c.id,ev);return ev}
function lightAt(c,x){const ev=sunEv(c),near=n=>ev.filter(e=>e.n===n).sort((p,q)=>Math.abs(p.t-x)-Math.abs(q.t-x))[0]?.t,ss=near('Sunset'),sr=near('Sunrise');
  if(ss){const d=(x-ss)/H;if(d>=-3&&d<-2)return LIGHT[4];if(d>=-2&&d<-1)return LIGHT[5];if(d>=-1&&d<0)return LIGHT[6];if(d>=0&&d<1)return LIGHT[7];if(d>=1&&d<3)return LIGHT[8]}
  if(sr){const d=(x-sr)/H;if(d>=-2&&d<0)return LIGHT[1];if(d>=0&&d<2)return LIGHT[2]}
  return sunAlt(x,c.lat,c.lon)>0?LIGHT[3]:LIGHT[0]}
/* share a trip across the bands it covers, by time spent in each (fish assumed spread evenly) */
const shareCache=new Map();
function share(c,key,fn){const id=c.id+key+c.updated;if(shareCache.has(id))return shareCache.get(id);const m=new Map(),step=5*MIN;let n=0;
  for(let x=c.t0+step/2;x<c.t1;x+=step){const k=fn(x);if(k){m.set(k,(m.get(k)||0)+1);n++}}const r=n?[...m].map(([k,v])=>[k,v/n]):null;shareCache.set(id,r);return r}
const throughSunset=c=>{const{ss}=sunTimes(c);return ss&&ss>=c.t0&&ss<=c.t1?'Yes':'No'};
const RAIN=['Dry','1–5 mm','5–20 mm','Over 20 mm'];
const rainB=r=>r==null?null:RAIN[r<1?0:r<5?1:r<20?2:3];
const WIND=['Under 5 km/h','5–10 km/h','10–15 km/h','15–20 km/h','20–30 km/h','Over 30 km/h'];
const windB=w=>WIND[w<5?0:w<10?1:w<15?2:w<20?3:w<30?4:5];
const DIMS=[
 ['Tide during the trip',c=>c.cond?.tide?.movement,['Incoming','Outgoing','Turned during trip']],
 ['Tide stage',c=>c.cond?.tide?.ex?share(c,'tide',x=>tideAt(c.cond.tide.ex,x)?.stage):null,['Low','Early incoming','Late incoming','High','Early outgoing','Late outgoing']],
 ['Wind direction',c=>c.cond?.wx&&c.cond.wx.wind>=5?compass(c.cond.wx.dir):null,["N","NE","E","SE","S","SW","W","NW"]],
 ['Wind strength',c=>c.cond?.wx?windB(c.cond.wx.wind):null,WIND],
 ['Moon phase',c=>c.cond?.sol?.phaseName,PHASES],
 ['Solunar period fished',c=>c.cond?.sol?.period,['Major','Minor','None']],
 ['Light',c=>share(c,'light',x=>lightAt(c,x)),LIGHT],
 ['Fished through sunset',c=>c.cond?throughSunset(c):null,['Yes','No']],
 ['Barometric pressure',null,null,[['Over the 24 h before',p24,['Falling','Steady','Rising']],['Over the 48 h before',c=>c.cond?.pres?.trend,['Falling','Steady','Rising']]]],
 ['Rain',null,null,[['In the 24 h before',c=>rainB(c.cond?.rain?.r24),RAIN],['In the 48 h before',c=>rainB(c.cond?.rain?.r48),RAIN],['During the trip',c=>rainB(c.cond?.rain?.trip),RAIN]]],
 ['Method',c=>c.method||null,METHODS],
 ['Spot',c=>c.spot||null,null],
 ['Month',c=>new Date(c.t0).toLocaleDateString([],{month:'short'}),null]];
const trendOpen=new Set(ls.get('trendOpen')||[]);
let trendMode='hour';
function trends(cs){
  const opt=(sel,vals)=>{const v=sel.value;sel.innerHTML='<option value="">All fish</option>'+vals.map(s=>`<option>${esc(s)}</option>`).join('');sel.value=vals.includes(v)?v:''};
  opt($('#fSp'),[...new Set(cs.flatMap(c=>Object.keys(c.counts||{})))].sort());
  {const sel=$('#fSpot'),v=sel.value,vals=[...new Set(cs.map(c=>c.spot).filter(Boolean))].sort();sel.innerHTML='<option value="">All spots</option>'+vals.map(s=>`<option>${esc(s)}</option>`).join('');sel.value=vals.includes(v)?v:''}
  const sp=$('#fSp').value,spot=$('#fSpot').value,trips=cs.filter(c=>c.cond&&(!spot||c.spot===spot));
  const n=c=>sp?(c.counts?.[sp]||0):total(c),hrs=c=>(c.t1-c.t0)/H*(c.anglers||1);
  if(trips.length<1){$('#trends').innerHTML='<p class="note">Trends appear once you have logged a few trips. Log the blank days too, so the numbers stay honest.</p>';return}
  const F=trips.reduce((a,c)=>a+n(c),0),Hs=trips.reduce((a,c)=>a+hrs(c),0);
  $('#trends').innerHTML=`<div class="seg" role="group" style="margin:12px 0"><button type="button" data-m="hour" aria-pressed="${trendMode==='hour'}">Per person per hour</button><button type="button" data-m="trip" aria-pressed="${trendMode==='trip'}">Per person per trip</button><button type="button" data-m="size" aria-pressed="${trendMode==='size'}">Snapper size</button></div>
   <p class="note">${trips.length} trips, ${Hs.toFixed(0)} fisherman-hours, ${F} ${esc(sp?sp.toLowerCase():'fish')}: ${(F/Hs).toFixed(2)} per person per hour overall. With only a few trips in a group, read these as hints.</p>`;
  const block=(f,order)=>{const g=new Map();for(const c of trips){let r=f(c);if(!r)continue;if(!Array.isArray(r))r=[[r,1]];for(const[k,fr]of r){if(!g.has(k))g.set(k,[]);g.get(k).push({c,fr})}}if(!g.size)return null;
    const keys=(order||[...g.keys()]).filter(k=>g.has(k));
    const val=k=>{const a=g.get(k);if(trendMode==='size'){const z=a.filter(({c})=>c.snapSize&&c.counts?.Snapper);const w=z.reduce((s,{c,fr})=>s+c.counts.Snapper*fr,0);return w?z.reduce((s,{c,fr})=>s+c.counts.Snapper*fr*(c.snapSize[0]+c.snapSize[1])/2,0)/w:0}const fish=a.reduce((s,{c,fr})=>s+n(c)*fr,0);return trendMode==='hour'?fish/a.reduce((s,{c,fr})=>s+hrs(c)*fr,0):fish/a.reduce((s,{c,fr})=>s+(c.anglers||1)*fr,0)};
    const mx=Math.max(...keys.map(val),0.01),top=keys.filter(k=>val(k)===mx&&val(k))[0];
    return{top,html:'<div class="bars">'+keys.map(k=>{const v=val(k),m=g.get(k).length;return`<div class="bar"><span>${esc(k)}</span><i style="width:${(trendMode==='size'?(v?Math.max(2,(v-30)/Math.max(mx-30,1)*100):0):v/mx*100).toFixed(1)}%;${v===mx&&v?'background:var(--acc)':''}"></i><span class="n">${trendMode==='size'?(v?v.toFixed(0)+' cm':'—'):v.toFixed(1)} · ${m} trip${m>1?'s':''}</span></div>`}).join('')+'</div>'}};
  $('#trends').innerHTML+=DIMS.filter(d=>!(d[0]==='Spot'&&spot)).map(([name,f,order,sub])=>{
    const parts=(sub||[[null,f,order]]).map(([lab,sf,so])=>({lab,b:block(sf,so)})).filter(p=>p.b);if(!parts.length)return'';
    const best=parts.find(p=>p.b.top),bestTxt=best?'Best: '+esc(best.b.top)+(sub?' ('+esc(best.lab.replace(/^(Over|In) the /,'').replace(' before',''))+')':''):'';
    return`<details class="tr" data-name="${esc(name)}"${trendOpen.has(name)?' open':''}><summary><span>${name}</span><span class="note">${bestTxt}</span></summary>${/^(Light|Tide stage)$/.test(name)?'<p class="note" style="margin:0 0 6px">Each trip is shared across the bands it covered, by time spent in each (fish assumed spread evenly through the trip).</p>':''}${parts.map(p=>(p.lab?`<p class="lab" style="margin:6px 0 4px">${esc(p.lab)}</p>`:'')+p.b.html).join('')}</details>`}).join('')}
$('#trends').addEventListener('click',e=>{const m=e.target.dataset.m;if(m){trendMode=m;render()}});
$('#trends').addEventListener('toggle',e=>{const d=e.target;if(!d.dataset?.name)return;d.open?trendOpen.add(d.dataset.name):trendOpen.delete(d.dataset.name);ls.set('trendOpen',[...trendOpen])},true);
$('#fSp').onchange=render;$('#fSpot').onchange=render;

/* ---------- leaderboard: individual good fish ---------- */
let lastTab='log';
function openFish(){bfRender();document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-fish'));$('#bfMsg').hidden=true;scrollTo(0,0)}
function closeFish(to){document.querySelector(`.tab[data-v="${to||lastTab}"]`).click()}
document.querySelectorAll('.gofish').forEach(b=>b.onclick=openFish);
const BF_SP=['Snapper','Trevally','Kahawai','Kingfish','Gurnard','John Dory','Other'];
let bigFish=ls.get('bigFish')||[],fishers=ls.get('fishers')||[],bfWho=ls.get('bfWho')||'',bfSp=ls.get('bfSp')||'Snapper',lbMode='month',lbOff=0;
const saveBig=()=>ls.set('bigFish',bigFish);
let bfPhoto=null;
const av=(n,cls='av')=>{const p=PH.get('a:'+n);return p?`<img class="${cls}" src="${p}" alt="">`:`<span class="${cls}">${esc(n.slice(0,1).toUpperCase())}</span>`};
function anglersRender(){$('#anglers2').innerHTML=fishers.length?fishers.map(n=>`<div class="sug"><label class="avlab" title="Change photo">${av(n,'av big2')}<input type="file" accept="image/*" data-avp="${esc(n)}" hidden></label><span style="flex:1"><strong>${esc(n)}</strong><span class="note" style="display:block;margin:0">${bigFish.filter(f=>f.who===n).length} fish recorded · tap the photo to change it</span></span><button type="button" class="sm" data-rmw="${esc(n)}">Remove</button></div>`).join(''):'<p class="note">No anglers yet. Add one in Record a good fish above.</p>'}
function bfRender(){
  if(bfWho&&!fishers.includes(bfWho))bfWho='';
  $('#bfWho').innerHTML=fishers.map(n=>`<button type="button" class="sm who" data-who="${esc(n)}" aria-pressed="${n===bfWho}">${av(n)}${esc(n)}</button>`).join('')+`<button type="button" class="sm" data-who="+" aria-pressed="false">+ Add name</button>`;
  if(!fishers.length)$('#bfNewRow').hidden=false;else if(!$('#bfNew').value&&document.activeElement!==$('#bfNew'))$('#bfNewRow').hidden=true;
  $('#bfSp').innerHTML=BF_SP.map(n=>`<button type="button" class="sm" data-sp2="${esc(n)}" aria-pressed="${n===bfSp}">${esc(n)}</button>`).join('');
  const cur=pin.src==='spot'&&spotById(pin.spotId)?.name||nearSpot(pin.lat,pin.lon)?.name||'';
  $('#bfSpot').innerHTML='<option value="">No spot</option>'+spots.map(s=>`<option${s.name===cur?' selected':''}>${esc(s.name)}</option>`).join('');
  if(!$('#bfDate').value)$('#bfDate').value=localDay(Date.now());$('#bfDate').max=localDay(Date.now());
  $('#bfPhPrev').innerHTML=bfPhoto?`<img src="${bfPhoto}" alt="Fish photo" class="fishph"><button type="button" class="sm" id="bfPhRm">Remove photo</button>`:'';$('#bfPhBtn').textContent=bfPhoto?'Change photo':'📷 Add photo of the fish';anglersRender()}
const bfLenShow=()=>$('#bfLenN').textContent=$('#bfLen').value+' cm';
$('#bfLen').addEventListener('input',bfLenShow);
$('#bfForm').addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;
  if(t.dataset.len){const r=$('#bfLen');r.value=+r.value+ +t.dataset.len;bfLenShow();return}
  if(t.dataset.who==='+'){$('#bfNewRow').hidden=false;$('#bfNew').focus();return}
  if(t.dataset.who){bfWho=t.dataset.who;ls.set('bfWho',bfWho);bfRender();return}
  if(t.dataset.sp2){bfSp=t.dataset.sp2;ls.set('bfSp',bfSp);bfRender();return}});
function bfAddName(){setTimeout(crewRender);const n=$('#bfNew').value.trim();if(!n)return;if(!fishers.some(x=>x.toLowerCase()===n.toLowerCase()))fishers.push(n);ls.set('fishers',fishers);bfWho=fishers.find(x=>x.toLowerCase()===n.toLowerCase());ls.set('bfWho',bfWho);$('#bfNew').value='';$('#bfNewRow').hidden=true;bfRender()}
$('#bfAdd').onclick=bfAddName;
$('#bfBack').onclick=()=>closeFish();
$('#bfPh').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{bfPhoto=await shrink(f,900)}catch{$('#bfMsg').hidden=false;$('#bfMsg').textContent='That photo could not be read.'}e.target.value='';bfRender()};
$('#bfPhPrev').onclick=e=>{if(e.target.id==='bfPhRm'){bfPhoto=null;bfRender()}};
$('#anglers2').onchange=async e=>{const n=e.target.dataset.avp,f=e.target.files?.[0];if(!n||!f)return;try{await photoPut('a:'+n,await shrink(f,240,true))}catch{}bfRender();lbRender();crewRender()};
$('#boats2').onclick=e=>{const n=e.target.dataset.rmb;if(!n)return;if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent='Tap again';return}boats=boats.filter(b=>b.name!==n);saveBoats();crewRender()};
$('#anglers2').onclick=e=>{const n=e.target.dataset.rmw;if(!n)return;if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent='Tap again';return}fishers=fishers.filter(x=>x!==n);ls.set('fishers',fishers);photoDel('a:'+n);bfRender();lbRender();crewRender()};
$('#bfNew').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();bfAddName()}});
$('#bfForm').addEventListener('submit',e=>{e.preventDefault();const m=$('#bfMsg');m.hidden=false;
  if($('#bfNew').value.trim())bfAddName();
  if(!bfWho){m.textContent='Pick who caught it first.';return}
  const kg=parseFloat($('#bfKg').value),f={id:'f'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),who:bfWho,sp:bfSp,cm:+$('#bfLen').value,kg:kg>0?+kg.toFixed(2):null,date:$('#bfDate').value||localDay(Date.now()),spot:$('#bfSpot').value};
  bigFish.push(f);saveBig();$('#bfKg').value='';if(bfPhoto){f.photo=1;saveBig();photoPut('f:'+f.id,bfPhoto);bfPhoto=null}bfRender();
  m.textContent=`Saved: ${f.who}, ${f.cm} cm ${f.sp.toLowerCase()}${f.kg?`, ${f.kg} kg`:''}.`;lbMode='month';lbOff=0;lbRender();setTimeout(()=>{closeFish('board');const m2=$('#lbMsg');m2.hidden=false;m2.textContent=m.textContent},700)});
function lbRange(){const d=new Date();if(lbMode==='year'){const y=d.getFullYear()+lbOff;return{a:`${y}-01-01`,b:`${y+1}-01-01`,name:String(y)}}
  const s=new Date(d.getFullYear(),d.getMonth()+lbOff,1),e=new Date(s.getFullYear(),s.getMonth()+1,1);return{a:localDay(s),b:localDay(e),name:s.toLocaleDateString('en-NZ',{month:'long',year:'numeric'})}}
const bfDay=d=>new Date(dayStart(d)).toLocaleDateString('en-NZ',{day:'numeric',month:'short'});
function lbRender(){const r=lbRange();$('#lbPeriod').textContent=r.name;
  document.querySelectorAll('#lbMode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lb===lbMode));
  $('#lbMode').nextElementSibling.querySelector('[data-step="1"]').disabled=lbOff>=0;
  const inP=bigFish.filter(f=>f.date>=r.a&&f.date<r.b);
  const sps=[...new Set(bigFish.map(f=>f.sp))],sel=$('#lbSp'),v=sel.value||(sps.includes('Snapper')?'Snapper':'');
  sel.innerHTML='<option value="">Any fish</option>'+sps.map(s=>`<option>${esc(s)}</option>`).join('');sel.value=sps.includes(v)?v:'';
  const fs=inP.filter(f=>!sel.value||f.sp===sel.value),best=new Map(),cnt=new Map();
  const better=(x,y)=>x.cm-y.cm||(x.kg||0)-(y.kg||0);
  for(const f of fs){cnt.set(f.who,(cnt.get(f.who)||0)+1);if(!best.has(f.who)||better(f,best.get(f.who))>0)best.set(f.who,f)}
  const rank=[...best.values()].sort((x,y)=>better(y,x));
  const medal=['🥇','🥈','🥉'];
  $('#lb').innerHTML=rank.length?rank.map((f,i)=>`<div class="lbr${i?'':' p1'}" data-fid="${esc(f.id)}"><span class="pos">${medal[i]||i+1}</span>${av(f.who)}<div><strong>${esc(f.who)}</strong><div class="note" style="margin:0">${sel.value?'':esc(f.sp)+' · '}${bfDay(f.date)}${f.spot?' · '+esc(f.spot):''} · ${cnt.get(f.who)} recorded</div></div><b>${f.cm} cm${f.kg?`<span class="note" style="display:block;text-align:right;margin:0">${f.kg} kg</span>`:''}</b>${PH.get('f:'+f.id)?`<img class="fishph" src="${PH.get('f:'+f.id)}" alt="${esc(f.who)}'s ${esc(f.sp.toLowerCase())}">`:''}</div>`).join(''):`<p class="note">No ${sel.value?esc(sel.value.toLowerCase())+' ':'fish '}recorded in ${esc(r.name)} yet.</p>`;
  const list=[...inP].sort((x,y)=>y.date.localeCompare(x.date)||y.cm-x.cm);
  $('#lbList').innerHTML=list.length?list.map(f=>`<div class="sug">${PH.get('f:'+f.id)?`<img class="thumbph" src="${PH.get('f:'+f.id)}" alt="" data-big="${esc(f.id)}">`:''}<span style="flex:1">${bfDay(f.date)} · <strong>${esc(f.who)}</strong> · ${f.cm} cm ${esc(f.sp.toLowerCase())}${f.kg?`, ${f.kg} kg`:''}${f.spot?` <span class="note">${esc(f.spot)}</span>`:''}</span><button type="button" class="sm" data-delf="${esc(f.id)}">Delete</button></div>`).join(''):'<p class="note">Nothing recorded in this period.</p>'}
$('#lbMode').onclick=e=>{const m=e.target.dataset.lb;if(m){lbMode=m;lbOff=0;lbRender()}};
$('#lbPeriod').parentElement.onclick=e=>{const s=e.target.dataset.step;if(s){lbOff=Math.min(0,lbOff+ +s);lbRender()}};
$('#lbSp').onchange=lbRender;
$('#lbList').onclick=e=>{const id=e.target.dataset.delf;if(!id)return;if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent='Tap again';return}bigFish=bigFish.filter(f=>f.id!==id);saveBig();photoDel('f:'+id);lbRender();anglersRender()};
$('#lb').onclick=e=>{const r=e.target.closest('.lbr');if(r)r.classList.toggle('open')};

/* ---------- backup ---------- */
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.append(a);a.click();a.remove()}
$('#expJson').onclick=async()=>{const cs=await all();download(`fishing-journal-${localDay(Date.now())}.json`,JSON.stringify({app:'tidelog',v:3,spots,trips:cs,fishers,boats,bigFish,photos:Object.fromEntries(PH)}),'application/json');$('#bkMsg').textContent=`Exported ${cs.length} trips and ${bigFish.length} recorded fish.`};
$('#expCsv').onclick=async()=>{const cs=(await all()).sort((a,b)=>a.t0-b.t0),sps=[...new Set([...MAIN_FISH,...cs.flatMap(c=>Object.keys(c.counts||{}))])];
  const cols=['date','start','finish','hours','spot','lat','lon',...sps.map(s=>s.toLowerCase()),'snapper_min_cm','snapper_max_cm','fishermen','boat','crew','method','total_fish','fish_per_person_hour','tide_during','tide_mid_stage','tide_start_m','tide_end_m','tide_source','solunar','major_min','minor_min','moon_phase','moon_lit_pct','light','pressure_hpa','pressure_48h','pressure_24h','pressure_3h','pressure_trend','rain_24h_mm','rain_48h_mm','rain_trip_mm','wind_kmh','wind_dir','air_c','notes'];
  const q=v=>v==null?'':/[",\n]/.test(String(v))?'"'+String(v).replace(/"/g,'""')+'"':v;
  const rows=cs.map(c=>{const x=c.cond||{},h=(c.t1-c.t0)/H;return[c.date,new Date(c.t0).toTimeString().slice(0,5),new Date(c.t1).toTimeString().slice(0,5),h.toFixed(2),c.spot,c.lat,c.lon,...sps.map(s=>c.counts?.[s]||0),c.snapSize?.[0],c.snapSize?.[1],c.anglers||1,c.boat||'',(c.crew||[]).join('; '),c.method||'',total(c),(total(c)/h/(c.anglers||1)).toFixed(2),x.tide?.movement,x.tide?.stage,x.tide?.start?.h,x.tide?.end?.h,x.tide?.src,x.sol?.period,x.sol?.majMin,x.sol?.minMin,x.sol?.phaseName,x.sol?.illum,x.sol?.light,x.pres?.now,x.pres?.d48,x.pres?.d24,x.pres?.d3,x.pres?.trend,x.rain?.r24,x.rain?.r48,x.rain?.trip,x.wx?.wind,x.wx?compass(x.wx.dir):'',x.wx?.temp,c.notes].map(q).join(',')});
  download('fishing-journal-trips.csv',[cols.join(','),...rows].join('\n'),'text/csv')};
$('#imp').onchange=async e=>{try{const j=JSON.parse(await e.target.files[0].text());let n=0;
  for(const s of j.spots||[])if(!spots.some(x=>x.id===s.id))spots.push(s);saveSpots();
  for(const c of j.trips||[]){if(c.id&&c.t0&&c.t1){await putLocal(c);n++}}
  let nf=0;for(const f of j.bigFish||[])if(f.id&&f.who&&f.cm&&!bigFish.some(x=>x.id===f.id)){bigFish.push(f);nf++}saveBig();
  for(const w of j.fishers||[])if(!fishers.includes(w))fishers.push(w);for(const b of j.boats||[])if(b.name&&!boats.some(x=>x.name===b.name))boats.push(b);saveBoats();crewRender();for(const[k,v]of Object.entries(j.photos||{}))if(!PH.has(k)&&/^data:image\//.test(v))await photoPut(k,v);ls.set('fishers',fishers);bfRender();lbRender();
  $('#bkMsg').textContent=`Imported ${n} trips and ${nf} recorded fish.`;renderSpotSel();render()}catch{$('#bkMsg').textContent='That file could not be read as a Fishing Journal backup.'}};

/* ---------- shared journal: Firebase Firestore on the free Spark plan ----------
   Everything stays on the phone as before; when a journal is joined, each trip, spot, boat, angler,
   recorded fish and photo is also one Firestore doc in journals/<id>/items. Last write wins per item. */
const FB=window.FJ_FIREBASE||null,FB_BASE=window.FJ_FB_BASE||'https://www.gstatic.com/firebasejs/13.4.0/';
const SY={jid:ls.get('journalId')||'',state:'off',seen:ls.get('syncSeen')||{},F:null,db:null,unsub:null,last:0,err:'',first:false};
const hsh=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)+s.length.toString(36)};
const dkey=(k,id)=>k+'~'+encodeURIComponent(id).replace(/\./g,'%2E');
let seenT=0;const saveSeen=()=>{clearTimeout(seenT);seenT=setTimeout(()=>ls.set('syncSeen',SY.seen),300)};
function shrinkData(u,max){return fetch(u).then(r=>r.blob()).then(b=>shrink(b,max))}
async function syncMark(k,id,obj){if(!SY.db||!SY.jid)return;const key=dkey(k,id);
  if(k==='photo'&&obj&&obj.length>350000){try{obj=await shrinkData(obj,id.startsWith('a:')?240:900)}catch{return}}
  const j=obj==null?'':JSON.stringify(obj),h=obj==null?'x':hsh(j);if(SY.seen[key]===h)return;SY.seen[key]=h;saveSeen();
  SY.F.setDoc(SY.F.doc(SY.db,'journals',SY.jid,'items',key),{k,id,j,del:obj==null,t:Date.now()}).catch(e=>{delete SY.seen[key];saveSeen();SY.err=e.code||e.message;syncUI()})}
const arrKinds=()=>({spot:[spots,x=>x.id],boat:[boats,x=>x.name],angler:[fishers,x=>x],fish:[bigFish,x=>x.id]});
function syncArrays(){if(!SY.db)return;for(const[k,[arr,idf]]of Object.entries(arrKinds())){const have=new Set();
  for(const x of arr){const id=idf(x);have.add(dkey(k,id));syncMark(k,id,x)}
  for(const key of Object.keys(SY.seen))if(key.startsWith(k+'~')&&!have.has(key)&&SY.seen[key]!=='x')syncMark(k,decodeURIComponent(key.slice(k.length+1)),null)}}
let soonT=0;window.FJsyncSoon=()=>{clearTimeout(soonT);soonT=setTimeout(syncArrays,800)};
window.FJsyncMark=(k,id,obj)=>{syncMark(k,id,obj)};
async function syncAll(){syncArrays();for(const c of await all())syncMark('trip',c.id,c);for(const[id,d]of PH)syncMark('photo',id,d)}
let reT=0;function rerender(){clearTimeout(reT);reT=setTimeout(()=>{renderSpotSel();crewRender();bfRender();lbRender();render();$('#where').textContent=pinLabel()},250)}
async function applyRemote(d){const key=dkey(d.k,d.id),h=d.del?'x':hsh(d.j);if(SY.seen[key]===h)return false;
  const o=d.del?null:JSON.parse(d.j),put=(arr,idf)=>{const i=arr.findIndex(x=>idf(x)===d.id);if(o==null){if(i>=0)arr.splice(i,1)}else if(i>=0)arr[i]=o;else arr.push(o)};
  if(d.k==='trip'){const loc=(await all()).find(c=>c.id===d.id);if(loc&&(loc.updated||0)>d.t)return false;if(o)await putLocal(o,true);else await delLocal(d.id,true)}
  else if(d.k==='photo'){if(o)await photoPut(d.id,o,true);else await photoDel(d.id,true)}
  else{const[arr,idf]=arrKinds()[d.k]||[];if(!arr)return false;put(arr,idf);
    const lk={spot:'spots',boat:'boats',angler:'fishers',fish:'bigFish'}[d.k];try{localStorage.setItem(lk,JSON.stringify(arr))}catch{}}
  SY.seen[key]=h;return true}
async function syncStart(){if(!SY.jid){syncUI();return}if(!FB){SY.state='nocfg';syncUI();return}
  SY.state='connecting';SY.err='';syncUI();
  try{const[A,Au,F]=await Promise.all(['firebase-app.js','firebase-auth.js','firebase-firestore.js'].map(f=>import(FB_BASE+f)));
    const app=A.getApps().length?A.getApp():A.initializeApp(FB),auth=Au.getAuth(app);
    let db;try{db=F.initializeFirestore(app,{localCache:F.persistentLocalCache({tabManager:F.persistentMultipleTabManager()})})}catch{db=F.getFirestore(app)}
    if(window.FJ_EMU&&!SY.emu){SY.emu=1;Au.connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});F.connectFirestoreEmulator(db,'127.0.0.1',8085)}
    if(!auth.currentUser)await Au.signInAnonymously(auth);
    SY.F=F;SY.db=db;SY.first=false;
    SY.unsub=F.onSnapshot(F.collection(db,'journals',SY.jid,'items'),async snap=>{let n=0;
        for(const ch of snap.docChanges()){if(ch.type==='removed'||ch.doc.metadata.hasPendingWrites)continue;try{if(await applyRemote(ch.doc.data()))n++}catch(e){console.log('sync apply',e.message)}}
        saveSeen();if(n)rerender();SY.state=snap.metadata.fromCache?'cached':'on';if(!snap.metadata.fromCache)SY.last=Date.now();syncUI();
        if(!SY.first){SY.first=true;syncAll()}},
      e=>{SY.state='error';SY.err=e.code||e.message;syncUI()});
  }catch(e){SY.state='error';SY.err=navigator.onLine?(e.code||e.message):'offline';syncUI()}}
function syncStop(){SY.unsub?.();SY.unsub=null;SY.db=null;SY.jid='';SY.seen={};ls.set('journalId','');ls.set('syncSeen',{});SY.state='off';syncUI()}
const inviteUrl=()=>location.origin+location.pathname+'#join='+SY.jid;
function syncUI(){const box=$('#syncBox');if(!box)return;const join=pendingJoin&&pendingJoin!==SY.jid;
  const st={off:'Off. Trips are on this phone only.',nocfg:'Shared journal is not set up on this site yet.',connecting:'Connecting…',cached:'Offline. Changes are saved on this phone and will sync when you are back online.',on:'On. Everything syncs to everyone in this journal.',error:'Could not sync'+(SY.err?` (${esc(SY.err)})`:'')+'. Changes are kept on this phone and will sync later.'}[SY.state];
  box.innerHTML=(join?`<div class="status" style="background:var(--acc);color:#fff"><strong>You've been invited to a shared Fishing Journal.</strong> Join to see everyone's trips and the leaderboard. Your own trips on this phone are added to it.</div><div class="row" style="margin-top:8px"><button type="button" class="sm" data-sy="join" style="background:var(--sea);color:#fff">Join shared journal</button><button type="button" class="sm" data-sy="nojoin">Not now</button></div>`:'')+
  `<p class="note" style="margin-top:${join?10:0}px"><strong>Status:</strong> ${st}${SY.last&&SY.state==='on'?'':''}</p>`+
  (SY.jid?`<div class="row"><button type="button" class="sm" data-sy="invite">Invite someone</button><button type="button" class="sm" data-sy="leave">Leave on this phone</button></div><p class="note" id="syInv"></p>`:
   FB?`<div class="row"><button type="button" class="sm" data-sy="create">Start a shared journal</button></div><p class="note">Starts a journal with everything on this phone, then gives you a link to send to the others.</p>`:'')}
let pendingJoin=(location.hash.match(/join=([A-Za-z0-9]{20,})/)||[])[1]||'';
if(pendingJoin&&pendingJoin===SY.jid)pendingJoin='';
$('#syncBox')?.addEventListener('click',async e=>{const a=e.target.dataset.sy;if(!a)return;
  if(a==='create'){const r=crypto.getRandomValues(new Uint8Array(18));SY.jid=[...r].map(b=>'abcdefghijkmnopqrstuvwxyz23456789'[b%33]).join('')+'fj';ls.set('journalId',SY.jid);SY.seen={};syncStart();return}
  if(a==='join'){SY.unsub?.();SY.jid=pendingJoin;pendingJoin='';ls.set('journalId',SY.jid);SY.seen={};ls.set('syncSeen',{});history.replaceState(null,'',location.pathname);syncStart();return}
  if(a==='nojoin'){pendingJoin='';history.replaceState(null,'',location.pathname);syncUI();return}
  if(a==='invite'){const u=inviteUrl();try{if(navigator.share){await navigator.share({title:'Fishing Journal',text:'Join our shared Fishing Journal',url:u});return}}catch(err){if(err.name==='AbortError')return}
    try{await navigator.clipboard.writeText(u);$('#syInv').textContent='Link copied. Paste it in a text to the others: '+u}catch{$('#syInv').textContent='Send this link to the others: '+u}return}
  if(a==='leave'){if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent='Tap again to leave';return}syncStop()}});
addEventListener('online',()=>{if(SY.jid&&SY.state==='error')syncStart()});

/* ---------- wiring ---------- */
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.setAttribute('aria-selected',x===b));document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+b.dataset.v));scrollTo(0,0);if(b.dataset.v==='log'){if(map)map.invalidateSize();drawDay();drawNow()}if(b.dataset.v==='board'){bfRender();lbRender()}lastTab=b.dataset.v;$('#lbMsg').hidden=true});
$('#form').addEventListener('submit',e=>{e.preventDefault();save()});
$('#refresh').onclick=refreshNow;
const ro=new ResizeObserver(()=>{drawNow();drawDay()});ro.observe($('#tideSvg'));
addEventListener('online',retryPending);
ports().then(ps=>{$('#tideFiles').textContent=ps.length?'Tide tables loaded: '+ps.filter(p=>Object.keys(p.files||{}).length).map(p=>p.name+' '+Object.keys(p.files).join(', ')).join('; ')+'.':'No LINZ tide tables found; using the Open-Meteo model.'});
window.TideLog={SY,syncStart,conditions,solunar,parseLinz,tideAt,tideExtremes,extremes,nzToUtc,putLocal,all,render,setSpots:s=>{spots=s;ls.set('spots',s);renderSpotSel()},photoPut,setBigFish:(f,n)=>{bigFish=f;fishers=n;saveBig();ls.set('fishers',n);bfRender();lbRender();crewRender()},setBoats:(b,c)=>{boats=b;saveBoats();boat=b[0]?.name||'';crew=c;crewRender()}};
initMap();renderSpotSel();bfRender();bfLenShow();lbRender();photoLoad().then(()=>{bfRender();lbRender();crewRender();syncStart()});renderFish();crewRender();setRange('method',ls.get('lastMethod')??2);snapShow();setDate(localDay(Date.now()));
{const tb=document.querySelector(`.tab[data-v="${pendingJoin?'trends':location.hash.slice(1)}"]`);if(tb)tb.click();if(pendingJoin)setTimeout(()=>$('#syncBox').scrollIntoView({block:'center'}),300)}syncUI();
$('#where').textContent=pinLabel();
if(pin.src==='gps')locate().then(g=>{if(g)setPin({lat:g.lat,lon:g.lon,src:'gps'},true);else refreshNow()});else refreshNow();
render();setTimeout(retryPending,3000);
}
