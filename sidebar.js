/* FA_SHARED_THEME_SYNC_V1 — one server-authoritative theme for desktop and phone. */
(() => {
  'use strict';
  if (window.FAThemeSync) return;
  const key = 'footballAnalyticsOverviewSettings';
  const revKey = 'faSharedThemeRevisionV1';
  const pendingKey = 'faSharedThemePendingV1';
  const allowed = new Set(["ocean","midnight","emerald","royal","graphite","coral","arctic","rose","terra","slate","crimson","aurora","porcelain-lilac","champagne-pearl","sage-meadow","mint-breeze","lavender-mist","peach-blossom","ivory-gold","pistachio-cream","sky-sorbet","blush-rose","lemon-chiffon","jade-mist","buttercup-ivory","orchid-bloom","seafoam-pearl","cinnamon-cream","apricot-glow","periwinkle-cloud","dusty-mauve","olive-linen","powder-blue","coral-pearl","pearl-turquoise","sand-dune","wisteria-light","berry-cream","mocha-latte","sunflower-milk","eucalyptus-fog","ocean-glass","frost-mint","ruby-pearl","honey-amber","twilight-lilac","fern-silk","cloud-iris","clay-blush","aqua-linen"]);
  const dark = new Set(['midnight','graphite','crimson','aurora']);
  const safeRead = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const safeWrite = (k,v) => { try {localStorage.setItem(k,v);} catch (_) {} };
  const safeRemove = k => { try {localStorage.removeItem(k);} catch (_) {} };
  const norm = t => t === 'light' ? 'ocean' : t === 'dark' ? 'midnight' : allowed.has(t) ? t : 'ocean';
  const readPrefs = () => { try {const v=JSON.parse(safeRead(key)||'{}'); return v&&typeof v==='object'&&!Array.isArray(v)?v:{};} catch (_) {return {}; } };
  const savedRev = Number(safeRead(revKey));
  let revision = safeRead(revKey) !== null && Number.isSafeInteger(savedRev) && savedRev >= 0 ? savedRev : null;
  let pending = null;
  try {
    const p=JSON.parse(safeRead(pendingKey)||'null');
    if (p && allowed.has(p.theme) && (p.baseRevision===null || (Number.isSafeInteger(p.baseRevision) && p.baseRevision>=0))) {
      pending = {theme:p.theme,baseRevision:p.baseRevision,wasOffline:true};
    }
  } catch (_) {}
  let flight = null;
  let status = 'Checking shared theme…';
  function report(message) {
    status = message;
    window.dispatchEvent(new CustomEvent('fa-shared-theme-status', {detail:{message}}));
  }
  function apply(theme) {
    theme=norm(theme);
    const p=readPrefs();
    if (p.theme !== theme) safeWrite(key,JSON.stringify({...p,theme}));
    const root=document.documentElement;
    root.dataset.faTheme=theme;
    root.dataset.faThemeMode=dark.has(theme)?'dark':'light';
    root.style.colorScheme=dark.has(theme)?'dark':'light';
    const meta=document.querySelector('meta[name="theme-color"]');
    const chrome=getComputedStyle(root).getPropertyValue('--fa9-bg').trim();
    if(meta&&chrome)meta.content=chrome;
    if(document.body)document.body.classList.toggle('theme-dark',dark.has(theme));
    const select=document.getElementById('themeSetting');
    if(select && Array.from(select.options).some(o=>o.value===theme))select.value=theme;
    window.dispatchEvent(new CustomEvent('fa-shared-theme-changed',{detail:{theme}}));
  }
  const current = () => norm(document.documentElement.dataset.faTheme || readPrefs().theme);
  function rememberRevision(r) { revision=r; safeWrite(revKey,String(r)); }
  function rememberPending() { if(pending)safeWrite(pendingKey,JSON.stringify(pending));else safeRemove(pendingKey); }
  async function request(path,options={}){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try {
      return await fetch(path,{cache:'no-store',credentials:'same-origin',signal:controller.signal,...options});
    } finally {clearTimeout(timer);}
  }
  async function writeTheme(base, theme) {
    const res=await request('/api/ui-theme',{
      method:'POST',headers:{'Content-Type':'application/json','X-FA-Request':'1'},
      body:JSON.stringify({theme,expectedRevision:base})
    });
    if (res.status===409) {
      const x=await res.json();
      if(x&&allowed.has(x.theme)&&Number.isSafeInteger(x.revision)){
        rememberRevision(x.revision);
        pending=null;rememberPending();apply(x.theme);
      }
      report('Another device changed the shared theme. Its latest saved choice is now active.');
      return false;
    }
    if(!res.ok)throw Error('Shared theme update returned HTTP '+res.status);
    const data=await res.json();
    if(!data.ok||data.theme!==theme||!Number.isSafeInteger(data.revision))throw Error('Invalid shared-theme save confirmation');
    rememberRevision(data.revision);
    if(pending && pending.theme===theme){pending=null;rememberPending();}
    apply(data.theme);
    report('Shared default saved. Other open devices will update automatically.');
    return true;
  }
  async function update() {
    if (flight) return flight;
    flight = (async () => {
      try {
        const res=await request('/api/ui-theme?fa_offline_probe=1&ts='+Date.now(),{headers:{Accept:'application/json'}});
        if(!res.ok)throw Error('Desktop theme endpoint HTTP '+res.status);
        const remote=await res.json();
        if(!remote.ok || !allowed.has(remote.theme) || !Number.isSafeInteger(remote.revision) || remote.revision<0)
          throw Error('Invalid shared theme response');
        if (pending) {
          // A save may have reached the desktop even if its confirmation was lost.
          if (remote.theme===pending.theme) {
            pending=null;rememberPending();rememberRevision(remote.revision);apply(remote.theme);
            report('Shared default confirmed on the desktop.');
            return true;
          }
          // An offline device must never silently overwrite a newer choice from another device.
          if (pending.wasOffline && (pending.baseRevision === null ? remote.revision !== 0 : pending.baseRevision !== remote.revision)) {
            pending=null;rememberPending();rememberRevision(remote.revision);apply(remote.theme);
            report('A newer shared theme was saved while this device was offline. The newer choice is active.');
            return false;
          }
          const desired=pending.theme;
          return await writeTheme(remote.revision,desired);
        }
        rememberRevision(remote.revision);
        if(current()!==remote.theme || document.documentElement.dataset.faTheme!==remote.theme)apply(remote.theme);
        report('Shared theme is up to date.');
        return true;
      } catch (_) {
        if(pending){pending.wasOffline=true;rememberPending();report('Theme saved on this device; waiting to sync with the desktop.');}
        else report('Desktop unavailable. Using the last saved theme on this device.');
        return false;
      } finally {flight=null;}
    })();
    return flight;
  }
  async function choose(theme){
    theme=norm(theme);
    // Reaffirm the choice even if localStorage already contains this theme; the desktop is authoritative.
    pending={theme,baseRevision:revision,wasOffline:false};rememberPending();
    apply(theme);
    report('Saving the shared default…');
    // Allow any in-flight poll to finish, then write the newly selected preference.
    if(flight){try{await flight;}catch(_){}}
    return update();
  }
  window.FAThemeSync={choose,refresh:update,getTheme:current,getStatus:()=>status};
  if(pending && !document.documentElement.dataset.faTheme)apply(pending.theme);
  window.addEventListener('storage',event=>{
    if(event.key===key || event.key===revKey) {
      const t=readPrefs().theme;if(allowed.has(t))apply(t);
    }
  });
  window.addEventListener('online',()=>{void update();});
  window.addEventListener('focus',()=>{void update();});
  window.addEventListener('fa-resume',()=>{void update();});
  window.addEventListener('pageshow',()=>{void update();});
  document.addEventListener('visibilitychange',()=>{if((window.FAVisible?.()??!document.hidden))void update();});
  setInterval(()=>{if((window.FAVisible?.()??!document.hidden))void update();},5000);
  void update();
})();

