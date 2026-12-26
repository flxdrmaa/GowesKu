const $=id=>document.getElementById(id);
let S={dist:0,pts:[],route:[],wheel:2105};
try{Object.assign(S,JSON.parse(localStorage.gowes))}catch{}
const save=()=>{try{localStorage.gowes=JSON.stringify(S)}catch{$('src').textContent='Penyimpanan penuh'}};
let autoFollow=false,hd=0,fit=null,rec=false,pos=null,prev=null,speed=0,zoom=1,wheelAt=0,gpsAt=0,lock,alerted=0,alts=[],odo=0,hrs={n:0,sum:0,max:0};

const meters=(a,b)=>{const k=111320,x=(b[1]-a[1])*k*Math.cos(a[0]*Math.PI/180),y=(b[0]-a[0])*k;return Math.hypot(x,y)};
const wheelOn=()=>Date.now()-wheelAt<5000;

function move(d){
  odo+=d; if(rec) S.dist+=d;
}
function onGps(g){
  const c=g.coords,p=[c.latitude,c.longitude];
  $('sig').textContent=`GPS ±${Math.round(c.accuracy)} m`;
  if(c.accuracy>20){if(c.accuracy<=50){pos=p;draw()}return;}
  const dt=prev?(g.timestamp-prev.t)/1000:0, d=prev?meters(prev.p,p):0;
  let v=c.speed!=null?c.speed*3.6:(dt>0?d/dt*3.6:0);
  if(v>100) return;
  if(v<2) v=0;
  if(autoFollow&&v>4){autoFollow=false;fit=null;zoom=1}
  if(v>0&&prev&&d>3) hd=c.heading??(Math.atan2((p[1]-prev.p[1])*Math.cos(p[0]*Math.PI/180),p[0]-prev.p[0])*180/Math.PI);
  pos=p; gpsAt=Date.now();
  if(!wheelOn()){
    speed=v===0?0:speed*0.3+v*0.7;
    if(v>0&&dt<10) move(d);
  }
  if(rec&&v>0) S.pts.push([...p,c.altitude,g.timestamp]);
  if(c.altitude!=null) grade(c.altitude);
  prev={p,t:g.timestamp};
  route(); draw();
}
function grade(alt){
  alts.push([odo,alt]);
  while(alts.length>2&&odo-alts[1][0]>=60) alts.shift();
  const run=odo-alts[0][0];
  $('grade').textContent=run>=40?Math.max(-30,Math.min(30,(alt-alts[0][1])/run*100)).toFixed(1):'--';
}
function route(){
  const r=S.route; if(r.length<2||!pos) return;
  const k=111320,cos=Math.cos(pos[0]*Math.PI/180),xy=p=>[(p[1]-pos[1])*k*cos,(p[0]-pos[0])*k];
  let best=1e12,left=0,after=0;
  for(let i=r.length-2;i>=0;i--){
    const a=xy(r[i]),b=xy(r[i+1]),dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    const t=len?Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/(len*len))):0;
    const off=Math.hypot(a[0]+t*dx,a[1]+t*dy);
    if(off<best){best=off;left=after+(1-t)*len}
    after+=len;
  }
  $('left').textContent=`🏁 ${(left/1000).toFixed(2)} km`;
  const out=best>50;
  $('turn').textContent=out?`Keluar rute ${Math.round(best)} m`:nextTurn(after-left,left);
  if(out&&Date.now()-alerted>15000){alerted=Date.now();beep();navigator.vibrate?.([300,100,300])}
}
let audio;
function beep(){if(!audio)return;const o=audio.createOscillator();o.connect(audio.destination);o.frequency.value=880;o.start();o.stop(audio.currentTime+.4)}

