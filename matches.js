
const defaultCrest='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 20 6v6.2c0 4.2-3.1 7.2-8 9-4.9-1.8-8-4.8-8-9V6z"/><path d="M8 10h8M9 14h6"/></svg>';

const LOGO_STORAGE_KEY='footballAnalyticsTeamLogos';
let matches=[], visible=[], currentPage=1, pageSize=10, selectedId=null;
let teamLogos=Object.create(null),teamIdentityCrests=new Map(),teamLogoGeneration=0;
let pendingNewLogos={home:null,away:null};
// Country-logo library. A country is a shared identity, not a per-match or per-league asset.
let countryLogos={};
const pendingCountryLogos={add:null,edit:null};
let editCountryLogoRemoval=false;
function countryKey(name){return FAMatchUtils.countryKey(name)}
function leagueParts(raw,countryHint=''){
 const original=String(raw||'').trim();const at=original.indexOf(',');
 const prefixed=at>0&&original.slice(at+1).trim();
 const prefix=prefixed?original.slice(0,at).trim():'';
 const country=String(countryHint||prefix).trim();
 // A known country prefix is not displayed twice beside its logo.
 const name=prefix&&countryKey(prefix)===countryKey(country)?original.slice(at+1).trim():original;
 return {country,name,original};
}
function countryForForm(which){
 const input=document.getElementById(which==='add'?'addCountryName':'editCountryName');
 const league=document.getElementById(which==='add'?'matchCompetition':'editLeague');
 return String(input?.value||leagueParts(league?.value||'').country).trim();
}
function countryLogoData(country,which=''){
 const pending=which?pendingCountryLogos[which]:null;
 if(pending&&countryKey(pending.country)===countryKey(country))return pending.data;
 if(which==='edit'&&editCountryLogoRemoval)return '';
 return countryLogos[countryKey(country)]||'';
}
function fillCountryPreview(el,country,which=''){
 if(!el)return;
 const url=countryLogoData(country,which);
 el.title=country?(url?country+' country logo':'No logo saved for '+country):'Enter a country';
 el.replaceChildren();
 if(url){const img=document.createElement('img');img.src=url;img.alt=country+' logo';img.decoding='async';el.appendChild(img);}
 else {const text=document.createElement('span');text.textContent='◎';text.setAttribute('aria-hidden','true');el.appendChild(text);}
}
function renderLeagueDisplay(el,league,country,which='',sheetSuffix=''){
 if(!el)return;
 const parts=leagueParts(league,country),url=countryLogoData(parts.country,which);
 el.replaceChildren();
 el.classList.add('country-league-display');
 if(!which){el.insertAdjacentHTML('beforeend',FARegistryCells.competitionLogo({country:parts.country,league:parts.name}));FARegistryCells.hydrate(el);}else if(url){const icon=document.createElement('img');icon.src=url;icon.alt=parts.country+' country logo';icon.className='country-league-img';el.appendChild(icon);}
 const label=document.createElement('span');
 label.textContent=(url?parts.name:parts.original)||'Not specified';
 el.appendChild(label);
 if(sheetSuffix){const suffix=document.createElement('span');suffix.className='country-league-sheet';suffix.textContent=' · '+sheetSuffix;el.appendChild(suffix);}
}
function leagueDisplayHtml(league,country){
 const parts=leagueParts(league,country),url=countryLogoData(parts.country);
 const image=FARegistryCells.competitionLogo({country:parts.country,league:parts.name});
 return `<span class="mr-league country-league-display">${image}<span>${esc((url?parts.name:parts.original)||'—')}</span></span>`;
}
function refreshCountryForm(which){
 const country=countryForForm(which);
 const previous=pendingCountryLogos[which];
 if(previous&&countryKey(previous.country)!==countryKey(country)){pendingCountryLogos[which]=null;document.getElementById(which==='add'?'addCountryLogoInput':'editCountryLogoInput').value='';}
 if(which==='edit'&&editCountryLogoRemoval&&countryKey(country)!==countryKey(window.editLogoRemovalCountry||''))editCountryLogoRemoval=false;
 fillCountryPreview(document.getElementById(which==='add'?'addCountryLogoPreview':'editCountryLogoPreview'),country,which);
 const saved=!!countryLogos[countryKey(country)],queued=!!pendingCountryLogos[which],removed=which==='edit'&&editCountryLogoRemoval;
 const status=document.getElementById(which==='add'?'addCountryLogoStatus':'editCountryLogoStatus');
 if(status)status.textContent=!country?'Enter a country or type “Country, League”.':queued?'New logo selected; save match to apply to every '+country+' match.':removed?'Logo will be removed for every '+country+' match when saved.':saved?'Saved logo reused automatically for '+country+'.':'No saved logo yet. Upload once to reuse for '+country+'.';
 const remove=document.getElementById('editCountryLogoRemove');
 if(which==='edit'&&remove)remove.hidden=!saved&&!queued;
 const addReview=document.getElementById('reviewLeague');
 if(which==='add'&&addReview)renderLeagueDisplay(addReview,document.getElementById('matchCompetition').value,country,'add','Sheet '+document.getElementById('matchLeague').value);
 if(which==='edit')renderLeagueDisplay(document.getElementById('editPreviewLeague'),document.getElementById('editLeague').value,country,'edit');
}
function autoCountryFromLeague(which){
 const league=document.getElementById(which==='add'?'matchCompetition':'editLeague').value;
 const prefix=leagueParts(league).country;
 const input=document.getElementById(which==='add'?'addCountryName':'editCountryName');
 if(prefix)input.value=prefix;
 refreshCountryForm(which);
}
async function refreshCountryLogos(){
 try{
  const response=await fetch('/api/country-logos',{cache:'no-store'});
  if(!response.ok)throw new Error('Country logo API returned '+response.status);
  const data=await response.json();countryLogos={};
  Object.entries(data||{}).forEach(([key,item])=>{if(item?.url)countryLogos[countryKey(item.name||key)]=item.url;});
  const datalist=document.getElementById('savedCountryNames');
  if(datalist){datalist.replaceChildren();Object.values(data||{}).forEach(item=>{if(item?.name){const opt=document.createElement('option');opt.value=item.name;datalist.appendChild(opt);}});}
  refreshCountryForm('add');if(document.getElementById('editModal')?.classList.contains('open'))refreshCountryForm('edit');
  if(matches.length){render();if(selectedId)selectMatch(selectedId);}
 }catch(error){console.warn('Country logo library unavailable:',error);}
}
async function pickCountryLogo(which,file){
 if(!file)return;
 const input=document.getElementById(which==='add'?'addCountryLogoInput':'editCountryLogoInput');
 const country=countryForForm(which),matchId=which==='edit'?editingMatchId:null;
 if(!country){alert('Enter a country first.');input.value='';return;}
 const key='country-'+which,token=logoReadStart(key);
 try{
  const data=await fileAsDataUrl(file);
  if(!logoReadCurrent(key,token)||countryKey(countryForForm(which))!==countryKey(country)||(which==='edit'&&editingMatchId!==matchId))return;
  pendingCountryLogos[which]={country,data};if(which==='edit')editCountryLogoRemoval=false;refreshCountryForm(which);
 }catch(error){if(logoReadCurrent(key,token))alert(error.message);}
 finally{if(logoReadCurrent(key,token)){input.value='';logoReadEnd(key,token);}}
}
document.getElementById('addCountryLogoInput').addEventListener('change',event=>pickCountryLogo('add',event.target.files[0]));
document.getElementById('matchCompetition').addEventListener('input',()=>autoCountryFromLeague('add'));
document.getElementById('addCountryName').addEventListener('input',()=>refreshCountryForm('add'));

function teamKey(name){return String(name||'').trim().toLocaleLowerCase().replace(/\s+/g,' ')}
async function refreshTeamLogos(){
 // Use only the server-owned index (or its explicitly marked offline snapshot).
 // Old browser-local logos remain untouched for manual review, never uploaded on page load.
 const generation=++teamLogoGeneration;
 try{
  const response=await fetch('/api/team-logos',{cache:'no-store'});
  if(!response.ok)throw new Error('Could not load saved team logos');
  const saved=await response.json();
  if(generation!==teamLogoGeneration)return;
  if(!saved||typeof saved!=='object'||Array.isArray(saved)||saved.ok===false)throw Error('Invalid logo index');
  const next=Object.create(null),ambiguous=new Set();
  for(const [key,item] of Object.entries(saved)){
   const normalized=teamKey(item?.name||key),url=item?.url;
   if(!normalized||typeof url!=='string'||!parent.workspace?.isLogoURL?.(url)&&!/^\/team-logos\/[a-f0-9]{16}\.(?:png|jpg|webp|gif|svg)(?:\?v=\d+)?$/i.test(url))continue;
   if(next[normalized]&&next[normalized]!==url)ambiguous.add(normalized);
   else next[normalized]=url;
  }
  for(const key of ambiguous)delete next[key];
  const identityCrests=new Map();FARegistryCells.addFixtureCrests(identityCrests,saved);
  teamLogos=next;teamIdentityCrests=identityCrests;
 }catch(error){if(generation!==teamLogoGeneration)return;console.warn('Saved team logos unavailable:',error)}
 try{
  const raw=localStorage.getItem(LOGO_STORAGE_KEY),legacy=raw?JSON.parse(raw):{};
  const unresolved=Object.keys(legacy||{}).some(name=>!teamLogos[teamKey(name)]);
  logoMigrationWarning=unresolved?'Older local team logos are retained on this device for manual review; they are not automatically restored.':'';
  updateRegistryStatus();
 }catch(error){console.warn('Legacy logo inventory could not be read:',error)}
 renderTeamLogo('home',document.getElementById('detailHome').textContent);
 renderTeamLogo('away',document.getElementById('detailAway').textContent);
 // Do not reset an in-progress add/edit logo selection during background refresh.
 if(!pendingNewLogos.home&&!pendingNewLogos.away)updateNewTeamLogoPickers();
 if(typeof updateEditPreview==='function')updateEditPreview();
 if(matches.length)render();
}