(() => {
  'use strict';
  const side = document.getElementById('footballAnalyticsSidebar');
  if (!side || side.dataset.faNavInitialized === 'true') return;
  side.dataset.faNavInitialized = 'true';
  const root = document.documentElement, mobile = matchMedia('(max-width:760px)');
  const hoverCapable = matchMedia('(hover:hover) and (pointer:fine)');
  const pinKey = 'footballAnalyticsSidebarPinned', preferenceKey = 'footballAnalyticsOverviewSettings';
  const defaults = {theme:'ocean', density:'comfortable', defaultPlan:'combined', currency:'GHS'};

  // PHASE9_TWELVE_THEMES_PICKER_V2
  const fa9Themes = {"ocean":{"name":"Ocean Blue","description":"Current approved design","mode":"light","swatches":["#071f46","#1350a4","#1972c5","#eef4fc","#fff"]},"midnight":{"name":"Midnight Sapphire","description":"Deep navy and luminous blue","mode":"dark","swatches":["#070e1d","#153567","#3267b8","#0b1428","#15243c"]},"emerald":{"name":"Emerald Forest","description":"Fresh green and soft white","mode":"light","swatches":["#092b2b","#0e7166","#21a88d","#eef9f5","#fff"]},"royal":{"name":"Royal Amethyst","description":"Violet and soft ivory","mode":"light","swatches":["#21113d","#5d2f94","#a36bde","#f5f1fc","#fff"]},"graphite":{"name":"Graphite Gold","description":"Charcoal and gold","mode":"dark","swatches":["#0a0f15","#333840","#685633","#10151e","#1c2530"]},"coral":{"name":"Coral Sunset","description":"Warm coral and cream","mode":"light","swatches":["#42223a","#a32e50","#b94848","#fff4f0","#fffefa"]},"arctic":{"name":"Arctic Glacier","description":"Cool blue and crisp white","mode":"light","swatches":["#0e3454","#155078","#167a9c","#edf8ff","#fff"]},"rose":{"name":"Rose Quartz","description":"Dusty rose and pink","mode":"light","swatches":["#40223b","#733254","#994875","#fff5fa","#fff"]},"terra":{"name":"Terracotta Sand","description":"Copper and warm ivory","mode":"light","swatches":["#332821","#81451f","#a84e2b","#faf3e9","#fffdfa"]},"slate":{"name":"Slate Steel","description":"Professional grey and silver","mode":"light","swatches":["#17283d","#334a65","#53718a","#edf2f7","#fff"]},"crimson":{"name":"Crimson Velvet","description":"Burgundy dark mode","mode":"dark","swatches":["#150c16","#5d1a30","#97334e","#1b111c","#2a1e2b"]},"aurora":{"name":"Teal Aurora","description":"Dark teal and cyan","mode":"dark","swatches":["#05141d","#10515e","#15717c","#071d28","#12303e"]},"porcelain-lilac":{"name":"Porcelain Lilac","description":"Clean porcelain with lavender undertones","mode":"light","swatches":["#382a4f","#67468d","#79589c","#f4f1f7","#fdfdfe"]},"champagne-pearl":{"name":"Champagne Pearl","description":"Warm champagne and ivory","mode":"light","swatches":["#403424","#795c2f","#846936","#f5f2ee","#fefdfd"]},"sage-meadow":{"name":"Sage Meadow","description":"Gentle botanical sage","mode":"light","swatches":["#213531","#345e4b","#42735c","#eff3f1","#fdfdfd"]},"mint-breeze":{"name":"Mint Breeze","description":"Fresh mint with white linen","mode":"light","swatches":["#133938","#17675b","#23786c","#ecf4f3","#fcfdfd"]},"lavender-mist":{"name":"Lavender Mist","description":"Airy pastel lavender","mode":"light","swatches":["#382c52","#684a93","#795da0","#f4f1f7","#fdfdfe"]},"peach-blossom":{"name":"Peach Blossom","description":"Soft peach with earthy rose","mode":"light","swatches":["#4e2c2f","#974b48","#a45752","#f7f1f0","#fefdfd"]},"ivory-gold":{"name":"Ivory Gold","description":"Ivory and antique gold","mode":"light","swatches":["#42341c","#7c5d1e","#876928","#f5f2ed","#fefdfc"]},"pistachio-cream":{"name":"Pistachio Cream","description":"Pistachio and warm cream","mode":"light","swatches":["#303a21","#556a29","#607431","#f1f3ed","#fdfdfd"]},"sky-sorbet":{"name":"Sky Sorbet","description":"Clear skies and pale blue","mode":"light","swatches":["#15344a","#1b5c83","#2c7097","#edf3f6","#fcfdfe"]},"blush-rose":{"name":"Blush Rose","description":"Romantic blush and rose","mode":"light","swatches":["#4b2b3e","#914969","#a25375","#f7f0f3","#fefdfd"]},"lemon-chiffon":{"name":"Lemon Chiffon","description":"Delicate lemon and soft ivory","mode":"light","swatches":["#3c361b","#6f601d","#7f6d27","#f4f3ed","#fdfdfc"]},"jade-mist":{"name":"Jade Mist","description":"Jade green and porcelain","mode":"light","swatches":["#133938","#17675c","#267769","#edf3f2","#fcfdfd"]},"buttercup-ivory":{"name":"Buttercup Ivory","description":"Light buttercup golden tones","mode":"light","swatches":["#43341c","#7f5c1e","#886728","#f5f2ed","#fefdfc"]},"orchid-bloom":{"name":"Orchid Bloom","description":"Fresh orchid and pale lilac","mode":"light","swatches":["#40294c","#794386","#8c5198","#f5f0f6","#fefdfe"]},"seafoam-pearl":{"name":"Seafoam Pearl","description":"Light seafoam and white","mode":"light","swatches":["#153a41","#1a6a6e","#277a7b","#edf4f4","#fcfdfd"]},"cinnamon-cream":{"name":"Cinnamon Cream","description":"Cinnamon brown and cream","mode":"light","swatches":["#472f24","#88512f","#985f3a","#f6f1ee","#fefdfd"]},"apricot-glow":{"name":"Apricot Glow","description":"Sunny apricot accents","mode":"light","swatches":["#4e2d22","#964d2b","#a25935","#f7f1ee","#fefdfd"]},"periwinkle-cloud":{"name":"Periwinkle Cloud","description":"Pale periwinkle and soft sky","mode":"light","swatches":["#273456","#425d9c","#536dad","#f0f3f8","#fdfdfe"]},"dusty-mauve":{"name":"Dusty Mauve","description":"Dusty mauve and porcelain","mode":"light","swatches":["#3e2b3d","#744966","#875574","#f5f1f3","#fefdfd"]},"olive-linen":{"name":"Olive Linen","description":"Soft olive and natural linen","mode":"light","swatches":["#303722","#56622c","#667236","#f2f3ee","#fdfdfd"]},"powder-blue":{"name":"Powder Blue","description":"Powdery blue and white","mode":"light","swatches":["#1e354d","#2f5f88","#3b7197","#eef3f6","#fdfdfe"]},"coral-pearl":{"name":"Coral Pearl","description":"Coral warmth and pearl white","mode":"light","swatches":["#4e2c2d","#974a43","#a25a51","#f7f1f0","#fefdfd"]},"pearl-turquoise":{"name":"Pearl Turquoise","description":"Turquoise glass and pearl","mode":"light","swatches":["#11373f","#13636b","#21747b","#ecf3f4","#fcfdfd"]},"sand-dune":{"name":"Sand Dune","description":"Sandy neutrals and dark tan","mode":"light","swatches":["#413228","#7a5738","#8c6743","#f5f2ef","#fefdfd"]},"wisteria-light":{"name":"Wisteria Light","description":"Soft wisteria lavender","mode":"light","swatches":["#372c51","#644b91","#7659a0","#f3f1f7","#fdfdfe"]},"berry-cream":{"name":"Berry Cream","description":"Berry wine and ivory","mode":"light","swatches":["#462437","#853958","#964c66","#f6f0f2","#fefdfd"]},"mocha-latte":{"name":"Mocha Latte","description":"Warm mocha and milk","mode":"light","swatches":["#382c27","#684a37","#7b5b45","#f4f1ef","#fdfdfd"]},"sunflower-milk":{"name":"Sunflower Milk","description":"Sunflower and light cream","mode":"light","swatches":["#43331a","#7f5a1a","#8b6820","#f5f2ec","#fefdfc"]},"eucalyptus-fog":{"name":"Eucalyptus Fog","description":"Silver eucalyptus mist","mode":"light","swatches":["#213b3b","#356b61","#40786b","#eff4f2","#fdfdfd"]},"ocean-glass":{"name":"Ocean Glass","description":"Ocean blue and translucent white","mode":"light","swatches":["#1c3545","#2b5f78","#397288","#eef3f5","#fdfdfe"]},"frost-mint":{"name":"Frost Mint","description":"Frosted mint and pale aqua","mode":"light","swatches":["#183b3d","#226c67","#2f7a72","#edf4f3","#fdfdfd"]},"ruby-pearl":{"name":"Ruby Pearl","description":"Light ruby and pearl","mode":"light","swatches":["#4e2435","#963a54","#a34b61","#f7f0f2","#fefdfd"]},"honey-amber":{"name":"Honey Amber","description":"Honey warmth and cream","mode":"light","swatches":["#42331b","#7d5a1d","#8c6728","#f5f2ed","#fefdfc"]},"twilight-lilac":{"name":"Twilight Lilac","description":"Soft twilight and lilac","mode":"light","swatches":["#332d4d","#5c4c89","#725d9d","#f3f1f7","#fdfdfe"]},"fern-silk":{"name":"Fern Silk","description":"Fern green and cream silk","mode":"light","swatches":["#26392b","#3f663e","#50774d","#f0f3f0","#fdfdfd"]},"cloud-iris":{"name":"Cloud Iris","description":"Iris blue and cloud white","mode":"light","swatches":["#2c3451","#4d5d91","#5e6da0","#f1f3f7","#fdfdfe"]},"clay-blush":{"name":"Clay Blush","description":"Muted clay and rose blush","mode":"light","swatches":["#4a2e2e","#8e4e45","#9b5e53","#f7f1f0","#fefdfd"]},"aqua-linen":{"name":"Aqua Linen","description":"Aqua accents on clean linen","mode":"light","swatches":["#1a3940","#26666c","#34777c","#eef3f4","#fdfdfd"]}};
  const fa9Keys = Object.keys(fa9Themes);
  const normalizeTheme = theme => theme==='light'?'ocean':theme==='dark'?'midnight':(fa9Themes[theme]?theme:'ocean');
  let fa9Filter = 'all';
  function fa9MountThemePicker(modal){
    const grid=modal.querySelector('#sharedThemeGrid');
    if(!grid || grid.dataset.ready)return;
    grid.dataset.ready='true';
    for(const [key,theme] of Object.entries(fa9Themes)){
      const button=document.createElement('button');
      button.type='button';button.className='fa9-theme-choice';button.dataset.theme=key;
      button.dataset.mode=theme.mode;button.setAttribute('aria-pressed','false');
      const kind=document.createElement('span');kind.className='fa9-theme-kind';kind.textContent=theme.mode+' theme';
      const title=document.createElement('strong');title.textContent=theme.name;
      const swatches=document.createElement('span');swatches.className='fa9-theme-swatches';swatches.setAttribute('aria-hidden','true');
      theme.swatches.forEach(color=>{const swatch=document.createElement('i');swatch.style.background=color;swatches.append(swatch)});
      const note=document.createElement('small');note.textContent=theme.description;
      button.append(kind,title,swatches,note);
      button.addEventListener('click',()=>{
        const themeKey=button.dataset.theme;
        modal.querySelector('#sharedTheme').value=themeKey;
        fa9RefreshPicker(modal);
        applyPreferences({...readPreferences(),theme:themeKey});
        if (window.FAThemeSync) void window.FAThemeSync.choose(themeKey);
      });
      grid.append(button);
    }
    modal.querySelector('#fa9ThemeSearch')?.addEventListener('input',()=>fa9RefreshPicker(modal));
    modal.querySelectorAll('[data-fa9-filter]').forEach(b=>b.addEventListener('click',()=>{
      fa9Filter=b.dataset.fa9Filter;
      fa9RefreshPicker(modal);
    }));
  }
  function fa9RefreshPicker(modal){
    const selected=normalizeTheme(modal.querySelector('#sharedTheme').value);
    const needle=(modal.querySelector('#fa9ThemeSearch')?.value||'').trim().toLowerCase();
    modal.querySelectorAll('[data-theme].fa9-theme-choice').forEach(b=>{
      b.setAttribute('aria-pressed',String(b.dataset.theme===selected));
      const t=fa9Themes[b.dataset.theme];
      b.hidden=(fa9Filter!=='all' && b.dataset.mode!==fa9Filter) || !!(needle && !(t.name+' '+t.description).toLowerCase().includes(needle));
    });
    modal.querySelectorAll('[data-fa9-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fa9Filter===fa9Filter)));
    const status=modal.querySelector('.fa9-theme-selection');
    if(status)status.textContent='Selected: '+fa9Themes[selected].name+' · '+fa9Themes[selected].mode+' appearance';
  }


  const read = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };
  // Discard old page-specific handlers on these identical controls, without rebuilding navigation.
  function ownControl(node) { const copy=node.cloneNode(true); node.replaceWith(copy); copy.disabled=false; return copy; }
  const button = ownControl(document.getElementById('mobileMenuBtn'));
  button.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><path d="M3 8H21 M3 16H14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  document.querySelector('.mobile-top')?.prepend(button);
  const settings = ownControl(side.querySelector('.settings'));
  const brand = side.querySelector('.sidebar-brand-toggle'), closeButton = side.querySelector('.sidebar-mobile-close');
  const backdrop = document.querySelector('.mobile-nav-backdrop');
  const home = document.createComment('shared navigation position'); side.before(home);
  let pinned = read(pinKey) === 'true';
  let hovering=false, focusWithin=false, ignoreHover=false, ignoreFocus=false;
  let drawerOpen=false, dialog=null, settingsReturnFocus=null;
  const inertState = new Map();

  function updateExpansion() {
    const expanded=pinned || (hovering && !ignoreHover) || (focusWithin && !ignoreFocus);
    root.dataset.faNavPinned=String(pinned);
    root.dataset.faNavExpanded=String(!mobile.matches && expanded);
    brand.disabled=mobile.matches;
    if (mobile.matches) {
      brand.removeAttribute('aria-expanded'); brand.setAttribute('aria-label','Football Analytics'); brand.removeAttribute('title');
    } else {
      brand.setAttribute('aria-expanded',String(expanded));
      brand.setAttribute('aria-label',pinned?'Collapse navigation':expanded?'Pin navigation open':'Expand navigation');
      brand.title=pinned?'Collapse navigation':expanded?'Keep navigation open':'Expand navigation';
    }
  }
  brand.addEventListener('click',()=>{
    if(mobile.matches)return;
    pinned=!pinned; ignoreHover=!pinned && hovering; ignoreFocus=!pinned && focusWithin;
    save(pinKey,String(pinned)); updateExpansion();
  });
  side.addEventListener('pointerenter',()=>{if(mobile.matches || !hoverCapable.matches)return;hovering=true;ignoreHover=false;updateExpansion();});
  side.addEventListener('pointerleave',()=>{hovering=false;ignoreHover=false;updateExpansion();});
  side.addEventListener('focusin',event=>{focusWithin=true;if(event.target!==brand)ignoreFocus=false;updateExpansion();});
  side.addEventListener('focusout',event=>{if(!side.contains(event.relatedTarget)){focusWithin=false;ignoreFocus=false;updateExpansion();}});
  window.addEventListener('storage',event=>{
    if(event.key===pinKey || event.key===null){pinned=read(pinKey)==='true';ignoreHover=ignoreFocus=!pinned;updateExpansion();}
    if(event.key===preferenceKey || event.key===null)applyPreferences(readPreferences());
  });
  function restoreBackground(){for(const [node,wasInert] of inertState)if(node.isConnected)node.inert=wasInert;inertState.clear();}
  function isolateDrawer(){
    for(const node of document.body.children){
      if(node===side || node===backdrop || ['SCRIPT','STYLE','LINK'].includes(node.tagName))continue;
      inertState.set(node,node.inert);node.inert=true;
    }
  }
  function closeDrawer({restoreFocus=true}={}){
    const wasOpen=drawerOpen;drawerOpen=false;restoreBackground();
    document.body.classList.remove('fa-mobile-nav-open');backdrop.hidden=true;side.classList.remove('fa-mobile-open');
    if(home.parentNode && side.parentNode!==home.parentNode)home.after(side);
    side.removeAttribute('role');side.removeAttribute('aria-modal');side.setAttribute('aria-label','Football Analytics navigation');
    button.setAttribute('aria-expanded','false');button.setAttribute('aria-label','Open navigation');updateExpansion();
    if(wasOpen && restoreFocus)(mobile.matches?button:brand).focus({preventScroll:true});
  }
  function openDrawer(){
    if(!mobile.matches || drawerOpen || dialog?.open)return;
    drawerOpen=true;hovering=false;document.body.append(side);side.classList.add('fa-mobile-open');
    side.setAttribute('role','dialog');side.setAttribute('aria-modal','true');document.body.classList.add('fa-mobile-nav-open');
    backdrop.hidden=false;button.setAttribute('aria-expanded','true');button.setAttribute('aria-label','Close navigation');
    isolateDrawer();closeButton.focus({preventScroll:true});
  }
  button.addEventListener('click',()=>drawerOpen?closeDrawer():openDrawer());
  closeButton.addEventListener('click',()=>closeDrawer());backdrop.addEventListener('click',()=>closeDrawer());
  side.querySelectorAll('.nav a').forEach(anchor=>anchor.addEventListener('click',()=>closeDrawer({restoreFocus:false})));
  function drawerStops(){return [...side.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].filter(node=>node.tabIndex>=0 && !node.disabled && !node.closest('[inert]') && node.getClientRects().length && getComputedStyle(node).visibility!=='hidden');}
  document.addEventListener('keydown',event=>{
    if(!drawerOpen)return;
    if(event.key==='Escape'){event.preventDefault();closeDrawer();return;}
    if(event.key!=='Tab')return;
    const stops=drawerStops(),first=stops[0],last=stops[stops.length-1];
    if(!first){event.preventDefault();return;}
    if(!stops.includes(document.activeElement)){event.preventDefault();first.focus();}
    else if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
  });
  mobile.addEventListener('change',()=>{if(!mobile.matches)closeDrawer();hovering=focusWithin=ignoreHover=ignoreFocus=false;updateExpansion();});
  window.addEventListener('pagehide',()=>{closeDrawer({restoreFocus:false});if(dialog?.open)dialog.close();});
  window.addEventListener('pageshow',()=>{pinned=read(pinKey)==='true';updateExpansion();});
  function readPreferences(){const base={...defaults,theme:root.dataset.faTheme||defaults.theme};try{const obj={...base,...JSON.parse(read(preferenceKey)||'{}')};obj.theme=normalizeTheme(obj.theme);return obj;}catch(_){return base;}}
  function applyPreferences(value){const key=normalizeTheme(value.theme);root.dataset.faTheme=key;root.dataset.faThemeMode=fa9Themes[key].mode;root.dataset.faDensity=value.density;root.dataset.faPlan=value.defaultPlan;root.dataset.faCurrency=value.currency;document.body.classList.toggle('theme-dark',fa9Themes[key].mode==='dark');const legacy=document.getElementById('themeSetting');if(legacy && Array.from(legacy.options).some(o=>o.value===key))legacy.value=key;}
  function fillPreferences(value){dialog.querySelector('#sharedTheme').value=normalizeTheme(value.theme);dialog.querySelector('#sharedDensity').value=value.density;dialog.querySelector('#sharedPlan').value=value.defaultPlan;dialog.querySelector('#sharedCurrency').value=value.currency;fa9Filter='all';const search=dialog.querySelector('#fa9ThemeSearch');if(search)search.value='';fa9RefreshPicker(dialog);}
  function createSettings(){
    const modal=document.createElement('dialog');modal.id='sharedSettingsModal';modal.setAttribute('aria-labelledby','sharedSettingsTitle');
    modal.innerHTML=`<header><div><small>FOOTBALL ANALYTICS</small><h2 id="sharedSettingsTitle">Settings</h2><p>Manage workspace display preferences.</p></div><button type="button" class="shared-settings-close" aria-label="Close settings" autofocus>×</button></header><div class="shared-settings-body"><fieldset class="fa9-theme-field"><legend>Colour theme</legend><span class="fa9-theme-help">Choose a colour theme for this browser.</span><div class="fa9-theme-filters" role="group" aria-label="Filter themes"><button type="button" data-fa9-filter="all" aria-pressed="true">All 50</button><button type="button" data-fa9-filter="light" aria-pressed="false">Light (46)</button><button type="button" data-fa9-filter="dark" aria-pressed="false">Dark (4)</button></div><input type="search" id="fa9ThemeSearch" class="fa9-theme-search" autocomplete="off" placeholder="Find a theme by name or colour…" aria-label="Search 50 colour themes"><div id="sharedThemeGrid" class="fa9-theme-grid" aria-label="Available themes"></div><input id="sharedTheme" type="hidden" value="ocean"><div class="fa9-theme-selection" aria-live="polite"></div></fieldset><label>Layout density<select id="sharedDensity"><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label><label>Default performance view<select id="sharedPlan"><option value="combined">Combined</option><option value="plan1">Plan 1</option><option value="plan2">Plan 2</option></select></label><label>Display currency<select id="sharedCurrency"><option value="GHS">GH₵ — Ghana cedi</option><option value="USD">$ — US dollar</option><option value="GBP">£ — Pound sterling</option><option value="EUR">€ — Euro</option></select></label><p class="shared-settings-note">The colour theme is saved in this browser. Other preferences remain local. Match records and calculations are unchanged.</p></div><footer><button type="button" class="shared-settings-reset">Reset preferences</button><span></span><button type="button" class="shared-settings-save">Save settings</button></footer>`;
    document.body.append(modal);fa9MountThemePicker(modal);
    const syncStatus=document.createElement('p');
    syncStatus.className='fa-shared-theme-message';syncStatus.setAttribute('role','status');
    syncStatus.setAttribute('aria-live','polite');
    syncStatus.style.cssText='font-size:12px;font-weight:650;line-height:1.45;margin:8px 3px;color:var(--fa9v5-text,#233b5e)';
    syncStatus.textContent=window.FAThemeSync?.getStatus()||'Checking shared theme…';
    modal.querySelector('.fa9-theme-field')?.append(syncStatus);
    window.addEventListener('fa-shared-theme-status',e=>{if(syncStatus.isConnected)syncStatus.textContent=e.detail.message;});
    modal.querySelector('.shared-settings-close').addEventListener('click',()=>modal.close());
    modal.querySelector('.shared-settings-reset').addEventListener('click',()=>{
      save(preferenceKey,JSON.stringify(defaults));applyPreferences(defaults);fillPreferences(defaults);
      if(window.FAThemeSync)void window.FAThemeSync.choose('ocean');
    });
    modal.querySelector('.shared-settings-save').addEventListener('click',()=>{
      const value={theme:modal.querySelector('#sharedTheme').value,density:modal.querySelector('#sharedDensity').value,defaultPlan:modal.querySelector('#sharedPlan').value,currency:modal.querySelector('#sharedCurrency').value};
      // Theme cards have already requested shared persistence; other settings stay device-local.
      value.theme=readPreferences().theme;
      save(preferenceKey,JSON.stringify(value));applyPreferences(value);modal.close();
    });
    modal.addEventListener('click',event=>{const r=modal.getBoundingClientRect();if(event.target===modal && (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom))modal.close();});
    modal.addEventListener('close',()=>{applyPreferences(readPreferences());document.body.classList.remove('fa-settings-open');const target=mobile.matches?button:settingsReturnFocus;if(target?.isConnected)target.focus({preventScroll:true});});
    return modal;
  }
  settings.addEventListener('click',()=>{
    settingsReturnFocus=mobile.matches?button:settings;closeDrawer({restoreFocus:false});dialog ||= createSettings();
    if(dialog.open)return;fillPreferences(readPreferences());document.body.classList.add('fa-settings-open');
    dialog.showModal();dialog.querySelector('.shared-settings-close').focus({preventScroll:true});
  });
  // Keep Overview's older embedded Settings selector compatible with all 12 palettes.
  const overviewTheme = document.getElementById('themeSetting');
  if(overviewTheme){
    overviewTheme.replaceChildren(...Object.entries(fa9Themes).map(([key,t])=>{
      const option=document.createElement('option');option.value=key;option.textContent=t.name;return option;
    }));
    overviewTheme.value=readPreferences().theme;
    overviewTheme.addEventListener('change',()=>{
      applyPreferences({...readPreferences(),theme:overviewTheme.value});
    });
    ['saveSettings','resetSettings'].forEach(id=>{
      const button=document.getElementById(id);
      if(button)button.addEventListener('click',()=>queueMicrotask(()=>{
        const p=readPreferences();
        save(preferenceKey,JSON.stringify(p));
        applyPreferences(p);
        overviewTheme.value=p.theme;
      }));
    });
  }
  window.addEventListener('fa-shared-theme-changed',e=>{
    const p={...readPreferences(),theme:e.detail.theme};applyPreferences(p);
    if(dialog?.open){dialog.querySelector('#sharedTheme').value=p.theme;fa9RefreshPicker(dialog);}
  });
  updateExpansion();applyPreferences({...readPreferences(),theme:root.dataset.faTheme||readPreferences().theme});
  requestAnimationFrame(()=>requestAnimationFrame(()=>root.classList.add('fa-nav-ready')));
})();

