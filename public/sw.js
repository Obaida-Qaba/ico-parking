const CACHE='portway-v30-home-screen';
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const response=await fetch('./data.json',{cache:'no-cache'});
    if(!response.ok)throw new Error('Map catalogue unavailable');
    const atlas=await response.clone().json();
    const files=['./','./index.html','./privacy.html','./terms.html','./styles.css','./map-focus.css','./home-map.css','./shortcuts.css','./shortcuts.mjs','./cyghost-mark.png','./map-ui.mjs','./app.mjs','./google-satellite.mjs','./google-config.mjs','./core.mjs','./gps.mjs','./heading.mjs','./guidance.mjs','./parking-labels.mjs','./road-map.mjs','./map-performance.mjs','./position-motion.mjs','./route-client.mjs','./route-worker.mjs','./navigation.mjs','./location-context.mjs','./terminals.json','./destinations.mjs','./destinations.json','./roads.json','./data.json','./vendor/leaflet.js','./vendor/leaflet.css','./vendor/leaflet-rotate.js','./icon.svg','./icon-192.png','./icon-512.png','./manifest.webmanifest',...atlas.maps.map(m=>'./'+m.image)];
    await cache.addAll(files.map(file=>new Request(new URL(file,self.registration.scope),{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(/^(?:portway|quaypin)-v\d+-/.test(key)&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
// Only a worker whose entire install succeeded can confirm this cache.
self.addEventListener('message',event=>{
  if(event.data!=='portway:check-offline')return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    if(await cache.match('./index.html'))event.source?.postMessage('portway:offline-ready');
  })());
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(async()=>{
      const cache=await caches.open(CACHE);
      return await cache.match(event.request,{ignoreSearch:true})||await cache.match('./index.html');
    }));return;
  }
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)));}
    return response;
  }).catch(async()=> (await caches.open(CACHE)).match(event.request)));
});
