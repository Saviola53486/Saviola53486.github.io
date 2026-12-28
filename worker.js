'use strict';
const root=self.registration.scope;
const prefix='fa-pages:'+root+':';
const cacheName=prefix+'b76dbd4f0d0c285b';
const files=["analytics.html", "app-client.js", "bridge.js", "index.html", "match-utils.js", "matches.html", "matches.js", "official-predictions.html", "overview.html", "plan1.html", "plan2.html", "plan3.html", "sidebar.css", "sidebar.js", "strategies.html", "strategy-lifecycle.js", "strategy-match-details.html", "workspace.js"].map(p=>new URL(p,root).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(cacheName);
 await cache.addAll(files.map(href=>new Request(href,{cache:'reload'})));
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==cacheName)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=new URL(e.request.url);
 if(!u.href.startsWith(root))return;
 u.search='';u.hash='';
 const key=u.href===root?root+'index.html':u.href;
 if(files.includes(key))e.respondWith((async()=>await (await caches.open(cacheName)).match(key)||fetch(e.request))());
});