/* FA_BALANCED_MOTION_V2 — bounded, theme-neutral section & interaction reveals.
   No API requests, strategy logic, record edits, page navigation interception. */
(() => {
  'use strict';
  if (window.__faBalancedMotionV2) return;
  window.__faBalancedMotionV2 = true;
  const root = document.documentElement;
  const reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  if (reduced || saveData) {
    root.dataset.faMotionV2 = reduced ? 'reduced-motion' : 'save-data';
    window.FABalancedMotionV2 = {status:()=>root.dataset.faMotionV2};
    return;
  }
  const main = document.querySelector('main');
  if (!main) {root.dataset.faMotionV2 = 'no-main';return;}
  root.classList.add('fa-v2-on');
  root.dataset.faMotionV2 = 'on';
  const seen = new WeakSet();
  const pending = new WeakSet();
  const knownTabPanes = new WeakSet();
  let scanTimer = 0, scans = 0, destroyed = false;
  const heroQuery = [
    '.overview-blue-banner','.blue-matches-banner','.analytics-unified-banner',
    '.lifecycle-overview','.spm-hero','.emerging-hero',
    '.plan1-blue-hero','.plan2-blue-hero','header.hero','.data-hero',
    '.strategy-detail-hero','.strategy-detail-overview',
    '.combo-detail-blue-banner','.combination-detail-header',
    '.sr-push-dashboard'
  ].join(',');
  const cardQuery = [
    '.kpi-grid > .kpi','.matches-kpi-panel .kpi',
    '.analytics-summary .analytics-net-card','.analytics-summary .analytics-support-card',
    '.fa4-overview-kpis > .kpi','.emerging-kpis .em-kpi',
    '.plan1-kpis .kpi','.plan2-kpis .kpi',
    '.kpis > .kpi','.combo-detail-kpis > .kpi',
    '.performance-ledger dl > div','.plan2-summary > .plan2-route-card',
    '.data-hero-stats > .data-hero-stat','.sr-push-stat',
    '.strategy-performance-rows > div','.status > .stat','.status > .status-card',
    '.financial-stat','.an-risk-tile','.compare-card','.dn-analysis-tile',
    '.dn-reference-card','.strategy-insight-metric','.strategy-insight-grid > *',
    '.lifecycle-node','.qualification-card'
  ].join(',');
  const panelQuery = [
    'main > section','main > article','main > .panel','main > .records-section',
    'main > .content-grid','main > .grid','main > .two-col',
    'main > .analytics-section-heading','main > .analytics-settlement-strip',
    'main > .compare-grid','main > .analytics-risk-insights',
    'main > .plan1-controls-row','main > .plan2-controls-row',
    'main > .strategy-analysis-bar','main > .lower-grid',
    'main > .dn-section-head','main > .dn-research-grid',
    'main > .dn-quality-grid','main > .dn-guide-grid',
    'main > .dn-current-reference','main > .dn-guide-links',
    '#overviewView .panel','#strategiesListView > .panel',
    '#strategiesListView .fa4-tabs','#strategiesListView .lifecycle-steps',
    '#strategiesListView .spm-content','#strategiesListView #emergingStrategyLab',
    '#combinationDetailView .combo-detail-kpis',
    '#combinationDetailView .panel','#combinationDetailView .combo-detail-blue-banner',
    'main > .strategy-detail-overview',
    '.analytics-risk-insights .an-risk-panel',
    '.strategy-insight-panel', '.plan-trend-panel',
    '.dn-panel','.doc-section','.analytics-workspaces',
    '.sr-push-dashboard','.scan-report','.sr-push-cards',
    '.strategy-graph-panel','.strategy-match-panel',
    '.analytics-section-heading','.strategy-analysis-bar'
  ].join(',');
  // Animate chart CONTAINERS, not SVG icons or every path. Supports dynamic
  // canvas/SVG/HTML graphs without interfering with their rendering functions.
  const chartQuery = [
    '#analyticsCombinedTrend .analytics-trend-chart',
    '#analyticsCombinedTrend .analytics-trend-chart-col',
    '.an-risk-chart-wrap','.chart-area',
    '#planPerformanceTrend .plan-trend-chart',
    '#strategyPerformanceGraph .strategy-chart-plot',
    '.strategy-drawdown-chart','.strategy-wfe-fold-chart',
    '.strategy-insight-chart', '.plan-trend-chart-column',
    '.strategy-chart-column', '.strategy-graph-layout'
  ].join(',');
  const tabQuery = [
    '[role="tabpanel"]','.detail-tab-panel',
    '.fa3-tab-panel','.fa4-tab-panel',
    '.analytics-workspace-panel',
    '#combinationDetailView',
    '#settingsView', '#overviewView',
    '#monthlyPnlDetails', '#filteredRegistryPanel',
    '#completeRegistryPanel'
  ].join(',');
  const tabTriggerQuery = [
    '[role="tab"]','.fa4-tabs button','.fa3-tab',
    '.plan-tab','[data-tab]','[data-view]',
    '.analytics-workspaces button',
    '.analytics-workspace-card','.detail-tabs button',
    '.analytics-trend-period', '.plan-trend-period',
    '.strategy-period-btn','[aria-controls]'
  ].join(',');
  const dialogQuery = [
    'dialog[open]','[role="dialog"]',
    '.modal:not(.hidden):not([hidden])',
    '.edit-modal:not(.hidden):not([hidden])',
    '.modal-backdrop:not(.hidden):not([hidden]) .modal',
    '#sharedSettingsModal[open]'
  ].join(',');
  function visible(el) {
    if (!el || !el.isConnected || el.closest('[hidden],[inert],[aria-hidden="true"],.hidden')) return false;
    let n = el;
    for (let depth=0;n && depth<5;depth++,n=n.parentElement) {
      const s=getComputedStyle(n);
      if(s.display==='none'||s.visibility==='hidden')return false;
    }
    return el.getClientRects().length>0;
  }
  function play(el,kind,delay=0,{replay=false}={}) {
    if(!visible(el) || pending.has(el) || (seen.has(el) && !replay))return;
    if(replay && !seen.has(el))replay=false;
    pending.add(el);
    el.classList.add('fa-v2-'+kind);
    el.style.setProperty('--fa-v2-delay', Math.min(620,Math.max(0,delay))+'ms');
    // Enter classes are assigned only when visible, never hidden in the DOM.
    if(io && !replay) io.observe(el);
    else trigger(el);
  }
  function trigger(el) {
    if(!el.isConnected || !visible(el)) {pending.delete(el);return;}
    if(io)io.unobserve(el);
    pending.delete(el);seen.add(el);
    el.classList.remove('fa-v2-enter');
    // Reflow only on deliberate tab replay, not for every row/section.
    if(el.dataset.faV2Played==='yes')void el.offsetWidth;
    el.dataset.faV2Played='yes';
    el.classList.add('fa-v2-enter');
  }
  const io = typeof IntersectionObserver==='function'
    ? new IntersectionObserver(entries=>{
        for(const entry of entries)if(entry.isIntersecting)trigger(entry.target);
      },{threshold:0.02,rootMargin:'0px 0px -3% 0px'}) : null;
  // Releasing the animation after its final frame restores normal hover/transform.
  document.addEventListener('animationend',e=>{
    const el=e.target;
    if(el?.classList?.contains('fa-v2-enter'))el.classList.remove('fa-v2-enter');
  },true);
  // Coordinate each group: hero first, KPIs second, sections third,
  // charts/table rows last. Bound delays so content never waits indefinitely.
  function choreography(kind,index) {
    const base={hero:0,card:135,panel:240,chart:330,'tab-content':75};
    const step={hero:90,card:105,panel:75,chart:90,'tab-content':0};
    return Math.min(620,(base[kind]??160)+(index%4)*(step[kind]??70));
  }
  function collect(selector,kind,max=90) {
    let i=0;
    for(const el of main.querySelectorAll(selector)){
      if(i>=max)break;
      if(!visible(el))continue;
      play(el,kind,choreography(kind,i));
      i++;
    }
  }
  function rows() {
    let tables=0;
    for(const table of main.querySelectorAll('table')) {
      if(tables>=12)break;
      if(!visible(table))continue;
      const body=table.tBodies && table.tBodies[0];
      if(!body)continue;
      tables++;
      Array.from(body.rows).slice(0,8).forEach((row,i)=>play(row,'row',220+i*55));
    }
  }
  function scan() {
    if(destroyed||document.visibilityState==='hidden')return;
    scans++;
    collect(heroQuery,'hero',12);
    collect(cardQuery,'card',110);
    collect(panelQuery,'panel',110);
    collect(chartQuery,'chart',40);
    rows();
    for(const el of main.querySelectorAll(tabQuery)){
      knownTabPanes.add(el);
      if(visible(el))play(el,'tab-content',0);
    }
    dialogs();
  }
  function dialogs(){
    for(const el of document.querySelectorAll(dialogQuery))if(visible(el))play(el,'dialog',0);
  }
  function schedule(ms=90) {
    if(destroyed)return;
    clearTimeout(scanTimer);
    scanTimer=setTimeout(()=>requestAnimationFrame(scan),ms);
  }
  // Visible tab content replays on explicit user interactions; initial page
  // panels do not repeatedly bounce during background API refreshes.
  function tabInteraction(target) {
    const triggerNode=target.closest(tabTriggerQuery);
    if(!triggerNode)return;
    setTimeout(()=>{
      for(const el of main.querySelectorAll(tabQuery)){
        if(!visible(el) || !knownTabPanes.has(el))continue;
        play(el,'tab-content',75,{replay:true});
      }
      schedule(60);
    },115);
  }
  const onClick=e=>{
    const target=e.target?.nodeType===1?e.target:e.target?.parentElement;
    if(!target)return;
    tabInteraction(target);
    if(target.closest('button,[aria-expanded],summary,.modal'))setTimeout(dialogs,95);
  };
  document.addEventListener('click',onClick,{passive:true});
  document.addEventListener('change',e=>{
    const target=e.target;
    if(target?.matches?.('select,[role="tab"],[data-tab]'))schedule(100);
  },{passive:true});
  // DOM additions (including newly created charts) and real visibility changes.
  // Ignore this layer's own class changes so the observer cannot self-loop.
  const normalClass=x=>String(typeof x==='string'?x:'').split(/\s+/).filter(c=>c&&!c.startsWith('fa-v2-')).sort().join(' ');
  const mutationRelevant=m=>{
    if(m.type==='childList')return [...m.addedNodes].some(n=>n.nodeType===1 &&
      (n.matches?.('section,article,table,tbody,tr,canvas,svg,.panel,.kpi,.modal,[role="tabpanel"],div')||
       n.querySelector?.('section,table,.panel,canvas,svg')));
    if(m.attributeName==='class' && normalClass(m.oldValue)===normalClass(m.target.className))return false;
    return m.target.matches?.('section,div,article,dialog,.panel,[role="tabpanel"],.modal,[hidden],[aria-hidden]')||false;
  };
  const mo=new MutationObserver(mutations=>{
    if(mutations.some(mutationRelevant))schedule(130);
  });
  mo.observe(main,{subtree:true,childList:true,attributes:true,attributeOldValue:true,
    attributeFilter:['class','style','hidden','aria-hidden','aria-selected','open']});
  const bodyMo=new MutationObserver(mutations=>{
    if(mutations.some(m=>[...m.addedNodes].some(n=>n.nodeType===1 &&
      (n.matches?.('dialog,.modal,[role="dialog"]')||n.querySelector?.('dialog,.modal,[role="dialog"]')))))
      setTimeout(dialogs,90);
  });
  bodyMo.observe(document.body,{childList:true});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule(100)});
  window.addEventListener('pageshow',()=>schedule(130));
  window.addEventListener('pagehide',()=>{clearTimeout(scanTimer);mo.disconnect();bodyMo.disconnect();io?.disconnect();destroyed=true;},{once:true});
  window.FABalancedMotionV2={status:()=>root.dataset.faMotionV2,rescan:()=>schedule(0),stats:()=>({scans})};
  requestAnimationFrame(scan);
  setTimeout(scan,450);setTimeout(scan,1250);
})();
/* FA_BALANCED_MOTION_SMOOTH_V3 */
/* END FA_BALANCED_MOTION_V2 */

