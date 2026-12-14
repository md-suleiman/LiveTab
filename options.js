'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const videoField=LT.field('video-url',LT.videoURL,'Enter a direct HTTP or HTTPS video URL.');
  const requestKey='livetab.wallpaperRequest';
  const maxCacheBytes=32*1024*1024;
  let current=null;
  function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
  function refresh(wallpaperChanged=true){
    const w=LT.wallpaper(), c=LT.clock();
    if (wallpaperChanged && !current) {
      videoField.clear();
      $('video-url').value=w.url||'';
    }
    $('source').textContent=w.kind==='builtin'?'Default wallpaper':w.kind==='blob'?(w.name||'Saved video'):'Video URL';
    $('source').title=$('source').textContent;$('format').value=c.format;$('seconds').checked=!!c.seconds;$('open-new').checked=LT.openNew();
  }

  async function probe(src,signal) {
    signal.throwIfAborted();
    const v=document.createElement('video');
    v.preload='auto';v.muted=true;v.playsInline=true;
    try {
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>finish(Error('Video could not be loaded. Check the link or file format.')),18000);
        const abort=()=>finish(signal.reason);
        function finish(err) {
          clearTimeout(timer);
          signal.removeEventListener('abort',abort);
          v.onloadeddata=v.onerror=null;
          if (err) reject(err); else resolve();
        }
        signal.addEventListener('abort',abort,{once:true});
        v.onloadeddata=()=>finish();
        v.onerror=()=>finish(Error('This video is not supported or the URL does not point to a playable video.'));
        v.src=src;
      });
      if (!v.videoWidth || !v.videoHeight) throw Error('Choose a file with a playable video track.');
      try {
        const canvas=document.createElement('canvas');
        const scale=Math.min(1,1280/v.videoWidth,1280/v.videoHeight);
        canvas.width=Math.max(1,Math.round(v.videoWidth*scale));
        canvas.height=Math.max(1,Math.round(v.videoHeight*scale));
        canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
        return canvas.toDataURL('image/jpeg',.84);
      } catch { return ''; } // Streaming servers may disallow frame export.
    } finally { v.pause();v.removeAttribute('src');v.load(); }
  }

  // Check the actual decoded body too. A missing or incorrect Content-Length
  // must never allow unlimited buffering. Larger videos use native streaming.
  async function download(url,signal) {
    const timeout=AbortSignal.timeout(15000);
    let response;
    try {
      response=await fetch(url,{signal:AbortSignal.any([signal,timeout]),credentials:'omit',referrerPolicy:'no-referrer'});
    } catch {
      signal.throwIfAborted();
      if (timeout.aborted) throw Error('Video download timed out.');
      return null; // A server can allow video playback but disallow CORS fetch.
    }
    const type=response.headers.get('content-type')||'';
    const reader=response.body?.getReader();
    try {
      if (!response.ok || !reader || /text\/html|application\/json/i.test(type)) {
        throw Error('The URL did not return a playable video.');
      }
      if (Number(response.headers.get('content-length'))>maxCacheBytes) return null;
      const chunks=[];
      let total=0;
      while (true) {
        const {done,value}=await reader.read();
        if (done) return new Blob(chunks,{type});
        total+=value.byteLength;
        if (total>maxCacheBytes) return null;
        chunks.push(value);
      }
    } finally { reader?.cancel().catch(()=>{}); }
  }

  async function prepare(job,{file,url}) {
    const {signal}=job.controller;
    if (!file && !url) return LT.builtIn;
    const blob=file || await download(url,signal);
    if (!blob) return {kind:'url',url,poster:await probe(url,signal)};
    if (!blob.size) throw Error('The video is empty.');
    const object=URL.createObjectURL(blob);
    let poster;
    try { poster=await probe(object,signal); }
    finally { URL.revokeObjectURL(object); }
    signal.throwIfAborted();
    job.blob=LT.id();
    await LT.putBlob(job.blob,blob);
    return {kind:'blob',id:job.blob,poster,url,name:file?.name||'Video URL (saved locally)'};
  }

  // Serialize ownership and publication only. No download, decode or database
  // write holds the lock. A superseded operation cannot publish, even when the
  // newer selection failed or restored an already active default wallpaper.
  const locked=action=>navigator.locks.request(LT.keys.wallpaper,action);
  const owns=job=>localStorage.getItem(requestKey)===job.id;
  async function select(input) {
    if (input.url && current?.url===input.url) return;
    current?.controller.abort();
    const job=current={id:LT.id(),controller:new AbortController(),url:input.url};
    const {signal}=job.controller;
    status(input.file?'Saving video…':input.url?'Loading video…':'');
    try {
      await locked(()=>{
        signal.throwIfAborted();
        localStorage.setItem(requestKey,job.id);
        job.registered=true;
      });
      const next=await prepare(job,input);
      const saved=await locked(()=>{
        if (signal.aborted || !owns(job)) return false;
        const previous=LT.wallpaper();
        LT.write(LT.keys.wallpaper,next);
        job.blob=null;
        if (previous.kind==='blob' && previous.id!==next.id) LT.deleteBlob(previous.id).catch(()=>{});
        return true;
      });
      if (job===current) {
        job.saved=saved;
        if (!saved) status('');
        else status(next.kind==='builtin'?'Original wallpaper restored.':
          next.kind==='url'?'Wallpaper saved. This URL will be streamed.':'Wallpaper saved.');
      }
    } catch (err) {
      if (job===current) status(signal.aborted?'':err.message||'Unable to load video.',!signal.aborted);
    } finally {
      if (job.blob) LT.deleteBlob(job.blob).catch(()=>{});
      if (job.registered) await locked(()=>{
        if (owns(job)) localStorage.removeItem(requestKey);
      }).catch(()=>{});
      if (job===current) {
        current=null;
        refresh(signal.aborted || !!job.saved);
      }
    }
  }

  $('wallpaper-form').addEventListener('submit',e=>{
    e.preventDefault();
    const url=videoField.check();
    if (!url) { videoField.input.focus(); return; }
    select({url});
  });
  $('choose').addEventListener('click',()=>$('file').click());
  $('file').addEventListener('change',()=>{
    const file=$('file').files?.[0];
    $('file').value='';
    if (file) select({file});
  });
  $('reset').addEventListener('click',()=>select({}));
  window.addEventListener('pagehide',()=>current?.controller.abort());
  function saveClock(){try{LT.write(LT.keys.clock,{format:$('format').value,seconds:$('seconds').checked});status('');}catch(e){refresh(false);status('Could not save settings.',true);}}
  $('format').addEventListener('change',saveClock);$('seconds').addEventListener('change',saveClock);
  $('open-new').addEventListener('change',()=>{try { LT.write(LT.keys.openNew,$('open-new').checked); } catch { refresh(false); status('Could not save settings.',true); }});
  window.addEventListener('storage',e=>{
    if ((e.key===requestKey || e.key===null) && current?.registered && !owns(current)) current.controller.abort();
    if (e.key===LT.keys.clock || e.key===LT.keys.openNew) refresh(false);
    else if (e.key===LT.keys.wallpaper || e.key===null) refresh();
  });
  refresh();
})();
