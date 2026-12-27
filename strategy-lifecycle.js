(function (root) {
  'use strict';
  const outcomes = ['Home Win', 'Draw', 'Away Win'];
  const markets = ['Draw', 'Away'];
  const stake = 100;
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const sheetOf = m => Number(m.sourceSheet ?? m.sheet);
  function outcomeOf(m) {
    const score = String(m.score ?? '').trim().match(/^(\d+)\s*[-:–]\s*(\d+)$/);
    if (score) return +score[1] > +score[2] ? 'Home Win' : +score[1] < +score[2] ? 'Away Win' : 'Draw';
    return outcomes.includes(m.result) ? m.result : 'Upcoming';
  }
  function oddsOf(m, market) {
    const aliases = market === 'Home' ? ['home', 'homeOdds', 'homeWin', '1'] : market === 'Draw' ? ['draw', 'drawOdds', 'x'] : ['away', 'awayOdds', 'awayWin', '2'];
    const odds = m.odds || m;
    for (const key of aliases) {
      if (odds[key] !== undefined && odds[key] !== null && odds[key] !== '') {
        const price = Number(odds[key]);
        if (Number.isFinite(price) && price > 1) return price;
      }
    }
    return NaN;
  }
  function dateOrder(m) {
    const value = String(m.date || m.matchDate || '').trim();
    let a = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
    let year, month, day;
    if (a) { year=+a[1]; month=+a[2]; day=+a[3]; }
    else {
      a=value.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})(?:[T\s].*)?$/);
      if (!a) return null;
      year=+a[3]; if(year<100)year+=year>=70?1900:2000;
      month=+a[2]; day=+a[1];
    }
    const d=new Date(0); d.setUTCFullYear(year,month-1,day);
    return year>=1 && year<=9999 && d.getUTCFullYear()===year && d.getUTCMonth()===month-1 && d.getUTCDate()===day ? d.getTime() : null;
  }
  const keyOf = r => `${Number(r.sheet)}|${r.market}|${Number(r.odds).toFixed(2)}|${r.selection}`;
  // Fixed reference values, shared by both registries; each component is capped at 100.
  const SCORE_REFERENCES = Object.freeze({roi:47.69, recent20:2265, settled:85, net:3100});
  function performanceScore(m) {
    if (!m || !m.complete || !Number.isFinite(m.roi) || !Number.isFinite(m.net) || !Number.isFinite(m.recent20)) return null;
    const clamp = n => Math.max(0, Math.min(100, n));
    return round(0.40*clamp(m.roi/SCORE_REFERENCES.roi*100)
      +0.35*clamp(m.recent20/SCORE_REFERENCES.recent20*100)
      +0.15*clamp(Math.sqrt(Math.max(0,m.settled)/SCORE_REFERENCES.settled)*100)
      +0.10*clamp(m.net/SCORE_REFERENCES.net*100));
  }
  // One set of exact predicates for qualification and presentation.
  function qualificationGates(m) {
    const finite = (...keys) => m?.complete === true && keys.every(k => Number.isFinite(m[k]));
    const cents = m?.complete === true && ['grossWinsCents','grossLossesCents'].every(k => Number.isSafeInteger(m[k]) && m[k] >= 0);
    return {
      settled: finite('settled') && m.settled >= 50,
      netExTop3: finite('netExTop3') && m.netExTop3 > 1000,
      profitFactor: cents && m.grossWinsCents > 0 && BigInt(m.grossWinsCents) * 5n >= BigInt(m.grossLossesCents) * 7n,
      recent20: finite('recent20') && m.recent20 > 0,
      recovery: finite('net','maxDrawdown') && m.maxDrawdown >= 0 && m.net >= m.maxDrawdown,
      performanceScore: finite('performanceScore') && m.performanceScore >= 45
    };
  }
  function qualifies(m) {
    return Number.isFinite(m?.roi) && Object.values(qualificationGates(m)).every(Boolean);
  }
  function measure(rule, hits, includeLedger = false) {
    const settled = hits.filter(m => outcomes.includes(outcomeOf(m)));
    let wins = 0, losses = 0, net = 0, complete = true;
    const pickMarket = rule.selection === 'Home Win' ? 'Home' : rule.selection === 'Draw' ? 'Draw' : 'Away';
    const ledger = settled.map((m, index) => {
      const won = outcomeOf(m) === rule.selection;
      if (won) wins++; else losses++;
      const price = won ? oddsOf(m, pickMarket) : 0;
      let profit = won ? (Number.isFinite(price) ? round((price - 1) * stake) : null) : -stake;
      if (!Number.isFinite(profit)) profit = null;
      const time = dateOrder(m);
      if (time === null) complete = false;
      if (profit === null) complete = false; else net += Math.round(profit * 100);
      return {match: m, index, profit, time: time ?? 0};
    });
    ledger.sort((a, b) => a.time - b.time || a.index - b.index);
    const recent = ledger.slice(-20);
    const recent20 = recent.some(x => x.profit === null) ? null : recent.reduce((sum, x) => sum + Math.round(x.profit * 100), 0) / 100;
    let balance = 0, peak = 0, drawdown = 0, grossWinsCents = 0, grossLossesCents = 0;
    const positives = [];
    for (const row of ledger) {
      if (row.profit === null) continue;
      const cents = Math.round(row.profit * 100);
      balance += cents;
      peak = Math.max(peak, balance);
      drawdown = Math.max(drawdown, peak - balance);
      if (cents > 0) { positives.push(cents); grossWinsCents += cents; }
      else if (cents < 0) grossLossesCents -= cents;
    }
    if (!Number.isSafeInteger(grossWinsCents) || !Number.isSafeInteger(grossLossesCents)) complete = false;
    const netExTop3 = complete ? (net - positives.sort((a,b) => b-a).slice(0,3).reduce((a,b) => a+b,0)) / 100 : null;
    const maxDrawdown = complete ? drawdown / 100 : null;
    net = complete ? net / 100 : null;
    const metrics = {matches: hits.length, settled: settled.length, wins, losses, complete, net, netExTop3, maxDrawdown, recoveryFactor: complete && maxDrawdown ? net / maxDrawdown : null, roi: complete && settled.length ? net / (settled.length * stake) * 100 : null, recent20, hitRate: settled.length ? wins / settled.length * 100 : 0};
    metrics.performanceScore = performanceScore(metrics);
    metrics.grossWinsCents = complete ? grossWinsCents : null;
    metrics.grossLossesCents = complete ? grossLossesCents : null;
    metrics.profitFactor = complete && grossLossesCents ? grossWinsCents / grossLossesCents : null;
    metrics.qualified = qualifies(metrics);
    // Optional read-only UI adapter; qualification and existing metrics are unchanged.
    if (includeLedger) metrics.ledger = ledger;
    return metrics;
  }
  // Shared exact-odds trigger matching.
  function triggeredRules(match, rules) {
    if (!match || !Array.isArray(rules)) return [];
    const sheet = sheetOf(match);
    if (!Number.isInteger(sheet)) return [];
    const hits = [];
    for (const rule of rules) {
      if (sheet !== Number(rule.sheet)) continue;
      const price = oddsOf(match, rule.market);
      if (Number.isFinite(price) &&
          price.toFixed(2) === Number(rule.odds).toFixed(2)) {
        hits.push({...rule, actualOdds: price});
      }
    }
    return hits;
  }
  function evaluateRule(rule, records, includeLedger = false) {
    const price = Number(rule.odds).toFixed(2);
    return measure(rule, records.filter(m => sheetOf(m) === Number(rule.sheet) && oddsOf(m, rule.market).toFixed(2) === price), includeLedger);
  }
  function evaluate(records) {
    if (!Array.isArray(records)) throw new TypeError('Strategy Manager requires a verified match array');
    const groups = new Map();
    for (const match of records) {
      const sheet = sheetOf(match);
      if (!Number.isInteger(sheet) || sheet < 1 || sheet > 7) continue;
      for (const market of markets) {
        const price = oddsOf(match, market);
        if (!Number.isFinite(price)) continue;
        const odds = price.toFixed(2), key = `${sheet}|${market}|${odds}`;
        if (!groups.has(key)) groups.set(key, {sheet, market, odds, matches: []});
        groups.get(key).matches.push(match);
      }
    }
    const candidates = [], activeRules = [];
    for (const group of groups.values()) {
      for (const selection of outcomes) {
        const rule = {id: `EM-${group.sheet}-${group.market}-${group.odds}-${selection.replace(/\s+/g, '-')}`, sheet: group.sheet, market: group.market, odds: Number(group.odds), selection, source: 'emerging', active: true};
        rule.emergingKey = keyOf(rule);
        const metrics = measure(rule, group.matches);
        if (metrics.settled >= 50 && metrics.complete) candidates.push({...rule, ...metrics, key: rule.emergingKey});
        if (metrics.qualified) activeRules.push(rule);
      }
    }
    activeRules.sort((a, b) => a.sheet - b.sheet || a.market.localeCompare(b.market) || a.odds - b.odds || a.selection.localeCompare(b.selection));
    return {activeRules, candidates, sourceCount: records.length};
  }
  // Verified SQLite Manager rules; research display only.
  async function verifiedActiveRules(rows, suppliedInfo, savedDisplay=false) {
    if (!Array.isArray(rows) || !globalThis.crypto?.subtle)
      throw Error('Secure match snapshot unavailable');

    let info=suppliedInfo;
    if(info===undefined){
    const res=await fetch(
      '/api/strategy-authority/central-verification',
      {cache:'no-store',credentials:'same-origin'}
    );

    if (!res.ok ||
        (res.headers.get('X-FA-Offline-Snapshot')==='true'&&!savedDisplay))
      throw Error('Live SQLite Manager unavailable');

    info=await res.json();
    }

    const text=rows.map(
      r=>`${r.id}|${r.revision??''}`
    ).join('\n');

    const bytes=await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text)
    );

    const hash=[...new Uint8Array(bytes)]
      .map(n=>n.toString(16).padStart(2,'0'))
      .join('');

    return validateManagerDisplay(info,rows.length,hash);
  }

  function validateManagerDisplay(info,count,hash){
    if(!Number.isSafeInteger(count)||count<0||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))
      throw Error('Invalid Manager snapshot identity');
    const validMode=(
      info.phase==='C5A-READ-ONLY-PRE-CUTOVER' &&
      info.authorityCutover===false &&
      info.decisionCaptureEnabled===false
    ) || (
      info.phase==='LIVE-SQLITE-MANAGER' &&
      info.authorityCutover===true &&
      info.decisionCaptureEnabled===true
    );

    if (info.ok!==true || info.verified!==true ||
        !validMode || info.rules!=='six-gate-v4' ||
        !info.checks ||
        !Object.values(info.checks).every(Boolean) ||
        info.matchCount!==count ||
        !Array.isArray(info.verifiedActiveRules) ||
        info.storedActiveCount!==info.liveQualifiedCount ||
        info.verifiedActiveRules.length!==info.storedActiveCount)
      throw Error('SQLite Manager verification failed');

    if (hash!==info.datasetHash)
      throw Error('SQLite snapshot is stale');

    const seen=new Set();

    const rules=info.verifiedActiveRules.map(r=>{
      if (!r ||
          !Number.isInteger(Number(r.sheet)) ||
          !['Draw','Away'].includes(r.market) ||
          Number(r.odds)<=1 ||
          !Number.isFinite(Number(r.odds)) ||
          !outcomes.includes(r.selection) ||
          keyOf(r)!==r.key ||
          seen.has(r.key))
        throw Error('Invalid Active strategy in Manager');

      seen.add(r.key);

      return {
        ...r,
        id:`EM-${r.sheet}-${r.market}-${Number(r.odds).toFixed(2)}-${r.selection.replace(/\s+/g,'-')}`,
        active:true,
        source:'emerging',
        emergingKey:r.key
      };
    });

  if(info.eligibilityPolicy!=='qualified-only-v1'||info.eligibleCount!==rules.length)throw Error('Qualified Manager register unavailable');
    // Optional lifecycle metadata avoids breaking normal prediction routing
    // while an old Android shell waits for the new server/page version.
    const l=info.lifecycle;
    if (l && l.datasetHash===hash &&
        l.activeCount===rules.length &&
        Array.isArray(l.returnedKeys) &&
        Number.isSafeInteger(l.promotedThisCycle) &&
        Number.isSafeInteger(l.returnedToLab) &&
        l.returnedToLab===l.returnedKeys.length &&
        l.returnedKeys.every(k=>typeof k==='string' && !seen.has(k))) {
      Object.defineProperty(rules,'lifecycle',{
        value:{

          managerCount:rules.length,
          returnedKeys:[...new Set(l.returnedKeys)],
          returnedToLab:l.returnedToLab,
          returnedSinceReset:Number.isSafeInteger(l.returnedSinceReset) && l.returnedSinceReset>=0 && l.returnedSinceReset<=l.returnedToLab ? l.returnedSinceReset : null,
          returnedSinceResetKeys:Array.isArray(l.returnedSinceResetKeys) && new Set(l.returnedSinceResetKeys).size===l.returnedSinceReset && l.returnedSinceResetKeys.length===l.returnedSinceReset && l.returnedSinceResetKeys.every(k=>l.returnedKeys.includes(k)) ? [...l.returnedSinceResetKeys] : null,
          promotedThisCycle:l.promotedThisCycle,
          demotedThisCycle:l.demotedThisCycle
        },enumerable:false
      });
    }
    return rules;
  }
  async function verifiedEligibleRules(rows, suppliedInfo, savedDisplay=false) {
    const strict=await verifiedActiveRules(rows,suppliedInfo,savedDisplay);
    return [...strict].sort((a,b)=>a.key.localeCompare(b.key));
  }
  // One READ-ONLY historical Plan 2 replay, calculated by the existing
  // Python selector. The browser never selects a winning outcome itself.
  async function readPlan2Replay(rawRows, expectedEntries, activeCount, suppliedReplay) {
    if (!Array.isArray(rawRows) || !Array.isArray(expectedEntries) ||
        !Number.isSafeInteger(activeCount) || !globalThis.crypto?.subtle)
      throw Error('Verified Plan 2 match snapshot required');

    const expected=new Map();
    for (const entry of expectedEntries) {
      const id=String(entry?.matchId||'');
      const hits=entry?.hits;
      if (!id || !Array.isArray(hits) || hits.length<2 || expected.has(id))
        throw Error('Invalid or duplicate Plan 2 match');
      const comboKeys=hits.map(keyOf).sort();
      const eligible=[...new Set(hits.map(r=>r.selection))].sort();
      if (new Set(comboKeys).size!==comboKeys.length ||
          !eligible.every(s=>outcomes.includes(s)))
        throw Error('Invalid Plan 2 Active strategy combination');
      expected.set(id,{comboKeys,eligible});
    }

    let replay=suppliedReplay;
    if(replay===undefined){
    const response=await fetch('/api/plan2/decision-replay',{
      cache:'no-store',credentials:'same-origin'
    });
    if (!response.ok ||
        response.headers.get('X-FA-Offline-Snapshot')==='true')
      throw Error('Live Python Plan 2 replay unavailable');
    replay=await response.json();
    }
    const fingerprint=rawRows.map(r=>`${r.id}|${r.revision??''}`).join('\n');
    const digest=await crypto.subtle.digest(
      'SHA-256',new TextEncoder().encode(fingerprint)
    );
    const hash=[...new Uint8Array(digest)]
      .map(n=>n.toString(16).padStart(2,'0')).join('');
    if (replay.rules!=='six-gate-v4' || replay.ok!==true || replay.phase!=='C3-RESEARCH-REPLAY-ONLY' ||
        replay.historicalRecordsAuthoritative!==false || replay.selectionVersion!=='six-indicator-weighted-v1' ||
        replay.matchCount!==rawRows.length || replay.datasetHash!==hash ||
        replay.qualifiedStrategies!==activeCount ||
        replay.multiTriggerRows!==expected.size ||
        !Array.isArray(replay.choices) || replay.choices.length!==expected.size)
      throw Error('Plan 2 server replay does not match verified Manager snapshot');

    const choices=new Map();
    for (const choice of replay.choices) {
      const id=String(choice?.matchId||'');
      const want=expected.get(id);
      if (!want || choices.has(id) ||
          !Array.isArray(choice.comboKeys) ||
          JSON.stringify(choice.comboKeys)!==JSON.stringify(want.comboKeys) ||
          !Array.isArray(choice.eligible) ||
          JSON.stringify([...choice.eligible].sort())!==JSON.stringify(want.eligible) ||
          choice.selectionVersion!==replay.selectionVersion ||
          !choice.scores || JSON.stringify(Object.keys(choice.scores).sort())!==JSON.stringify(want.comboKeys) ||
          Object.values(choice.scores).some(v=>v!==null&&(!Number.isFinite(v)||v<0||v>100)) ||
          (choice.prediction!==null&&!want.eligible.includes(choice.prediction)) ||
          !['UNANIMOUS_SIGNALS','HIGHEST_WEIGHTED_SCORE','INDICATORS_UNAVAILABLE','CONFLICTING_SCORE_TIE','SELECTED_OUTCOME_ODDS_UNAVAILABLE'].includes(choice.reason))
        throw Error('Invalid Plan 2 six-indicator decision');
      if(choice.prediction!==null){
        if(choice.eligible.length===1){
          if(choice.reason!=='UNANIMOUS_SIGNALS')throw Error('Invalid consensus');
        }else{
          const scores=Object.values(choice.scores);
          if(scores.some(v=>v===null)||choice.reason!=='HIGHEST_WEIGHTED_SCORE')throw Error('Missing comparison evidence');
          const top=Math.max(...scores);
          const winners=new Set(want.comboKeys.filter(k=>Math.abs(choice.scores[k]-top)<1e-8).map(k=>k.split('|').at(-1)));
          if(winners.size!==1||!winners.has(choice.prediction))throw Error('Prediction differs from highest score');
        }
      }
      choices.set(id,choice);
    }
    return choices;
  }

  async function validateAnalyticsSnapshot(snapshot) {
    if(snapshot?.ok!==true || snapshot.schema!=='analytics-research-v1' ||
       !Array.isArray(snapshot.matches) || !snapshot.manager || !snapshot.replay ||
       !Number.isFinite(Date.parse(snapshot.savedAt))) throw Error('Invalid Analytics snapshot');
    const rows=snapshot.matches;
    if(rows.some(r=>!r||!r.id||!Number.isSafeInteger(r.revision)||r.revision<1) ||
       new Set(rows.map(r=>String(r.id))).size!==rows.length)
      throw Error('Invalid or duplicate match revision');
    const rules=await verifiedEligibleRules(rows,snapshot.manager);
    const expected=rows.map(m=>({matchId:m.id,hits:triggeredRules(m,rules)})).filter(x=>x.hits.length>=2);
    const choices=await readPlan2Replay(rows,expected,rules.length,snapshot.replay);
    return {rows,rules,choices,savedAt:snapshot.savedAt};
  }
  // Canonical authority for strategy-triggered pages. The number of Active
  // rules is derived from the current verified records and Manager criteria;
  // never restore a fixed strategy catalog or stale browser snapshot.
  function getActiveRules(records) { return evaluate(records).activeRules; }
  function historicalBehaviour(hist,post) {
    const target=(type,tone,detail,progress=null)=>({type,tone,detail,progress});
    const progress=(label,count,required)=>({label,count:Math.min(count,required),required});
    const result=(type,tone,explanation,nextTarget=null)=>{
      if(nextTarget){
        const p=nextTarget.progress;
        explanation='Next target: '+nextTarget.type+'. '+(p?p.count+'/'+p.required+' settled matches without a new recorded qualification breach. ':'')+nextTarget.detail;
      }
      return {type,tone,explanation,nextTarget};
    };
    if(!hist?.available||!Array.isArray(hist.events)||!hist.matchReplay)
      return result('UNCLASSIFIED','neutral','Match-by-match qualification history unavailable.');
    if(!hist.firstQualified)
      return result('UNCLASSIFIED','neutral','No historical qualification.',
        target('DEVELOPING','developing','Meet all six rules to begin assessment.'));
    const latest=hist.events.at(-1);
    if(hist.status==='DEMOTED'&&latest?.eventType==='DEMOTED')
      return result('DEMOTED','demoted','Qualification lost.',
        target('FRAGILE','fragile','Meet all six rules again to start a new streak.'));
    const count=post?.metrics?.settled;
    if(hist.status!=='ACTIVE'||!['PROMOTED','REPROMOTED'].includes(latest?.eventType)||
       post?.source!=='Historical'||post.date!==latest.date||post.eventType!==latest.eventType||
       !Number.isSafeInteger(count)||count<0)
      return result('UNCLASSIFIED','neutral','Qualification streak unavailable.');
    if(count>=50)
      return result('STABLE','stable',count+' consecutive settled matches maintaining qualification.');
    const returning=latest.eventType==='REPROMOTED';
    const recoveryTarget=25;
    if(returning&&count<recoveryTarget)
      return result('FRAGILE','fragile','Requalified.',
        target('RESILIENT','resilient','Maintain qualification for '+(recoveryTarget-count)+' more matches.',
          progress('Recovery progress',count,recoveryTarget)));
    const stable=target('STABLE','stable','Maintain qualification for '+(50-count)+' more matches.',
      progress('Stability progress',count,50));
    return returning?result('RESILIENT','resilient','Recovered qualification.',stable)
      :result('DEVELOPING','developing','First qualification.',stable);
  }

  const behaviourCacheKey='fa.verified-behaviour-cache';
  const behaviourCacheVersion='historical-replay-six-gate-v4-first-qualification-match-v4';
  let behaviourSnapshot=null;
  const validBehaviour=r=>r&&typeof r.explanation==='string'&&({STABLE:'stable',DEVELOPING:'developing',RESILIENT:'resilient',FRAGILE:'fragile',DEMOTED:'demoted',UNCLASSIFIED:'neutral'})[r.type]===r.tone;
  const validSummary=s=>s&&['qualified','demoted','everQualified','unavailable'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)&&s.qualified+s.demoted===s.everQualified;
  function readBehaviourSnapshot(hash){
    if(behaviourSnapshot?.hash===hash)return behaviourSnapshot;
    let saved;
    try{saved=JSON.parse(sessionStorage.getItem(behaviourCacheKey)||'null');}catch{}
    const same=saved?.version===behaviourCacheVersion&&saved.hash===hash;
    const entries=same&&Array.isArray(saved.entries)?saved.entries.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&validBehaviour(x[1])).slice(-2048):[];
    behaviourSnapshot={hash,entries:new Map(entries),summary:same&&validSummary(saved.summary)?saved.summary:null};
    return behaviourSnapshot;
  }
  function saveBehaviourSnapshot(snapshot){
    if(behaviourSnapshot!==snapshot)return;
    while(snapshot.entries.size>2048)snapshot.entries.delete(snapshot.entries.keys().next().value);
    try{sessionStorage.setItem(behaviourCacheKey,JSON.stringify({version:behaviourCacheVersion,hash:snapshot.hash,entries:[...snapshot.entries],summary:snapshot.summary}));}catch{}
  }
  async function readHistoricalBehaviours(rows,keys,includeSummary=false){
    const unique=[...new Set(keys)];
    if(!unique.length&&!includeSummary)return new Map();
    if(!Array.isArray(rows)||unique.length>100)throw Error('Invalid behaviour request');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rows.map(r=>r.id+'|'+(r.revision??'')).join('\n')));
    const hash=[...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');
    return readBehaviourDisplay(hash,unique,includeSummary);
  }
  async function readBehaviourDisplay(hash,unique,includeSummary=false){
    if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)||!Array.isArray(unique)||unique.length>100)
      throw Error('Invalid historical behaviour display request');
    const snapshot=readBehaviourSnapshot(hash);
    const missing=unique.filter(k=>!snapshot.entries.has(k));
    const needSummary=includeSummary&&!snapshot.summary;
    if(missing.length||needSummary){
      const params=new URLSearchParams();missing.forEach(k=>params.append('key',k));
      if(needSummary)params.set('summary','1');
      const response=await fetch('/api/strategy-authority/behaviour-evidence?'+params,{cache:'no-store',credentials:'same-origin'});
      if(!response.ok)throw Error('Behaviour evidence unavailable');
      const data=await response.json();
      if(data.ok!==true||data.datasetHash!==hash||!data.evidence)throw Error('Behaviour snapshot mismatch');
      const verified=missing.map(k=>{const e=data.evidence[k];if(!e||e.historical?.available&&!e.historical.matchReplay)throw Error('Missing match replay');return [k,historicalBehaviour(e.historical,e.postLifecycle)];});
      for(const [k,r] of verified)snapshot.entries.set(k,r);
      if(needSummary){if(!validSummary(data.historicalSummary))throw Error('Invalid historical summary');snapshot.summary=data.historicalSummary;}
      saveBehaviourSnapshot(snapshot);
    }
    const result=new Map(unique.map(k=>[k,snapshot.entries.get(k)]));
    if(includeSummary&&snapshot.summary)result.historicalSummary=snapshot.summary;
    return result;
  }
  function renderBalanceChart(post,z,num,cash){
 const m=z.metrics,sign=v=>v>0?'lh-good':v<0?'lh-bad':'';
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x}
function tile(label,value,cls){const x=el('div',undefined,'lh-tile');x.append(el('small',label),el('b',value,cls));return x}
 const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 350 210');svg.setAttribute('width','100%');svg.setAttribute('role','img');svg.setAttribute('aria-label','Cumulative research net balance');
 svg.style.color='inherit';
 const card=el('div',undefined,'lh-event');card.append(el('small','Cumulative performance','lh-note'),el('h3',cash(m.net),sign(m.net)));
 const cls=sign(m.net), probe=el('span','',cls);card.append(probe);post.append(card);
 const color=getComputedStyle(probe).color;probe.remove();
 let chartLayoutWidth=0;
 function drawChart(width){
 const wide=width>=600, W=wide?Math.round(width):350, H=wide?268:210;
 if(chartLayoutWidth===W)return;chartLayoutWidth=W;
 const left=wide?64:48,right=wide?W-20:335,top=15,bottom=wide?216:165,labelY=wide?248:190,font=wide?13:10;
 svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.replaceChildren();
 const rawLo=Math.min(0,...z.curve),rawHi=Math.max(0,...z.curve),range=rawHi-rawLo||100;
 const stepBase=Math.pow(10,Math.floor(Math.log10(range/4)));
 const step=[1,2,2.5,5,10].map(v=>v*stepBase).find(v=>v>=range/4)||10*stepBase;
 const lo=Math.floor(rawLo/step)*step,hi=Math.max(lo+step,Math.ceil(rawHi/step)*step);
 const y=v=>top+(hi-v)/(hi-lo)*(bottom-top),x=i=>left+(right-left)*i/(z.curve.length-1);
 function shape(tag,attrs,parent=svg){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n}
 const defs=shape('defs',{}),gradient=shape('linearGradient',{id:'lhPostShadow',x1:'0%',y1:'0%',x2:'0%',y2:'100%'},defs);
 shape('stop',{offset:'0%','stop-color':color,'stop-opacity':'.28'},gradient);
 shape('stop',{offset:'100%','stop-color':color,'stop-opacity':'.015'},gradient);
 for(let v=hi;v>=lo-step/1000;v-=step){const yy=y(v);shape('line',{x1:left,x2:right,y1:yy,y2:yy,stroke:'currentColor',opacity:v===0?'.35':'.09','stroke-dasharray':v===0?'4 4':'none'});shape('text',{x:left-8,y:yy+3,'text-anchor':'end','font-size':font,fill:'currentColor',opacity:'.65'}).textContent=num(v,0)}
 const pts=z.curve.map((v,i)=>[x(i),y(v)]);
 let path='M'+pts[0].join(' ');
 // Monotone cubic segments pass through every real balance without overshoot.
 const slopes=pts.slice(1).map((p,i)=>(p[1]-pts[i][1])/(p[0]-pts[i][0]));
 const tangents=pts.map((p,i)=>i===0?slopes[0]:i===pts.length-1?slopes[slopes.length-1]:slopes[i-1]*slopes[i]<=0?0:2/(1/slopes[i-1]+1/slopes[i]));
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],dx=(b[0]-a[0])/3;path+=' C'+[a[0]+dx,a[1]+dx*tangents[i-1],b[0]-dx,b[1]-dx*tangents[i],b[0],b[1]].join(' ')}
 shape('path',{d:path+' L'+right+' '+(bottom+4)+' L'+left+' '+(bottom+4)+' Z',fill:'url(#lhPostShadow)'});
 shape('path',{d:path,fill:'none',stroke:color,'stroke-width':7,opacity:'.06','stroke-linecap':'round',transform:'translate(0 3)'});
 shape('path',{d:path,fill:'none',stroke:color,'stroke-width':2.8,'stroke-linecap':'round','stroke-linejoin':'round'});
 const last=pts[pts.length-1];shape('circle',{cx:last[0],cy:last[1],r:7,fill:color,opacity:'.15'});shape('circle',{cx:last[0],cy:last[1],r:4,fill:color});
 shape('text',{x:left,y:labelY,'font-size':font,fill:'currentColor',opacity:'.65'}).textContent='Start';
 if(m.settled>1)shape('text',{x:(left+right)/2,y:labelY,'text-anchor':'middle','font-size':font,fill:'currentColor',opacity:'.65'}).textContent=Math.round(m.settled/2)+' matches';
 shape('text',{x:right,y:labelY,'text-anchor':'end','font-size':font,fill:'currentColor',opacity:'.65'}).textContent=m.settled+' matches';
 }
 card.append(svg);drawChart(svg.getBoundingClientRect().width);
 const postChartObserver=new ResizeObserver(entries=>drawChart(entries[0].contentRect.width));postChartObserver.observe(card);
 const balances=el('div',undefined,'lh-summary');balances.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';balances.append(tile('Starting balance',cash(0)),tile('Current balance',cash(m.net),cls));card.append(balances);
 return postChartObserver;
  }
  // Simulation only. Earlier dates supply both qualification and the guard state.
  let lastInput,lastDecisions,lastExtra;
  // Expose the three-plan ledger only to the Plan 3 and Analytics views.
  function researchPortfolio(rows){
    const primary=portfolio(rows), all=new Map(primary);
    for(const [id,decision] of lastExtra){
      if(all.has(id))throw Error('Duplicate research pick '+id);
      all.set(id,decision);
    }
    return all;
  }
  const viewBuild=globalThis.FAViewBuild;
  const memo=globalThis.FAShared;
  const slot=globalThis.location?.pathname==='/soccerrating-importer'?'queueSimulation':'simulation';
  // FA_PM_PERIOD_1. This reader runs only in the manager's dedicated worker.
