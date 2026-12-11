'use strict';
// Site marks are resolved from bookmark URLs, never inserted as default shortcuts.
// Prefer scalable standalone marks for supported brands; fall back to the real
// browser/site favicon for every other site. Keep the original artwork shape.
const LTIcons=(()=>{
  const cache=new Map(), blankIcons=new Map();
  const brandCDN='https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/';
  const selfCDN='https://cdn.jsdelivr.net/gh/selfhst/icons/svg/';
  const lobeCDN='https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@latest/icons/';
  const matches=(host,domain)=>host===domain||host.endsWith('.'+domain);
  function brandSources(u){
    const h=u.hostname.toLowerCase();
    if(matches(h,'whatsapp.com')||h==='wa.me')return [selfCDN+'whatsapp.svg'];
    if(matches(h,'discord.com')||matches(h,'discord.gg')||matches(h,'discordapp.com'))return [brandCDN+'discord.svg'];
    if(h==='gemini.google.com')return [lobeCDN+'gemini-color.svg'];
    if(matches(h,'chatgpt.com')||h==='chat.openai.com')return [brandCDN+'chatgpt.svg'];
    if(h==='mail.google.com'||matches(h,'gmail.com'))return ['https://ssl.gstatic.com/ui/v1/icons/mail/rfr/gmail.ico',brandCDN+'gmail.svg'];
    if(matches(h,'github.com'))return ['https://github.githubassets.com/favicons/favicon-dark.svg',brandCDN+'github-light.svg'];
    if(matches(h,'youtube.com')||h==='youtu.be')return [brandCDN+'youtube.svg'];
    if(matches(h,'leetcode.com'))return [brandCDN+'leetcode.svg'];
    if(matches(h,'udemy.com'))return [brandCDN+'udemy.svg'];
    if(matches(h,'neetcode.io'))return [brandCDN+'neetcode.svg'];
    if(matches(h,'instagram.com'))return [brandCDN+'instagram.svg'];
    if(matches(h,'spotify.com'))return [brandCDN+'spotify.svg'];
    if(matches(h,'reddit.com'))return [brandCDN+'reddit.svg'];
    return [];
  }
  function fetchImage(src,ms=2500,cors=false){return new Promise((resolve,reject)=>{
    if(!src){reject(Error('No icon'));return;}
    const img=new Image();
    if(cors)img.crossOrigin='anonymous';
    img.referrerPolicy='no-referrer';
    let timer=setTimeout(()=>finish(Error('timeout')),ms);
    function finish(error){clearTimeout(timer);img.onload=img.onerror=null;if(error)reject(error);else resolve(img);}
    img.onload=()=>finish(img.naturalWidth&&img.naturalHeight?null:Error('Empty icon'));
    img.onerror=()=>finish(Error('icon unavailable'));
    img.src=src;
  });}
  function pixels(img){try{
    const c=document.createElement('canvas');c.width=c.height=64;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,64,64);return ctx.getImageData(0,0,64,64).data;
  }catch{return null;}}
  function fingerprint(img){const px=pixels(img);if(!px)return null;let hash=2166136261;for(const n of px){hash^=n;hash=Math.imul(hash,16777619);}return hash>>>0;}
  function make(src,img,kind){return {src,img,kind};}
  function faviconURL(url,size){
    if(!globalThis.chrome?.runtime?.getURL)return null;
    const u=new URL(chrome.runtime.getURL('/_favicon/'));u.searchParams.set('pageUrl',url);u.searchParams.set('size',String(size));return u.href;
  }
  function defaultFingerprint(size){
    if(!blankIcons.has(size))blankIcons.set(size,fetchImage(faviconURL('https://livetab-favicon-placeholder.invalid/',size)).then(fingerprint).catch(()=>null));return blankIcons.get(size);
  }
  async function nativeIcon(url,size){const src=faviconURL(url,size);if(!src)return null;try{
    const [img,blank]=await Promise.all([fetchImage(src),defaultFingerprint(size)]),fp=fingerprint(img);
    return fp!==null&&blank!==null&&fp!==blank?make(src,img,'native'):null;
  }catch{return null;}}
  async function remoteIcon(src,kind){try{
    // Most image CDNs allow anonymous CORS. A plain image fallback also works
    // for sites that do not allow pixel inspection; no credentials are read.
    let img;try{img=await fetchImage(src,2200,true);}catch{img=await fetchImage(src,1800);}
    return make(src,img,kind);
  }catch{return null;}}
  const size=icon=>icon?Math.min(icon.img.naturalWidth,icon.img.naturalHeight):0;
  async function resolveUncached(url){
    const u=new URL(url),host=u.hostname;
    const publicHost=host.includes('.')&&!/^(?:localhost|(?:\d+\.){3}\d+)$|\.(?:local|internal|lan|test|invalid|localhost|onion|home|corp)$/i.test(host);
    const brand=brandSources(u);
    // No source gets the bookmark's full path except Chrome's own local API.
    // Brand lookups are limited to fixed public artwork URLs.
    for(const src of brand){const icon=await remoteIcon(src,'brand');if(icon)return icon;}
    const [native,google,site]=await Promise.all([
      nativeIcon(url,64),
      publicHost?remoteIcon('https://www.google.com/s2/favicons?domain='+encodeURIComponent(host)+'&sz=128','google'):null,
      remoteIcon(u.origin+'/favicon.ico','site')
    ]);
    const candidates=[native,google,site].filter(Boolean);
    const score=i=>Math.min(128,size(i))+(i.kind==='site'?9:i.kind==='native'?6:0);
    candidates.sort((a,b)=>score(b)-score(a));
    return candidates[0]||null;
  }
  const lifetime = 7*24*60*60*1000;
  // Store only small rasterized icons, keyed by origin. Tainted canvases
  // fall back to the browser's HTTP image cache.
  function thumbnail(icon) {
    const img=icon.img, canvas=document.createElement('canvas');
    const ratio=128/Math.max(img.naturalWidth,img.naturalHeight);
    const scale=/\.svg(?:[?#]|$)/i.test(icon.src) ? ratio : Math.min(1,ratio);
    const width=canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    const height=canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0,width,height);
    const pixels=ctx.getImageData(0,0,width,height);
    let left=width, top=height, right=-1, bottom=-1;
    for (let y=0;y<height;y++) {
      for (let x=0;x<width;x++) {
        if (!pixels.data[4*(y*width+x)+3]) continue;
        left=Math.min(left,x); right=Math.max(right,x);
        top=Math.min(top,y); bottom=Math.max(bottom,y);
      }
    }
    if (right<0) return null;
    if (left || top || right<width-1 || bottom<height-1) {
      canvas.width=right-left+1; canvas.height=bottom-top+1;
      ctx.putImageData(pixels,-left,-top);
    }
    return canvas.toDataURL('image/png');
  }
  async function cachedIcon(url) {
    const origin = new URL(url).origin;
    let disk, previous;
    try {
      disk = await caches.open('livetab-icons');
      previous = await disk.match(origin);
      if (previous && Date.now()-Number(previous.headers.get('saved')) < lifetime) {
        const src = await previous.text();
        return make(src,await fetchImage(src),'cached');
      }
    } catch { /* Browser storage is optional. */ }
    const icon = await resolveUncached(url);
    if (!icon) {
      if (previous && !previous.bodyUsed) {
        const src = await previous.text();
        return make(src,await fetchImage(src),'cached');
      }
      return null;
    }
    if (disk) try {
      const src=thumbnail(icon);
      if (!src) return null;
      await disk.put(origin,new Response(src,{headers:{saved:String(Date.now())}}));
      const keys=await disk.keys();
      if (keys.length>256) await Promise.all(keys.slice(0,keys.length-256).map(key=>disk.delete(key)));
      return make(src,await fetchImage(src),icon.kind);
    } catch { /* Cross-origin artwork remains usable in the current tab. */ }
    return icon;
  }
  function resolve(url) {
    const origin=new URL(url).origin, now=Date.now();
    const hit=cache.get(origin);
    if (hit && hit.until>now) return hit.promise;
    if (cache.size>=256) cache.delete(cache.keys().next().value);
    const item={until:now+lifetime};
    item.promise=cachedIcon(url).catch(()=>null).then(icon=>{
      if (!icon) item.until=Date.now()+15000;
      return icon;
    });
    cache.set(origin,item);
    return item.promise;
  }
  return {resolve};
})();
