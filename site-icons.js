'use strict';
// Site marks are resolved from bookmark URLs, never inserted as default shortcuts.
// Prefer scalable standalone marks for supported brands; fall back to the real
// browser/site favicon for every other site. Only opaque square favicon artwork
// gets a circular mask. SVG marks and inherently non-square artwork are not cropped.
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
    if(h==='mail.google.com'||matches(h,'gmail.com'))return [brandCDN+'gmail.svg'];
    if(matches(h,'github.com'))return [brandCDN+'github-light.svg'];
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
  function boxed(img,assumeOpaque){
    const w=img.naturalWidth,h=img.naturalHeight;
    if(Math.abs(w/h-1)>.12)return false;
    const px=pixels(img);if(!px)return assumeOpaque;
    // Check a small area of every corner instead of a single edge pixel.
    const corners=[[0,0],[59,0],[0,59],[59,59]];
    return corners.every(([x,y])=>{let opaque=0;for(let dy=0;dy<5;dy++)for(let dx=0;dx<5;dx++)if(px[((y+dy)*64+x+dx)*4+3]>235)opaque++;return opaque>=22;});
  }
  function make(src,img,kind){return {src,img,kind,round:boxed(img,kind!=='brand')};}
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
    const originalShape=matches(host,'youtube.com')||host==='youtu.be'||matches(host,'tinkercad.com');
    if(originalShape)candidates.forEach(i=>i.round=false);
    // Prefer large icons with transparent corners, but keep the site's artwork.
    // Chrome's real cached icon wins a tie. An unknown website uses its own
    // favicon rather than an invented brand match.
    const score=i=>Math.min(128,size(i))+(i.round?0:20)+(i.kind==='native'?7:i.kind==='site'?3:0);
    candidates.sort((a,b)=>score(b)-score(a));
    return candidates[0]||null;
  }
  function resolve(url){
    const cached=cache.get(url);if(cached&&cached.until>Date.now())return cached.promise;
    const item={until:Date.now()+5*60*1000};
    item.promise=resolveUncached(url).then(icon=>{if(!icon)item.until=Date.now()+15000;return icon;},()=>{item.until=Date.now()+15000;return null;});
    cache.set(url,item);return item.promise;
  }
  return {resolve};
})();
