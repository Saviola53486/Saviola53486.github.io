(()=>{
 const host=parent.workspace;
 if(!host){location.replace('./');return}
 window.FA_OFFLINE_READ_ONLY=host.snapshot;
 window.FAVisible=()=>!document.hidden&&!frameElement.hidden;
 window.FAShared=host.cache;
 window.FAViewBuild='web-'+host.version;
 if(host.snapshot)document.documentElement.classList.add('fa-snapshot');
 const answer=(obj,status=200,saved=true)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json',...(saved?{'X-FA-Offline-Snapshot':'true'}:{})}});
 window.fetch=async(input,options={})=>{
  const url=new URL(input instanceof Request?input.url:input,location.href);
  const method=String(options.method||'GET').toUpperCase();
  if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return answer({error:'Only local data is available.'},403);
  try{
   const obj=await host.request(url.pathname,url.searchParams,method,options.body?JSON.parse(options.body):null,new Headers(options.headers));
   if(obj===undefined)return answer({error:'A desktop export is required for this section.'},503);
   return answer(obj,200,!(url.pathname==='/api/ui-theme'||(!host.snapshot&&location.pathname.endsWith('/matches.html'))));
  }catch(e){return answer({error:e.message},409)}
 };
 addEventListener('click',event=>{
  const a=event.target.closest('a[href]');
  if(!a||a.hasAttribute('download'))return;
  const href=a.getAttribute('href');
  if(!href||href[0]==='#'||href.startsWith('blob:'))return;
  const u=new URL(href,location.href);
  if(u.origin!==location.origin)return;
  event.preventDefault();event.stopImmediatePropagation();
  host.show(u.pathname+u.search+u.hash);
 },true);
 addEventListener('DOMContentLoaded',()=>{
  window.FAConnection?.setReachability(!host.snapshot&&location.pathname.endsWith('/matches.html'));
  for(const a of document.querySelectorAll('aside a[href]')){
   const page=a.getAttribute('href').split(/[?#]/)[0].split('/').pop();
   if(!host.available(page))a.remove();
  }
  if(!host.snapshot)for(const a of document.querySelectorAll('a[href^="/official-predictions"]'))a.hidden=true;
  for(const g of document.querySelectorAll('.nav-group'))if(!g.querySelector('a,button'))g.remove();
  for(const el of document.querySelectorAll('input[type=file]'))el.disabled=true;
 });
})();