/* FA_GLOBAL_HARD_REFRESH_V1
 * Shared, cache-bypassing UI refresh. Do not delete offline snapshots, IndexedDB
 * drafts, theme choices, or application data. Installed by the shared sidebar.
 */
(() => {
  'use strict';
  if (document.getElementById('faHardRefreshButton')) return;

  // FA_HARD_REFRESH_TAB_STATE_V1: one-use, per-window handoff for the exact page.
  // Only navigation tabs are replayed; never form buttons, review actions or data writes.
  const tabHandoffKey = 'fa-hard-refresh-tab-state-v1';
  const tabGroupSelector = '[role="tablist"],#fa4Tabs';
  const tabButtonSelector = 'button[role="tab"],button[data-fa4-go]';
  const pageIdentity = url => {
    const clean = new URL(url.href);
    clean.searchParams.delete('fa_hard_refresh');
    clean.searchParams.delete('fa_offline_probe');
    return clean.pathname + clean.search + clean.hash;
  };
  const groupKey = group => group.id ? 'id:' + group.id :
    (group.getAttribute('aria-label') ? 'label:' + group.getAttribute('aria-label') : '');
  const buttonKey = button => {
    if (button.id) return 'id:' + button.id;
    for (const attr of ['data-fa6-go','data-fa4-go','data-tab','data-tab-key']) {
      if (button.hasAttribute(attr)) return attr + ':' + button.getAttribute(attr);
    }
    return button.hasAttribute('aria-controls') ? 'panel:' + button.getAttribute('aria-controls') : '';
  };
  const groupButtons = group => [...group.querySelectorAll(tabButtonSelector)]
    .filter(button => button.closest(tabGroupSelector) === group && button.type === 'button');
  const visible = element => element.getClientRects().length > 0 && !element.closest('[hidden],[inert],[aria-hidden="true"]');
  function rememberTabs(target) {
    try {
      const tabs = [];
      for (const group of document.querySelectorAll(tabGroupSelector)) {
        if (!visible(group)) continue;
        const buttons = groupButtons(group);
        const active = buttons.filter(button => button.getAttribute('aria-selected') === 'true');
        const g = groupKey(group), b = active.length === 1 ? buttonKey(active[0]) : '';
        if (g && b && buttons.filter(button => buttonKey(button) === b).length === 1) tabs.push({group:g,button:b});
      }
      if (tabs.length) sessionStorage.setItem(tabHandoffKey, JSON.stringify({
        marker:target.searchParams.get('fa_hard_refresh'), page:pageIdentity(target), tabs
      }));
      else sessionStorage.removeItem(tabHandoffKey);
    } catch (_) { /* Refresh remains usable where session storage is unavailable. */ }
  }
  function restoreTabs(loaded) {
    if (!loaded.searchParams.has('fa_hard_refresh')) return;
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(tabHandoffKey) || 'null');
      sessionStorage.removeItem(tabHandoffKey);
    } catch (_) { return; }
    if (!saved || saved.marker !== loaded.searchParams.get('fa_hard_refresh') ||
        saved.page !== pageIdentity(loaded) || !Array.isArray(saved.tabs)) return;
    const restore = () => {
      for (const item of saved.tabs) {
        if (!item || typeof item.group !== 'string' || typeof item.button !== 'string') continue;
        const groups = [...document.querySelectorAll(tabGroupSelector)].filter(group => groupKey(group) === item.group);
        if (groups.length !== 1 || !visible(groups[0])) continue;
        const buttons = groupButtons(groups[0]).filter(button => buttonKey(button) === item.button);
        if (buttons.length !== 1) continue;
        const button = buttons[0];
        if (!button.disabled && visible(button) && button.getAttribute('aria-selected') !== 'true') button.click();
      }
    };
    // Existing workspace initializers run synchronously at DOMContentLoaded.
    // Run after them, not before they set their default tab.
    const schedule = () => setTimeout(restore, 0);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule, {once:true});
    else schedule();
  }

  // Clean up the transient cache-bypass markers after a successful reload,
  // preserving page-specific query parameters and hashes.
  try {
    const loaded = new URL(window.location.href);
    restoreTabs(loaded);
    if (loaded.searchParams.has('fa_hard_refresh')) {
      loaded.searchParams.delete('fa_hard_refresh');
      loaded.searchParams.delete('fa_offline_probe');
      window.history.replaceState(window.history.state, '', loaded.pathname + loaded.search + loaded.hash);
    }
  } catch (_) {}

  const button = document.createElement('button');
  return;
  button.type = 'button';
  button.className = 'fa-global-hard-refresh';
  button.title = 'Hard refresh all application pages and UI files';
  button.setAttribute('aria-label', 'Hard refresh all application pages and update UI caches');
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.4 6.1"/><path d="M20 4v7h-7"/></svg>';

  const notice = document.createElement('div');
  notice.id = 'faHardRefreshStatus';
  notice.className = 'fa-global-hard-refresh-status';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  notice.hidden = true;
  document.body.append(button, notice);
  let busy = false, formEdited = false;
  const signalEdit = event => {
    if (event.isTrusted && event.target?.closest?.('form,[contenteditable="true"],[role="dialog"]')) formEdited = true;
  };
  document.addEventListener('input', signalEdit, true);
  document.addEventListener('change', signalEdit, true);
  document.addEventListener('submit', () => { formEdited = false; }, true);

  function show(message, failed = false) {
    notice.textContent = message;
    notice.dataset.error = failed ? 'true' : 'false';
    notice.hidden = false;
  }

  const sameOrigin = input => {
    const url = new URL(input, window.location.href);
    return url.origin === window.location.origin && ['http:', 'https:'].includes(url.protocol) ? url : null;
  };
  const probe = original => {
    const url = new URL(original.href);
    url.searchParams.set('fa_offline_probe', '1'); // Existing service worker's direct-network bypass.
    url.searchParams.set('fa_hard_refresh', String(Date.now()));
    return url;
  };
  async function freshResponse(url, kind) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(probe(url).href, {
        cache: 'no-store', credentials: 'same-origin', signal: controller.signal
      });
      const type = String(response.headers.get('Content-Type') || '').toLowerCase();
      if (!response.ok || new URL(response.url).origin !== location.origin ||
          (kind === 'html' && !type.includes('text/html')) ||
          (kind === 'js' && !type.includes('javascript')) ||
          (kind === 'css' && !type.includes('text/css'))) {
        throw new Error('The desktop did not return a valid updated ' + kind.toUpperCase() + ' file.');
      }
      return response;
    } finally { clearTimeout(timer); }
  }

  function collectAssets(documentNodes, found, baseURL = window.location.href) {
    for (const el of documentNodes.querySelectorAll('script[src],link[rel="stylesheet"][href]')) {
      const href = el.getAttribute(el.tagName === 'SCRIPT' ? 'src' : 'href');
      if (!href) continue;
      let url;
      try { url = sameOrigin(new URL(href, baseURL).href); } catch (_) { continue; }
      if (!url) continue;
      const kind = /\.js$/i.test(url.pathname) ? 'js' : /\.css$/i.test(url.pathname) ? 'css' : null;
      if (kind) found.set(url.href, {url, kind});
    }
  }

  // FA_ALL_PAGE_HARD_REFRESH_V1: same GET-only page routes as the server and offline worker.
  const refreshPagePaths = Object.freeze(['/', '/index.html', '/overview', '/matches', '/analytics', '/official-predictions', '/strategies', '/plan1', '/plan2', '/plan3', '/data-notes', '/soccerrating-importer', '/strategy-match-details', '/strategy-match-details.html']);

  async function refresh() {
    if (busy) return;
    if (formEdited && !window.confirm('You may have unsaved form edits. Refreshing will reload this page. Continue?')) return;
    busy = true;
    button.disabled = true;
    button.classList.add('fa-hard-refresh-busy');
    button.setAttribute('aria-busy', 'true');
    show('Checking the connection and updating all application pages…');

    try {
      const pageURL = sameOrigin(window.location.href);
      if (!pageURL) throw new Error('This page cannot be refreshed from the desktop.');

      // Fetch every page without executing its scripts or starting its data workers.
      // Do not touch any shell entry until all page and asset responses are verified.
      const assets = new Map();
      collectAssets(document, assets, pageURL.href);
      const freshFiles = [];
      const paths = [...new Set([...refreshPagePaths, pageURL.pathname])];
      for (let i = 0; i < paths.length; i += 4) {
        const batch = await Promise.all(paths.slice(i, i + 4).map(async path => {
          const url = new URL(path, location.origin);
          const response = await freshResponse(url, 'html');
          const parsed = new DOMParser().parseFromString(await response.clone().text(), 'text/html');
          if (!parsed.querySelector('#footballAnalyticsSidebar')) {
            throw new Error('Invalid application page: ' + path);
          }
          collectAssets(parsed, assets, url.href);
          return {url, response, kind: 'html'};
        }));
        freshFiles.push(...batch);
        show('Verified ' + freshFiles.length + ' of ' + paths.length + ' page URLs…');
      }

      const pending = [...assets.values()];
      for (let i = 0; i < pending.length; i += 4) {
        const batch = await Promise.all(pending.slice(i, i + 4).map(async entry =>
          ({...entry, response: await freshResponse(entry.url, entry.kind)})));
        freshFiles.push(...batch);
        show('Updating shared UI files (' + Math.min(i + 4, pending.length) + '/' + pending.length + ')…');
      }

      // Replace only this application's cached HTML/JS/CSS shell responses.
      // Never delete the cached match/health snapshots, logo caches or IndexedDB drafts.
      if ('caches' in window) {
        const keys = (await caches.keys()).filter(name =>
          name.startsWith('fa-offline-shell-') || name.startsWith('football-analytics-shell-'));
        for (const name of keys) {
          const cache = await caches.open(name);
          for (const item of freshFiles) {
            await cache.put(item.url.href, item.response.clone());
            // The worker uses the pathname as its offline fallback key and
            // versioned ?v= URLs as exact stylesheet/script keys.
            const canonical = new URL(item.url.pathname, location.origin);
            if (item.url.href !== canonical.href) await cache.put(canonical.href, item.response.clone());
          }
        }
      }

      show('All application pages verified. Reloading your current view…');
      const target = new URL(window.location.href);
      target.searchParams.set('fa_offline_probe', '1');
      target.searchParams.set('fa_hard_refresh', String(Date.now()));
      rememberTabs(target);
      if(window.FAPanel)parent.location.replace(target.href);else window.location.replace(target.href);
    } catch (error) {
      show('Full application refresh not completed: ' + String(error?.message || error) + ' Your offline data is unchanged.', true);
      busy = false;
      button.disabled = false;
      button.classList.remove('fa-hard-refresh-busy');
      button.removeAttribute('aria-busy');
    }
  }

  button.addEventListener('click', refresh);
  window.FAHardRefresh = { refresh };
})();

