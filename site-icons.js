'use strict';

// Addresses below identify vendor artwork, never shortcut data. An origin may
// host more than one product, so only recognized public routes share a mark.
const LTIcons = (() => {
  const cache = new Map();
  let defaultIcon;
  const week = 7 * 86400000, retry = 6 * 3600000;
  const google = 'https://www.gstatic.com/';
  const product = google + 'images/branding/product/2x/';
  const artwork = new Map(Object.entries({
    'chatgpt.com': [
      'https://chatgpt.com/cdn/assets/startup-v2/optimized/assets/favicon-180x180.9e0103ce69.png',
      'https://cdn.oaistatic.com/assets/apple-touch-icon-mz9nytnj.webp', 'https://openai.com/apple-icon.png'],
    'flow.google.com': [512,192].map(size => google+'aitestkitchen/website/flow/favicon/flow_icon_'+size+'.png'),
    'gemini.google.com': [google+'lamda/images/gemini_sparkle_4g_512_lt_f94943af3be039176192d.png'],
    'mail.google.com': [product+'gmail_2020q4_96dp.png'],
    'drive.google.com': [product+'drive_2020q4_96dp.png'],
    'tasks.google.com': [product+'tasks_96dp.png'],
    'jules.google.com': [google+'labs-code/code-app/favicon-48x48.png'],
    'aistudio.google.com': [google+'images/branding/productlogos/ai_studio/v1/web-512dp/logo_ai_studio_color_1x_web_512dp.png'],
    'notebooklm.google.com': [google+'tailwind/_/static/branding/v6/light_mode/favicon/favicon.svg'],
    'youtube.com': [google+'images/branding/productlogos/youtube/v9/192px.svg','https://www.youtube.com/s/desktop/edd99d59/img/favicon_144x144.png'],
    'whatsapp.com': ['https://static.whatsapp.net/rsrc.php/y1/r/FJbTMJqMap7.svg','https://web.whatsapp.com/apple-touch-icon.png'],
    'discord.com': ['https://cdn.prod.website-files.com/6257adef93867e50d84d30e2/6266bc493fb42d4e27bb8393_847541504914fd33810e70a0ea73177e.ico'],
    'github.com': ['https://github.githubassets.com/favicons/favicon-dark.svg'],
    'codechef.com': ['https://cdn.codechef.com/images/cc-logo-mobile-1.svg'],
    'leetcode.com': ['https://assets.leetcode.com/static_assets/public/icons/favicon-192x192.png'],
    'instagram.com': ['https://static.cdninstagram.com/rsrc.php/yw/r/icwX0xAk0pz.webp'],
    'netflix.com': ['https://assets.nflxext.com/us/ffe/siteui/common/icons/nficon2016.png'],
    'linkedin.com': ['https://static.licdn.com/aero-v1/sc/h/akt4ae504epesldzj74dzred8'],
    'spotify.com': ['https://open.spotifycdn.com/cdn/images/icons/Spotify_MWP_512.50dd387d.png'],
    'reddit.com': ['https://www.redditstatic.com/shreddit/assets/favicon/64x64.png'],
    'claude.ai': ['https://claude.ai/images/claude_app_icon.png'],
    'udemy.com': ['https://www.udemy.com/staticx/udemy/images/v7/android-chrome-512x512.png','https://www.udemy.com/staticx/udemy/images/v7/android-chrome-192x192.png'],
    'tinkercad.com': ['https://www.tinkercad.com/favicon.ico', 'https://www.tinkercad.com/img/tinkercad-logo.png'],
    'openrouter.ai': ['https://openrouter.ai/favicon/glyph.png'],
    'grok.com': ['https://grok.com/images/favicon.svg'],
    'ollama.com': ['https://ollama.com/public/android-chrome-icon-512x512.png'],
    'netlify.com': ['https://www.netlify.com/favicon/v2/icon.svg','https://www.netlify.com/favicon/v2/apple-touch-icon.png'],
    'hackerrank.com': ['https://www.hackerrank.com/_sherpa/assets/static/apple-touch-icon.png'],
    'geeksforgeeks.org': ['https://media.geeksforgeeks.org/gfg-gg-logo.svg','https://media.geeksforgeeks.org/wp-content/cdn-uploads/gfg_favicon.png'],
    'gamma.app': ['https://static.gamma.app/favicons/favicon_dark.svg'],
    'render.com': ['https://dashboard.render.com/favicon-dark.png','https://render.com/icon.svg'],
    'poki.com': ['https://a.poki-cdn.com/icons/android-chrome-512x512.png','https://a.poki-cdn.com/icons/favicon-194x194.png'],
    'monkeytype.com': ['https://monkeytype.com/images/favicon/apple-touch-icon.png'],
    'ilovepdf.com': ['https://www.ilovepdf.com/img/app-icon.png'],
    'kimi.com': ['https://www.kimi.com/pwa-512.png','https://www.kimi.com/pwa-192.png'],
    'vercel.com': ['https://vercel.com/geist/brands/assets/vercel-symbol-white.svg','https://assets.vercel.com/image/upload/q_auto/front/favicon/vercel/favicon.ico']
  }));
  const aliases = new Map(Object.entries({
    'chat.openai.com':'chatgpt.com', 'gmail.com':'mail.google.com', 'youtu.be':'youtube.com',
    'wa.me':'whatsapp.com', 'discord.gg':'discord.com', 'discordapp.com':'discord.com',
    'notebook.google.com':'notebooklm.google.com', 'kimi.ai':'kimi.com'
  }));
  function service(u) {
    const host = u.hostname.replace(/^www\./,'');
    if (host==='labs.google' && /^\/(?:fx\/(?:[a-z-]+\/)?tools\/flow|flow)(?:\/|$)/i.test(u.pathname)) return 'flow.google.com';
    if (host==='gchq.github.io' && /^\/cyberchef(?:\/|$)/i.test(u.pathname)) return 'cyberchef';
    return aliases.get(host) || [...artwork.keys()].find(domain=>host===domain || host.endsWith('.'+domain));
  }
  artwork.set('cyberchef',['https://gchq.github.io/CyberChef/images/cyberchef-128x128.png']);
  function publicHost(host) {
    host=host.replace(/\.$/,'');
    return host.includes('.') && !host.includes(':') && !/^(?:\d+\.){3}\d+$|\.(?:local|internal|lan|test|invalid|localhost|onion|home|corp|arpa)$/i.test(host);
  }
  function fetchImage(src,ms=3500,cors=false) {
    return new Promise((resolve,reject)=>{
      const img=new Image();
      img.style.colorScheme='dark';
      if (cors) img.crossOrigin='anonymous';
      img.referrerPolicy='no-referrer';
      img.decoding='async';
      const timer=setTimeout(()=>{ finish(false); img.removeAttribute('src'); },ms);
      function finish(ok) {
        clearTimeout(timer);
        img.onload=img.onerror=null;
        if (ok) resolve(img);
        else reject(Error('Icon unavailable'));
      }
      img.onload=()=>finish(img.naturalWidth && img.naturalHeight);
      img.onerror=()=>finish(false);
      img.src=src;
    });
  }
  function fingerprint(img) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=32;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0,32,32);
    let hash=2166136261;
    for (const n of ctx.getImageData(0,0,32,32).data) hash=Math.imul(hash^n,16777619);
    return hash>>>0;
  }
  function nativeImage(url) {
    const src=new URL(chrome.runtime.getURL('/_favicon/'));
    src.searchParams.set('pageUrl',url);
    src.searchParams.set('size','128');
    return fetchImage(src.href);
  }
  async function nativeIcon(url) {
    try {
      defaultIcon ||= nativeImage('https://livetab.invalid/').then(fingerprint).catch(err=>{
        defaultIcon=null;
        throw err;
      });
      const [img,placeholder]=await Promise.all([nativeImage(url),defaultIcon]);
      if (fingerprint(img)!==placeholder) return {img,src:img.src,kind:'native'};
    } catch { /* Chrome may not have a cached icon for this address. */ }
    return null;
  }
  async function remote(src,kind) {
    try {
      const img=await fetchImage(src,3200,true).catch(()=>fetchImage(src));
      return {img,src,kind};
    } catch { return null; }
  }

  // Read only small, CORS-enabled public documents. Never send the saved path,
  // query or credentials. Metadata cannot load scripts or request local hosts.
  async function metadata(url) {
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(2600),redirect:'error'});
    if (!response.ok || !response.body) throw Error('No metadata');
    const reader=response.body.getReader(), decoder=new TextDecoder();
    let text='';
    try {
      while (text.length<160000) {
        const {value,done}=await reader.read();
        if (done) break;
        text+=decoder.decode(value,{stream:true});
        if (/<\/head\s*>/i.test(text)) break;
      }
      return text;
    } finally { reader.cancel().catch(()=>{}); }
  }
  async function declaredIcons(origin) {
    const items=[];
    function address(src,base) {
      try {
        const u=new URL(src,base);
        if (u.protocol==='https:' && !u.username && !u.password && publicHost(u.hostname) && u.origin===origin) return u.href;
      } catch { /* Ignore malformed declarations. */ }
    }
    function add(src,sizes,base,type) {
      const url=address(src,base);
      if (!url) return;
      const vector=type==='image/svg+xml' || /\.svg(?:[?#]|$)/i.test(url);
      const dimensions=String(sizes).split(/\s+/).map(size=>parseInt(size)||0);
      items.push({url,score:vector?1024:Math.min(512,Math.max(32,...dimensions))});
    }
    try {
      const head=await metadata(origin+'/');
      const template=document.createElement('template');
      template.innerHTML=(head.match(/<link\b[^>]*>/ig)||[]).slice(0,100).join('');
      let manifest;
      for (const link of template.content.querySelectorAll('link[rel][href]')) {
        const src=link.getAttribute('href');
        if (link.relList.contains('manifest')) manifest=address(src,origin);
        if (/(^|\s)(?:apple-touch-)?icon(?:-precomposed)?(\s|$)/i.test(link.rel)) add(src,link.sizes.value,origin,link.type);
      }
      if (manifest) {
        const data=JSON.parse(await metadata(manifest));
        for (const icon of (data.icons||[]).slice(0,24)) {
          if (icon.src && (!icon.purpose || icon.purpose.split(' ').includes('any'))) add(icon.src,icon.sizes,manifest,icon.type);
        }
      }
    } catch { /* Many sites disallow cross-origin discovery. */ }
    return [...new Set(items.sort((a,b)=>b.score-a.score).map(i=>i.url))].slice(0,3);
  }
  function quality(icon) {
    if (!icon) return 0;
    if (/\.svg(?:[?#]|$)/i.test(icon.src)) return 1024;
    return Math.min(512,Math.max(icon.img.naturalWidth,icon.img.naturalHeight));
  }
  async function discover(u,brand) {
    if (!publicHost(u.hostname)) return nativeIcon(u.href);
    const candidates=[];
    for (const src of artwork.get(brand)||[]) {
      const icon=await remote(src,'official');
      if (!icon) continue;
      if (quality(icon)>=64) return icon;
      candidates.push(icon);
    }
    // Never resurrect the retired green mark or a generic Labs icon.
    if (brand==='chatgpt.com' || brand==='flow.google.com') return candidates[0]||null;
    for (const candidate of candidates) if (quality(candidate)>=48) return candidate;
    const origin='https://'+u.host;
    const declared=await declaredIcons(origin);
    for (const src of new Set([...declared,origin+'/favicon.svg',origin+'/apple-touch-icon.png',origin+'/favicon.png',origin+'/favicon.ico'])) {
      const icon=await remote(src,'site');
      if (quality(icon)>=96) return icon;
      if (icon) candidates.push(icon);
    }
    const best=candidates.sort((a,b)=>quality(b)-quality(a))[0];
    if (quality(best)>=48) return best;
    const local=await nativeIcon(u.href);
    if (local) candidates.push(local);
    const fallback=await remote('https://www.google.com/s2/favicons?domain='+encodeURIComponent(u.hostname)+'&sz=128','provider');
    if (quality(fallback)>16) candidates.push(fallback);
    // Chrome can supply a padded bitmap at the requested size even when its
    // source was only 16px. Favor a real site bitmap over that padded result.
    const rank=i=>i.kind==='native' ? Math.min(40,quality(i)) : quality(i);
    return candidates.sort((a,b)=>rank(b)-rank(a))[0]||null;
  }
  function thumbnail(icon,display) {
    const img=icon.img, canvas=document.createElement('canvas');
    const ratio=192/Math.max(img.naturalWidth,img.naturalHeight);
    const scale=/\.svg(?:[?#]|$)/i.test(icon.src) ? ratio : Math.min(1,ratio);
    const width=canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    const height=canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0,width,height);
    const pixels=ctx.getImageData(0,0,width,height);
    let left=width, top=height, right=-1, bottom=-1, mass=0, dark=0;
    for (let y=0;y<height;y++) {
      for (let x=0;x<width;x++) {
        const i=4*(y*width+x), alpha=pixels.data[i+3]/255;
        if (!alpha) continue;
        mass+=alpha;
        if (Math.max(pixels.data[i],pixels.data[i+1],pixels.data[i+2])<95) dark+=alpha;
        left=Math.min(left,x); right=Math.max(right,x);
        top=Math.min(top,y); bottom=Math.max(bottom,y);
      }
    }
    if (right<0) return null;
    if (left || top || right<width-1 || bottom<height-1) {
      canvas.width=right-left+1; canvas.height=bottom-top+1;
      ctx.putImageData(pixels,-left,-top);
    }
    // Use actual coverage after transparent padding is trimmed. No artwork
    // is recolored. An edge shadow helps dark marks on shaded wallpapers.
    const side=Math.max(canvas.width,canvas.height);
    display.dense=mass/(side*side)>.87;
    display.dark=dark/mass>.42;
    display.limit=side<42?side:null;
    return canvas.toDataURL('image/png');
  }

  // Increment this namespace when changing artwork rules. Old images can never
  // win a race against replacements, even if an older tab remains open.
  const namespace='livetab-icons-service-5';
  const disk=caches.open(namespace).catch(()=>null);
  for (const old of ['livetab-icons','livetab-icons-service-2','livetab-icons-service-3','livetab-icons-service-4']) caches.delete(old).catch(()=>{});
  const queue=[];
  let active=0;
  function schedule(action) {
    return new Promise((resolve,reject)=>{
      function run() {
        active++;
        action().then(resolve,reject).finally(()=>{ active--; queue.shift()?.(); });
      }
      if (active<6) run();
      else queue.push(run);
    });
  }
  // Keep the last successful source even if Chrome cannot currently decode
  // an HTTP-cached image. A temporary outage must not promote a generic icon.
  async function metadataFor(store,key) {
    try {
      const entry=await (await store?.match(key))?.json();
      if (entry && Number.isFinite(entry.until) &&
          (entry.miss || /^data:image\/png;base64,|^https:\/\//.test(entry.src))) return entry;
    } catch { /* Cold or unreadable cache. */ }
    return null;
  }
  async function cachedImage(entry) {
    if (!entry?.src) return null;
    try { return {...entry,img:await fetchImage(entry.src),kind:'cached'}; }
    catch { return null; }
  }
  async function put(store,key,entry) {
    if (!store) return;
    try {
      await store.put(key,new Response(JSON.stringify(entry)));
      const keys=await store.keys();
      if (keys.length>256) await Promise.all(keys.slice(0,-256).map(k=>store.delete(k)));
    } catch { /* A full or disabled cache must not hide a valid mark. */ }
  }
  async function refresh(store,key,u,brand,prior,oldImage) {
    // A second tab may have fetched this logo while we waited for the lock.
    const saved=await metadataFor(store,key);
    if (saved?.until>Date.now() && saved.until!==prior?.until) {
      if (saved.miss) return oldImage;
      const shared=await cachedImage(saved);
      if (shared) return shared;
    }
    // Prefer the latest successful entry even when its URL is temporarily
    // unreachable. A waiting tab must not overwrite it with an older result.
    if (saved?.src) prior=saved;
    const icon=await discover(u,brand);
    const score=quality(icon);
    const downgrade=prior?.src && ((prior.official && icon?.kind!=='official') ||
      (score<prior.score && (prior.official || icon?.kind!=='official')));
    if (!icon || downgrade) {
      if (prior?.src) await put(store,key,{...prior,until:Date.now()+retry});
      else if (publicHost(u.hostname)) await put(store,key,{miss:true,until:Date.now()+5*60000});
      return oldImage || icon;
    }
    const display={
      round:brand==='chatgpt.com' && icon.src!==artwork.get(brand)[0],
      dense:brand==='tinkercad.com',limit:score<42?score:null
    };
    let src=icon.src;
    try {
      src=thumbnail(icon,display);
      if (!src) return oldImage;
      icon.img=await fetchImage(src);
    } catch { /* Opaque images use Chrome's HTTP cache and the verified URL. */ }
    if (/^https:|^data:/.test(src)) {
      await put(store,key,{src,score,...display,official:icon.kind==='official',until:Date.now()+(score<48?retry:week)});
    }
    return {...icon,...display};
  }
  async function get(u,brand,key,item) {
    const store=await disk;
    const prior=await metadataFor(store,key);
    if (prior?.miss && prior.until>Date.now()) return null;
    const oldImage=await cachedImage(prior);
    if (oldImage && prior.until>Date.now()) {
      item.until=prior.until;
      return oldImage;
    }
    const pending=schedule(()=>navigator.locks.request(namespace+':'+key,
      ()=>refresh(store,key,u,brand,prior,oldImage)));
    if (!oldImage) return pending;
    pending.then(icon=>{
      if (cache.get(key)!==item) return;
      if (icon) item.promise=Promise.resolve(icon);
      item.until=Date.now()+(icon && icon!==oldImage && quality(icon)>=48?week:retry);
    }).catch(()=>{});
    return oldImage;
  }
  function resolve(url) {
    const u=new URL(url), brand=service(u);
    const key=u.origin+'/.livetab-icon/'+encodeURIComponent(brand||'site');
    const hit=cache.get(key);
    if (hit && hit.until>Date.now()) return hit.promise;
    if (cache.size>=256) cache.delete(cache.keys().next().value);
    const item={until:Date.now()+week};
    item.promise=get(u,brand,key,item).catch(()=>null).then(icon=>{
      if (!icon) item.until=Date.now()+30000;
      else if (quality(icon)<48) item.until=Math.min(item.until,Date.now()+retry);
      return icon;
    });
    cache.set(key,item);
    return item.promise;
  }
  return {resolve};
})();
