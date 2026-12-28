'use strict';
const root=self.registration.scope;
const prefix='fa-pages:'+root+':';
const release='2a46847b669cf967';
const cacheName=prefix+release;

const files=["analytics.html", "app-client.js", "bridge.js", "index.html", "logos.js", "logo-library.js", "match-utils.js", "matches.html", "matches.js", "official-predictions.html", "overview.html", "plan1.html", "plan2.html", "plan3.html", "sidebar.css", "sidebar.js", "strategies.html", "strategy-lifecycle.js", "strategy-match-details.html", "workspace.js"].map(p=>new URL(p,root).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(cacheName);
 // Store each version under its canonical URL for offline navigation.
 try{
  await Promise.all(files.map(async href=>{
   const response=await fetch(href+'?v='+release,{cache:'reload'});
   if(!response.ok)throw new Error('Workspace download failed');
   await cache.put(href,response);
  }));
 }catch(error){await caches.delete(cacheName);throw error}
 // Activate only after all downloads succeed. Never reload an open workspace with unsaved edits.
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await self.clients.claim();
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==cacheName)await caches.delete(k);
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=new URL(e.request.url);
 if(!u.href.startsWith(root))return;
 u.search='';u.hash='';
 const key=u.href===root?root+'index.html':u.href;
 if(files.includes(key))e.respondWith((async()=>await (await caches.open(cacheName)).match(key)||fetch(e.request))());
});
