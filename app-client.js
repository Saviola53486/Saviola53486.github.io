// Add the same-origin mutation header to every API write, including shared logo actions.
(()=>{'use strict';const original=window.fetch.bind(window);window.fetch=(input,init={})=>{
 const url=new URL(input instanceof Request?input.url:input,location.href);
 const method=String(init.method||(input instanceof Request?input.method:'GET')).toUpperCase();
 if(url.origin===location.origin&&url.pathname.startsWith('/api/')&&!['GET','HEAD'].includes(method)){
  if(window.FA_OFFLINE_READ_ONLY===true)return Promise.reject(new Error('The desktop is unreachable. Use the Match Registry add/edit forms to save a LOCAL pending draft. Other API changes cannot be made offline.'));
  const headers=new Headers(init.headers||(input instanceof Request?input.headers:undefined));
  headers.set('X-FA-Request','1');if(!headers.has('Content-Type'))headers.set('Content-Type','application/json');init={...init,headers};
 }
 return original(input,init);
};})();

// A single page data-status contract. Health is authoritative for reachability;
// a saved response is never promoted to live just because health is available.
(()=>{
 'use strict';
 let reachable=null,mode='loading',paint=null;
 function state(){
  if(mode==='unavailable')return 'error';
  if(mode==='loading')return reachable===true?'refreshing':'checking';
  if(reachable===false)return 'offline';
  if(mode==='snapshot')return reachable===true?'refreshing':'checking';
  return reachable===true?'verified':'checking';
 }
 function render(){
  const status=state();
  document.documentElement.dataset.faConnection=reachable===null?'checking':reachable?'connected':'unreachable';
  document.documentElement.dataset.faPageData=mode;
  if(paint)paint(status);
 }
 window.FAConnection={
  report(next,renderer){mode=next==='live'&&reachable===false?'snapshot':next;paint=renderer;render();},
  setReachability(value){
   if(reachable===value)return;
   reachable=value;
   if(value===false&&mode==='live')mode='snapshot';
   render();
  },
  get reachable(){return reachable;},
  get needsRefresh(){return mode==='snapshot'||mode==='unavailable';},
  get state(){return state();}
 };
})();

// Shared CSV delivery. The calling page owns the columns, order and filters.
window.FASaveCSV = function(name, content, count) {
  if (!count) {
    alert('There are no rows to export. Check the filters and loaded records.');
    return;
  }
  const host = window.FAPanel && parent.FAWorkspace ? parent : window;
  const doc = host.document;
  const file = new host.File(['\ufeff', content.replace(/^\ufeff/, '')], name, {type:'text/csv'});
  const link = doc.createElement('a');
  const url = host.URL.createObjectURL(file);
  const release = () => host.setTimeout(() => host.URL.revokeObjectURL(url), 60000);
  link.href = url;
  link.download = name;
  link.textContent = 'Download CSV';
  if (!host.matchMedia('(pointer: coarse), (max-width: 760px)').matches) {
    link.hidden = true;
    doc.body.append(link);
    try { link.click(); }
    finally { link.remove(); release(); }
    return;
  }

  // Keep a real link in the top document for touch browsers and installed apps.
  const box = doc.createElement('dialog');
  box.setAttribute('aria-label','Export CSV');
  box.style.cssText = 'box-sizing:border-box;width:min(360px,92vw);margin:auto;padding:22px;border:none;border-radius:18px;background:#fff;color:#162c47;font:15px/1.45 system-ui;box-shadow:0 14px 48px #07193945';
  const add = (tag,text) => {
    const el = doc.createElement(tag);
    el.textContent = text;
    box.append(el);
    return el;
  };
  const title = add('strong',count.toLocaleString() + (count===1?' row ready':' rows ready'));
  title.style.fontSize = '20px';
  const detail = add('p',name);
  detail.style.cssText = 'overflow-wrap:anywhere;margin:6px 0 16px;color:#526681;font-size:14px';
  const style = 'box-sizing:border-box;display:block;width:100%;padding:13px;margin-top:8px;border-radius:11px;border:none;text-align:center;font:600 15px system-ui;text-decoration:none;background:#edf3fa;color:#17458e;cursor:pointer';
  link.style.cssText = style+';background:#1555b0;color:white';
  box.append(link);
  const action = (label,run) => {
    const btn=add('button',label);
    btn.type='button'; btn.style.cssText=style; btn.onclick=run;
  };
  const nav=host.navigator;
  const payload={files:[file]};
  if (nav.share && nav.canShare?.(payload)) action('Share CSV',async () => {
    try { await nav.share(payload); box.close(); }
    catch (e) { if(e.name!=='AbortError') detail.textContent='Sharing failed. Try Download CSV or Copy CSV.'; }
  });
  action('Copy CSV',async () => {
    const text=content.replace(/^\ufeff/,'');
    try { await nav.clipboard.writeText(text); detail.textContent='CSV copied to the clipboard.'; }
    catch (_) {
      let field=box.querySelector('textarea');
      if (!field) {
        field=add('textarea',''); field.readOnly=true;
        field.style.cssText='width:100%;height:90px;box-sizing:border-box;margin-top:10px';
        field.setAttribute('aria-label','CSV text'); field.value=text;
      }
      detail.textContent='Select and copy the CSV text below.';
      field.focus(); field.select();
    }
  });
  action('Close',()=>box.close());
  box.addEventListener('close',()=>{box.remove();release();},{once:true});
  doc.body.append(box);
  box.showModal();
};