function renderTeamLogo(side,name){
 const crest=document.getElementById(side+'Crest');if(!crest)return;
 const teamName=String(name||'').trim();
 const verified=FARegistryCells.verifiedFixtureCrest(teamIdentityCrests,selectedId,side,teamName);
 const url=verified??teamLogos[teamKey(teamName)];
 if(url){const img=document.createElement('img');img.src=url;img.alt=teamName+' logo';crest.replaceChildren(img);}
 else crest.innerHTML=defaultCrest;
 crest.title=url?(teamName+' logo'):(teamName?('No logo assigned to '+teamName):'');
 const remove=document.getElementById('remove'+side[0].toUpperCase()+side.slice(1)+'Logo');
 if(remove)remove.style.display=url?'inline-flex':'none';
}
async function removeTeamLogo(side){
 if(!requireFresh(true))return;
 const name=document.getElementById(side==='home'?'detailHome':'detailAway').textContent;
 const matchId=selectedId;if(!matchId||!name||name==='Select a match')return;
 if(!confirm('Remove the crest for '+name+' from all matches of this team identity? Automatic discovery will not restore it until you add a replacement.'))return;
 try{
   const m=matches.find(x=>x.id===matchId);
   if(!m||m[side]!==name||!Number.isSafeInteger(m.revision)||m.revision<1)throw Error('Choose a saved fixture with a verified revision.');
   const expectedLogo=(FARegistryCells.verifiedFixtureCrest(teamIdentityCrests,m.id,side,name)??teamLogos[teamKey(name)])||null;
   if(!expectedLogo)throw Error('Cannot verify the original crest. Refresh the registry and try again.');
   const draft=await window.FAOfflineEdits.queueIdentity('crest',{id:m.id,revision:m.revision,side,name,expectedLogo,remove:true});
   await reportArtworkDraft(draft,name+' crest removal');
 }
 catch(error){alert('Could not remove team logo: '+error.message)}
}
const MAX_LOGO_INPUT_BYTES=20*1024*1024, MAX_LOGO_STORED_BYTES=2*1024*1024;
const logoReads=new Map();
function readLogoWithReader(blob,method){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(reader.error||Error('File read failed'));
  reader.onabort=()=>reject(Error('File read aborted'));
  reader[method](blob);
 });
}
function logoReadTimeout(promise){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('File read timed out')),12000)})]).finally(()=>clearTimeout(timer));
}
async function readLogoBytes(file){
 let last;
 for(let attempt=0;attempt<2;attempt++){
  for(const read of [()=>file.arrayBuffer(),()=>readLogoWithReader(file,'readAsArrayBuffer')]){
   try{const bytes=await logoReadTimeout(Promise.resolve().then(read));if(bytes.byteLength!==file.size)throw Error('Incomplete file');return bytes;}catch(error){last=error;}
  }
  if(!attempt)await new Promise(resolve=>setTimeout(resolve,200));
 }
 console.warn('Logo file access failed',last?.name,last?.message);
 throw Error('Cannot read this image from your device. Download it to Downloads or My Files, then select it again.');
}
function logoMime(bytes){
 const b=new Uint8Array(bytes);
 const ascii=(start,end)=>String.fromCharCode(...b.slice(start,end));
 if(b.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x))return 'image/png';
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.length>=12&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP')return 'image/webp';
 if(b.length>=6&&['GIF87a','GIF89a'].includes(ascii(0,6)))return 'image/gif';
 throw Error('Choose a valid PNG, JPG, WEBP or GIF image.');
}
async function fileAsDataUrl(file){
 if(!file)return null;
 if(!file.size)throw Error('The selected image is empty. Choose another file.');
 if(file.size>MAX_LOGO_INPUT_BYTES)throw Error('Choose a logo image no larger than 20 MB.');
 const bytes=await readLogoBytes(file),type=logoMime(bytes),blob=new Blob([bytes],{type});
 const url=URL.createObjectURL(blob),img=new Image();
 try{
  await logoReadTimeout(new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('The selected image is damaged or cannot be decoded.'));img.src=url;}));
  if(!img.naturalWidth||!img.naturalHeight)throw Error('The image has no valid dimensions.');
  if(blob.size<=MAX_LOGO_STORED_BYTES&&Math.max(img.naturalWidth,img.naturalHeight)<=1024){
   return await logoReadTimeout(readLogoWithReader(blob,'readAsDataURL'));
  }
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Image resizing is unavailable in this browser.');
  for(const max of [1024,768,512,384,256]){
   const ratio=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
   canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const mime of ['image/png','image/webp']){
    const data=canvas.toDataURL(mime,0.9);
    if(/^data:image\/(png|webp);base64,/.test(data)&&data.split(',')[1].length<=Math.floor(MAX_LOGO_STORED_BYTES/3)*4)return data;
   }
  }
  throw Error('Unable to compress this logo below 2 MB. Choose a smaller image.');
 }finally{URL.revokeObjectURL(url);}
}
function logoReadStart(key){const token={};logoReads.set(key,token);return token;}
function logoReadCurrent(key,token){return logoReads.get(key)===token;}
function logoReadEnd(key,token){if(logoReadCurrent(key,token))logoReads.delete(key);}
function logoReadPending(...keys){return keys.some(key=>logoReads.has(key));}
function queueFixtureImage(m,side,data){
 const flag=side==='country',name=m[side];
 if(!name||!Number.isSafeInteger(m.revision)||m.revision<1)throw Error('Choose a saved fixture with a verified revision.');
 const expectedLogo=flag?(countryLogos[countryKey(name)]||null):
   ((FARegistryCells.verifiedFixtureCrest(teamIdentityCrests,m.id,side,name)??teamLogos[teamKey(name)])||null);
 if(expectedLogo&&!confirm('Queue a replacement logo for '+name+'?'))return;
 return window.FAOfflineEdits.queueIdentity(flag?'flag':'crest',{id:m.id,revision:m.revision,side,name,expectedLogo},data);
}
function installOfflineFlag(){
 const action=document.createElement('label'),input=document.createElement('input');
 action.className='logo-upload';action.textContent='＋ Country logo';input.type='file';input.className='logo-input';
 input.accept='image/png,image/jpeg,image/webp,image/gif';input.id='fa-offline-country';action.htmlFor=input.id;
 document.getElementById('detailLeague').parentElement.after(action,input);
 const update=()=>{action.style.display=window.FAConnection?.reachable===false?'inline-flex':'none';};
 window.addEventListener('fa-connection-change',update);update();
 input.addEventListener('change',async()=>{
   try{
     const m=matches.find(x=>x.id===selectedId),file=input.files[0];
     if(!file)return;
     if(!canDraftOffline()||!m?.country)throw Error('Select a saved match with a country first.');
     const data=await fileAsDataUrl(file);
     if(m.id!==selectedId)throw Error('Match selection changed. Choose the logo again.');
     if(await queueFixtureImage(m,'country',data))alert(m.country+' logo saved in Pending Offline Drafts.');
   }catch(e){alert(e.message);}finally{input.value='';}
 });
}
installOfflineFlag();
async function handleLogoUpload(side,file){
 if(!requireFresh(true)||!file)return;
 const name=document.getElementById(side==='home'?'detailHome':'detailAway').textContent;
 const matchId=selectedId;if(!matchId)return;
 const m=matches.find(x=>x.id===matchId);
 try{
   const data=await fileAsDataUrl(file);
   if(!m||m[side]!==name||selectedId!==matchId)throw Error('Check the selected fixture and team again.');
   const draft=await queueFixtureImage(m,side,data);
   if(draft)await reportArtworkDraft(draft,name+' crest');
 }
 catch(error){alert(error.message)}
}
document.getElementById('homeLogoInput').addEventListener('change',async e=>{const input=e.target;try{await handleLogoUpload('home',input.files[0]);}finally{input.value='';}});
document.getElementById('awayLogoInput').addEventListener('change',async e=>{const input=e.target;try{await handleLogoUpload('away',input.files[0]);}finally{input.value='';}});
async function setNewLogoPreview(side,file){
 if(!file)return;
 const input=document.getElementById(side==='home'?'newHomeLogoInput':'newAwayLogoInput');
 const preview=document.getElementById(side==='home'?'newHomeLogoPreview':'newAwayLogoPreview');
 const name=document.getElementById(side==='home'?'homeTeam':'awayTeam').value;
 const key='new-'+side,token=logoReadStart(key);
 try{
  const data=await fileAsDataUrl(file);
  if(!logoReadCurrent(key,token)||name!==document.getElementById(side==='home'?'homeTeam':'awayTeam').value||input.disabled)return;
  pendingNewLogos[side]=data;const img=document.createElement('img');img.alt=side+' team logo preview';img.src=data;preview.replaceChildren(img);
 }catch(error){if(logoReadCurrent(key,token))alert(error.message);}
 finally{if(logoReadCurrent(key,token)){input.value='';logoReadEnd(key,token);}}
}
document.getElementById('newHomeLogoInput').addEventListener('change',e=>setNewLogoPreview('home',e.target.files[0]));
document.getElementById('newAwayLogoInput').addEventListener('change',e=>setNewLogoPreview('away',e.target.files[0]));
function updateNewTeamLogoPicker(side){
 const name=document.getElementById(side==='home'?'homeTeam':'awayTeam').value.trim();
 const key=teamKey(name),url=key?teamLogos[key]:null;
 const input=document.getElementById(side==='home'?'newHomeLogoInput':'newAwayLogoInput');
 const label=input?.parentElement?.querySelector('label');
 const preview=document.getElementById(side==='home'?'newHomeLogoPreview':'newAwayLogoPreview');
 const note=input?.parentElement?.querySelector('small');
 const alreadyAssigned=!!url;
 if(input)input.disabled=alreadyAssigned;
 if(label){label.classList.toggle('logo-disabled',alreadyAssigned);label.setAttribute('aria-disabled',String(alreadyAssigned));label.title=alreadyAssigned?'This team already has a saved logo.':'Choose a logo for this team';label.textContent=alreadyAssigned?'✓ Logo already assigned':'＋ Choose '+side+' logo';}
 if(note){note.classList.toggle('logo-status',alreadyAssigned);note.textContent=alreadyAssigned?'Existing team logo will be reused.':'Optional · PNG, JPG, WEBP or GIF · Max 20 MB; optimized automatically';}
 if(alreadyAssigned){pendingNewLogos[side]=null;if(input)input.value='';const img=document.createElement('img');img.alt=side+' team logo already assigned';img.src=url;preview.replaceChildren(img);preview.title='Existing saved team logo';}
 else if(!pendingNewLogos[side]){preview.textContent=side==='home'?'Home crest':'Away crest';preview.title='';}
}
for(const side of ['home','away']){
 document.getElementById(side+'Team').addEventListener('input',()=>{
   if(!pendingNewLogos[side])return;
   pendingNewLogos[side]=null;updateNewTeamLogoPicker(side);
 });
}
function updateNewTeamLogoPickers(){updateNewTeamLogoPicker('home');updateNewTeamLogoPicker('away');}
document.getElementById('homeTeam').addEventListener('input',()=>updateNewTeamLogoPicker('home'));
document.getElementById('homeTeam').addEventListener('change',()=>updateNewTeamLogoPicker('home'));
document.getElementById('awayTeam').addEventListener('input',()=>updateNewTeamLogoPicker('away'));
document.getElementById('awayTeam').addEventListener('change',()=>updateNewTeamLogoPicker('away'));
const FA_MATCHES_DATE_FORMATTER=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
function fmtDate(raw){const parsed=FAMatchUtils.dateParts(raw);return parsed?FA_MATCHES_DATE_FORMATTER.format(new Date(parsed.time)):(raw?'Invalid date':'—')}
// Strategy Manager is the only engine used for match-level triggers.
// It evaluates the live database records, just as Overview / Plans / Analytics do.
let matchLedger=new Map(),candidateIndex=new Map();
function updateManagerRules(records){
 const engine=window.FAStrategyLifecycle;
 if(!engine||typeof engine.evaluate!=='function')
  throw new Error('Strategy Manager engine unavailable. Reload the application.');
 const {activeRules,candidates}=engine.evaluate(records);
matchLedger=engine.researchPortfolio(records);
 candidateIndex=new Map();
 const activeKeys=new Set(activeRules.map(r=>r.emergingKey));
 for(const rule of candidates){
  if(activeKeys.has(rule.key))continue;
  const key=[rule.sheet,rule.market,Number(rule.odds).toFixed(2)].join('|');
  if(!candidateIndex.has(key))candidateIndex.set(key,[]);
  candidateIndex.get(key).push(rule);
 }
}








function apiToMatch(r){
 const raw=String(r.score||'').trim(),pair=FAMatchUtils.scorePair(raw);
 const outcome=pair?(pair[0]>pair[1]?'Home Win':pair[0]===pair[1]?'Draw':'Away Win'):(raw?'Invalid score':'Upcoming');
 const match={id:String(r.id),revision:r.revision,sourceSheet:Number(r.sheet),sourceRow:r.sourceRow,date:fmtDate(r.date),rawDate:r.date||'',home:r.home||'',away:r.away||'',time:String(r.kickoffTime||''),halfTimeScore:String(r.halfTimeScore||''),league:String(r.league||''),country:String(r.country||leagueParts(r.league||'').country),score:pair?`${pair[0]} - ${pair[1]}`:raw,result:outcome,odds:[r.homeOdds,r.drawOdds,r.awayOdds].map(v=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toFixed(2)),homeOdds:r.homeOdds,drawOdds:r.drawOdds,awayOdds:r.awayOdds,ht:''};
 match.sim=matchLedger.get(match.id);match.firedStrategies=match.sim?.hits||[];return match;
}
function isUpcoming(m){return !m.score}
function result(m){return m.result||'Upcoming'}
function updateKpis(){const total=matches.length;let home=0,draw=0,away=0,scored=0;matches.forEach(m=>{if(!FAMatchUtils.scorePair(m.score))return;scored++;if(m.result==='Home Win')home++;else if(m.result==='Draw')draw++;else if(m.result==='Away Win')away++});const setText=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value};setText('totalKpi',total.toLocaleString());const outcomes=[{id:'homeWinsKpi',description:'homeWinsDescription',count:home},{id:'drawsKpi',description:'drawsDescription',count:draw},{id:'awayWinsKpi',description:'awayWinsDescription',count:away}];outcomes.forEach(item=>{setText(item.id,item.count.toLocaleString());setText(item.description,scored?(item.count/scored*100).toFixed(1)+'% of settled matches':'No settled results')});setText('upcomingKpi',matches.filter(m=>!m.score).length.toLocaleString());const settlementSummary=document.getElementById('matchesKpiSettlement');if(settlementSummary)settlementSummary.textContent=scored.toLocaleString()+' settled · '+matches.filter(m=>!m.score).length.toLocaleString()+' upcoming'}function matchRegistryTeamLogo(team,id,side){const url=FARegistryCells.verifiedFixtureCrest(teamIdentityCrests,id,side,team)??teamLogos[teamKey(team)];return url?`<span class="mr-team-logo"><img src="${esc(url)}" alt="" loading="lazy"></span>`:`<span class="mr-team-logo mr-team-fallback" aria-hidden="true">⚽</span>`}
function matchRegistryLeagueIcon(league){const text=String(league||'').trim();return `<span class="mr-league-icon" aria-hidden="true">${esc((text.match(/[A-Za-z]/)||['L'])[0].toUpperCase())}</span>`}
function exportMatchRegistryCSV(){exportCsv()}
// Phase20: mobile-only view of the existing Active Strategy Manager.
function fa20StrategyDetailUrl(rule){
 const params=new URLSearchParams({id:String(rule.id||''),name:String(rule.id||''),sheet:String(rule.sheet||''),market:String(rule.market||''),odds:String(rule.odds||''),selection:String(rule.selection||'')});
 return '/strategy-match-details.html?'+params.toString();
}







