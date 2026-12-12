'use strict';
// Shared local settings; synchronous reads let the wallpaper start before UI setup.
const LT = (() => {
  const keys = {wallpaper:'livetab.wallpaper', clock:'livetab.clock', links:'livetab.links', openNew:'livetab.openNew'};
  const builtIn = {kind:'builtin'};
  const defaults = {format:'24', seconds:true};
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function write(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
  function wallpaper() {
    const w=read(keys.wallpaper,builtIn);
    return w && ['builtin','blob','url'].includes(w.kind) ? w : builtIn;
  }
  function clock() {
    const value=read(keys.clock,defaults);
    return {format:value.format==='12'?'12':'24',seconds:typeof value.seconds==='boolean'?value.seconds:defaults.seconds};
  }
  const openNew = () => read(keys.openNew,false) === true;
  function parseAddress(value, video=false) {
    let text=value.trim();
    if (!text || /[\s\\\u0000-\u001f\u007f]/.test(text)) throw Error('Invalid address');
    const explicit=/^https?:\/\//i.test(text);
    if (!explicit) {
      if (video || /^(?:javascript|data|file|blob|mailto|ftp|https?):/i.test(text) ||
          /^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(text)) throw Error('Invalid scheme');
      text='https://'+text;
    }
    if (!/^https?:\/\/[^/?#]/i.test(text) || /^https?:\/\/[^/?#]*@/i.test(text)) throw Error('Invalid host');
    const u=new URL(text);
    const host=u.hostname.replace(/\.$/,'');
    if (!host || u.username || u.password || (!explicit && !host.includes('.') &&
        host!=='localhost' && !host.startsWith('[') && !u.port)) throw Error('Invalid host');
    if (!host.startsWith('[') && (host.length>253 || host.split('.').some(part=>
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)))) throw Error('Invalid host');
    return u.href;
  }
  const webURL=value=>parseAddress(value);
  const videoURL=value=>parseAddress(value,true);

  // Keep syntax errors beside their field. Save and media errors belong to
  // the form's status area. Each field owns just one input listener.
  function field(id,parse,message) {
    const input=document.getElementById(id), error=document.getElementById(id+'-error');
    function clear() {
      input.removeAttribute('aria-invalid');
      error.hidden=true;
      error.textContent='';
    }
    function check() {
      const text=input.value.trim();
      if (text) {
        try {
          const value=parse(text);
          clear();
          return value;
        } catch { /* Show the same concise message for all invalid addresses. */ }
      }
      input.setAttribute('aria-invalid','true');
      error.textContent=message;
      error.hidden=false;
      return null;
    }
    input.addEventListener('input',()=>{ if (!error.hidden) check(); });
    return {input,check,clear};
  }
  let dbPromise;
  function db() {
    if(!dbPromise) dbPromise=new Promise((resolve,reject)=>{
      const r=indexedDB.open('LiveTabMedia',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('videos');
      r.onsuccess=()=>{
        const database=r.result;
        database.onversionchange=()=>{database.close();dbPromise=null;};
        database.onclose=()=>{dbPromise=null;};
        resolve(database);
      }; r.onerror=()=>{dbPromise=null;reject(r.error);};
    });
    return dbPromise;
  }
  async function dbOp(mode,op) {
    const d=await db();
    return new Promise((resolve,reject)=>{
      const t=d.transaction('videos',mode),r=op(t.objectStore('videos'));
      t.oncomplete=()=>resolve(r.result); t.onabort=t.onerror=()=>reject(t.error||r.error||Error('Storage unavailable.'));
    });
  }
  const id=()=>typeof crypto.randomUUID==='function' ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,'0')).join('');
  const getBlob=id=>dbOp('readonly',s=>s.get(id));
  const putBlob=(id,b)=>dbOp('readwrite',s=>s.put(b,id));
  const deleteBlob=id=>dbOp('readwrite',s=>s.delete(id));
  function poster(w) {
    if(w.kind==='builtin') return 'assets/wallpaper.jpg';
    return typeof w.poster==='string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(w.poster) ? w.poster : '';
  }
  return {keys,defaults,builtIn,wallpaper,clock,openNew,write,field,webURL,videoURL,getBlob,putBlob,deleteBlob,poster,id};
})();