const tiles=new Map();
const web=location.protocol.startsWith('http'); // tanpa alamat web, server peta menolak (403)
function tile(z,x,y){
  const u=`https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  let i=tiles.get(u);
  if(!i){i=new Image();i.referrerPolicy='strict-origin-when-cross-origin';i.crossOrigin='anonymous';i.onload=draw;i.onerror=()=>setTimeout(()=>tiles.delete(u),15000);i.src=u;tiles.set(u,i);if(tiles.size>200)tiles.delete(tiles.keys().next().value)}
  return i;
}
const merc=p=>{const r=p[0]*Math.PI/180;return[(p[1]+180)/360,(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2]};
let queued=false;
function draw(){if(!queued){queued=true;requestAnimationFrame(paint)}}
function paint(){
  queued=false;
  const c=$('map'),w=c.width=c.clientWidth,h=c.height=c.clientHeight,x=c.getContext('2d');
  const o=fit?fit.c:pos||S.route[0]||[-7.7956,110.3695];
  const ppm=(fit?fit.ppm:0.6)*zoom,world=ppm*40075016*Math.cos(o[0]*Math.PI/180);
  const z=Math.max(3,Math.min(19,Math.round(Math.log2(world/256)))),n=2**z,size=world/n,m0=merc(o),cy=h/2+(fit?28:0);
  const xy=p=>{const m=merc(p);return[w/2+(m[0]-m0[0])*world,cy+(m[1]-m0[1])*world]};
  const left=m0[0]*world-w/2,top=m0[1]*world-cy;
  for(let tx=Math.floor(left/size);tx*size<left+w;tx++)for(let ty=Math.floor(top/size);ty*size<top+h;ty++){
    if(ty<0||ty>=n||!web)continue;const i=tile(z,(tx%n+n)%n,ty);
    if(i.complete&&i.naturalWidth)x.drawImage(i,tx*size-left,ty*size-top,size+1,size+1);
  }
  if(!web){x.font='700 14px sans-serif';x.fillStyle='#14181b';x.fillText('Peta perlu dibuka lewat alamat https',10,h/2)}
  x.lineJoin=x.lineCap='round';
  for(const [line,color,wd] of [[S.route,'#0b6b2c',12],[S.route,'#27c24c',8],[S.pts,'#17c8f0',5]]){
    x.beginPath();line.forEach((p,i)=>x[i?'lineTo':'moveTo'](...xy(p)));x.strokeStyle=color;x.lineWidth=wd;x.stroke();
  }
  // panah arah di sepanjang rute
  let gap=30;x.strokeStyle='#06330f';x.lineWidth=2.5;
  for(let i=1;i<S.route.length;i++){
    const a=xy(S.route[i-1]),b=xy(S.route[i]),len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(!len)continue;const ang=Math.atan2(b[1]-a[1],b[0]-a[0]);
    for(;gap<len;gap+=55){x.save();x.translate(a[0]+(b[0]-a[0])*gap/len,a[1]+(b[1]-a[1])*gap/len);x.rotate(ang);x.beginPath();x.moveTo(-3,-4);x.lineTo(2,0);x.lineTo(-3,4);x.stroke();x.restore()}
    gap-=len;
  }
  if(pos){x.save();x.translate(...xy(pos));x.beginPath();x.arc(0,0,15,0,7);x.fillStyle='#1e63e8';x.fill();x.strokeStyle='#fff';x.lineWidth=3;x.stroke();
    x.rotate(hd*Math.PI/180);x.beginPath();x.moveTo(0,-9);x.lineTo(7,7);x.lineTo(0,3);x.lineTo(-7,7);x.fillStyle='#fff';x.fill();x.restore()}
  const nice=[20,50,100,200,500,1000,2000,5000,10000].find(v=>v*ppm>=40)||20000;
  $('scale').textContent=nice<1000?nice+' m':nice/1000+' km';$('scale').style.width=Math.round(nice*ppm)+'px';
}

// Belokan dihitung dari bentuk garis rute
let turnSrc,turns=[];
function findTurns(){
  const r=S.route,cum=[0];for(let i=1;i<r.length;i++)cum[i]=cum[i-1]+meters(r[i-1],r[i]);
  const brg=(a,b)=>Math.atan2((b[1]-a[1])*Math.cos(a[0]*Math.PI/180),b[0]-a[0])*180/Math.PI;
  turns=[];turnSrc=r;
  for(let j=1;j<r.length-1;j++){
    let a=j-1,b=j+1;while(a>0&&cum[j]-cum[a]<20)a--;while(b<r.length-1&&cum[b]-cum[j]<20)b++;
    const d=((brg(r[j],r[b])-brg(r[a],r[j])+540)%360)-180;
    if(Math.abs(d)>45&&(!turns.length||cum[j]-turns.at(-1).at>40))turns.push({at:cum[j],icon:d<0?'↰':'↱'});
  }
}
function nextTurn(done,left){
  if(turnSrc!==S.route)findTurns();
  const t=turns.find(t=>t.at>done+5);
  const d=t?t.at-done:left;
  return `${t?t.icon:'🏁'} ${d<1000?Math.round(d/10)*10+' m':(d/1000).toFixed(1)+' km'}`;
}
$('cmp').onclick=()=>{if(fit){fit=null;zoom=1;draw()}else if(S.route.length>1)overview()};

// Sensor Bluetooth: CSC (kecepatan/cadence) dan detak jantung
let lastW,lastC,cadAt=0;
function onCsc(e){
  const v=e.target.value,f=v.getUint8(0);let i=1;
  if(f&1){
    const n=v.getUint32(i,true),t=v.getUint16(i+4,true);i+=6;
    if(lastW){
      const dn=(n-lastW.n)>>>0,dt=((t-lastW.t)&65535)/1024;
      if(dn>0&&dn<100&&dt>0){const d=dn*S.wheel/1000;speed=d/dt*3.6;move(d);wheelAt=Date.now()}
      else if(wheelOn()&&Date.now()-wheelAt>2500) speed=0;
    }
    lastW={n,t};
  }
  if(f&2){
    const n=v.getUint16(i,true),t=v.getUint16(i+2,true);
    if(lastC){const dn=(n-lastC.n)&65535,dt=((t-lastC.t)&65535)/1024;
      if(dn&&dt){$('cad').textContent=Math.round(dn/dt*60);cadAt=Date.now()}}
    lastC={n,t};
  }
}
function onHr(e){
  const v=e.target.value,bpm=v.getUint8(0)&1?v.getUint16(1,true):v.getUint8(1);
  $('bpm').textContent=bpm;
  if(rec&&bpm){hrs.n++;hrs.sum+=bpm;hrs.max=Math.max(hrs.max,bpm);$('avg').textContent=Math.round(hrs.sum/hrs.n);$('max').textContent=hrs.max}
  $('mark').style.display='block';$('mark').style.left=Math.max(0,Math.min(96,(bpm-90)))+'%';
}
async function connect(type){
  const [svc,chr,fn]=type==='hr'?['heart_rate','heart_rate_measurement',onHr]:['cycling_speed_and_cadence','csc_measurement',onCsc];
  try{
    const dev=await navigator.bluetooth.requestDevice({filters:[{services:[svc]}]});
    const start=async()=>{const s=await dev.gatt.connect(),ch=await(await s.getPrimaryService(svc)).getCharacteristic(chr);ch.oncharacteristicvaluechanged=fn;await ch.startNotifications()};
    dev.ongattserverdisconnected=()=>setTimeout(()=>start().catch(()=>alert('Sensor terputus, sambungkan lagi')),2000);
    await start(); alert('Sensor tersambung');
  }catch(e){alert('Gagal menyambung: '+e.message)}
}

const wake=async()=>{try{lock=await navigator.wakeLock.request('screen')}catch{}};
$('go').onclick=()=>{rec=!rec;if(rec){fit=null;zoom=1;draw()}audio||=new AudioContext();$('go').textContent=rec?'❚❚':'▶';$('go').setAttribute('aria-label',rec?'Jeda':'Lanjut');$('rec').textContent=rec?'● REC':'';wake();save()};
document.onvisibilitychange=()=>{if(!document.hidden)wake()};
$('menu').onclick=()=>$('dlg').showModal();$('close').onclick=()=>$('dlg').close();
document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>connect(b.dataset.s));
$('in').onclick=()=>{zoom*=1.6;draw()};$('out').onclick=()=>{zoom/=1.6;draw()};
$('wheel').value=S.wheel;$('wheel').onchange=e=>{S.wheel=+e.target.value||2105;save()};
function overview(){
  const c=$('map'),la=S.route.map(p=>p[0]),lo=S.route.map(p=>p[1]);
  const lim=a=>a.reduce((m,v)=>[Math.min(m[0],v),Math.max(m[1],v)],[a[0],a[0]]);
  const [s,n]=lim(la),[w,e]=lim(lo),mid=[(s+n)/2,(w+e)/2];
  const dx=meters([mid[0],w],[mid[0],e])||1,dy=meters([s,mid[1]],[n,mid[1]])||1;
  fit={c:mid,ppm:Math.min((c.clientWidth-140)/dx,(c.clientHeight-170)/dy)};zoom=1;draw();
}
$('pick').onclick=()=>$('gpx').click();
$('gpx').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  const x=new DOMParser().parseFromString(await f.text(),'text/xml');
  let n=[...x.getElementsByTagName('trkpt')];if(!n.length)n=[...x.getElementsByTagName('rtept')];
  const r=n.map(p=>[parseFloat(p.getAttribute('lat')),parseFloat(p.getAttribute('lon'))]).filter(p=>p.every(Number.isFinite));
  if(r.length<2)return alert('File ini bukan GPX yang berisi rute');
  S.route=r;save();$('dlg').close();
  const km=(r.reduce((t,p,i)=>i?t+meters(r[i-1],p):0,0)/1000).toFixed(2);
  overview();autoFollow=true;$('turn').hidden=false;$('turn').textContent=`Rute ${km} km`;$('left').textContent=`🏁 ${km} km`;
};
$('exp').onclick=()=>{
  const body=S.pts.map(p=>`<trkpt lat="${p[0]}" lon="${p[1]}">${p[2]!=null?`<ele>${p[2]}</ele>`:''}<time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([`<?xml version="1.0"?><gpx version="1.1" creator="GowesKu" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${body}</trkseg></trk></gpx>`]));a.download='gowes.gpx';a.click();
};
$('reset').onclick=()=>{if(confirm('Hapus data perjalanan?')){S.dist=0;S.pts=[];hrs={n:0,sum:0,max:0};save();draw()}};