const matchCandidateOrder=['performanceScore','netExTop3','profitFactor','recoveryFactor','recent20','settled'];
function compareMatchCandidates(a,b){
 for(const key of matchCandidateOrder){
  const left=a[key] ?? -Infinity, right=b[key] ?? -Infinity;
  if(left!==right)return right>left?1:-1;
 }
 return 0;
}
function candidatePanel(match){
 const rows=['Draw','Away'].flatMap(market=>{
  const price=market==='Draw'?match.drawOdds:match.awayOdds;
  return candidateIndex.get([match.sourceSheet,market,Number(price).toFixed(2)].join('|'))||[];
 });
 if(!rows.length)return '<span>No matching candidate strategy</span>';
 rows.sort(compareMatchCandidates);
 const items=rows.map(rule=>{
  const score=Number.isFinite(rule.performanceScore)?rule.performanceScore.toFixed(2):'N/A';
  const pick={'Home Win':match.homeOdds,Draw:match.drawOdds,'Away Win':match.awayOdds}[rule.selection];
  const odds=Number.isFinite(Number(pick))&&Number(pick)>1?Number(pick).toFixed(2):'Odds unavailable';
  const href=fa20StrategyDetailUrl({...rule,odds:Number(rule.odds).toFixed(2)})+'&origin=candidate';
  return `<div class="mc-item"><b>${esc(rule.id)}</b><a href="${esc(href)}" aria-label="View strategy ${esc(rule.id)}">View strategy &rsaquo;</a><div class="mc-pick"><div>Candidate pick &nbsp;<b>${esc(rule.selection)} &middot; ${odds}</b></div><b class="${score>0?'mc-positive':score<0?'mc-negative':''}">Score ${score}</b></div></div>`;
 }).join('');
 return `<div class="mc-register"><b>CANDIDATE REGISTER</b>${items}<small>Candidate research only.</small></div>`;
}
function fa20MobilePlanCard(match){
 const hits=Array.isArray(match.firedStrategies)?match.firedStrategies:[];
const plan=match.sim?'plan'+match.sim.plan:'none';
 if(plan==='none')return '<section class="fa20-plan-panel fa20-no-plan" aria-label="Plan and prediction"><div class="fa20-plan-head">'+faMobileGlyph('target')+' PLAN &amp; PREDICTION</div><div class="fa20-empty"><strong>No qualifying plan</strong>'+candidatePanel(match)+'</div></section>';
 const url='/'+plan;
const badge=plan==='plan3'?'PLAN 3 · Candidate 10/20':plan==='plan1'?'PLAN 1 · '+match.sim.reason:'PLAN 2 · 20/10 Guard';
 const links=hits.map((rule,i)=>'<a class="fa20-strategy-link" href="'+esc(fa20StrategyDetailUrl(rule))+'" aria-label="Open strategy details for '+esc(rule.id)+'"><span class="fa20-link-index" aria-hidden="true">'+(hits.length>1?i+1+'.':'◎')+'</span><span>'+esc(rule.id)+'</span><span aria-hidden="true">›</span></a>').join('');
const prediction=match.sim.prediction;
const caption='SIMULATED PICK';
 return '<section class="fa20-plan-panel fa20-'+plan+'" aria-label="Plan and prediction">'+
  '<div class="fa20-plan-head">'+faMobileGlyph('target')+' PLAN &amp; PREDICTION</div>'+
  '<div class="fa20-plan-main"><a class="fa20-plan-badge" href="'+url+'" aria-label="Open '+('Plan '+match.sim.plan)+' page">'+badge+' <span aria-hidden="true">↗</span></a>'+
  '<div class="fa20-strategies"><strong>'+(hits.length===1?'STRATEGY (FIRED)':'STRATEGIES (FIRED)')+'</strong>'+links+'</div></div>'+
  '<div class="fa20-prediction"><span>'+caption+'</span><strong class="fa20-final-pick" aria-live="polite">'+esc(prediction)+'</strong></div></section>';
}








function fa20OpenMatchDetails(matchId){
 selectMatch(matchId);
 const section=document.querySelector('.redesigned-details');
 if(section){
  section.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  const edit=section.querySelector('#openEditButton');
  if(edit)edit.focus({preventScroll:true});
 }
}

/* MOBILE_MATCH_CARD_APPROVED_20261122. UI-only; never rewrite record status. */
const FA_MOBILE_GLYPHS=Object.freeze({"id":"<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><circle cx=\"8.5\" cy=\"10\" r=\"2\"/><path d=\"M5.5 16c0-1.5 1.5-2.5 3-2.5s3 1 3 2.5M14 9h4M14 13h4\"/>","sheet":"<rect x=\"5\" y=\"3\" width=\"14\" height=\"18\" rx=\"2\"/><path d=\"M9 7h6M9 11h6M9 15h4\"/>","clock":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>","result":"<path d=\"M3 20h18\"/><rect x=\"5\" y=\"13\" width=\"3\" height=\"5\" rx=\".6\"/><rect x=\"11\" y=\"9\" width=\"3\" height=\"9\" rx=\".6\"/><rect x=\"17\" y=\"5\" width=\"3\" height=\"13\" rx=\".6\"/>","status":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m8 12 2.5 2.5L16 9\"/>","calendar":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M7 3v4M17 3v4M3 10h18\"/>","layers":"<path d=\"m12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5\"/>","trophy":"<path d=\"M7 3h10v7a5 5 0 0 1-10 0V3zM7 5H4v3a3 3 0 0 0 3 3M17 5h3v3a3 3 0 0 1-3 3M12 15v4M8 21h8M9 19h6\"/>","stopwatch":"<circle cx=\"12\" cy=\"13\" r=\"8\"/><path d=\"M12 9v4l3 2M9 2h6M12 2v3M18 7l2-2\"/>","whistle":"<path d=\"M3 14h7a4 4 0 0 0 4-4V7h7v3a7 7 0 0 1-7 7H8a5 5 0 0 1-5-5v2zM15 4h3\"/>","dice":"<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"4\"/><circle cx=\"8\" cy=\"8\" r=\".8\"/><circle cx=\"16\" cy=\"8\" r=\".8\"/><circle cx=\"12\" cy=\"12\" r=\".8\"/><circle cx=\"8\" cy=\"16\" r=\".8\"/><circle cx=\"16\" cy=\"16\" r=\".8\"/>","target":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1.4\"/>","pencil":"<path d=\"m4 17-1 4 4-1 12-12-3-3L4 17zM14 7l3 3M15 5l2-2 4 4-2 2\"/>","pending":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5M12 16h.01\"/>","score":"<rect x=\"3\" y=\"6\" width=\"18\" height=\"13\" rx=\"2\"/><path d=\"M7 10h3M14 10h3M12 6v13M7 15h3M14 15h3\"/>"});
function faMobileGlyph(k){
 return '<svg class="fa-mc-svg" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+(FA_MOBILE_GLYPHS[k]||FA_MOBILE_GLYPHS.status)+'</svg>';
}
function faMobileVisualState(m){
 if(FAMatchUtils.scorePair(m?.score||''))return {kind:'completed',label:'Completed',center:String(m.score),result:m.result||'Completed',icon:'score',hasScore:true};
 if(String(m?.score||'').trim())return {kind:'pending',label:'Score review',center:'Score review',result:'Invalid score',icon:'pending',hasScore:false};
 const match=String(m?.rawDate||'').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
 let future=false;
 if(match){
   const y=Number(match[1]),mo=Number(match[2]),d=Number(match[3]);
   const date=new Date(y,mo-1,d);
   const now=new Date(),today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
   const time=String(m?.time||'').match(/^(\d{1,2}):(\d{2})/);
   const valid=!!time&&Number(time[1])<24&&Number(time[2])<60;
   future=date>today||(date.getTime()===today.getTime()&&valid&&new Date(y,mo-1,d,Number(time[1]),Number(time[2]))>now);
 }
 return future?{kind:'upcoming',label:'Upcoming',center:'Upcoming',result:'Upcoming',icon:'calendar',hasScore:false}:
 {kind:'pending',label:'Result pending',center:'Result pending',result:'Result pending',icon:'pending',hasScore:false};
}

/* FA_MATCH_RESULT_BAR_V1 — presentation-only, sourced from recorded scores. */
function faMobileCompletedResultBar(m){
 const full=FAMatchUtils.scorePair(m.score||'');
 if(!full)return '';
 const halftime=FAMatchUtils.scorePair(m.halfTimeScore||'');
 const ht=halftime?halftime[0]+' - '+halftime[1]:'—';
 const ft=full[0]+' - '+full[1];
 return '<td class="fa-mc-result-bar-cell" aria-label="Match result">'+
   '<div class="fa-mc-result-bar" role="group" aria-label="Completed match score">'+
     '<span class="fa-mc-result-brand">'+faMobileGlyph('whistle')+'<span>RESULT</span></span>'+
     '<span class="fa-mc-result-score fa-mc-result-ht"><span class="fa-mc-result-term">HT</span><strong aria-label="Half time '+esc(ht)+'">'+esc(ht)+'</strong></span>'+
     '<span class="fa-mc-result-score fa-mc-result-ft"><span class="fa-mc-result-term">FT</span><strong aria-label="Full time '+esc(ft)+'">'+esc(ft)+'</strong></span>'+
   '</div></td>';
}

function faMobileExtras(m){
 const state=faMobileVisualState(m);
 const item=(label,icon,value)=>'<div class="fa-mc-mini-item"><span class="fa-mc-mini-label">'+faMobileGlyph(icon)+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
 return '<td class="fa-mc-meta-cell"><div class="fa-mc-summary" aria-label="Match summary">'+
 item('Sheet','sheet','Sheet '+m.sourceSheet)+item('Kick-off','clock',m.time||'Not set')+
 item('Result','result',String(m.score||'').trim()?state.result:'No Score')+item('Status','status',state.label)+'</div></td>'+
 '<td class="fa-mc-center-cell"><div class="fa-mc-center-line"><span class="fa-mc-outcome fa-mc-'+state.kind+'">'+faMobileGlyph(state.icon)+esc(state.center)+'</span></div></td>';
}
function faMobileDecorateFields(tr){
 for(const [index,label,icon] of [[0,'MATCH ID','id'],[1,'DATE','calendar'],[2,'SOURCE SHEET','layers'],[3,'LEAGUE','trophy'],[4,'HOME TEAM',''],[5,'AWAY TEAM',''],[6,'HALF TIME','stopwatch'],[7,'FULL TIME','whistle'],[9,'HOME ODDS','dice'],[10,'DRAW ODDS','dice'],[11,'AWAY ODDS','dice']]){
  const td=tr.children[index];if(!td)continue;
  const span=document.createElement('span');span.className='fa-mc-field-label';
  span.innerHTML=(icon?faMobileGlyph(icon):'')+'<span>'+label+'</span>';
  td.prepend(span);
 }
}