if (typeof document === 'undefined' && globalThis.name === 'fa-manager-period-1') {
 globalThis.onmessage = ({data}) => {
  try {
   const {rows,ids}=data;
   const decisions=portfolio(rows), wanted=new Map(),output={};
   for(const id of new Set(ids)){
    const m=/^EM-([1-7])-(Draw|Away)-(\d+\.\d{2})-(Draw|Home-Win|Away-Win)$/.exec(id);
    if(!m)continue;
    const rule={id,sheet:+m[1],market:m[2],odds:+m[3],selection:m[4].replaceAll('-',' ')};
    rule.emergingKey=keyOf(rule);
    const key=m.slice(1,4).join('|');
    if(!wanted.has(key))wanted.set(key,{matches:[],rules:[]});
    wanted.get(key).rules.push(rule);
   }
   for(const row of rows){
    const day=dateOrder(row);
    if(day==null||!outcomes.includes(outcomeOf(row)))continue;
    for(const market of markets){
     const price=oddsOf(row,market);
     if(!Number.isFinite(price))continue;
     const g=wanted.get([sheetOf(row),market,price.toFixed(2)].join('|'));
     if(g)g.matches.push({day,row});
    }
   }
   for(const {matches,rules} of wanted.values()){
    matches.sort((x,y)=>x.day-y.day);
    for(const rule of rules){
     const periods=[],past=[];
     let active=null;
     for(let i=0;i<matches.length;){
      const day=matches[i].day;
      // All fixtures on the day use the same qualification status.
      while(i<matches.length && matches[i].day===day){
       const {row}=matches[i++];past.push(row);
       if(!active)continue;
       const p=decisions.get(String(row.id));
       if(p?.plan!==1||!Number.isFinite(p.pnl)||p.prediction!==rule.selection)continue;
       if(p.hits.some(h=>h.id===rule.id)){
        active.values.push(Math.round(p.pnl*100));
        if(p.hits.filter(h=>h.selection===p.prediction).length>1)active.shared++;
       }
      }
      if(past.length<50)continue;
      const v=measure(rule,past),ok=v.complete&&v.settled>=50&&v.qualified;
      const date=new Date(day).toISOString().slice(0,10);
      if(ok&&!active){active={start:date,values:[],shared:0};periods.push(active)}
      else if(!ok&&active){active.end=date;active=null}
     }
     if(active)output[rule.id]=periods;
    }
   }
   globalThis.postMessage({output});
  }catch(e){globalThis.postMessage({error:'Monitor could not verify qualification history.'})}
 };
}

