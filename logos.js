'use strict';
// All user-supplied artwork stays in this origin's local IndexedDB.
const artwork=(()=>{
 const byId=id=>document.getElementById(id);
 const label=byId('logoStatus'),picker=byId('logoFile'),reset=byId('resetLogos');
 const inputs=['file','blank','logoFile','resetLogos','resume','removeSaved'].map(byId);
 let current;
 const object=x=>x && typeof x==='object' && !Array.isArray(x);
 function prepare(pack){
  if(pack?.format!=='fa.logos.1'||!['team','country','images','fixtures'].every(k=>object(pack[k])))throw Error('Choose a Football Analytics .falogos export.');
  const images=new Map(),team=Object.create(null),country=Object.create(null),fixtures=Object.create(null);
  for(const [id,data] of Object.entries(pack.images)){
   if(typeof data!=='string'||data.length>12*1024*1024)throw Error('Invalid logo size.');
   const m=/^data:image\/(webp|jpeg|png|gif|svg\+xml);base64,/.exec(data);
   if(!m)throw Error('Unsupported image format.');
   const bytes=Uint8Array.from(atob(data.slice(m[0].length)),c=>c.charCodeAt(0));
   if(!bytes.length)throw Error('Empty image.');
   // SVGs stay in isolated image data URLs, never same-origin documents.
   images.set(id,m[1]==='svg+xml'?data:new Blob([bytes],{type:'image/'+m[1]}));
  }
  if(!images.size)throw Error('No images found.');
  for(const [kind,dest] of [['team',team],['country',country]]){
   for(const [key,pair] of Object.entries(pack[kind])){
    if(!Array.isArray(pair)||typeof pair[0]!=='string'||!images.has(pair[1])||key==='__fa_fixture_crests')throw Error('Incomplete logo mapping.');
    dest[key]={name:pair[0],id:pair[1]};
   }
  }
  for(const [id,sides] of Object.entries(pack.fixtures)){
   for(const side of ['home','away']){
    const pair=sides?.[side];if(!pair)continue;
    if(!Array.isArray(pair)||typeof pair[0]!=='string'||(pair[1]!==null&&!Object.hasOwn(team,pair[1])))throw Error('Incomplete fixture crest assignment.');
    (fixtures[id]??={})[side]=pair;
   }
  }
  return {images,team,country,fixtures};
 }
 function activate(data,source){
  const urls=new Map(),allowed=new Set();
  for(const [id,image] of data.images){
   const url=typeof image==='string'?image:URL.createObjectURL(image);
   urls.set(id,url);allowed.add(url);
  }
  const index=rows=>{
   const out=Object.create(null);
   for(const [k,row] of Object.entries(rows))out[k]={name:row.name,url:urls.get(row.id)};
   return out;
  };
  const team=index(data.team),country=index(data.country);
  team.__fa_fixture_crests=data.fixtures;
  if(current)for(const old of current.allowed)if(old.startsWith('blob:'))URL.revokeObjectURL(old);
  current={team,country,allowed};
  label.textContent=source+' · '+Object.keys(data.team).length.toLocaleString()+' team entries · '+Object.keys(country).length+' countries';
  reset.hidden=source==='Included';
 }
 function storage(mode,data){
  return new Promise((resolve,reject)=>{
   const open=indexedDB.open('fa-local-artwork',1);
   open.onupgradeneeded=()=>open.result.createObjectStore('library');
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('library',mode==='get'?'readonly':'readwrite');
    const table=tx.objectStore('library');
    const op=mode==='get'?table.get('current'):mode==='put'?table.put(data,'current'):table.delete('current');
    tx.oncomplete=()=>{db.close();resolve(op.result)};
    tx.onabort=()=>{db.close();reject(tx.error)};
   };
  });
 }
 function busy(state){for(const input of inputs)if(input)input.disabled=state}
 const builtIn=()=>activate(prepare(window.faIncludedLogos),'Included');
 const ready=(async()=>{
  busy(true);
  try{
   const saved=await storage('get');
   if(saved)activate(saved,'Saved on this device');else builtIn();
  }catch{builtIn()}
  finally{busy(false)}
 })();
 picker.onchange=async()=>{
  const file=picker.files[0];if(!file)return;
  busy(true);const previous=label.textContent;label.textContent='Reading logo library…';byId('error').textContent='';
  try{
   if(typeof DecompressionStream==='undefined')throw Error('Use a newer browser to read compressed logo files.');
   const stream=file.stream().pipeThrough(new DecompressionStream('gzip'));
   const data=prepare(await new Response(stream).json());
   let persisted=true;
   try{await storage('put',data)}catch{persisted=false}
   activate(data,persisted?'Saved on this device':'This tab only');
  }catch{label.textContent=previous;byId('error').textContent='Could not read that .falogos file. Your previous logos are unchanged.'}
  finally{picker.value='';busy(false)}
 };
 reset.onclick=async()=>{
  if(!confirm('Remove the imported logo library from this browser and use the included set?'))return;
  busy(true);
  try{await storage('delete');builtIn();byId('error').textContent=''}
  catch{byId('error').textContent='Could not remove the saved library.'}
  finally{busy(false)}
 };
 return {ready,get:kind=>current?.[kind]??{},has:url=>current?.allowed.has(url)===true};
})();
