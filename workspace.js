'use strict';
const el=id=>document.getElementById(id);
const labels={overview:'Overview',matches:'Matches',strategies:'Strategies',analytics:'Analytics',plan1:'Plan 1',plan2:'Plan 2',plan3:'Plan 3','official-predictions':'Official predictions','strategy-match-details':'Strategy details'};
const localPages=['matches','plan1','plan2','plan3','analytics','strategies','strategy-match-details'];
let rows, snapshot, dirty=false, version=0, current, frames=new Map(), theme={ok:true,theme:'ocean',revision:0};
try{theme=JSON.parse(localStorage.getItem('fa.local.theme'))||theme}catch{}
function csv(text){
 const lines=[]; let row=[],v='',q=false;
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')+'\n';
 for(let i=0;i<text.length;i++){
   const c=text[i];
   if(c==='"'){if(q&&text[i+1]==='"'){v+='"';i++}else q=!q}
   else if(!q&&(c===','||c==='\n')){row.push(v.trim());v='';if(c==='\n'){if(row.some(Boolean))lines.push(row);row=[]}}
   else v+=c;
 }
 if(q||lines.length<2)throw Error('The CSV is empty or incomplete.');
 const head=lines.shift(), names=['ID','Source Sheet','Source Row','Date','Home Team','Away Team','Home Odds','Draw Odds','Away Odds','Full-Time Score','League','Kick-off Time','Half-Time Score','Country'];
 const cols=names.map(x=>head.indexOf(x));
 if(cols.slice(0,10).includes(-1))throw Error('Choose the Matches export with ID, sheet, row, date, teams, odds and full-time score.');
 return lines.map((r,i)=>{
   if(r.length!==head.length)throw Error('Incorrect column count on record '+(i+1));
   const [id,s,source,date,home,away,h,d,a,score,league,kickoffTime,halfTimeScore,country]=cols.map(j=>r[j]??'');
   const price=x=>['','—','-'].includes(x)?null:Number(x);
   return {id,revision:1,sheet:Number(s),sourceRow:source?Number(source):null,date,home,away,homeOdds:price(h),drawOdds:price(d),awayOdds:price(a),score:/^(—|-|upcoming)$/i.test(score)?'':score,league,country,kickoffTime,halfTimeScore};
 }).sort((a,b)=>a.sheet-b.sheet||(a.sourceRow??1e9)-(b.sourceRow??1e9));
}
function validate(data){
 if(!Array.isArray(data))throw Error('Missing match list.');
 const seen=new Set();
 for(const [i,r] of data.entries()){
  if(!r||!['date','score','league','country','kickoffTime','halfTimeScore'].every(k=>r[k]==null||typeof r[k]==='string')||
   (r.score&&!/^\s*\d+\s*[-:–]\s*\d+\s*$/.test(r.score))||
   typeof r.id!=='string'||!r.id.trim()||seen.has(r.id)||!Number.isInteger(r.sheet)||r.sheet<1||r.sheet>7||
   !Number.isSafeInteger(r.revision)||r.revision<1||![r.home,r.away].every(t=>typeof t==='string'&&t.trim())||
   [r.homeOdds,r.drawOdds,r.awayOdds].some(x=>x!=null&&(!Number.isFinite(x)||x<=1))||
   Object.values(r).some(x=>typeof x==='string'&&/[<>\u0000]/.test(x)))throw Error('Invalid match or duplicate ID at record '+(i+1)+'.');
  seen.add(r.id);
 }
}
// One editable registry per site. A snapshot is always read-only and temporary.
const dbName='fa-matches:'+new URL('./',location.href).pathname;
let transferring=false,saved=null, saving=false, temporary=false, stale=false;
const unavailable='Browser storage unavailable. Use Save copy to keep changes.';
const conflict='Another tab changed the saved matches. Reload before editing. Your saved data was not overwritten.';
class RegistryConflict extends Error {}