function render(){
 const body=document.getElementById('matchRows');body.innerHTML='';
 currentPage=Math.max(1,Math.min(currentPage,Math.ceil(visible.length/pageSize)||1));
 const start=(currentPage-1)*pageSize;const pageRows=visible.slice(start,start+pageSize);
 pageRows.forEach(m=>{
  const tr=document.createElement('tr');tr.dataset.matchId=String(m.id);tr.classList.toggle('selected',String(m.id)===String(selectedId));
   tr.classList.toggle('fa-mc-hide-upcoming-section',faMobileVisualState(m).kind==='upcoming');
    tr.classList.toggle('fa-mc-has-completed-result',faMobileVisualState(m).kind==='completed');
  const label=m.result==='Home Win'?'home':m.result==='Draw'?'draw':m.result==='Away Win'?'away':'upcoming';
  tr.innerHTML=`<td><button type="button" class="match-select" aria-label="View ${esc(m.home)} versus ${esc(m.away)}"><code>${esc(m.id)}</code></button></td><td class="mr-date">${esc(m.date)}</td><td><span class="mr-sheet">S${esc(m.sourceSheet)}</span></td><td>${leagueDisplayHtml(m.league,m.country)}</td><td><span class="mr-team">${matchRegistryTeamLogo(m.home,m.id,'home')}${esc(m.home)}</span></td><td><span class="mr-team">${matchRegistryTeamLogo(m.away,m.id,'away')}${esc(m.away)}</span></td><td>${esc(m.halfTimeScore||'—')}</td><td>${esc(m.score||'—')}</td><td><span class="result-label ${label}">${esc(m.result==='Upcoming'?'Upcoming':m.result)}</span></td><td>${esc(m.odds[0])}</td><td>${esc(m.odds[1])}</td><td>${esc(m.odds[2])}</td><td>${fa20MobilePlanCard(m)}<div class="fa20-card-actions"><button type="button" class="row-delete-button" aria-label="Delete ${esc(m.home)} versus ${esc(m.away)}" title="Delete match"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg></button><button type="button" class="fa20-edit-to-details" aria-label="Go to Match Details to edit ${esc(m.home)} versus ${esc(m.away)}">${faMobileGlyph("pencil")} Edit <span aria-hidden="true">›</span></button></div></td>`;
  tr.insertAdjacentHTML('beforeend',faMobileExtras(m));
   if(tr.classList.contains('fa-mc-has-completed-result'))tr.insertAdjacentHTML('beforeend',faMobileCompletedResultBar(m));
   faMobileDecorateFields(tr);
   tr.addEventListener('click',e=>{if(!e.target.closest('input,button,a'))selectMatch(m.id)});
  tr.querySelector('.match-select').addEventListener('click',()=>selectMatch(m.id));
  tr.querySelector('.fa20-edit-to-details').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();fa20OpenMatchDetails(m.id)});
  const deletionPending=pendingDeletionIds.has(String(m.id));
  if(deletionPending){
   tr.classList.add('fa-delete-pending');
   const mark=document.createElement('span');mark.className='fa-deletion-label';mark.textContent='DELETE PENDING';
   tr.querySelector('.match-select').append(mark);
  }
  tr.querySelector('.row-delete-button').disabled=deletionPending||!(dataFresh||canDraftOffline());
  tr.querySelector('.row-delete-button').title=deletionPending?'Deletion queued for desktop confirmation':(dataFresh?'Delete match':'Queue offline deletion');
  tr.querySelector('.row-delete-button').addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();await deleteMatch(m)});
  body.appendChild(tr);
  FARegistryCells.hydrate(tr);
 });
 if(!pageRows.length){const row=body.insertRow(),cell=row.insertCell();cell.colSpan=13;cell.className='registry-empty';cell.textContent=matches.length?'No matches match these filters. ':'No match records are available. ';if(matches.length){const reset=document.createElement('button');reset.type='button';reset.className='secondary';reset.textContent='Reset filters';reset.onclick=resetFilters;cell.append(reset)}}
 document.getElementById('showing').textContent=`Showing ${visible.length?start+1:0} to ${Math.min(start+pageRows.length,visible.length)} of ${visible.length.toLocaleString()} matches`;
 renderPagination();updateKpis();updateRegistryStatus();
}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function renderPagination(){const holder=document.querySelector('.pages');holder.innerHTML='';const size=document.createElement('select');size.className='small-select';size.setAttribute('aria-label','Matches per page');size.innerHTML='<option value="10">10 per page</option><option value="25">25 per page</option><option value="50">50 per page</option><option value="100">100 per page</option>';size.value=String(pageSize);size.addEventListener('change',()=>{pageSize=+size.value;currentPage=1;render();reconcileSelection()});holder.appendChild(size);const pages=Math.max(1,Math.ceil(visible.length/pageSize));function btn(label,p,active=false){const b=document.createElement('button');b.className='page'+(active?' active':'');b.textContent=label;b.disabled=p<1||p>pages;b.addEventListener('click',()=>{currentPage=p;render();reconcileSelection()});holder.appendChild(b)}btn('‹',currentPage-1);const lo=Math.max(1,currentPage-2),hi=Math.min(pages,currentPage+2);for(let p=lo;p<=hi;p++)btn(String(p),p,p===currentPage);if(hi<pages){const span=document.createElement('span');span.textContent='…';holder.appendChild(span);btn(String(pages),pages)}btn('›',currentPage+1)}
function applyFilters(keepPage=false){
 const q=document.getElementById('search').value.trim().toLowerCase();
 const source=document.getElementById('sheetFilter').value;
 const team=document.getElementById('teamFilter').value;
 const btts=document.getElementById('bttsFilter').value;
 visible=matches.filter(m=>{
  const hasScore=!!String(m.score||'').trim() && String(m.score).includes('-');
  const scoreParts=hasScore?String(m.score).split(/\s*[-–:]\s*/).map(Number):[];
  const bothScored=hasScore && scoreParts.length>=2 && scoreParts[0]>0 && scoreParts[1]>0;
  return (!q||[m.home,m.away,m.league,m.date,m.rawDate,String(m.sourceSheet),m.id].some(v=>String(v||'').toLowerCase().includes(q)))
   &&(!source||String(m.sourceSheet)===source)
   &&(!team||String(m.home)===team||String(m.away)===team)
   &&(!btts||(btts==='yes'?bothScored:(hasScore&&!bothScored)));
 });
 sortVisible();if(keepPage!==true)currentPage=1;render();reconcileSelection();
 const activeFilterCount=(q?1:0)+(source?1:0)+(team?1:0)+(btts?1:0);
document.getElementById('filterCount').textContent='('+activeFilterCount+')';
document.getElementById('filterActiveCount').textContent=String(activeFilterCount);
}
function resetFilters(){
 clearTimeout(matchFilterSearchTimer);matchFilterSearchTimer=null;
 ['search','sheetFilter','teamFilter','bttsFilter'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});
 document.getElementById('sort').value='new';
 applyFilters();
}
function selectMatch(id){const m=visible.find(x=>x.id===id);if(!m)return;selectedId=m.id;document.querySelectorAll('#matchRows tr').forEach(row=>row.classList.toggle('selected',row.dataset.matchId===String(m.id)));document.getElementById('detailDate').textContent=m.date;document.getElementById('detailMatchId').textContent=m.id;document.getElementById('detailTime').textContent=formatDetailKickoffTime(m.time);document.getElementById('detailOdd1').textContent=m.odds[0];document.getElementById('detailOddX').textContent=m.odds[1];document.getElementById('detailOdd2').textContent=m.odds[2];const leagueInfo=leagueParts(m.league,m.country),logo=countryLogoData(leagueInfo.country);document.getElementById('detailLeague').textContent=(logo?leagueInfo.name:leagueInfo.original)||'League not recorded';const mark=document.getElementById('detailLeagueMark');mark.className='detail-league-mark country-detail-mark';mark.innerHTML=FARegistryCells.competitionLogo({...m,country:leagueInfo.country});mark.title=leagueInfo.name||leagueInfo.country||'Competition artwork';FARegistryCells.hydrate(mark);document.getElementById('detailHome').textContent=m.home;document.getElementById('detailAway').textContent=m.away;document.getElementById('detailScore').textContent=m.score||'No score';document.getElementById('detailScoreContext').textContent=m.score?'Full-time score':'No result in source';document.getElementById('detailHT').textContent=m.halfTimeScore||'Not entered';
 const mobileState=faMobileVisualState(m),mobileCenter=document.getElementById('detailMobileCenter');
 if(mobileCenter){mobileCenter.hidden=mobileState.hasScore;mobileCenter.innerHTML=mobileState.hasScore?'':'<span class="fa-mc-outcome fa-mc-'+mobileState.kind+'">'+faMobileGlyph(mobileState.icon)+esc(mobileState.center)+'</span>';}
 document.querySelector('.redesigned-details')?.classList.toggle('fa-mobile-no-recorded-score',!mobileState.hasScore);
 updateDetailFixtureStatus(m);renderTeamLogo('home',m.home);renderTeamLogo('away',m.away);renderFiredStrategies(m);fa18UpdatePrediction(m);updateRegistryStatus()}
function clearSelectedMatchDetails(){
 document.querySelector('.redesigned-details')?.classList.remove('fa-mobile-no-recorded-score');
 const mobileCenter=document.getElementById('detailMobileCenter');
 if(mobileCenter){mobileCenter.hidden=true;mobileCenter.replaceChildren();}
selectedId=null;updateRegistryStatus();document.querySelectorAll('#matchRows tr').forEach(row=>row.classList.remove('selected'));document.getElementById('detailDate').textContent='Select a match';document.getElementById('detailMatchId').textContent='—';document.getElementById('detailTime').textContent='Not entered';document.getElementById('detailOdd1').textContent='—';document.getElementById('detailOddX').textContent='—';document.getElementById('detailOdd2').textContent='—';document.getElementById('detailLeague').textContent='League not recorded';const mark=document.getElementById('detailLeagueMark');mark.replaceChildren();mark.textContent='—';mark.title='';document.getElementById('detailHome').textContent='Select a match';document.getElementById('detailAway').textContent='—';document.getElementById('detailScore').textContent='—';document.getElementById('detailScoreContext').textContent='Select a match';document.getElementById('detailHT').textContent='—';updateDetailFixtureStatus(null);renderTeamLogo('home','');renderTeamLogo('away','');document.getElementById('firedStrategyCount').textContent='0 fired';document.getElementById('firedStrategiesList').innerHTML='<div class="strategy-empty"><strong>Select a match to view its strategy results</strong></div>';fa18UpdatePrediction(null)}
function reconcileSelection(){const pageRows=visible.slice((currentPage-1)*pageSize,currentPage*pageSize);const current=pageRows.find(m=>m.id===selectedId);if(current)selectMatch(current.id);else if(pageRows.length)selectMatch(pageRows[0].id);else clearSelectedMatchDetails()}
function renderFiredStrategies(m){
 const list=document.getElementById('firedStrategiesList'),count=document.getElementById('firedStrategyCount');
 const fired=Array.isArray(m.firedStrategies)?m.firedStrategies:[];
 const n=fired.length;
 count.textContent=`${n} fired`;
const plan1=m.sim?.plan===1,plan2=m.sim?.plan===2,plan3=m.sim?.plan===3;
 const planIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/></svg>';
 const linkIcon='<svg class="fa-detail-link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M13 5h6v6m0-6-9 9M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>';
 const qualificationIcon=active=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="'+(active?'m8 12 3 3 5-6':'m9 9 6 6m0-6-6 6')+'"/></svg>';
 const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const planStatus=`<div class="strategy-plan-status">
   <a class="strategy-plan-status-card ${plan1?'is-active':''}" href="/plan1" title="Open Plan 1 page"><span class="strategy-plan-status-name">${planIcon} Plan 1${linkIcon}</span><strong>${qualificationIcon(plan1)} ${plan1?'Qualifies':'Does not qualify'}</strong><small>${plan1?'Qualified strategy selection':'Requires a qualified strategy'}</small></a>
   <a class="strategy-plan-status-card ${plan2?'is-active':''}" href="/plan2" title="Open Plan 2 page"><span class="strategy-plan-status-name">${planIcon} Plan 2${linkIcon}</span><strong>${qualificationIcon(plan2)} ${plan2?'Qualifies':'Does not qualify'}</strong><small>${plan2?'20/10 Guard simulation':'Minimum 10 · 20/10 Guard'}</small></a>
   <a class="strategy-plan-status-card ${plan3?'is-active':''}" href="/plan3" title="Open Plan 3 page"><span class="strategy-plan-status-name">${planIcon} Plan 3${linkIcon}</span><strong>${qualificationIcon(plan3)} ${plan3?'Qualifies':'Does not qualify'}</strong><small>${plan3?'Candidate simulation':'Draw group · 10 and 20'}</small></a>
 </div>`;
 const firedHtml=n?`<div class="fa18-trigger-head">◈ Triggered Strategies (${n})</div><div class="fired-strategies-list">${fired.map((x,i)=>`<div class="fired-strategy-item"><span class="fa18-rule-number">${i+1}</span><div><a class="fired-strategy-name" href="${esc(fa20StrategyDetailUrl(x))}" title="Open strategy match details">${esc(x.id??x.name??'Strategy')}${linkIcon}</a><div class="fired-strategy-source">Source Sheet ${esc(x.sheet)} · Selection: ${esc(x.selection)} · Trigger market: ${esc(x.market)}</div></div><div class="fired-strategy-right"><span class="fired-strategy-odds">${esc(x.odds)}</span><a class="fired-plan-badge ${plan2?'plan-two':'plan-one'}" href="${plan2?'/plan2':'/plan1'}" title="Open corresponding plan">${plan2?'Plan 2':'Plan 1'}${linkIcon}</a></div></div>`).join('')}</div>`:`<div><strong>No qualifying plan</strong>${candidatePanel(m)}</div>`;
 list.innerHTML=planStatus+firedHtml;
}
function formatDetailKickoffTime(value){
 const raw=String(value??'').trim();
 const match=raw.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
 if(!match)return raw||'Not entered';
 const hour=Number(match[1]);
 return String(hour%12||12)+':'+match[2]+' '+(hour<12?'AM':'PM');
}
function updateDetailFixtureStatus(m){
 const scored=!!(m&&FAMatchUtils.scorePair(m.score||''));
 const visual=m?faMobileVisualState(m):null;
 const panel=document.querySelector(".redesigned-details");if(panel)panel.dataset.detailState=visual?.kind||"empty";
 const label=m?(scored?(m.result||'Completed'):'No Score'):'—';
 const kind=m?(scored?(m.result==='Home Win'?'home':m.result==='Away Win'?'away':m.result==='Draw'?'draw':'completed'):'none'):'none';
 const badge=document.getElementById('detailResultBadge');
 const result=document.getElementById('detailResultMeta');
 const source=document.getElementById('detailSourceSheet');
 const status=document.getElementById('detailStatusMeta');
 const context=document.getElementById('detailScoreContext');
 if(badge){badge.textContent=scored?label:(m?'VS':'—');badge.className='detail-result-badge '+kind;}
 if(result){result.textContent=label;result.className='detail-info-value detail-status '+kind;}
 if(source)source.textContent=m?'Sheet '+m.sourceSheet:'—';
 if(status)status.textContent=m?(scored?'Completed':visual.label):'—';
 if(context){if(m&&!scored){context.textContent=formatDetailKickoffTime(m.time);context.style.setProperty('color','var(--fa-detail-kickoff-color,#875417)','important');}else{context.style.removeProperty('color');}}
}

function showDetailTab(name,button){
 // Quick navigation: preserve visibility of all three information groups.
 const pane=document.getElementById('detailTab'+name[0].toUpperCase()+name.slice(1));
 document.querySelectorAll('.detail-quick-tabs [data-detail-tab]').forEach(tab=>tab.classList.toggle('active',tab===button));
 if(pane){pane.scrollIntoView({behavior:'smooth',block:'nearest'});}
}

