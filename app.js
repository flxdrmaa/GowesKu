const $=id=>document.getElementById(id);
let S={dist:0,pts:[],route:[],wheel:2105};
try{Object.assign(S,JSON.parse(localStorage.gowes))}catch{}
const save=()=>{try{localStorage.gowes=JSON.stringify(S)}catch{$('src').textContent='Penyimpanan penuh'}};
let rec=false,pos=null,prev=null,speed=0,zoom=1,wheelAt=0,gpsAt=0,lock,alerted=0,alts=[],odo=0,hrs={n:0,sum:0,max:0};

const meters=(a,b)=>{const k=111320,x=(b[1]-a[1])*k*Math.cos(a[0]*Math.PI/180),y=(b[0]-a[0])*k;return Math.hypot(x,y)};
const wheelOn=()=>Date.now()-wheelAt<5000;

function move(d){
  odo+=d; if(rec) S.dist+=d;
}
function onGps(g){
  const c=g.coords,p=[c.latitude,c.longitude];
  $('sig').textContent=`GPS ±${Math.round(c.accuracy)} m`;
  if(c.accuracy>20) return;
  const dt=prev?(g.timestamp-prev.t)/1000:0, d=prev?meters(prev.p,p):0;
  let v=c.speed!=null?c.speed*3.6:(dt>0?d/dt*3.6:0);
  if(v>100) return;
  if(v<2) v=0;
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
  $('turn').textContent=out?`Keluar rute ${Math.round(best)} m`:'Di jalur';
  if(out&&Date.now()-alerted>15000){alerted=Date.now();beep();navigator.vibrate?.([300,100,300])}
}
let audio;
function beep(){if(!audio)return;const o=audio.createOscillator();o.connect(audio.destination);o.frequency.value=880;o.start();o.stop(audio.currentTime+.4)}

function draw(){
  const c=$('map'),w=c.width=c.clientWidth,h=c.height=c.clientHeight,x=c.getContext('2d');
  const o=pos||S.route[0]; if(!o) return;
  const ppm=0.3*zoom,k=111320,cos=Math.cos(o[0]*Math.PI/180);
  const xy=p=>[w/2+(p[1]-o[1])*k*cos*ppm,h/2-(p[0]-o[0])*k*ppm];
  for(const [line,color,size] of [[S.route,'#22a84a',9],[S.pts,'#17b8e8',5]]){
    x.beginPath();line.forEach((p,i)=>x[i?'lineTo':'moveTo'](...xy(p)));
    x.strokeStyle=color;x.lineWidth=size;x.lineJoin=x.lineCap='round';x.stroke();
  }
  if(pos){x.beginPath();x.arc(w/2,h/2,10,0,7);x.fillStyle='#1e63e8';x.fill();x.strokeStyle='#fff';x.lineWidth=3;x.stroke()}
  const m=Math.round(60/ppm);$('scale').textContent=m+' m';$('scale').style.width='60px';
}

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
$('go').onclick=()=>{rec=!rec;audio||=new AudioContext();$('go').textContent=rec?'Jeda':'Lanjut';$('rec').textContent=rec?'● REC':'';wake();save()};
document.onvisibilitychange=()=>{if(!document.hidden)wake()};
$('menu').onclick=()=>$('dlg').showModal();$('close').onclick=()=>$('dlg').close();
document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>connect(b.dataset.s));
$('in').onclick=()=>{zoom*=1.6;draw()};$('out').onclick=()=>{zoom/=1.6;draw()};
$('wheel').value=S.wheel;$('wheel').onchange=e=>{S.wheel=+e.target.value||2105;save()};
$('gpx').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  const x=new DOMParser().parseFromString(await f.text(),'text/xml');
  let n=[...x.querySelectorAll('trkpt')];if(!n.length)n=[...x.querySelectorAll('rtept')];
  if(n.length<2)return alert('File ini tidak berisi rute');
  S.route=n.map(p=>[+p.getAttribute('lat'),+p.getAttribute('lon')]);save();$('turn').textContent='Rute dimuat';route();draw();$('dlg').close();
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
