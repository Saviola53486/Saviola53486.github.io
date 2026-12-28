(function(root){'use strict';
 function dateParts(raw){
  const value=String(raw??'').trim();let y,m,d,a=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(a){[,y,m,d]=a.map(Number)}else{a=value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);if(!a)return null;d=+a[1];m=+a[2];y=+a[3]+(a[3].length===2?2000:0)}
  if(y<1000)return null;const time=Date.UTC(y,m-1,d),dt=new Date(time);
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
  return {iso:`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`,time};
 }
 function scorePair(raw){const m=String(raw??'').trim().match(/^(\d{1,2})\s*[-:–]\s*(\d{1,2})$/);return m&&+m[1]<=30&&+m[2]<=30?[+m[1],+m[2]]:null}
 function csvCell(value){let s=String(value??'');if(/^\s*[=+\-@＝＋－＠]/u.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
 const countryAliases=Object.freeze({"czech republic":"czechia","usa":"united states","united states of america":"united states","england uk":"england","osterreich austria":"austria","austria osterreich":"austria","germany deutschland":"germany","deutschland germany":"germany","spain espana":"spain","espana spain":"spain","turkiye":"turkey","republic of turkiye":"turkey","republic of ireland":"ireland","macedonia":"north macedonia","hongkong":"hong kong","hong kong china":"hong kong","korea republic":"south korea","republic of korea":"south korea","dr congo":"congo dr","democratic republic of the congo":"congo dr","uae":"united arab emirates","ireland republic":"ireland","bosnia n herzegovina":"bosnia and herzegovina","bosnia herzegovina":"bosnia and herzegovina","bosnia":"bosnia and herzegovina"});
 const countryTranslit=Object.freeze({"\u00f8":"o","\u0142":"l","\u0111":"d","\u00f0":"d","\u00fe":"th","\u00e6":"ae","\u0153":"oe","\u00df":"ss","\u0131":"i"});
 function countryKey(value){
  const raw=String(value??'').toLowerCase().replace(/[øłđðþæœßı]/gu,c=>countryTranslit[c]).normalize('NFKD').toLowerCase();
  const out=[];let latin=false;
  for(const ch of raw){
   if(/\p{M}/u.test(ch)){if(out.length&&out[out.length-1]!==' '&&!latin)out.push(ch);}
   else if(/[\p{L}\p{N}]/u.test(ch)){out.push(ch);latin=/\p{Script=Latin}/u.test(ch);}
   else{out.push(' ');latin=false;}
  }
  const key=out.join('').normalize('NFC').trim().replace(/\s+/g,' ');
  return Object.prototype.hasOwnProperty.call(countryAliases,key)?countryAliases[key]:key;
 }
 root.FAMatchUtils=Object.freeze({dateParts,scorePair,csvCell,countryKey});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.FAMatchUtils;
})(globalThis);

/* Shared Match Registry date and fixture cells. */
(function(root){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const key=v=>String(v||'').trim().toLocaleLowerCase().replace(/\s+/g,' ');
  const logoKey=(kind,v)=>kind==='country'?root.FAMatchUtils.countryKey(v):key(v);
 const paths={calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>',shield:'<path d="M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6z"/>',tag:'<path d="M12 3H3v9l9 9 9-9z"/><circle cx="7.5" cy="7.5" r="1"/>'};
 const icon=k=>'<svg class="fa-rc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[k]+'</svg>';
 const identityKey=(id,side,name)=>JSON.stringify([String(id??''),side,key(name)]);
 const validTeamURL=url=>parent.workspace?.isLogoURL?.(url)||typeof url==='string'&&/^\/team-logos\/[a-f0-9]{16}\.(?:png|jpg|webp|gif|svg)\?v=9[0-9]{78}$/i.test(url);
 function addFixtureCrests(map,data){
  const index=data?.__fa_fixture_crests;
  if(!index||typeof index!=='object'||Array.isArray(index))return;
  for(const [id,sides] of Object.entries(index)){
   for(const side of ['home','away']){
    const pair=sides?.[side];
    if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string')continue;
    if(pair[1]===null){map.set(identityKey(id,side,pair[0]),'');continue;}
    if(typeof pair[1]!=='string')continue;
    const entry=Object.prototype.hasOwnProperty.call(data,pair[1])?data[pair[1]]:null;
    if(validTeamURL(entry?.url))map.set(identityKey(id,side,pair[0]),entry.url);
   }
  }
 }
 const verifiedFixtureCrest=(map,id,side,name)=>id!=null&&['home','away'].includes(side)?map.get(identityKey(id,side,name)):undefined;
 const teamCrestURL=(map,id,side,name)=>verifiedFixtureCrest(map,id,side,name)??map.get(key(name));
 const requests=new Map();
 function loadLogoMap(kind){
  if(!requests.has(kind)){
   const folder=kind+'-logos';
   const pending=fetch('/api/'+folder,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Logo index unavailable');return r.json();}).then(data=>{
    const result=new Map(),valid=new RegExp('^/'+folder+'/[a-z0-9._-]+(?:\\?v=[0-9]+)?$','i');
    for(const [k,v] of Object.entries(data||{}))if(v&&(parent.workspace?.isLogoURL?.(v.url)||valid.test(v.url||''))){
     const name=kind==='competition'?k:logoKey(kind,v.name||k);
     if(!result.has(name))result.set(name,v.url);
     else if(result.get(name)!==v.url)result.set(name,'');
    }
    if(kind==='team')addFixtureCrests(result,data);
    return result;
   }).catch(err=>{requests.delete(kind);throw err;});
   requests.set(kind,pending);
  }
  return requests.get(kind);
 }
 function logo(kind,name,id,side){return '<span class="fa-rc-logo fa-rc-'+kind+'" data-fa-rc-logo="'+kind+'" data-fa-rc-name="'+esc(name)+'"'+(kind==='team'?' data-fa-rc-match="'+esc(id??'')+'" data-fa-rc-side="'+esc(side??'')+'"':'')+'>'+icon(kind==='team'?'shield':'globe')+'</span>';}
 function competitionIdentity(m){
  let name=String(m.league||m.competition||'').trim(),scope=String(m.country||m.region||'').trim();
  const comma=name.indexOf(',');
  if(comma>0){const prefix=name.slice(0,comma).trim();if(!scope)scope=prefix;if(key(prefix)===key(scope))name=name.slice(comma+1).trim();}
  if(!scope||!name)return '';
  // Never apply an unqualified assignment to separately qualified fixture metadata.
  for(const field of ['gender','ageGroup','age_group','category','season'])if(m[field]&&!key(name).includes(key(m[field])))return '';
  return JSON.stringify([key(scope),key(name)]);
 }
 function competitionLogo(m){return logo('country',m.country||m.region||'').replace('data-fa-rc-name=', 'data-fa-competition="'+esc(competitionIdentity(m))+'" data-fa-rc-name=');}
 function date(m,displayDate,sheets,flagOnly=false){
  const league=String(m.league||m.competition||'').trim(),at=league.indexOf(',');
  const country=String(m.country||(at>0?league.slice(0,at):'')).trim();
  const ck=root.FAMatchUtils.countryKey,knownPrefix=at>0&&country&&ck(league.slice(0,at))===ck(country);
  const label=league&&country&&!knownPrefix&&ck(league)!==ck(country)?country+', '+league:league||country||'\u2014';
  const comma=label.indexOf(','),prefix=country&&ck(label)===ck(country)?label:country&&comma>0&&ck(label.slice(0,comma))===ck(country)?label.slice(0,comma):'';
  const leagueMarkup=flagOnly&&prefix?'<span class="fa-rc-country-name">'+esc(prefix+(label.length>prefix.length?', ':''))+'</span>'+esc(label.slice(prefix.length).replace(/^,\s*/,'')):esc(label);
  return '<div class="fa-rc-date"><div class="fa-rc-line">'+icon('calendar')+'<strong class="fa-rc-date-text">'+esc(displayDate||'\u2014')+'</strong></div><div class="fa-rc-line fa-rc-league">'+competitionLogo({...m,country})+'<span>' +leagueMarkup+'</span></div>'+(sheets?'<span class="fa-rc-sheet">'+esc(sheets)+'</span>':'')+'</div>';
 }
 function team(name,fallback,id,side){return '<span class="fa-rc-team-name">'+logo('team',name,id,side)+'<b>'+esc(name||fallback)+'</b></span>';}
 function fixture(m,kickoff=''){
  const score=String(m.score??'').trim(),hasScore=/\d+\s*[-:\u2013\u2014]\s*\d+/.test(score);
  return '<div class="fa-rc-fixture"><div class="fa-rc-teams">'+team(m.home,'Home',m.id,'home')+'<span class="fa-rc-vs">vs</span>'+team(m.away,'Away',m.id,'away')+'</div>'+(hasScore||kickoff?'<div class="fa-rc-match-meta">'+(hasScore?'<span class="fa-rc-score">'+esc(score)+'</span>':'')+(kickoff?'<span class="fa-rc-kickoff">'+esc(kickoff)+'</span>':'')+'</div>':'')+'<div class="fa-rc-id">'+icon('tag')+'<span>'+esc(m.id??'Not assigned')+'</span></div></div>';
 }
 function pair(m,displayDate,sheets,kickoff='',flagOnly=false){return '<div class="fa-rc-card-pair"><div class="fa-rc-card-date"><div class="fa-rc-label">Date / league</div>'+date(m,displayDate,sheets,flagOnly)+'</div><div class="fa-rc-card-fixture"><div class="fa-rc-label">Fixture / score</div>'+fixture(m,kickoff)+'</div></div>';}
 function hydrate(scope){
  if(!scope)return;
  const pending=[];
  for(const kind of ['team','country']){
   const selector='[data-fa-rc-logo="'+kind+'"]';
   if(!scope.querySelector(selector))continue;
   pending.push(Promise.all([loadLogoMap(kind),kind==='country'?loadLogoMap('competition').catch(()=>new Map()):Promise.resolve(new Map())]).then(([map,competitions])=>{
    for(const node of scope.querySelectorAll(selector)){
     if(node.querySelector('img'))continue;
     const fallback=map.get(logoKey(kind,node.dataset.faRcName));
     const url=competitions.get(node.dataset.faCompetition)||(kind==='team'?teamCrestURL(map,node.dataset.faRcMatch,node.dataset.faRcSide,node.dataset.faRcName):fallback);if(!url)continue;
     const img=document.createElement('img');img.alt='';img.title=node.dataset.faRcName;img.decoding='async';img.loading='lazy';img.className='fa-rc-pending';
     img.addEventListener('load',()=>{img.classList.remove('fa-rc-pending');node.classList.add('fa-rc-loaded');},{once:true});
     img.addEventListener('error',()=>{node.classList.remove('fa-rc-loaded');if(fallback&&img.getAttribute('src')!==fallback){img.onerror=()=>{node.classList.remove('fa-rc-loaded');img.remove();};img.src=fallback;}else img.remove();},{once:true});img.src=url;node.append(img);
    }
   }).catch(()=>{}));
  }
  return Promise.all(pending);
 }
 root.FARefreshArtwork=async kinds=>{
  const types=new Set(kinds.map(k=>k==='competition'?'country':k));
  for(const k of kinds)requests.delete(k);
  const present=k=>document.querySelector('[data-fa-rc-logo="'+(k==='competition'?'country':k)+'"]');
  await Promise.all(kinds.filter(present).map(loadLogoMap));
  for(const kind of types)for(const node of document.querySelectorAll('[data-fa-rc-logo="'+kind+'"]')){
   const map=await loadLogoMap(kind);
   const url=kind==='team'?teamCrestURL(map,node.dataset.faRcMatch,node.dataset.faRcSide,node.dataset.faRcName):
    ((await loadLogoMap('competition')).get(node.dataset.faCompetition)||map.get(logoKey(kind,node.dataset.faRcName)));
   const img=node.querySelector('img');
   if(img&&img.getAttribute('src')!==url){img.remove();node.classList.remove('fa-rc-loaded');}
  }
  await hydrate(document);
 };
 async function refreshCompetitionArtwork(scope,identity){
  requests.delete('competition');
  await loadLogoMap('competition'); // Retain displayed artwork if the reload fails.
  for(const node of scope.querySelectorAll('[data-fa-competition]')){
   if(node.dataset.faCompetition!==identity)continue;
   node.querySelector('img')?.remove();node.classList.remove('fa-rc-loaded');
  }
  await hydrate(scope);
 }

 function kickoff(v){const raw=String(v||'').trim(),t=raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);return t&&+t[1]<24&&+t[2]<60?(+t[1]%12||12)+':'+t[2]+' '+(+t[1]>=12?'PM':'AM'):/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(raw)?raw.toUpperCase():'';}
 function balanceClass(v){return v!=null&&Number.isFinite(Number(v))?(Number(v)>0?'positive':Number(v)<0?'negative':'neutral'):'neutral';}
 const cardPaths={clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',chart:'<path d="M4 19V13M10 19V8M16 19V4"/>',coins:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v5c0 4 16 4 16 0V6M4 11v5c0 4 16 4 16 0V11"/>',wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M17 11h4M17 15h4"/>',external:'<path d="M15 3h6v6M10 14 21 3M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6"/>',chevron:'<path d="m9 18 6-6-6-6"/>',layers:'<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',dice:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 7h.1M17 7h.1M12 12h.1M7 17h.1M17 17h.1" stroke-width="3"/>'};
 const cardIcon=k=>'<svg class="p2mc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+cardPaths[k]+'</svg>';
 const action=()=>'<button class="p2mc-action" type="button" title="Inspect match details" aria-label="Inspect match details">'+cardIcon('external')+'</button>';
 function ruleHref(r,label){return '/strategy-match-details.html?'+new URLSearchParams({id:String(r.id??''),name:String(r.id||label),sheet:String(r.sheet??''),market:String(r.market??''),odds:String(r.odds??''),selection:String(r.selection??'')}).toString();}
 function planCard({match,date:displayDate,sheets,rules,prediction,odds,state,balance,balanceValue}){
  const status=String(state||'').toLowerCase(),cls=status==='win'?'positive':status==='loss'?'negative':'';
  return '<article class="p2mc fa-plan-card" aria-label="Match summary"><div class="p2mc-top fa-rc-status-only"><span class="p2mc-status '+cls+'">'+(status==='upcoming'?cardIcon('clock'):'')+esc(state)+'</span></div>'+
   pair(match,displayDate,sheets,kickoff(match.kickoffTime||match.time||match.kickoff_time),true)+
   '<div class="p2mc-strategies"><div class="p2mc-heading">'+cardIcon('target')+'Triggered Strategies</div>'+
   rules.map(({rule,label})=>'<a class="p2mc-link" href="'+esc(ruleHref(rule,label))+'">'+cardIcon('chart')+'<span>'+esc(label)+'</span>'+cardIcon('chevron')+'</a>').join('')+'</div>'+
   '<div class="p2mc-picks"><div><span>'+cardIcon('chart')+'Prediction</span><strong>'+esc(prediction)+'</strong></div><div><span>'+cardIcon('coins')+'Prediction Odds</span><strong>'+esc(odds)+'</strong></div></div>'+
   '<div class="p2mc-footer">'+cardIcon('wallet')+'<div><span>Running Balance</span><strong class="'+balanceClass(balanceValue)+'">'+esc(balance)+'</strong></div>'+action()+'</div></article>';
 }
 function strategyCard({match,date:displayDate,sheets,predictionHtml,resultHtml,triggerOdds,predictionOdds,balance,balanceValue}){
  const row=(i,label,value)=>'<div class="fa-smd-line"><div class="fa-smd-label">'+cardIcon(i)+'<span>'+label+'</span></div><div class="fa-smd-value">'+value+'</div></div>';
  return '<article class="fa-smd-card" aria-label="Strategy match summary"><div class="fa-rc-card-head">'+pair(match,displayDate,sheets,kickoff(match.kickoffTime||match.time||match.kickoff_time),true)+action()+'</div>'+
   row('target','Prediction / Result',predictionHtml+resultHtml)+
   row('dice','Trigger Odds','<span class="fa-smd-odds">'+esc(triggerOdds)+'</span>')+
   row('dice','Prediction Odds','<span class="fa-smd-odds fa-smd-prediction-odds">'+esc(predictionOdds)+'</span>')+
   row('coins','Running Balance','<strong class="fa-smd-balance '+balanceClass(balanceValue)+'">'+esc(balance)+'</strong>')+'</article>';
 }

 root.FARegistryCells=Object.freeze({competitionIdentity,competitionLogo,date,fixture,pair,hydrate,refreshCompetitionArtwork,loadLogoMap,addFixtureCrests,verifiedFixtureCrest,teamCrestURL,kickoff,balanceClass,planCard,strategyCard,cardIcon});
})(globalThis);

/* Performance & Reliability: descriptive, read-only research. No selection/gating. */
(function(root){
 'use strict';
 const round=n=>Math.round((n+Number.EPSILON)*100)/100;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=n=>n==null?'Unavailable':n.toLocaleString('en-GB',{maximumFractionDigits:2});
 const cash=n=>n==null?'Unavailable':(n<0?'−':'')+'GH₵'+number(Math.abs(n));
 const ratio=n=>n==null?'Undefined':number(n)+'×';
 // Input is the existing adapter's settled ledger, in its chronological order.
 // Same-date ties retain that order; no claim about unrecorded intraday sequencing.
 function calculate(rows,{valid=true,confidenceAllowed=true,settledCount=rows.length}={}){
  const result={available:false,count:settledCount,net:null,maxDrawdown:null,recovery:null,profitFactor:null,blocks:[],remainder:settledCount%20,profitable:0,streak:null,netExTop3:null,removed:0,uniqueFixtures:null,interval:null,confidenceReason:'No settled matches'};
  if(!valid||rows.some(r=>!Number.isFinite(r.pnl))){result.confidenceReason='Incomplete settlement or chronology';return result;}
  if(!rows.length)return result;
  let net=0,peak=0,dd=0,gains=0,losses=0,streak=0,longest=0,block=0;
  const top=[],dates=new Map(),ids=new Set();let knownIds=true,knownDates=true;
  rows.forEach((r,i)=>{
   net=round(net+r.pnl);peak=Math.max(peak,net);dd=Math.max(dd,round(peak-net));
   if(r.pnl>0){gains+=r.pnl;top.push(r.pnl);top.sort((a,b)=>b-a);if(top.length>3)top.pop();}
   if(r.pnl<0){losses-=r.pnl;streak++;longest=Math.max(longest,streak);}else streak=0;
   block=round(block+r.pnl);if((i+1)%20===0){result.blocks.push(block);block=0;}
   if(r.id==null||String(r.id)==='')knownIds=false;else ids.add(String(r.id));
   const day=root.FAMatchUtils.dateParts(r.date);
   if(!day)knownDates=false;else{const c=dates.get(day.iso)||{net:0,n:0};c.net+=r.pnl;c.n++;dates.set(day.iso,c);}
  });
  Object.assign(result,{available:true,net,maxDrawdown:dd,recovery:dd?net/dd:null,profitFactor:losses?gains/losses:null,profitable:result.blocks.filter(n=>n>0).length,streak:longest,netExTop3:round(net-top.reduce((a,b)=>a+b,0)),removed:top.length,uniqueFixtures:knownIds?ids.size:null});
  // Ratio-of-totals, date-cluster sandwich SE at fixed GH₵100 stake.
  // >=30 dates and >=60 matches is an approximation safeguard, not a quality gate.
  const g=dates.size,n=rows.length,mean=net/n;
  result.clusters=g;
  if(!confidenceAllowed)result.confidenceReason='Unavailable for outcome-selected populations';
  else if(!knownDates)result.confidenceReason='Unknown match dates';
  else if(!knownIds||ids.size!==n)result.confidenceReason='Missing or duplicate fixture IDs';
  else if(n<60||g<30)result.confidenceReason='Requires ≥60 settled matches across ≥30 dates';
  else{
   const variance=g/(g-1)*[...dates.values()].reduce((s,c)=>s+(c.net-mean*c.n)**2,0)/(n*n);
   // Cornish-Fisher approximation to t(.975, g-1), adequate here for df>=29.
   const z=1.95996398454,df=g-1,t=z+(z**3+z)/(4*df)+(5*z**5+16*z**3+3*z)/(96*df*df);
   const margin=t*Math.sqrt(variance);result.interval=[mean-margin,mean+margin];result.confidenceReason='';
  }
  return result;
 }
 function compact(m,{omitRecovery=false}={}){return '<div class="fa-pr-compact">'+[
  ['Max drawdown',cash(m.maxDrawdown)],['Recovery',m.available?ratio(m.recovery):'Unavailable'],
  ['Profitable periods',m.available&&m.blocks.length?m.profitable+'/'+m.blocks.length:'Unavailable']
 ].filter(([label])=>!omitRecovery||label!=='Recovery').map(([label,value])=>'<span>'+label+' <b>'+esc(value)+'</b></span>').join('')+'<small>Complete 20-match blocks · '+m.remainder+' remainder excluded</small></div>';}
 function cards(m){
  const entries=[
   ['Recovery Factor',m.available?ratio(m.recovery):'Unavailable','Net / maximum drawdown; undefined when drawdown is zero.','chart','teal'],
   ['Profit Factor',m.available?ratio(m.profitFactor):'Unavailable','Gross profit / absolute gross loss; undefined when there are no losses.','coins','green'],
   ['Profit Consistency',m.available&&m.blocks.length?m.profitable+' / '+m.blocks.length:'Unavailable','Profitable complete 20-match blocks, oldest first; '+m.remainder+' remainder excluded.','layers','violet'],
   ['Max Losing Streak',number(m.streak),'Consecutive negative settled returns. Date ties follow the existing ledger; exact intraday order may be unknown.','chart','rose'],
   ['Net Excl Top 3 Wins',cash(m.netExTop3),'Removed '+m.removed+' largest positive return'+(m.removed===1?'':'s')+' (up to 3).','wallet','amber'],
   ['ROI Confidence',m.interval?number(m.interval[0])+'% to '+number(m.interval[1])+'%':'Unavailable',m.interval?'Approximate 95% date-cluster interval · '+m.clusters+' dates.':m.confidenceReason,'target','blue']
  ];
  return '<div class="fa-pr-grid">'+entries.map(([label,value,note,icon,tone])=>'<article class="smd-kpi2 fa-pr-card" data-kpi2-tone="'+tone+'"><div class="smd-kpi2-heading"><span class="smd-kpi2-icon">'+root.FARegistryCells.cardIcon(icon)+'</span><span class="smd-kpi2-label">'+label+'</span></div><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>').join('')+'</div>';
 }
 const caveat='Descriptive historical uncertainty only: approximate date-cluster standard error assumes independent dates and allows dependence within each date. Cross-date dependence, strategy selection, changing conditions and retrospective picks are not corrected. This is not proof of an edge, verified out-of-sample performance, a qualification gate or a real pre-match ledger.';
 function render(host,m,{scope='',bars=false,extra=''}={}){
  if(!host)return;
  host.classList.add('fa-pr');host.setAttribute('aria-label','Performance & Reliability');
  const max=Math.max(1,...m.blocks.map(Math.abs));
  host.innerHTML='<h2>Performance &amp; Reliability</h2><p>'+esc(scope)+' · '+m.count+' settled matches · '+(m.uniqueFixtures==null?'unique fixture count unavailable':m.uniqueFixtures+' unique fixtures')+' · GH₵100 fixed stake.</p>'+cards(m)+
   (bars&&m.blocks.length?'<details class="fa-pr-blocks" open><summary>Complete 20-match blocks · oldest first</summary>'+m.blocks.map((v,i)=>'<div><span>Block '+(i+1)+'</span><span class="fa-pr-track"><i style="width:'+Math.abs(v)/max*50+'%;'+(v<0?'right:50%;background:var(--fa-loss,#b12847)':'left:50%')+'"></i></span><b>'+esc(cash(v))+'</b></div>').join('')+'</details>':'')+
   '<p class="fa-pr-method">'+caveat+'</p>'+extra;
 }
 function overlap(rows){
  const sets=new Map();let missing=0;
  for(const r of rows){if(r.id==null||String(r.id)===''){missing++;continue;}for(const id of new Set(r.strategies.map(String))){if(!sets.has(id))sets.set(id,new Set());sets.get(id).add(String(r.id));}}
  const names=[...sets.keys()].sort(),pairs=[];
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
   const a=sets.get(names[i]),b=sets.get(names[j]);let shared=0;for(const id of a)if(b.has(id))shared++;
   const union=a.size+b.size-shared;pairs.push({a:names[i],b:names[j],shared,union,ratio:union?shared/union:null});
  }
  return {pairs,missing};
 }
 function overlapHTML(data){return '<details><summary>Pairwise strategy overlap</summary><p>Full Plan 2 historical qualifying population, including upcoming fixtures. Shared unique fixture IDs / union within this population; not independent confirmation or all-market overlap. '+data.missing+' records without IDs excluded.</p>'+table(['Strategy pair','Shared / union','Overlap'],data.pairs.map(p=>[p.a+' / '+p.b,p.shared+' / '+p.union,number(p.ratio*100)+'%']))+'</details>';}
 function table(head,rows){return '<div class="fa-pr-table-wrap"><table class="fa-pr-table"><thead><tr>'+head.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
 function comparison(items){return (items.length===3?'<h3>Plans 1, 2 and 3</h3><p>Each fixture contributes once. Plan 1 uses qualified strategies. Plan 2 applies the Guard. Plan 3 uses the leading candidate when neither earlier plan signals. The figures use a fixed stake and exclude unsettled selections.</p>':'<h3>Plan 1 vs Plan 2</h3><p>Same research population and fixed stake; each fixture counted once per plan. Plan 2 adopts unanimous fired signals; conflicts use weighted normalised scores across the six qualification indicators. Historical research uses current eligible membership and earlier-day indicators, not verified historical activation or official pre-match settlements. Unresolved and upcoming records are excluded and disclosed.</p>')+table(['Metric',...items.map(x=>x.name)],[
  ['Unique settled fixtures',...items.map(x=>number(x.metrics.uniqueFixtures))],
  ['Unresolved / upcoming',...items.map(x=>number(x.excluded))],
  ['Recovery factor',...items.map(x=>x.metrics.available?ratio(x.metrics.recovery):'Unavailable')],
  ['Profit factor',...items.map(x=>x.metrics.available?ratio(x.metrics.profitFactor):'Unavailable')],
  ['Profitable 20-match blocks',...items.map(x=>x.metrics.available?x.metrics.profitable+'/'+x.metrics.blocks.length+'; '+x.metrics.remainder+' excluded':'Unavailable')],
  ['Max losing streak',...items.map(x=>number(x.metrics.streak))],
  ['Net excl top 3 wins',...items.map(x=>cash(x.metrics.netExTop3)+' ('+x.metrics.removed+' removed)')],
  ['ROI interval (descriptive)',...items.map(x=>x.metrics.interval?x.metrics.interval.map(number).join('% to ')+'%':'Unavailable: '+x.metrics.confidenceReason)]
 ]);}
 root.FAPerformance=Object.freeze({calculate,render,compact,overlap,overlapHTML,comparison});
})(globalThis);