const HOME_ODDS_BY_SHEET={1:2.00,2:2.05,3:2.10,4:2.15,5:2.20,6:2.25,7:2.30};
function syncHomeOddsFromSheet(){
 const sheet=Number(document.getElementById('matchLeague').value);
 const odds=HOME_ODDS_BY_SHEET[sheet];
 const homeOdds=document.getElementById('oddHome');
 if(!homeOdds)return;
 homeOdds.value=Number.isFinite(odds)?odds.toFixed(2):'';
 homeOdds.dispatchEvent(new Event('input',{bubbles:true}));
 homeOdds.dispatchEvent(new Event('change',{bubbles:true}));
}
function generateMatchId(){const random=(typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID().replace(/-/g,'').slice(0,8).toUpperCase():Math.random().toString(36).slice(2,10).toUpperCase();return 'FA-'+Date.now().toString(36).toUpperCase()+'-'+random}
function resetAddMatchForm(){
 ['country-add','new-home','new-away'].forEach(key=>logoReads.delete(key));
 pendingNewLogos={home:null,away:null};
 ['newHomeLogoInput','newAwayLogoInput'].forEach(id=>{const input=document.getElementById(id);if(input)input.value=''});
 document.getElementById('newHomeLogoPreview').textContent='Home crest';
 document.getElementById('newAwayLogoPreview').textContent='Away crest';
 const form=document.getElementById('matchForm');
 form.reset();
 document.getElementById('matchDate').value='';
 document.getElementById('newMatchId').value=generateMatchId();
 document.getElementById('matchLeague').value='1';
  document.getElementById('matchCompetition').value='';
  document.getElementById('addCountryName').value='';
  pendingCountryLogos.add=null;
  document.getElementById('addCountryLogoInput').value='';
  refreshCountryForm('add');
 document.getElementById('matchKickoffTime').value='';
 document.getElementById('homeTeam').value='';
 document.getElementById('awayTeam').value='';
 updateNewTeamLogoPickers();
 document.getElementById('ftHome').value='';
 document.getElementById('ftAway').value='';
 document.getElementById('dupCheck').checked=false;
 syncHomeOddsFromSheet();
 updatePreSaveReview();
}
function toggleForm(){
 const panel=document.getElementById('addForm');
 const opening=panel.classList.contains('hidden');
  if(addSaveBusy)return;
  if(opening){if(!requireFresh(true))return;setAddBusy(false);resetAddMatchForm();}
 panel.classList.toggle('hidden');
 if(opening)panel.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function updatePreSaveReview(){const val=id=>document.getElementById(id)?.value?.trim()||'';const date=val('matchDate');let formatted='Not entered';if(date)formatted=new Date(date+'T12:00:00').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});const home=val('homeTeam')||'Home Team',away=val('awayTeam')||'Away Team';document.getElementById('reviewDate').textContent=formatted;renderLeagueDisplay(document.getElementById('reviewLeague'),val('matchCompetition'),countryForForm('add'),'add','Sheet '+val('matchLeague'));document.getElementById('reviewKickoffTime').textContent=val('matchKickoffTime')||'Not entered';document.getElementById('reviewFixture').textContent=home+' vs '+away;document.getElementById('reviewHT').textContent=val('htHome')!==''&&val('htAway')!==''?val('htHome')+' – '+val('htAway'):'Not entered';document.getElementById('reviewFT').textContent=val('ftHome')!==''&&val('ftAway')!==''?val('ftHome')+' – '+val('ftAway'):'Not entered';['oddHome','oddDraw','oddAway'].forEach((id,i)=>document.getElementById(['reviewOddHome','reviewOddDraw','reviewOddAway'][i]).textContent=val(id)||'Not entered');const completed=val('ftHome')!==''&&val('ftAway')!=='';document.getElementById('reviewStatusText').textContent=completed?'Completed':'No score';const badge=document.getElementById('reviewStatus');badge.textContent=completed?'Completed':'No score';badge.classList.toggle('completed',completed)}
document.getElementById('matchLeague').addEventListener('change',syncHomeOddsFromSheet);
['matchDate','matchLeague','matchCompetition','matchKickoffTime','homeTeam','awayTeam','htHome','htAway','ftHome','ftAway','oddHome','oddDraw','oddAway'].forEach(id=>{const el=document.getElementById(id);if(el){el.addEventListener('input',updatePreSaveReview);el.addEventListener('change',updatePreSaveReview)}});
updateNewTeamLogoPickers();
document.getElementById('matchForm').addEventListener('submit',submitNewMatch);
function exportCsv(){const headers=['ID','Source Sheet','Source Row','Date','League','Kick-off Time','Home Team','Away Team','Half-Time Score','Full-Time Score','Result','Home Odds','Draw Odds','Away Odds'];const rows=visible.map(m=>[m.id,m.sourceSheet,m.sourceRow??'',m.rawDate||m.date,m.league||'',m.time||'',m.home,m.away,m.halfTimeScore||'',m.score,m.result,m.homeOdds??'',m.drawOdds??'',m.awayOdds??'']);const csv=[headers,...rows].map(row=>row.map(FAMatchUtils.csvCell).join(',')).join('\r\n');window.FASaveCSV('football-analytics-matches.csv',csv,rows.length);}
function dateSortKey(m){return FAMatchUtils.dateParts(m.rawDate||m.date)?.time??Number.NEGATIVE_INFINITY}
function sortVisible(){const mode=document.getElementById('sort').value;if(mode==='home')visible.sort((a,b)=>a.home.localeCompare(b.home));else if(mode==='league')visible.sort((a,b)=>a.league.localeCompare(b.league)||a.sourceSheet-b.sourceSheet);else if(mode==='old')visible.sort((a,b)=>dateSortKey(a)-dateSortKey(b));else visible.sort((a,b)=>dateSortKey(b)-dateSortKey(a))}
function hasSelectOption(select,value){if(!select||!select.options)return false;for(let i=0;i<select.options.length;i++){if(String(select.options[i].value)===String(value))return true;}return false;}
let matchFilterSearchTimer=null;
function wireActions(){const buttons=[...document.querySelectorAll('.panel-actions button')];if(buttons[0]){buttons[0].innerHTML="<span class=\"fa37-icon\" aria-hidden=\"true\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M12 15V3\" /> <path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /> <path d=\"m7 10 5 5 5-5\" /> </svg></span><span>Export CSV</span>";buttons[0].classList.add('fa37-action');buttons[0].onclick=exportCsv}if(buttons[1]){buttons[1].innerHTML="<span class=\"fa37-icon\" aria-hidden=\"true\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" > <path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /> <path d=\"M21 3v5h-5\" /> <path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /> <path d=\"M8 16H3v5\" /> </svg></span><span>Refresh</span>";buttons[1].classList.add('fa37-action');buttons[1].onclick=refreshRegistry}document.getElementById('search').addEventListener('input',()=>{
  clearTimeout(matchFilterSearchTimer);
  matchFilterSearchTimer=setTimeout(()=>{matchFilterSearchTimer=null;applyFilters()},300);
 });
 document.getElementById('search').addEventListener('keydown',e=>{
  if(e.key==='Enter'){clearTimeout(matchFilterSearchTimer);matchFilterSearchTimer=null;applyFilters()}
 });
 document.getElementById('sheetFilter').addEventListener('change',()=>{
  clearTimeout(matchFilterSearchTimer);matchFilterSearchTimer=null;applyFilters();
 });
 document.getElementById('sort').addEventListener('change',()=>{
  clearTimeout(matchFilterSearchTimer);matchFilterSearchTimer=null;applyFilters();
 })}
async function fetchCanonicalMatches(){
 const response=await (window.FAReadMatches||fetch)('/api/matches',{cache:'no-store'});
 window.FA_MATCHES_FROM_OFFLINE_SNAPSHOT=response.headers.get('X-FA-Offline-Snapshot')==='true';
 const data=await response.json();if(!response.ok)throw Error(data.error||'Match service unavailable.');
 if(!Array.isArray(data))throw Error('Unexpected match data format.');return data;
}
function setMatchBannerState(state,label){
 const mode={checking:'loading',verified:'live',offline:'snapshot',error:'unavailable'}[state];
 const paint=actual=>{
  const el=document.getElementById("matchBannerConnection");
  if(actual==='offline')dataFresh=false;
  if(el){el.dataset.state=actual;el.querySelector("span").textContent=actual==='verified'?'Local registry':actual==='offline'?'Saved offline registry':actual==='refreshing'?'Refreshing registry':actual==='error'?'Registry unavailable':'Checking registry';}
 };
 if(window.FAConnection)window.FAConnection.report(mode,paint);else paint(state);
}
async function loadMatches(preserveFilters=true){
 setMatchBannerState("checking","Checking registry");
 const generation=++loadGeneration,savedPage=currentPage,savedSelectedId=selectedId;
 const filterIds=['search','sheetFilter','teamFilter','bttsFilter'];
 const savedFilters=Object.fromEntries(filterIds.map(id=>[id,preserveFilters?document.getElementById(id).value:'']));
 const body=document.getElementById('matchRows');
 if(!lastLoadedAt)body.innerHTML='<tr><td colspan="13">Loading match records…</td></tr>';
 const request=fetchCanonicalMatches();window.FOOTBALL_MATCHES_READY=request;request.catch(()=>{});
 try{
  const data=await request;if(generation!==loadGeneration)return false;
  updateManagerRules(data);matches=data.map(apiToMatch);dataFresh=!window.FA_MATCHES_FROM_OFFLINE_SNAPSHOT;lastLoadedAt=new Date();
   setMatchBannerState(dataFresh?"verified":"offline",dataFresh?"Local registry":"Saved offline registry");
  window.FOOTBALL_MATCHES=data;window.dispatchEvent(new CustomEvent('football-matches-ready',{detail:{records:data}}));
  const tf=document.getElementById('teamFilter');
  // Avoid constructing thousands of unused options while this retired filter is hidden.
  // Preserve its original options whenever the control is actually visible.
  if(tf.getClientRects().length)tf.innerHTML='<option value="">All Teams</option>'+[...new Set(matches.flatMap(m=>[m.home,m.away]).filter(Boolean))].sort((a,b)=>a.localeCompare(b)).map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('');
  else tf.innerHTML='<option value="">All Teams</option>';
  filterIds.forEach(id=>{const el=document.getElementById(id),value=savedFilters[id];el.value=el.tagName==='SELECT'&&!hasSelectOption(el,value)?'':value});
  currentPage=preserveFilters?savedPage:1;selectedId=savedSelectedId;applyFilters(true);
  document.querySelector('.heading p').textContent=`${matches.length.toLocaleString()} match records in this workspace.`;
  await refreshSyncStatus();return true;
 }catch(error){
  if(generation!==loadGeneration)return false;
  dataFresh=false;setMatchBannerState("error","Registry unavailable");render();reconcileSelection();updateRegistryStatus();
  document.querySelector('.heading p').textContent=location.protocol==='file:'?'Start START_FOOTBALL_ANALYTICS.bat to open the connected app.':'Connection failed. Reload the app if the service was restarted.';
  console.error('Match registry data load failed:',error);return false;
 }
}
// Navigation links use the application's local routes.
const navRoutes={'Overview':'/overview','Matches':'/matches','Strategies':'/strategies','Analytics':'/analytics','Plan 1':'/plan1','Plan 2':'/plan2','Data & Notes':'/data-notes'};document.querySelectorAll('.nav a,.mobile-bottom a').forEach(a=>{const label=a.textContent.trim().replace(/^.*?([A-Za-z].*)$/,'$1').trim();const key=Object.keys(navRoutes).find(k=>label.includes(k));if(key)a.href=navRoutes[key]});



