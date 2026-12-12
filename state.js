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
  function webURL(s) {
    s=s.trim(); if(!s || /\s/.test(s)) throw Error('Enter a valid website URL.');
    if (!/^https?:\/\//i.test(s)) {
      if (/^(?:javascript|data|file|blob|mailto|https?):/i.test(s) || /^[a-z][a-z\d+.-]*:(?!\d+(?:[/?#]|$))/i.test(s) || /^[\\/]/.test(s)) throw Error('Use an HTTP or HTTPS URL.');
      s='https://'+s;
    }
    const u=new URL(s);
    if(!['http:','https:'].includes(u.protocol)||!u.hostname||u.username||u.password) throw Error('Use an HTTP or HTTPS URL.');
    return u.href;
  }
  function videoURL(s) {
    let u; try {u=new URL(s.trim());} catch {throw Error('Enter a direct HTTP or HTTPS video URL.');}
    if(!['https:','http:'].includes(u.protocol)||u.username||u.password) throw Error('Enter a direct HTTP or HTTPS video URL.');
    return u.href;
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
  return {keys,defaults,builtIn,wallpaper,clock,openNew,write,webURL,videoURL,getBlob,putBlob,deleteBlob,poster,id};
})();