/* FA_GLOBAL_HARD_REFRESH_BANNER_V2
 * Mount the ONE existing hard-refresh control inside each page's primary
 * themed banner. All cache-bypassing logic and offline-draft safeguards
 * remain in FA_GLOBAL_HARD_REFRESH_V1 above; this changes location only.
 */
(() => {
 'use strict';
 const button=document.getElementById('faHardRefreshButton');
 if(!button)return;
 const route=location.pathname;
 const selectors={
  '/':'#overviewView > header.overview-blue-banner',
  '/overview':'#overviewView > header.overview-blue-banner',
  '/index.html':'#overviewView > header.overview-blue-banner',
  '/matches':'header.blue-matches-banner',
  '/analytics':'.analytics-unified-banner',
  '/official-predictions':'.analytics-unified-banner',
  '/strategies':'header.page-head.fa-unify-hero',
  '/plan1':'.plan1-blue-hero',
  '/plan2':'.plan2-blue-hero', '/plan3':'.plan1-blue-hero',
  '/data-notes':'.data-hero',
  '/soccerrating-importer':'header.hero',
  '/strategy-match-details':'.strategy-detail-hero',
  '/strategy-match-details.html':'.strategy-detail-hero'
 };
 const selector=selectors[route];
 if(!selector)return;
 let observer=null;
 const mount=()=>{
   const banner=document.querySelector(selector);
   if(!banner)return false;
   banner.classList.add('fa-hard-refresh-banner-host');
   banner.dataset.faHardRefreshBanner=route;
   if(button.parentNode!==banner)banner.appendChild(button);
   if(observer){observer.disconnect();observer=null;}
   return true;
 };
 if(!mount()){
   observer=new MutationObserver(mount);
   observer.observe(document.body,{subtree:true,childList:true});
   window.addEventListener('load',mount,{once:true});
   setTimeout(()=>{mount();if(observer){observer.disconnect();observer=null;}},6000);
 }
})();


