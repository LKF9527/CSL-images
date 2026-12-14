// Scope this cache to one installation, including GitHub Pages subdirectories.
const root=self.registration.scope;
const prefix='lineup-images:'+root+':';
const version=prefix+'b1e8ae4cd075fa18';
const ttl=24*60*60*1000;
const trusted=/^https:\/\/(?:cdn\.jsdelivr\.net\/gh\/LKF9527\/CSL-images(?:@[\w.-]+)?|raw\.githubusercontent\.com\/LKF9527\/CSL-images\/[\w.-]+)\//;
function published(url){
  const relative=url.startsWith(root)?url.slice(root.length):url.replace(trusted,'');
  return /^(?:images|thumbs)\/(?:[A-Z]{3}|sample|flags)\/(?:[\w-]+\/)*[\w-]+\.(?:webp|png|jpe?g)$/.test(relative);
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  const all=await caches.keys();
  await Promise.all(all.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k)));
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!published(req.url)||req.cache==='no-store'||req.headers.has('range'))return;
  const task=(async()=>{
    const cache=await caches.open(version).catch(()=>null);
    if(!cache)return {response:await fetch(req)};
    const cached=await cache.match(req.url).catch(()=>null);
    const age=cached?Date.now()-Number(cached.headers.get('x-lineup-saved')):Infinity;
    if(cached&&age<ttl&&req.cache!=='reload')return {response:cached};
    // Use a readable response for both image tags and the exporter's fetch requests.
    let response;
    try{
      response=await fetch(req.url,{mode:'cors',credentials:'omit',cache:cached?'no-cache':req.cache});
    }catch{
      return {response:cached||await fetch(req)};
    }
    if(response.status!==200||!/^image\/(?:webp|png|jpeg)\b/i.test(response.headers.get('content-type')||'')||
        /\b(?:no-store|private)\b/i.test(response.headers.get('cache-control')||'')){
      return {response:response.status>=500&&cached?cached:response};
    }
    // CDN Date headers may be stale or hidden by CORS. Measure age from this browser's download.
    const stored=new Response(response.clone().body,{headers:{
      'content-type':response.headers.get('content-type'),
      'x-lineup-saved':String(Date.now())
    }});
    const write=cache.put(req.url,stored).catch(()=>{});
    return {response,write};
  })();
  event.respondWith(task.then(t=>t.response));
  event.waitUntil(task.then(t=>t.write).catch(()=>{}));
});