function dateInputValue(raw){return FAMatchUtils.dateParts(raw)?.iso||''}
function renderEditPreviewLogo(side,name){
 const badge=document.getElementById('editPreview'+(side==='home'?'Home':'Away')+'Badge');if(!badge)return;
 const teamName=String(name||'').trim(),fallback=Array.from(teamName)[0]?.toLocaleUpperCase()||(side==='home'?'H':'A'),url=FARegistryCells.verifiedFixtureCrest(teamIdentityCrests,document.getElementById('editMatchId')?.value,side,teamName)??teamLogos[teamKey(teamName)];
 badge.setAttribute('aria-label',(teamName|| (side==='home'?'Home':'Away')+' team')+' crest');
 badge.title=url?(teamName+' logo'):(teamName?('No saved logo for '+teamName):'');
 if(!url){badge.classList.remove('has-logo');badge.textContent=fallback;return}
 const image=document.createElement('img');image.src=url;image.alt='';image.decoding='async';
 image.onerror=()=>{if(image.parentElement===badge){badge.classList.remove('has-logo');badge.textContent=fallback}};
 badge.classList.add('has-logo');badge.replaceChildren(image);
}
function updateEditPreview(){
 const value=id=>String(document.getElementById(id)?.value||'').trim();
 const home=value('editHome'),away=value('editAway'),scoreHome=value('editScoreHome'),scoreAway=value('editScoreAway'),scoreStatus=value('editScoreStatus');
 const set=(id,text)=>{const el=document.getElementById(id);if(el)el.textContent=text;};
 set('editPreviewHome',home||'Home team');set('editPreviewAway',away||'Away team');
 renderEditPreviewLogo('home',home);renderEditPreviewLogo('away',away);
 const hasScore=scoreStatus==='score'&&scoreHome!==''&&scoreAway!=='';
 set('editPreviewScoreHome',hasScore?scoreHome:'—');set('editPreviewScoreAway',hasScore?scoreAway:'—');
 const status=document.getElementById('editPreviewStatus');
 if(status){status.textContent=hasScore?'Full time':scoreStatus==='score'?'Score pending':'No score';status.classList.toggle('has-score',hasScore);status.classList.toggle('score-pending',scoreStatus==='score'&&!hasScore);}
 const league=value('editLeague');renderLeagueDisplay(document.getElementById('editPreviewLeague'),league,countryForForm('edit'),'edit');
 const rawDate=value('editDate');
 let formattedDate='Not set';
 if(rawDate){const date=new Date(rawDate+'T12:00:00');if(!Number.isNaN(date.getTime()))formattedDate=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric'}).format(date);}
 set('editPreviewDate',formattedDate);
 const rawTime=value('editTime');set('editPreviewTime',rawTime||'Not set');
 set('editPreviewSheet','Sheet '+(value('editSheet')||'1'));set('editPreviewId',value('editMatchId')||'—');
 const halfTime=value('editHalfTimeScore');set('editPreviewHalfTime',halfTime||'Not recorded');
 [['editOddHome','editPreviewOddHome'],['editOddDraw','editPreviewOddDraw'],['editOddAway','editPreviewOddAway']].forEach(([inputId,previewId])=>{const raw=value(inputId),number=Number(raw);set(previewId,raw&&Number.isFinite(number)?number.toFixed(2):'—');});
}
// The source sheet is authoritative for home odds; the editor never accepts manual overrides.
function syncEditHomeOddsFromSheet(){
 const sheet=Number(document.getElementById('editSheet').value);
 const odds=HOME_ODDS_BY_SHEET[sheet];
 const input=document.getElementById('editOddHome');
 input.value=Number.isFinite(odds)?odds.toFixed(2):'';
 updateEditPreview();
}
const editPreviewForm=document.getElementById('editMatchForm');
if(editPreviewForm){
 editPreviewForm.addEventListener('input',updateEditPreview);
 editPreviewForm.addEventListener('change',updateEditPreview);
 document.getElementById('editSheet').addEventListener('change',syncEditHomeOddsFromSheet);
}
document.getElementById('editCountryLogoInput').addEventListener('change',event=>pickCountryLogo('edit',event.target.files[0]));
document.getElementById('matchCompetition').addEventListener('input',()=>autoCountryFromLeague('add'));
document.getElementById('editLeague').addEventListener('input',()=>autoCountryFromLeague('edit'));
document.getElementById('addCountryName').addEventListener('input',()=>refreshCountryForm('add'));
document.getElementById('editCountryName').addEventListener('input',()=>refreshCountryForm('edit'));
document.getElementById('editCountryLogoRemove').addEventListener('click',()=>{
 const country=countryForForm('edit');if(!country)return;
 if(!confirm(`Remove the shared logo for ${country}? This affects all matches from ${country} when you save changes.`))return;
 logoReads.delete('country-edit');pendingCountryLogos.edit=null;editCountryLogoRemoval=true;window.editLogoRemovalCountry=country;
 document.getElementById('editCountryLogoInput').value='';refreshCountryForm('edit');updateEditPreview();
});

async function copyEditMatchId(button){
 const value=document.getElementById('editMatchId')?.value||'';
 if(!value)return;
 try{
  if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
  else{
   const input=document.createElement('textarea');input.value=value;
   input.setAttribute('readonly','');input.style.cssText='position:fixed;opacity:0;pointer-events:none';
   document.body.appendChild(input);input.select();const success=document.execCommand('copy');input.remove();
   if(!success)throw Error('Copy not supported');
  }
  button.title='Match ID copied';button.setAttribute('aria-label','Match ID copied');
  window.setTimeout(()=>{if(button.isConnected){button.title='Copy Match ID';button.setAttribute('aria-label','Copy Match ID')}},1500);
 }catch(_){alert('Unable to copy automatically. Select the Match ID field and copy it manually.')}
}

function openEditModal(matchId){
  if(editSaveBusy||!requireFresh(true))return;
 const addForm=document.getElementById('addForm');
 if(addForm) addForm.classList.add('hidden');
 const targetId=matchId||selectedId;const m=targetId?matches.find(x=>x.id===targetId):visible[0];
 if(!m){alert('Matches have not loaded yet. Please wait for the registry to finish loading, then click Edit.');return;}
  editingMatchId=m.id;editingRevision=m.revision;setEditBusy(false);showEditNotice('');
  editorReturnFocus=document.activeElement;selectMatch(m.id);
  const modal=document.getElementById('editModal');
 if(modal.parentElement!==document.body) document.body.appendChild(modal);
 document.getElementById('editMatchId').value=m.id;
 document.getElementById('editDate').value=dateInputValue(m.rawDate||m.date);
 document.getElementById('editSheet').value=String(m.sourceSheet||1);
 document.getElementById('editHome').value=m.home||'';
 document.getElementById('editAway').value=m.away||'';
 document.getElementById('editLeague').value=m.league||'';document.getElementById('editCountryName').value=m.country||leagueParts(m.league).country;pendingCountryLogos.edit=null;editCountryLogoRemoval=false;document.getElementById('editCountryLogoInput').value='';refreshCountryForm('edit');
 document.getElementById('editTime').value=String(m.time||'').slice(0,5);
 const parts=String(m.score||'').match(/^(\d+)\s*[-–:]\s*(\d+)$/);
 document.getElementById('editScoreHome').value=parts?parts[1]:'';
 document.getElementById('editScoreAway').value=parts?parts[2]:'';
 document.getElementById('editScoreStatus').value=parts?'score':'none';
 document.getElementById('editHalfTimeScore').value=String(m.halfTimeScore||'');
 syncEditHomeOddsFromSheet();
 document.getElementById('editOddDraw').value=m.drawOdds??'';
 document.getElementById('editOddAway').value=m.awayOdds??'';
 updateEditPreview();
  modal.classList.add('open');modal.removeAttribute('aria-hidden');if(!modal.open)modal.showModal();
 document.body.style.overflow='hidden';
 setTimeout(()=>document.getElementById('editDate').focus(),50);
}
function launchEditModal(e){if(e){e.preventDefault();e.stopPropagation();}try{const addForm=document.getElementById('addForm');if(addForm)addForm.classList.add('hidden');openEditModal(selectedId);return false;}catch(err){console.error('Edit Match modal failed to open:',err);alert('The Edit Match window could not open. Details: '+(err&&err.message?err.message:String(err)));return false;}}
// Capture the click before any other page handlers. The Edit action must never toggle the Add New Match form.
const section06EditButton=document.getElementById('openEditButton');
if(section06EditButton){section06EditButton.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();launchEditModal(e);},true);} 

function closeEditModal(){if(editSaveBusy)return;logoReads.delete('country-edit');const modal=document.getElementById('editModal');modal.close();modal.classList.remove('open');document.body.style.overflow='';editingMatchId=null;editingRevision=null;const target=editorReturnFocus?.isConnected?editorReturnFocus:document.getElementById('openEditButton');(target&&!target.disabled?target:document.getElementById('search')).focus({preventScroll:true});}
document.getElementById('editScoreStatus').addEventListener('change',e=>{if(e.target.value==='none'){document.getElementById('editScoreHome').value='';document.getElementById('editScoreAway').value=''}});
document.getElementById('editModal').addEventListener('click',e=>{if(e.target.id==='editModal')closeEditModal()});
document.getElementById('editModal').addEventListener('cancel',e=>{e.preventDefault();closeEditModal()});
document.getElementById('editModal').addEventListener('keydown',editorKeydown);
document.getElementById('editMatchForm').addEventListener('submit',submitEditedMatch);


// Shared canonical match registry: all pages receive the same persistent Match IDs.
window.FOOTBALL_MATCHES = window.FOOTBALL_MATCHES || [];
window.FOOTBALL_MATCHES_READY = window.FOOTBALL_MATCHES_READY || Promise.resolve(window.FOOTBALL_MATCHES);


// Page state is explicit so filtering cannot erase a connection or synchronization warning.
let dataFresh=false, lastLoadedAt=null, loadGeneration=0, syncPending=false, syncMessage='', logoMigrationWarning='';
let syncStatusTimer=null, syncStatusRequest=null, syncStatusRevision=0, syncRetryBusy=false, syncStatusUnavailable=false;
let pendingDeletionIds=new Set();
let editingMatchId=null, editingRevision=null, editSaveBusy=false, addSaveBusy=false, editorReturnFocus=null;
function updateRegistryStatus(){
 const status=document.getElementById('registryStatus');
 const messages=[];
 if(!dataFresh)messages.push(window.FA_MATCHES_FROM_OFFLINE_SNAPSHOT?'Read-only desktop snapshot.':lastLoadedAt?'Connection unavailable. Showing data last loaded at '+lastLoadedAt.toLocaleTimeString()+'. Refresh before editing.':'Match data is not available yet. Start the app and refresh.');
 if(syncStatusUnavailable)messages.push('Live workbook synchronization status is unavailable.'+(syncPending?' Last known status: pending.':''));
 else if(syncPending)messages.push(syncMessage?'Workbook sync requires attention. '+syncMessage:'Workbook update queued. Synchronizing automatically; if it remains pending, use Retry.');
 else if(syncMessage)messages.push(syncMessage);
 if(logoMigrationWarning)messages.push(logoMigrationWarning);
 document.getElementById('registryStatusText').textContent=messages.join(' ');
 status.hidden=!messages.length;
 document.getElementById('retryWorkbookSync').hidden=!syncPending;
 document.getElementById('openEditButton').disabled=(!dataFresh&&!canDraftOffline())||!selectedId;
 document.querySelectorAll('.row-delete-button').forEach(b=>b.disabled=pendingDeletionIds.has(String(b.closest('tr')?.dataset.matchId))||!(dataFresh||canDraftOffline()));
}
function canDraftOffline(){return !!(window.FA_OFFLINE_READ_ONLY===true && matches.length>0 && window.FAOfflineEdits && (window.FA_MATCHES_FROM_OFFLINE_SNAPSHOT||lastLoadedAt))}