/* FA_PREMIUM_DESKTOP_CURSOR_V1 — rounded native cursor family, local UI only. */
(() => {
 'use strict';
 if(window.__faPremiumDesktopCursorV1)return;
 window.__faPremiumDesktopCursorV1=true;
 const root=document.documentElement;
 const media=matchMedia('(hover: hover) and (pointer: fine)');
 const contrast=matchMedia('(forced-colors: active)');
 let active=null, last=null, previous=null, applied='', palette='', family={}, lastCheck=0;
 const known=new Set(['default','pointer','text','vertical-text','crosshair','cell','move','all-scroll','grab','grabbing','ew-resize','e-resize','w-resize','col-resize','ns-resize','n-resize','s-resize','row-resize','nwse-resize','nw-resize','se-resize','nesw-resize','ne-resize','sw-resize','not-allowed','no-drop','wait','progress']);
 const defs={
  default:['M5 3 Q3 2 3 5 L3 24 Q3 28 6 26 L12 21 Q13 20 14 22 L19 29 Q21 31 24 29 Q27 27 25 24 L20 17 Q19 16 21 16 L27 15 Q30 15 28 12 Z',4,3],
  pointer:['M10 17 L10 5 Q10 2 13 2 Q16 2 16 5 L16 13 Q18 10 20 13 Q23 11 25 15 Q29 14 29 18 L29 22 Q28 29 22 30 L15 30 Q11 29 8 24 L4 19 Q2 16 5 14 Q7 13 10 17 Z',13,3],
  text:['M9 5 H23 M16 5 V27 M9 27 H23',16,16,true],
  'vertical-text':['M5 9 V23 M5 16 H27 M27 9 V23',16,16,true],
  crosshair:['M16 4 V12 M16 20 V28 M4 16 H12 M20 16 H28',16,16,true],
  cell:['M16 4 V28 M4 16 H28',16,16,true],
  move:['M16 3 V29 M3 16 H29 M12 7 L16 3 L20 7 M12 25 L16 29 L20 25 M7 12 L3 16 L7 20 M25 12 L29 16 L25 20',16,16,true],
  grab:['M9 17 L9 9 Q9 6 12 6 Q14 6 14 9 V5 Q14 2 17 2 Q20 2 20 5 V9 Q24 6 25 10 V13 Q29 11 29 16 V22 Q28 30 20 30 H15 Q10 29 7 23 L4 18 Q3 15 6 15 Z',16,16],
  grabbing:['M7 13 Q7 9 11 9 Q12 5 16 7 Q20 5 23 9 Q29 8 29 15 V21 Q27 30 19 30 H14 Q8 28 5 21 L3 17 Q2 13 7 13 Z',16,16],
  'ew-resize':['M4 16 H28 M10 10 L4 16 L10 22 M22 10 L28 16 L22 22',16,16,true],
  'ns-resize':['M16 4 V28 M10 10 L16 4 L22 10 M10 22 L16 28 L22 22',16,16,true],
  'nwse-resize':['M6 6 L26 26 M6 13 V6 H13 M19 26 H26 V19',16,16,true],
  'nesw-resize':['M26 6 L6 26 M19 6 H26 V13 M6 19 V26 H13',16,16,true],
  'not-allowed':['M16 4 A12 12 0 1 1 15.99 4 M8 8 L24 24',16,16,true],
  wait:['M26 10 A12 12 0 1 1 17 4',16,16,true],
  progress:['M3 2 Q2 1 2 4 L2 20 Q2 23 5 21 L10 17 L15 23 Q17 25 19 23 L14 15 L22 14 Q24 13 22 11 Z M25 19 A5 5 0 1 1 21 19',3,2]
 };
 const alias={'all-scroll':'move','e-resize':'ew-resize','w-resize':'ew-resize','col-resize':'ew-resize','n-resize':'ns-resize','s-resize':'ns-resize','row-resize':'ns-resize','nw-resize':'nwse-resize','se-resize':'nwse-resize','ne-resize':'nesw-resize','sw-resize':'nesw-resize','no-drop':'not-allowed'};
 function enabled(){return media.matches&&!contrast.matches;}
 function makeFamily(){
  const theme=getComputedStyle(root).getPropertyValue('--fa9v5-accent').trim();
  const probe=document.createElement('canvas').getContext('2d');
  probe.fillStyle='#79465f'; if(theme)probe.fillStyle=theme;
  const colour=probe.fillStyle;
  if(colour===palette&&Object.keys(family).length)return;
  const next={};
  for(const [name,[d,x,y,line]] of Object.entries(defs)){
   const canvas=document.createElement('canvas');canvas.width=20;canvas.height=20;
   const ctx=canvas.getContext('2d');ctx.scale(20/34,20/34);ctx.translate(1,1);
   const path=new Path2D(d);ctx.lineJoin='round';ctx.lineCap='round';
   const gradient=ctx.createLinearGradient(0,0,28,31);
   gradient.addColorStop(0,colour);gradient.addColorStop(1,colour);
   // Thin dark exterior keeps the white outline legible on pale themes.
   ctx.strokeStyle='rgba(30,24,35,.65)';ctx.lineWidth=line?6.4:3.8;ctx.stroke(path);
   ctx.strokeStyle='#ffffff';ctx.lineWidth=line?5.1:2.8;ctx.stroke(path);
   ctx.fillStyle=gradient;ctx.strokeStyle=gradient;ctx.lineWidth=line?2.8:.6;
   if(line)ctx.stroke(path);else{ctx.fill(path);ctx.stroke(path);}
   next[name]='url("'+canvas.toDataURL('image/png')+'") '+Math.round((x+1)*20/34)+' '+Math.round((y+1)*20/34);
  }
  family=next;palette=colour;
 }
 function restore(){
  if(active&&previous&&active.style.getPropertyValue('cursor')===applied){
   if(previous.value)active.style.setProperty('cursor',previous.value,previous.priority);
   else active.style.removeProperty('cursor');
  }
  active=null;previous=null;applied='';
 }
 function nativeKind(el){
  const value=getComputedStyle(el).cursor;
  // Preserve existing custom images, hidden cursors and specialized native modes.
  if(value!=='auto'&&!known.has(value))return null;
  if(value==='wait'||value==='progress')return value;
  if(el.closest(':disabled,[aria-disabled="true"],[inert]'))return 'not-allowed';
  if(value!=='auto'&&value!=='default')return value;
  const edit=el.closest('textarea,input,[contenteditable]');
  if(edit&&(edit.matches('textarea,[contenteditable]:not([contenteditable="false"])')||
    edit.matches('input:not([type]),input[type="text"],input[type="search"],input[type="email"],input[type="url"],input[type="tel"],input[type="password"],input[type="number"]')))return 'text';
  if(value==='auto'&&el.closest('a[href],button,summary,label[for],select,[role="button"],[role="link"],input[type="checkbox"],input[type="radio"],input[type="button"],input[type="submit"]'))return 'pointer';
  return 'default';
 }
 function update(el){
  restore();
  if(!enabled()||!(el instanceof Element)||!el.isConnected||!el.style)return;
  makeFamily();
  const kind=nativeKind(el);
  const source=kind&&family[alias[kind]||kind];
  if(!source)return;
  previous={value:el.style.getPropertyValue('cursor'),priority:el.style.getPropertyPriority('cursor')};
  active=el;el.style.setProperty('cursor',source+', '+kind,'important');
  applied=el.style.getPropertyValue('cursor');
 }
 function pointer(e){
  if(e.pointerType!=='mouse'){last=null;restore();return;}
  const el=e.target;
  if(el!==last||performance.now()-lastCheck>250){
   last=el;lastCheck=performance.now();update(el);
  }
 }
 function refresh(){if(!enabled()){last=null;restore();return;}if(last?.isConnected)update(last);}
 document.addEventListener('pointerover',pointer,true);
 document.addEventListener('pointermove',pointer,{capture:true,passive:true});
 document.addEventListener('pointerdown',pointer,true);
 document.addEventListener('pointerup',pointer,true);
 document.addEventListener('pointerout',e=>{if(!e.relatedTarget){last=null;restore();}},true);
 window.addEventListener('blur',()=>{last=null;restore();});
 window.addEventListener('pagehide',()=>{last=null;restore();});
 media.addEventListener('change',refresh);contrast.addEventListener('change',refresh);
 window.addEventListener('fa-shared-theme-changed',refresh);
 new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['data-fa-theme','data-fa-theme-mode']});
})();