// Check the revision and write the registry in one transaction. A stale tab
// cannot overwrite a newer import, edit or removal, even if the counts match.
function registry(mode,data){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(dbName,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('registry');
  req.onerror=()=>reject(req.error);
  let blocked=false;
  req.onblocked=()=>{blocked=true;reject(Error(unavailable))};
  req.onsuccess=()=>{
   const db=req.result;
   if(blocked){db.close();return}
   try{
    const tx=db.transaction('registry',mode==='load'?'readonly':'readwrite');
    const store=tx.objectStore('registry'),meta=store.get('meta');
    const records=mode==='load'?store.get('rows'):null;
    let changed=false,result;
    tx.oncomplete=()=>resolve(records?{meta:meta.result||null,rows:records.result}:result);
    tx.onabort=()=>reject(changed?new RegistryConflict(conflict):tx.error);
    if(!records)meta.onsuccess=()=>{
     if(meta.result?.revision!==saved?.revision){changed=true;tx.abort();return}
     if(mode==='remove'){store.clear();result=null;return}
     result={revision:crypto.randomUUID(),count:data.length};
     store.put(data,'rows');store.put(result,'meta');
    };
   }catch(error){reject(error)}
   finally{db.close()}
  };
 });
}
function showSaved(){
 el('savedRow').hidden=!saved;
 if(saved)el('resume').textContent='Resume · '+saved.count.toLocaleString()+(saved.count===1?' match':' matches');
}
function update(){
 const count=rows.length.toLocaleString()+(rows.length===1?' match':' matches');
 const status=stale?'Updated in another tab · Reload':saving?'Saving…':temporary?'This tab only · Save a copy':'Saved in this browser';
 el('status').textContent=(snapshot?'Read only · '+snapshot.at.slice(0,10):'Local research')+' · '+count+(snapshot?'':' · '+status);
}
function setSaving(state){
 saving=state;
 el('close').disabled=el('save').disabled=el('go').disabled=state;
 el('phone').disabled=state||transferring;
 if(rows)update();
}
async function persist(next){
 try{
  saved=await registry('write',next);
  showSaved();
  return true;
 }catch(err){
  if(err instanceof RegistryConflict){stale=true;throw err}
  // A full disk or a disabled database must not disable local analysis.
  return false;
 }
}
function available(page){return Object.hasOwn(labels,page)&&(snapshot||localPages.includes(page))}
function show(path,replace=false){
 const u=new URL(path,location.href), page=u.pathname.split('/').pop().replace(/\.html$/,'')||'matches';
 if(page==='strategies'&&current?.title==='Strategy details'&&frames.has('strategies'))u.search='';
 if(!available(page)){alert('This section needs a desktop snapshot or the private server.');return}
 const key=page+u.search;
 if(page==='strategy-match-details')for(const [id,x] of frames)if(id!==key&&id.startsWith('strategy-match-details')){x.remove();frames.delete(id)}
 if(current)current.hidden=true;
 let f=frames.get(key);
 if(!f){
  f=document.createElement('iframe');f.title=labels[page];f.src='./'+page+'.html'+u.search+u.hash;
  frames.set(key,f);el('app').append(f);
 }else if(u.hash&&f.contentWindow.location.hash!==u.hash)f.contentWindow.location.hash=u.hash;
 f.hidden=false;current=f;el('go').value=page==='strategy-match-details'?'':page;
 if(!replace&&location.hash!=='#'+key+u.hash)history.pushState({},'','#'+key+u.hash);
}
function display(data,snap=null,route='matches'){
 rows=data;snapshot=snap;dirty=false;stale=false;version++;window.workspace.cache={};
 el('error').textContent='';el('go').replaceChildren(...Object.keys(labels).filter(k=>available(k)&&k!=='strategy-match-details').map(k=>new Option(labels[k],k)));
 el('app').hidden=false;el('start').hidden=true;el('save').hidden=el('phone').hidden=!!snap;
 update();
 const page=snap?'overview':route;
 history.replaceState({},'','#'+page);show(page,true);
}
async function openData(obj){
 const snap=obj?.format==='fa.snapshot.1'?obj:null;
 if(!snap&&obj?.format!=='fa.local.1')throw Error('Open a Football Analytics workspace or a full Matches CSV.');
 const data=snap?snap.research?.matches:obj.rows;
 validate(data);
 if(snap&&(!Number.isFinite(Date.parse(snap.at))||snap.research.manager?.eligibilityPolicy!=='qualified-only-v1'||snap.research.manager?.eligibleCount!==snap.research.manager?.verifiedActiveRules?.length||snap.official?.researchReplayed!==false||snap.official?.summary?.recorded!==snap.official?.decisions?.length||!snap.at||!snap.research.manager?.verified||snap.health?.records!==data.length||!snap.official?.ok||snap.research.replay?.datasetHash!==snap.research.manager.datasetHash))throw Error('Desktop export incomplete. Generate a new snapshot.');
 let logoWarning=false;
 if(!snap){
  if(obj.artwork!=null){
   el('checking').textContent='Reading matches and logos…';
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  const logos=obj.artwork==null?null:artwork.prepare(obj.artwork);
  const replace=[];
  if(saved)replace.push(saved.count.toLocaleString()+' saved matches');
  if(logos&&artwork.imported)replace.push('the imported logo library');
  if(replace.length&&!confirm('Replace '+replace.join(' and ')+' in this browser? The new file contains '+data.length.toLocaleString()+' matches'+(logos?' and '+logos.images.size.toLocaleString()+' images':'')+'.'))return;
  temporary=!await persist(data);
  if(logos)logoWarning=!await artwork.install(logos);
 }
 display(data,snap);
 if(logoWarning)alert('Logos are available for this tab only. Keep the phone copy and check browser storage.');
 if(!snap&&temporary)alert(unavailable);
}
async function resume(auto){
 let record;
 try{record=await registry('load')}
 catch{throw Error(unavailable)}
 saved=record.meta;showSaved();
 const filesOnly=auto&&location.hash==='#logoFile';
 if(filesOnly)history.replaceState({},'',location.pathname);
 if(!saved){if(!auto)throw Error('No saved matches remain in this browser.');return}
 if(filesOnly)return;
 validate(record.rows);
 if(saved.count!==record.rows.length)throw Error('The saved match count is inconsistent. Open a backup to recover your matches.');
 temporary=false;
 const route=location.hash.slice(1);
 display(record.rows,null,auto&&localPages.includes(route)&&route!=='strategy-match-details'?route:'matches');
}
let opening=false;
async function onStart(task){
 if(opening||rows)return;
 opening=true;el('start').inert=true;el('error').textContent='';
 try{await artwork.ready;await task()}
 catch(err){el('error').textContent=err.message||unavailable}
 finally{opening=false;el('start').inert=false;el('checking').hidden=true}
}
el('file').onchange=e=>{
 const file=e.target.files[0];
 if(file)onStart(async()=>{
  el('checking').textContent='Opening your file…';
  el('checking').hidden=false;
  try{
   if(/\.falogos(?:\.gz)?$/i.test(file.name))throw Error('Use Import logos for a .falogos file.');
   const text=await file.text();
   const obj=/^\s*\{/.test(text)?JSON.parse(text):{format:'fa.local.1',rows:csv(text)};
   await openData(obj);
  }finally{e.target.value=''}
 });
};
el('blank').onclick=()=>onStart(()=>openData({format:'fa.local.1',rows:[]}));
el('resume').onclick=()=>onStart(()=>resume(false));
el('removeSaved').onclick=()=>onStart(async()=>{
 if(!saved||!confirm('Remove the saved match registry from this browser? This cannot be undone. Downloaded files and logos will stay intact.'))return;
 saved=await registry('remove');showSaved();
});
el('go').onchange=e=>show(e.target.value);
function download(name,obj){
 const link=document.createElement('a');
 link.download=name+new Date().toISOString().slice(0,10)+'.json';
 link.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
el('save').onclick=()=>{
 download('FA_Local_',{format:'fa.local.1',rows});
 dirty=false;update();el('status').textContent+=' · Check Downloads';
};
el('phone').onclick=async()=>{
 if(snapshot||saving||transferring)return;
 const detail=artwork.imported?'Download your matches and imported logos together?':'Download matches only? To include custom logos, import them on this computer first.';
 if(!confirm(detail+' Transfer the JSON privately. On the phone, choose Open local file.'))return;
 transferring=true;
 const button=el('phone'),startRows=rows;
 button.disabled=true;button.textContent='Preparing…';
 try{
  const library=await artwork.phoneLibrary();
  if(rows!==startRows||saving)throw Error('Matches changed while preparing the copy. Try again.');
  download('FA_Phone_',{format:'fa.local.1',rows,artwork:library});
  update();el('status').textContent+=' · Check Downloads';
 }catch(err){alert('Phone copy failed. '+err.message)}
 finally{transferring=false;button.textContent='Phone copy';button.disabled=saving}
};
el('close').onclick=()=>{
 if(saving)return;
 if((dirty||current?.contentWindow?.FADirty)&&!confirm('Discard changes that have not been saved?'))return;
 for(const f of frames.values())f.remove();frames.clear();rows=snapshot=current=null;window.workspace.cache={};dirty=false;
 history.replaceState({},'',location.pathname);el('app').hidden=true;el('start').hidden=false;el('error').textContent='';showSaved();
};
addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
addEventListener('popstate',()=>{if(rows)show(location.hash.slice(1)||(snapshot?'overview':'matches'),true)});
async function change(path,method,item,headers){
 if(!rows||saving)throw Error('Wait for the current save to finish.');
 if(stale)throw new RegistryConflict(conflict);
 if(snapshot)throw Error('This snapshot is read only.');
 const id=method==='POST'?item?.[0]?.id:decodeURIComponent(path.slice('/api/matches/'.length));
 const i=rows.findIndex(r=>r.id===id), old=rows[i];
 let next=rows.slice(),rev;
 if(method==='POST'&&path==='/api/matches'&&item.length===1){
  if(old)throw Error('This ID already exists.');
  next.push({...item[0],revision:rev=1,sourceRow:null});
 }else if(old&&method==='PUT'&&id===item.id&&item.revision===old.revision){
  next[i]={...old,...item,revision:rev=old.revision+1};
 }else if(old&&method==='DELETE'&&Number(headers.get('If-Match'))===old.revision)next.splice(i,1);
 else throw Error('Record changed or unavailable. Refresh the match list.');
 validate(next);
 setSaving(true);
 try{
  temporary=!await persist(next);
  rows=next;dirty=temporary;version++;
  for(const [k,f] of frames)if(f!==current){f.remove();frames.delete(k)}
  window.workspace.cache={};
  return {ok:true,local:true,autoSaved:!temporary,revisions:{[id]:rev}};
 }finally{setSaving(false)}
}
window.workspace={isLogoURL:url=>artwork.has(url),cache:{},show,available,get snapshot(){return !!snapshot},get version(){return version},
 request(path,params,method,body,headers){
  if(path==='/api/ui-theme'){
   if(method==='POST'){theme={ok:true,theme:body.theme,revision:theme.revision+1};try{localStorage.setItem('fa.local.theme',JSON.stringify(theme))}catch{}}
   return theme;
  }
  if(method!=='GET'){
   if(/^\/api\/matches(?:\/[^/]+)?$/.test(path))return change(path,method,body,headers);
   throw Error('This action requires the private server.');
  }
  if(path==='/api/matches')return rows;
  if(path==='/api/health')return snapshot?.health;
  if(path==='/api/team-logos')return artwork.get('team');
  if(path==='/api/country-logos')return artwork.get('country');
  if(path==='/api/competition-logos')return {};
  if(!snapshot)return;
  return ({
   '/api/analytics/research-snapshot':snapshot.research,
   '/api/strategy-authority/central-verification':snapshot.research.manager,
   '/api/plan2/decision-replay':snapshot.research.replay,
   '/api/predictions/recorded':snapshot.official,
   '/api/strategy-authority/behaviour-evidence':snapshot.behaviour,
   '/api/strategy-authority/lifecycle-history':snapshot.history?.[params.get('key')],
   '/api/strategy-authority/preview':snapshot.preview,
   '/api/team-identity/status':snapshot.identity,
   '/api/importer/status':snapshot.importer
  })[path];
 }};
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./worker.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready).then(()=>{
  el('ready').textContent='Offline pages ready';
 }).catch(()=>{el('ready').textContent='Offline cache unavailable'});
}

void onStart(()=>resume(true));