// FA_OFFLINE_DIAGNOSTICS_PANEL_V1: read-only inspection; no network or storage writes.
function faInstallOfflineDiagnostics(){
  if(document.getElementById('fa-offline-diagnostics'))return;
  const main=document.querySelector('main.main')||document.querySelector('main');
  if(!main)return;

  const style=document.createElement('style');
  style.textContent=`
    #fa-offline-diagnostics{margin:8px 9px 14px;font:12px Inter,Segoe UI,Arial,sans-serif;color:var(--fa9v5-muted,#203a5f)}
    #fa-offline-diagnostics button{cursor:pointer;border:1px solid var(--fa9v5-line,#b5cde7);border-radius:8px;background:var(--fa9v5-surface,#fff);color:var(--fa9v5-accent,#174f88);font-weight:750;padding:8px 11px;min-height:34px}
    #fa-offline-diagnostics button:focus-visible{outline:3px solid var(--fa9v5-accent,#61a6ed);outline-offset:2px}
    #fa-offline-diagnostics .fa-diag-panel{margin-top:8px;border:1px solid var(--fa9v5-line,#c7d9eb);border-radius:12px;background:var(--fa9v5-soft,#f8fbff);padding:13px;max-width:920px}
    #fa-offline-diagnostics .fa-diag-panel h3{margin:0 0 5px;font-size:15px;color:var(--fa9v5-text,#153c67)}
    #fa-offline-diagnostics .fa-diag-help{margin:0 0 10px;color:var(--fa9v5-muted,#536a82);line-height:1.5}
    #fa-offline-diagnostics .fa-diag-actions{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:9px}
    #fa-offline-diagnostics pre{margin:0;padding:12px;background:var(--fa9v5-soft,#edf5ff);border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--fa9v5-muted,#1d3a5e);font:12px/1.6 Consolas,monospace;user-select:text}
    #fa-offline-diagnostics .fa-diag-feedback{display:block;min-height:17px;margin-top:7px;color:var(--fa9v5-muted,#536a82)}
    @media(max-width:600px){#fa-offline-diagnostics{margin:9px}#fa-offline-diagnostics .fa-diag-panel{padding:10px}}
  `;
  document.head.appendChild(style);

  const root=document.createElement('div');
  root.id='fa-offline-diagnostics';
  root.innerHTML='<button type="button" id="fa-diag-toggle" aria-expanded="false" aria-controls="fa-diag-panel">Offline diagnostics</button><section id="fa-diag-panel" class="fa-diag-panel" hidden><h3>Offline readiness diagnostics</h3><p class="fa-diag-help">Reads this device\'s current offline status and local cache. It does not synchronize, download, repair, clear, or edit anything. No match names, IDs, or secrets are included in the report.</p><div class="fa-diag-actions"><button type="button" id="fa-diag-recheck">Check again</button><button type="button" id="fa-diag-copy">Copy report</button></div><pre id="fa-diag-report" role="status" aria-live="polite">Open this panel to inspect offline readiness.</pre><small class="fa-diag-feedback" id="fa-diag-feedback"></small></section>';

  const banner=document.getElementById('fa-offline-status');
  if(banner&&banner.parentElement===main)banner.insertAdjacentElement('afterend',root);
  else main.insertBefore(root,main.firstChild);

  const panel=root.querySelector('#fa-diag-panel');
  const report=root.querySelector('#fa-diag-report');
  const feedback=root.querySelector('#fa-diag-feedback');
  const toggle=root.querySelector('#fa-diag-toggle');
  let latest='';

  const yn=value=>value?'YES':'NO';
  const explanation=value=>value?'PASS':'FAIL';

  async function draftCounts(){
    if(!('indexedDB' in window))
      return 'UNAVAILABLE (browser has no IndexedDB)';

    // Do not open a database until its existence has been established.
    if(typeof indexedDB.databases!=='function')
      return 'UNKNOWN (this browser cannot safely enumerate databases)';

    let known;
    try {
      known=await indexedDB.databases();
    }catch(e){
      return 'UNAVAILABLE ('+String(e.name||'enumeration blocked')+')';
    }

    if(!known.some(x=>x.name==='fa-match-pending-edits-v1'))
      return 'NOT PRESENT';

    return new Promise(resolve=>{
      let settled=false;
      const finish=text=>{
        if(settled)return;
        settled=true;
        resolve(text);
      };

      let req;
      try {
        req=indexedDB.open('fa-match-pending-edits-v1');
      }catch(e){
        finish('UNAVAILABLE ('+String(e.name||'error')+')');
        return;
      }

      req.onupgradeneeded=()=>{
        req.transaction.abort();
        finish('UNKNOWN (database changed during inspection)');
      };

      req.onerror=()=>finish('UNAVAILABLE (open failed)');
      req.onblocked=()=>finish('UNAVAILABLE (database locked)');

      req.onsuccess=()=>{
        const db=req.result;

        if(!db.objectStoreNames.contains('drafts')){
          db.close();
          finish('MISSING drafts store');
          return;
        }

        let tx,query;
        try {
          tx=db.transaction('drafts','readonly');
          query=tx.objectStore('drafts').getAll();
        }catch(_){
          db.close();
          finish('UNAVAILABLE (read failed)');
          return;
        }

        let rows=null;
        query.onsuccess=()=>{rows=query.result||[]};

        tx.oncomplete=()=>{
          db.close();
          if(!rows){
            finish('UNAVAILABLE (read failed)');
            return;
          }

          const conflicts=rows.filter(x=>x.state==='conflict').length;
          const rejected=rows.filter(x=>x.state==='rejected').length;

          finish(
            rows.length+' total; '+
            (rows.length-conflicts-rejected)+' pending; '+
            conflicts+' conflicts; '+
            rejected+' rejected'
          );
        };

        tx.onabort=()=>{
          db.close();
          finish('UNAVAILABLE (read aborted)');
        };
      };
    });
  }

  async function inspectCache(){
    if(!('caches' in window))
      return {
        result:'UNAVAILABLE (Cache Storage unsupported)',
        actual:false
      };

    const expected='fa-offline-data-20261112-offline-sync-diagnostics-v5';

    try {
      const names=await caches.keys();

      if(!names.includes(expected))
        return {
          result:'MISSING active data cache; other data caches: '+
            names.filter(x=>x.startsWith('fa-offline-data-')).length,
          actual:false
        };

      // Only open an existing cache. Never create one.
      const store=await caches.open(expected);

      const [m,h]=await Promise.all([
        store.match(location.origin+'/api/matches'),
        store.match(location.origin+'/api/health')
      ]);

      if(!m||!h)
        return {
          result:'INCOMPLETE (matches='+yn(!!m)+
            ', health='+yn(!!h)+')',
          actual:false
        };

      if(!m.ok||!h.ok)
        return {
          result:'INVALID (cached HTTP response not successful)',
          actual:false
        };

      const [matchesData,health]=await Promise.all([
        m.clone().json(),
        h.clone().json()
      ]);

      const validRecords=
        Array.isArray(matchesData)&&
        matchesData.every(x=>
          x&&typeof x==='object'&&x.id!=null
        );

      const validHealth=
        health&&health.ok===true&&
        health.appId==='football-analytics'&&
        Number.isFinite(Number(health.records));

      const count=Array.isArray(matchesData)
        ?matchesData.length:null;

      const equal=
        validHealth&&count===Number(health.records);

      return {
        result:
          (validRecords&&validHealth&&equal?'VERIFIED':'INVALID')+
          '; matches='+String(count===null?'invalid':count)+
          '; health records='+
          String(validHealth?Number(health.records):'invalid')+
          '; counts agree='+yn(equal),
        actual:!!(validRecords&&validHealth&&equal)
      };

    }catch(e){
      return {
        result:'UNAVAILABLE ('+String(e.name||'read error')+')',
        actual:false
      };
    }
  }

  async function inspect(){
    feedback.textContent='';
    report.textContent='Inspecting local data (no network or writes)...';

    const offline=window.FA_OFFLINE_READ_ONLY===true;
    const hasMatches=matches.length>0;
    const edits=!!window.FAOfflineEdits;
    const seenSnapshot=!!(
      window.FA_MATCHES_FROM_OFFLINE_SNAPSHOT||lastLoadedAt
    );

    let meta=null;
    try {
      meta=JSON.parse(
        localStorage.getItem('fa-offline-view-snapshot-v1')||'null'
      );
    }catch(_){}

    let sw='NOT CONTROLLING THIS PAGE';

    if('serviceWorker' in navigator){
      const controller=navigator.serviceWorker.controller;
      if(controller)
        sw='CONTROLLING ('+
          new URL(controller.scriptURL).pathname+')';
    }else{
      sw='UNSUPPORTED';
    }

    const [cached,drafts]=await Promise.all([
      inspectCache(),
      draftCounts()
    ]);

    const gates=[
      ['Offline mode active',offline],
      ['Matches loaded into this page',hasMatches],
      ['Offline draft module loaded',edits],
      ['Snapshot flag OR prior load time',seenSnapshot]
    ];

    const blocked=gates
      .filter(x=>!x[1])
      .map(x=>x[0]);

    const checks=gates
      .map(x=>explanation(x[1])+' - '+x[0])
      .join('\n');

    const ready=canDraftOffline();

    latest=[
      'FOOTBALL ANALYTICS - OFFLINE DIAGNOSTICS V1',
      'Captured: '+new Date().toISOString(),
      'App would allow local draft: '+yn(ready),
      'Blocking checks: '+
        (blocked.length?blocked.join(' | '):'NONE'),

      '',
      'OFFLINE CHECKS',
      checks,

      '',
      'CURRENT PAGE STATE',
      'Offline flag: '+String(window.FA_OFFLINE_READ_ONLY),
      'Live data marked fresh: '+yn(dataFresh),
      'Match records in memory: '+matches.length,
      'Offline snapshot response flag: '+
        yn(window.FA_MATCHES_FROM_OFFLINE_SNAPSHOT===true),
      'Last successful page load: '+
        (lastLoadedAt?lastLoadedAt.toISOString():'NONE'),

      '',
      'BROWSER SNAPSHOT',
      'Data cache: '+cached.result,
      'Previously saved metadata: '+
        (meta&&Number.isFinite(Number(meta.records))
          ?String(meta.records)+' records; saved at '+
            String(meta.savedAt||'unknown')
          :'NONE / UNREADABLE'),
      'Service worker: '+sw,
      'Secure context: '+yn(window.isSecureContext),
      'navigator.onLine (not proof of desktop connectivity): '+
        String(navigator.onLine),

      '',
      'LOCAL DRAFTS (read-only inspection)',
      drafts,

      '',
      'Note: A previous load timestamp does not prove a verified cache exists.',
      'No data was synchronized, changed, or cleared by this check.'
    ].join('\n');

    report.textContent=latest;

    feedback.textContent=
      ready&&!cached.actual
        ?'Warning: the app may allow drafts, but a verified cached snapshot was NOT confirmed.'
        :(!ready&&cached.actual
          ?'A verified cache exists; inspect the failed checks above.'
          :'Inspection complete.');
  }

  toggle.addEventListener('click',()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    if(!panel.hidden)void inspect();
  });

  root.querySelector('#fa-diag-recheck')
    .addEventListener('click',()=>{void inspect()});

  root.querySelector('#fa-diag-copy')
    .addEventListener('click',async()=>{
      if(!latest){
        feedback.textContent='Run the check first.';
        return;
      }

      try {
        await navigator.clipboard.writeText(latest);
        feedback.textContent=
          'Report copied. Paste it into ChatGPT for analysis.';
      }catch(_){
        feedback.textContent=
          'Copy unavailable: select the report text manually and copy it.';
      }
    });
}

