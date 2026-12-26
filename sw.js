const V='gowes-v10',F=['./','index.html','style.css','app.js','manifest.json','icon.svg','icon-192.png','icon-512.png','font-500.woff2','font-700.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==V&&n!=='tiles').map(n=>caches.delete(n))))));
self.addEventListener('fetch',e=>{
if(new URL(e.request.url).host==='tile.openstreetmap.org')return e.respondWith(caches.open('tiles').then(async c=>{
  const hit=await c.match(e.request);if(hit)return hit;
  const r=await fetch(e.request);
  if(r.ok){await c.put(e.request,r.clone());c.keys().then(k=>k.slice(0,Math.max(0,k.length-1500)).forEach(x=>c.delete(x)))}
  return r;
}));
e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});