setInterval(()=>{
  const now=Date.now();
  if(wheelAt&&now-wheelAt>2500&&wheelOn()) speed=0;
  if(!wheelOn()&&now-gpsAt>5000) speed=0;
  if(now-cadAt>3000&&cadAt) $('cad').textContent=0;
  $('spd').textContent=speed.toFixed(1);$('dist').textContent=(S.dist/1000).toFixed(2);
  $('src').textContent='Sumber: '+(wheelOn()?'sensor':'GPS');
  $('clock').textContent=new Date().toTimeString().slice(0,5);
},500);
setInterval(save,5000);addEventListener('pagehide',save);
navigator.getBattery?.().then(b=>{const u=()=>$('bat').textContent=Math.round(b.level*100)+'%';b.onlevelchange=u;u()});
navigator.geolocation.watchPosition(onGps,e=>$('sig').textContent=e.code===1?'Izinkan lokasi':'Mencari GPS',{enableHighAccuracy:true,maximumAge:0});
navigator.storage?.persist?.();
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
addEventListener('resize',draw);draw();

$('turn').hidden=S.route.length<2;
let prompt_;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt_=e});
$('install').onclick=async()=>{
  if(!prompt_) return alert('Di Chrome, ketuk titik tiga lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama". Alamatnya harus https.');
  prompt_.prompt();await prompt_.userChoice;prompt_=null;
};