function requireFresh(allowDraft=false){if(dataFresh && window.FA_OFFLINE_READ_ONLY!==true)return true;if(allowDraft&&canDraftOffline())return true;alert('No verified match snapshot is available for offline editing. Reconnect to the desktop, refresh the registry, and prepare an offline copy first. No change was saved.');return false}
async function apiWrite(url,method,payload,headers={}){
 // FA_MATCHES_AUTHORIZED_WRITES_V1
 const writeHeaders={'Content-Type':'application/json',...headers,'X-FA-Request':'1'};
 const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:writeHeaders,...(payload===undefined?{}:{body:JSON.stringify(payload)})});
 const result=await response.json();
 if(!response.ok&&!result.savedToDatabase){const error=new Error(result.error||'The request failed.');error.status=response.status;throw error}
 if('workbookSynced' in result){setWorkbookSyncState(!result.workbookSynced,String(result.error||'').slice(0,180))}
 return result;
}
// Poll only while pending and visible. Use the existing direct health probe
// so an offline service-worker snapshot cannot masquerade as live completion.
function scheduleSyncStatusCheck(){
 clearTimeout(syncStatusTimer);syncStatusTimer=null;
 if(syncPending&&!syncRetryBusy&&(window.FAVisible?.()??!document.hidden)){
  syncStatusTimer=setTimeout(()=>{syncStatusTimer=null;void refreshSyncStatus()},3000);
 }
}
function setWorkbookSyncState(pending,message=''){
 syncStatusRevision++;syncPending=pending;syncMessage=message;syncStatusUnavailable=false;
 updateRegistryStatus();scheduleSyncStatusCheck();
}
async function refreshSyncStatus(){return false;
 // One read at a time, with a new read after any intervening save result.
 if(syncStatusRequest){
  const request=syncStatusRequest;
  await request.promise;
  return request.revision===syncStatusRevision?request.fresh:refreshSyncStatus();
 }
 clearTimeout(syncStatusTimer);syncStatusTimer=null;
 const request={revision:syncStatusRevision,fresh:false,promise:null};
 syncStatusRequest=request;
 request.promise=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),6000);
  try{
   const response=await fetch('/api/health?fa_offline_probe=1',{cache:'no-store',credentials:'same-origin',signal:controller.signal});
   if(!response.ok)throw Error('Health unavailable');
   const health=await response.json(),state=health.workbookSync;
   if(health.ok!==true||health.appId!=='football-analytics'||typeof state?.pending!=='boolean')throw Error('Invalid sync status');
   if(request.revision===syncStatusRevision){
    syncPending=state.pending;syncMessage=String(state.error||'').slice(0,180);syncStatusUnavailable=false;request.fresh=true;
   }
  }catch(_){if(request.revision===syncStatusRevision)syncStatusUnavailable=true}
  finally{
   clearTimeout(timeout);if(syncStatusRequest===request)syncStatusRequest=null;
   updateRegistryStatus();scheduleSyncStatusCheck();
  }
 })();
 await request.promise;
 return request.revision===syncStatusRevision&&request.fresh;
}
async function retryWorkbookSync(){
 if(syncRetryBusy)return;
 const button=document.getElementById('retryWorkbookSync');syncRetryBusy=true;button.disabled=true;scheduleSyncStatusCheck();
 try{
  if(!await refreshSyncStatus())throw Error('Live synchronization status is unavailable. Reconnect and refresh.');
  if(!syncPending)return; // Already synchronized: never request another rebuild.
  const result=await apiWrite('/api/workbook-sync','POST',{});if(!result.workbookSynced)alert(result.error)
 }
 catch(error){alert('Workbook synchronization could not be retried. '+error.message)}
 finally{syncRetryBusy=false;button.disabled=false;await refreshSyncStatus()}
}
window.FARefreshRows=()=>loadMatches(true);
window.FARegistryArtwork=kinds=>{
 if(kinds.includes('team'))void refreshTeamLogos();
 if(kinds.includes('country'))void refreshCountryLogos();
};
window.FAUpdateClock=()=>{
 for(const row of document.querySelectorAll('#matchRows tr[data-match-id]')){
  const m=matches.find(m=>String(m.id)===row.dataset.matchId);
  if(m&&row.classList.contains('fa-mc-hide-upcoming-section')!==(faMobileVisualState(m).kind==='upcoming')){render();break;}
 }
};
window.addEventListener('fa-resume',()=>{
 window.FAUpdateClock();
 if(syncPending||syncStatusUnavailable)void refreshSyncStatus();
 void updatePendingDeletions();
});
async function refreshRegistry(){await Promise.all([loadMatches(true),refreshTeamLogos()])}
document.addEventListener('visibilitychange',()=>{if(document.hidden)scheduleSyncStatusCheck();else if(syncPending||syncStatusUnavailable)void refreshSyncStatus()});
window.addEventListener('online',()=>{if(syncPending||syncStatusUnavailable)void refreshSyncStatus()});
window.addEventListener('offline',scheduleSyncStatusCheck);
window.addEventListener('pagehide',()=>{clearTimeout(syncStatusTimer);syncStatusTimer=null});
window.addEventListener('pageshow',event=>{if(event.persisted&&(syncPending||syncStatusUnavailable))void refreshSyncStatus()});
function checkScoreConsistency(full,half){const f=FAMatchUtils.scorePair(full),h=FAMatchUtils.scorePair(half);if(full&&!f)throw Error('Enter two whole full-time scores between 0 and 30.');if(half&&!h)throw Error('Enter two whole half-time scores between 0 and 30.');if(f&&h&&h.some((n,i)=>n>f[i]))throw Error('Half-time scores cannot exceed full-time scores.')}
function pairedScore(homeId,awayId){const a=document.getElementById(homeId).value,b=document.getElementById(awayId).value;if((a==='')!==(b===''))throw Error('Enter both scores or leave both blank.');return a===''?'':`${a} - ${b}`}
function setAddBusy(busy){addSaveBusy=busy;document.querySelector('#matchForm button[type="submit"]').disabled=busy;document.querySelectorAll('#matchForm input,#matchForm select').forEach(el=>{if(el.id!=='newHomeLogoInput'&&el.id!=='newAwayLogoInput')el.disabled=busy});document.querySelector('#matchForm button[type="submit"]').textContent=busy?'Saving…':window.FA_OFFLINE_READ_ONLY===true?'▣ Save Local Draft':'▣ Save Match'}
function setEditBusy(busy){editSaveBusy=busy;document.getElementById('editSaveButton').disabled=busy;document.querySelectorAll('.edit-form-fields input,.edit-form-fields select,.edit-form-fields button').forEach(el=>el.disabled=busy);document.getElementById('editSaveButton').textContent=busy?'Saving…':window.FA_OFFLINE_READ_ONLY===true?'✓ Save Local Draft':'✓ Save changes'}
async function reportArtworkDraft(draft,label){
 const edits=window.FAOfflineEdits;
 if(window.FA_OFFLINE_READ_ONLY===false){
   try{
     await edits.syncNow();
     if((await edits.receipts()).some(r=>r.opId===draft.opId)){
       alert(label+' confirmed by the desktop.');return;
     }
   }catch(_){ /* The durable draft is still available. */ }
 }
 alert(label+' saved on this device. Open Pending Offline Drafts to see its status'+(draft.assetOps?.length?' and artwork':'')+'. Any unconfirmed changes will synchronize when the desktop is reachable.');
}
async function submitNewMatch(event){
 event.preventDefault();if(addSaveBusy||!requireFresh(true))return;
 if(logoReadPending('country-add','new-home','new-away')){alert('The selected logo is still processing. Please save again when the preview appears.');return;}
 try{
   const val=id=>document.getElementById(id).value.trim();
   const full=pairedScore('ftHome','ftAway'),half=pairedScore('htHome','htAway');checkScoreConsistency(full,half);
   const date=FAMatchUtils.dateParts(val('matchDate'));if(!date)throw Error('Enter a valid match date.');
   const home=val('homeTeam'),away=val('awayTeam');if(!home||!away||home.toLocaleLowerCase()===away.toLocaleLowerCase())throw Error('Enter two different teams.');
   const sheet=Number(val('matchLeague')),odds=[HOME_ODDS_BY_SHEET[sheet],Number(val('oddDraw')),Number(val('oddAway'))];
   if(odds.some(x=>!Number.isFinite(x)||x<=1||x>1000))throw Error('Odds must be greater than 1 and no more than 1000.');
   if(document.getElementById('dupCheck').checked&&matches.some(m=>dateInputValue(m.rawDate)===date.iso&&teamKey(m.home)===teamKey(home)&&teamKey(m.away)===teamKey(away)))throw Error('A possible duplicate match was found.');
   const country=countryForForm('add'),league=val('matchCompetition'),prefix=leagueParts(league).country;
   if(prefix&&countryKey(prefix)!==countryKey(country))throw Error('Country must match the country prefix in League.');
   if(pendingCountryLogos.add&&countryLogos[countryKey(country)]&&!confirm('Replace the shared country logo for '+country+'?'))return;
   const record={id:val('newMatchId')||generateMatchId(),sheet,date:date.iso,home,away,homeOdds:odds[0],drawOdds:odds[1],awayOdds:odds[2],score:full,halfTimeScore:half,league,country,kickoffTime:val('matchKickoffTime')};
   const operations=[];if(pendingNewLogos.home)operations.push({kind:'team',side:'home',name:home,data:pendingNewLogos.home});if(pendingNewLogos.away)operations.push({kind:'team',side:'away',name:away,data:pendingNewLogos.away});if(pendingCountryLogos.add)operations.push({kind:'country',name:country,data:pendingCountryLogos.add.data});
   setAddBusy(true);
   if(await window.FAOfflineEdits?.getByMatchId(record.id))throw Error('This Match ID already has a local pending draft. Review or discard the draft first.');
   if(window.FA_OFFLINE_READ_ONLY===true||operations.length){
     const assetOps=operations.map(op=>op.kind==='team'?op:{...op,expectedLogo:countryLogos[countryKey(op.name)]||null});
     setAddBusy(true);
     const draft=await window.FAOfflineEdits.queueAdd(record,assetOps);
     pendingCountryLogos.add=null;pendingNewLogos={home:null,away:null};
     document.getElementById('addForm').classList.add('hidden');
     await reportArtworkDraft(draft,'Match');
     return;
   }
   setAddBusy(true);const result=await apiWrite('/api/matches','POST',[record]);
   pendingCountryLogos.add=null;pendingNewLogos={home:null,away:null};
  document.getElementById('addForm').classList.add('hidden');window.FADirty=false;await loadMatches(true);await refreshCountryLogos();
  alert(result.autoSaved?'Match changes saved in this browser.':'Automatic saving is unavailable. Use Save copy to keep your changes.');
 }catch(error){
  alert(error.message);
 }finally{setAddBusy(false)}
}
function showEditNotice(message,conflict=false){const el=document.getElementById('editSaveNotice');el.textContent=message;el.hidden=!message;document.getElementById('editReloadButton').hidden=!conflict}
async function submitEditedMatch(event){
 event.preventDefault();if(editSaveBusy||!editingMatchId||!requireFresh(true))return;
 if(logoReadPending('country-edit')){alert('The selected logo is still processing. Please save again when the preview appears.');return;}
 try{
   const val=id=>document.getElementById(id).value.trim();
   const mode=val('editScoreStatus'),full=pairedScore('editScoreHome','editScoreAway'),half=val('editHalfTimeScore');
   if((mode==='none'&&full)||(mode==='score'&&!full))throw Error('Choose the score status that matches the entered scores.');checkScoreConsistency(full,half);
   const date=FAMatchUtils.dateParts(val('editDate'));if(!date)throw Error('Enter a valid match date.');
   const home=val('editHome'),away=val('editAway');if(!home||!away||teamKey(home)===teamKey(away))throw Error('Enter two different teams.');
   const sheet=Number(val('editSheet')),odds=[HOME_ODDS_BY_SHEET[sheet],Number(val('editOddDraw')),Number(val('editOddAway'))];
   if(odds.some(x=>!Number.isFinite(x)||x<=1||x>1000))throw Error('Odds must be greater than 1 and no more than 1000.');
   const country=countryForForm('edit'),league=val('editLeague'),prefix=leagueParts(league).country;
   if(prefix&&countryKey(prefix)!==countryKey(country))throw Error('Country must match the country prefix in League.');
   if(pendingCountryLogos.edit&&countryLogos[countryKey(country)]&&!confirm('Replace the shared country logo for '+country+'?'))return;
   const record={id:editingMatchId,revision:editingRevision,sheet,date:date.iso,home,away,homeOdds:odds[0],drawOdds:odds[1],awayOdds:odds[2],score:full,halfTimeScore:half,league,country,kickoffTime:val('editTime')};
   const operations=[];if(pendingCountryLogos.edit)operations.push({kind:'country',name:country,data:pendingCountryLogos.edit.data});else if(editCountryLogoRemoval)operations.push({kind:'removeCountry',name:country});
   setEditBusy(true);
   if(await window.FAOfflineEdits?.getByMatchId(record.id))throw Error('This match already has a local pending draft. Review or discard that draft before editing the match again.');
   if(window.FA_OFFLINE_READ_ONLY===true||operations.length){
     const assetOps=operations.map(op=>({...op,expectedLogo:countryLogos[countryKey(op.name)]||null}));
     if(assetOps.some(op=>op.kind==='removeCountry'&&!op.expectedLogo))throw Error('Cannot remove a country logo offline without its original saved version. Reconnect to the desktop and try again.');
     setEditBusy(true);showEditNotice('');
     const draft=await window.FAOfflineEdits.queueEdit(record,assetOps);
     setEditBusy(false);closeEditModal();
     await reportArtworkDraft(draft,'Match edit');
     return;
   }
   setEditBusy(true);showEditNotice('');const result=await apiWrite('/api/matches/'+encodeURIComponent(editingMatchId),'PUT',record);
   editingRevision=result.revisions[editingMatchId];pendingCountryLogos.edit=null;editCountryLogoRemoval=false;
  setEditBusy(false);closeEditModal();window.FADirty=false;await loadMatches(true);await refreshCountryLogos();
  alert(result.autoSaved?'Match changes saved in this browser.':'Automatic saving is unavailable. Use Save copy to keep your changes.');
 }catch(error){
  showEditNotice(error.message,error.status===409||error.status===428);alert(error.message);
 }finally{setEditBusy(false)}
}
async function reloadEditorRecord(){const id=editingMatchId;if(editSaveBusy)return;await loadMatches(true);if(!dataFresh)return;closeEditModal();if(matches.some(m=>m.id===id))openEditModal(id);else alert('That match has been deleted. The registry is up to date.')}
async function deleteMatch(m){
 if(!requireFresh(true))return;
 if(window.FAOfflineEdits&&await window.FAOfflineEdits.getByMatchId(m.id)){
   alert('This Match ID already has an offline pending or conflicted draft. Review it in Pending Offline Match Drafts before deleting.');return;
 }
 if(window.FA_OFFLINE_READ_ONLY===true){
   if(!Number.isSafeInteger(Number(m.revision))||Number(m.revision)<1){alert('Cannot safely delete: the saved snapshot does not contain a verified match revision. Reconnect and refresh first.');return;}
   if(!confirm(`Queue OFFLINE DELETION?\n\n${m.home} vs ${m.away}\nMatch ID: ${m.id}\n\nThe desktop match will NOT be deleted until synchronization succeeds. The match continues to count in analyses until then.`))return;
   try {
     await window.FAOfflineEdits.queueDelete({id:String(m.id),revision:Number(m.revision),home:String(m.home||''),away:String(m.away||''),date:String(m.rawDate||''),sheet:Number(m.sourceSheet)});
     await updatePendingDeletions();
     alert('Deletion saved as a LOCAL PENDING DRAFT. The desktop and all strategy results remain unchanged until synchronization confirms it.');
   }catch(error){alert('Could not queue offline deletion: '+error.message);}
   return;
 }
 if(!confirm(`Delete this match from the local copy?\n\n${m.home} vs ${m.away}\nMatch ID: ${m.id}`))return;
 try{const result=await apiWrite('/api/matches/'+encodeURIComponent(m.id),'DELETE',undefined,{'If-Match':String(m.revision)});await loadMatches(true);alert(result.autoSaved?'Match changes saved in this browser.':'Automatic saving is unavailable. Use Save copy to keep your changes.')}
 catch(error){alert(error.message);if(error.status===409||error.status===404)await loadMatches(true)}
}
async function updatePendingDeletions(){
 try {const drafts=await (window.FAOfflineEdits?.list?.()||Promise.resolve([]));const next=new Set(drafts.filter(d=>d.type==='delete').map(d=>String(d.matchId)));
 if(pendingDeletionIds.size===next.size&&[...next].every(id=>pendingDeletionIds.has(id)))return;
 pendingDeletionIds=next;}
 catch(error){console.warn('Could not update pending deletion markers:',error);return;}
 render();
}
window.addEventListener('fa-pending-changed',updatePendingDeletions);
window.addEventListener('fa-live-data-refresh',async()=>{
 // In-place refresh preserves filters and any open form; only the verified server data changes.
 await Promise.all([loadMatches(true),refreshTeamLogos(),refreshCountryLogos()]);await updatePendingDeletions();
});
function editorKeydown(event){
 if(event.key!=='Tab')return;
 const controls=[...document.getElementById('editModal').querySelectorAll('button,input,select,a[href],[tabindex]')].filter(el=>!el.matches(':disabled')&&el.tabIndex>=0&&el.getClientRects().length);
 const first=controls[0],last=controls[controls.length-1];if(!first)return;
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
}

document.getElementById('retryWorkbookSync').addEventListener('click',retryWorkbookSync);
document.getElementById('editReloadButton').addEventListener('click',reloadEditorRecord);

/* FIX18: verified, read-only Plan 2 match detail projection. */

function fa18UpdatePrediction(m){
 const panel=document.getElementById('fa18PredictionPanel');
 const value=document.getElementById('fa18PredictionValue');
 const note=document.getElementById('fa18PredictionNote');
 if(!panel||!value||!note)return;
 const title=document.getElementById('fa18PredictionTitle');
 const fired=Array.isArray(m?.firedStrategies)?m.firedStrategies:[];
 const count=fired.length;
 panel.hidden=count===0;
 if(!count)return;
 if(title)title.textContent='Plan '+m.sim.plan+' simulated pick';
 value.textContent=m.sim.prediction;
 note.textContent=m.sim.plan===2?'20/10 Guard · Simulation':m.sim.reason+' · Chronological simulation';
}






































wireActions();updatePreSaveReview();loadMatches();updatePendingDeletions();refreshTeamLogos();refreshCountryLogos();

syncHomeOddsFromSheet();
faInstallOfflineDiagnostics();