function portfolio(rows){
    const input=JSON.stringify(rows.map(m=>[m.id,sheetOf(m),m.date,m.score,m.result,m.homeOdds,m.drawOdds,m.awayOdds,m.odds]));
    if(lastInput===input)return lastDecisions;
    if(memo&&viewBuild&&memo[slot]?.build===viewBuild&&memo[slot].input===input&&memo[slot].extra){
      lastInput=input;
      lastExtra=structuredClone(memo[slot].extra);lastDecisions=structuredClone(memo[slot].data);
      return lastDecisions;
    }
    const days=new Map(), seen=new Set(), history=new Map(), decisions=new Map();
    const extra=new Map(), counters=new Map(), guards=new Map(), weights=[.10,.20,.25,.20,.20,.05], targets=[50,1000,1.4,2265,1,45];
    const order=['performanceScore','netExTop3','profitFactor','recoveryFactor','recent20','settled'];
    function compare(a,b){
      for(const k of order){
        const x=a.metrics[k]??-Infinity,y=b.metrics[k]??-Infinity;
        if(x!==y)return y>x?1:-1;
      }
      return 0;
    }
    function strength({metrics:m}){
      const xs=[m.settled,m.netExTop3,m.profitFactor??(m.grossLossesCents===0&&m.grossWinsCents>0?Infinity:null),
        m.recent20,m.recoveryFactor??(m.maxDrawdown===0&&m.net>0?Infinity:null),m.performanceScore];
      if(xs.some(v=>v==null||Number.isNaN(v)))return null;
      return Math.min(100,100*xs.reduce((s,v,i)=>s+weights[i]*(v===Infinity?1:Math.max(0,v)/(Math.max(0,v)+targets[i])),0));
    }
    function considerThird(row,leader,poolSize,result,settled){
      if(poolSize!==3||leader.market!=='Draw')return;
      const away=oddsOf(row,'Away');
      if(!Number.isFinite(away)||away<=1||!Number.isFinite(leader.odds)||leader.odds<=1)return;
      const awayHistory=history.get([leader.sheet,'Away',away.toFixed(2)].join('|'));
      if(!awayHistory||awayHistory.rows.length>=50)return;
      const m=leader.metrics;
      if(!(m.netExTop3>0&&m.recent20>0))return;
      const prediction=leader.selection,market=prediction.split(' ')[0];
      const price=oddsOf(row,market);
      if(!Number.isFinite(price)||price<=1)return;
      // The history buffer is updated after all decisions for this day.
      const key=[leader.sheet,'Draw',leader.odds.toFixed(2)].join('|');
      const earlier=history.get(key).rows;
      let cents=0;
      for(const past of earlier.slice(-10)){
        const change=outcomeOf(past)===prediction?round((oddsOf(past,market)-1)*stake):-stake;
        cents+=Math.round(change*100);
      }
      if(!(cents>0))return;
      extra.set(String(row.id),{plan:3,hits:[compact(leader)],prediction,price,
        pnl:settled?(prediction===result?round((price-1)*stake):-stake):null,
        reason:'Candidate leader · Last 10 and 20',evidence:{settled:m.settled,score:m.performanceScore,
          netExTop3:m.netExTop3,recent10:cents/100,recent20:m.recent20}});
    }
    function guard(sheet){
      if(!guards.has(sheet))guards.set(sheet,{active:true,changed:false,window:[]});
      return guards.get(sheet);
    }
    function compact({id,sheet,market,odds,selection,emergingKey}){
      return {id,sheet,market,odds,actualOdds:odds,selection,emergingKey,key:emergingKey,emName:id};
    }
    for(const m of rows){
      const id=String(m.id??''),day=dateOrder(m),sheet=sheetOf(m);
      if(!id||seen.has(id))throw Error('Invalid simulation match ID');
      seen.add(id);
      if(day==null){if(outcomes.includes(outcomeOf(m)))throw Error('Missing simulation date');continue}
      if(!Number.isInteger(sheet)||sheet<1||sheet>7)continue;
      if(!days.has(day))days.set(day,[]);
      days.get(day).push(m);
    }
    for(const day of [...days.keys()].sort((a,b)=>a-b)){
      const changes=[], updates=new Map(), add=new Map();
      for(const row of days.get(day)){
        const id=String(row.id),sheet=sheetOf(row),result=outcomeOf(row),settled=outcomes.includes(result),pool=[];
        if(!settled && String(row.score||'').trim())continue;
        for(const market of markets){
          const odds=oddsOf(row,market);
          if(!Number.isFinite(odds))continue;
          const key=[sheet,market,odds.toFixed(2)].join('|');
          if(!history.has(key))history.set(key,{rows:[],rules:null});
          const g=history.get(key);
          if(g.rows.length>=50){
            if(!g.rules){
              g.rules=outcomes.map(selection=>{
                const rule={sheet,market,odds:Number(odds.toFixed(2)),selection,id:'EM-'+sheet+'-'+market+'-'+odds.toFixed(2)+'-'+selection.replaceAll(' ','-')};
                rule.emergingKey=keyOf(rule);
                rule.metrics=measure(rule,g.rows);
                return rule;
              }).filter(r=>r.metrics.complete&&r.metrics.settled>=50);
            }
            pool.push(...g.rules);
          }
          if(settled)changes.push([g,row]);
        }
        const active=pool.filter(r=>r.metrics.qualified);
        let hits=active,prediction,reason,lead=null,prior=null;
        const plan=active.length?1:2;
        if(active.length){
          prediction=active[0].selection;
          reason=active.length===1?'Single strategy':'Unanimous';
          if(!active.every(r=>r.selection===prediction)){
            const scores=active.map(strength);
            if(scores.some(v=>v===null))continue;
            const top=Math.max(...scores);
            const best=active.filter((r,i)=>Math.abs(scores[i]-top)<1e-8);
            if(new Set(best.map(r=>r.selection)).size!==1)continue;
            prediction=best[0].selection;reason='Weighted selection';
            hits=best.concat(active.filter(r=>!best.includes(r)));
          }
        }else{
          if(!pool.length)continue;
          const ranks=order.slice(0,4).map(k=>pool.slice().sort((a,b)=>((b.metrics[k]??-Infinity)-(a.metrics[k]??-Infinity))||compare(a,b)));
          const pf=ranks[2],first=pf[0];prediction=first.selection;
          if(!ranks.every(r=>r[0].selection===prediction)){considerThird(row,ranks[0][0],pool.length,result,settled);continue;}
          const other=pf.find(r=>r.selection!==prediction);
          if(first.metrics.profitFactor==null||other?.metrics.profitFactor==null){considerThird(row,ranks[0][0],pool.length,result,settled);continue;}
          lead=first.metrics.profitFactor-other.metrics.profitFactor;
          if(lead<.35){considerThird(row,ranks[0][0],pool.length,result,settled);continue;}
          hits=[...new Set([first,...ranks.map(r=>r[0])])];
          reason='20/10 Guard';
        }
        const price=oddsOf(row,prediction.split(' ')[0]);
        if(!Number.isFinite(price)||price<=1)continue;
        const pnl=settled?(prediction===result?round((price-1)*100):-100):null;
        if(plan===2){
          const key=sheet+'|'+prediction;
          prior=counters.get(key)||0;
          if(settled)add.set(key,(add.get(key)||0)+1);
          if(prior<10)continue;
          if(settled){
            if(!updates.has(sheet))updates.set(sheet,[]);
            updates.get(sheet).push(Math.round(pnl*100));
          }
          if(!guard(sheet).active)continue;
        }
        decisions.set(id,{plan,hits:hits.map(compact),prediction,price,pnl,reason,lead,prior});
      }
      for(const [g,row] of changes){g.rows.push(row);g.rules=null}
      for(const [key,count] of add)counters.set(key,(counters.get(key)||0)+count);
      for(const [sheet,profits] of updates){
        const s=guard(sheet);s.window.push(...profits);
        const tail=s.window.slice(s.active?-20:-10),net=tail.reduce((a,b)=>a+b,0);
        if(s.active?((s.changed||tail.length===20)&&net<=-20000):(tail.length===10&&net>0&&tail.filter(v=>v>0).length>=2)){
          s.active=!s.active;s.changed=true;s.window=[];
        }else s.window=tail;
      }
    }
    if(memo&&viewBuild&&typeof structuredClone==='function')
      memo[slot]={build:viewBuild,input,data:structuredClone(decisions),extra:structuredClone(extra)};
    lastInput=input;lastDecisions=decisions;lastExtra=extra;return decisions;
  }
  const api = Object.freeze({portfolio,researchPortfolio,renderBalanceChart,historicalBehaviour,readHistoricalBehaviours,readBehaviourDisplay,validateManagerDisplay,evaluate, evaluateRule, qualifies, qualificationGates, performanceScore, keyOf, getActiveRules, triggeredRules, verifiedActiveRules, verifiedEligibleRules, readPlan2Replay, validateAnalyticsSnapshot});
  root.FAStrategyLifecycle = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