/* FA_COMPACT_PAGE_SCROLL_V1 — one theme-aware document scroll control. */
(function(){
 'use strict';
 function mount(){
  if(document.getElementById('fa-page-scroll-control'))return;
  const root=document.documentElement;
  const style=document.createElement('style');
  style.id='fa-page-scroll-style';
  style.textContent=
   '#fa-page-scroll-control{position:fixed!important;right:max(10px,env(safe-area-inset-right))!important;bottom:max(10px,env(safe-area-inset-bottom))!important;z-index:800!important;display:grid!important;place-items:center!important;width:40px!important;height:40px!important;padding:0!important;margin:0!important;border:0!important;background:transparent!important;box-shadow:none!important;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}' +
   '#fa-page-scroll-control[hidden],body.fa-mobile-nav-open #fa-page-scroll-control{display:none!important;}' +
   '#fa-page-scroll-control .fa-scroll-face{display:grid;place-items:center;box-sizing:border-box;width:30px;height:30px;border-radius:8px;background:var(--fa9v5-accent,#165ca7);color:var(--fa9v5-onHero,#fff);box-shadow:0 3px 9px color-mix(in srgb,var(--fa9v5-accent,#165ca7) 24%,transparent);pointer-events:none;}' +
   '#fa-page-scroll-control svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round;pointer-events:none;}' +
   '#fa-page-scroll-control[data-direction="up"] svg{transform:rotate(180deg);}' +
   '#fa-page-scroll-control:focus-visible{outline:2px solid var(--fa9v5-accent,#165ca7);outline-offset:1px;border-radius:10px;}' +
   '@media(hover:hover) and (pointer:fine){#fa-page-scroll-control:hover .fa-scroll-face{filter:brightness(.93);}}' +
   '@media(max-width:760px),(pointer:coarse){#fa-page-scroll-control{width:44px!important;height:44px!important;right:max(8px,env(safe-area-inset-right))!important;bottom:max(8px,env(safe-area-inset-bottom))!important;}#fa-page-scroll-control .fa-scroll-face{width:34px;height:34px;border-radius:9px;}#fa-page-scroll-control svg{width:19px;height:19px;}}' +
   '@media print{#fa-page-scroll-control{display:none!important;}}';
  document.head.append(style);
  const button=document.createElement('button');
  button.id='fa-page-scroll-control';button.type='button';button.hidden=true;
  button.innerHTML='<span class="fa-scroll-face" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 7 6 6 6-6m-12 6 6 6 6-6"/></svg></span>';
  document.body.append(button);
  let queued=false;
  function update(){
   queued=false;
   const scroller=document.scrollingElement||root;
   const range=Math.max(0,scroller.scrollHeight-scroller.clientHeight);
   const pos=Math.max(0,scroller.scrollTop);
   const blocked=Array.from(document.querySelectorAll('dialog[open],.modal-backdrop.open,#modalBackdrop.open,[aria-modal="true"]:not([hidden])')).some(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden');
   button.hidden=range<=4||blocked;
   const direction=pos>4?'up':'down';
   if(button.dataset.direction!==direction){
    button.dataset.direction=direction;
    const label=direction==='up'?'Scroll to top':'Scroll to bottom';
    button.setAttribute('aria-label',label);button.title=label;
   }
  }
  function schedule(){if(!queued){queued=true;requestAnimationFrame(update);}}
  button.addEventListener('click',()=>{
   update();if(button.hidden)return;
   const scroller=document.scrollingElement||root;
   const top=button.dataset.direction==='up'?0:Math.max(0,scroller.scrollHeight-scroller.clientHeight);
   window.scrollTo({top,left:window.scrollX,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  });
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule,{passive:true});
  window.addEventListener('pageshow',schedule);
  window.addEventListener('fa:matches-loaded',schedule);
  document.addEventListener('toggle',schedule,true);
  if(typeof ResizeObserver==='function'){
   const observer=new ResizeObserver(schedule);observer.observe(root);observer.observe(document.body);
  }
  // Recheck visibility when an existing modal, tab or detail view changes.
  new MutationObserver(records=>{
   if(records.some(r=>r.target!==button&&!button.contains(r.target)))schedule();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','class','open','aria-modal','style']});
  update();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
