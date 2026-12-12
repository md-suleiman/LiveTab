'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const controls=['apply','choose','reset','video-url'];
  const videoField=LT.field('video-url',LT.videoURL,'Enter a direct HTTP or HTTPS video URL.');
  let busy=false;
  function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
  function setBusy(b){busy=b;for(const id of controls)$(id).disabled=b;}
  function refresh(wallpaperChanged=true){
    const w=LT.wallpaper(), c=LT.clock();
    if (wallpaperChanged) {
      videoField.clear();
      $('video-url').value=w.url||'';
    }
    $('source').textContent=w.kind==='builtin'?'Default wallpaper':w.kind==='blob'?(w.name||'Saved video'):'Video URL';
    $('source').title=$('source').textContent;$('format').value=c.format;$('seconds').checked=!!c.seconds;$('open-new').checked=LT.openNew();
  }
  async function probe(src, timeout=18000){
    const v=document.createElement('video');v.preload='auto';v.muted=true;v.playsInline=true;
    try{
      await new Promise((resolve,reject)=>{
        const t=setTimeout(()=>finish(Error('Video could not be loaded. Check the link or file format.')),timeout);
        function finish(err){clearTimeout(t);v.onloadeddata=v.onerror=null;err?reject(err):resolve();}
        v.onloadeddata=()=>finish();v.onerror=()=>finish(Error('This video is not supported or the URL does not point to a playable video.'));v.src=src;v.load();
      });
      let poster='';
      try{const c=document.createElement('canvas');c.width=Math.min(1280,v.videoWidth);c.height=Math.round(c.width*v.videoHeight/v.videoWidth);c.getContext('2d').drawImage(v,0,0,c.width,c.height);poster=c.toDataURL('image/jpeg',.84);}catch{/* Cross-origin videos may not permit reading frames. */}
      return poster;
    }finally{v.pause();v.removeAttribute('src');v.load();}
  }
  async function commit(w){
    await navigator.locks.request(LT.keys.wallpaper,()=>{
      const previous=LT.wallpaper();
      LT.write(LT.keys.wallpaper,w);
      if(previous.kind==='blob' && previous.id!==w.id) LT.deleteBlob(previous.id).catch(()=>{});
    });
    refresh();
  }
  async function saveBlob(blob, details){
    if(!blob.size)throw Error('The video is empty.');
    const object=URL.createObjectURL(blob);let poster;
    try{poster=await probe(object);}finally{URL.revokeObjectURL(object);}
    const id=LT.id();await LT.putBlob(id,blob);
    try{await commit({kind:'blob',id,poster,...details});}catch(e){await LT.deleteBlob(id).catch(()=>{});throw e;}
  }
  $('wallpaper-form').addEventListener('submit',async e=>{
    e.preventDefault();
    if(busy)return;
    status('');
    const url=videoField.check();
    if (!url) { videoField.input.focus(); return; }
    setBusy(true);
    status('Loading video…');
    try{
      // Cache locally when the video server allows a normal cross-origin fetch.
      let blob=null;const ac=new AbortController(), timer=setTimeout(()=>ac.abort(),15000);
      try{const response=await fetch(url,{signal:ac.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(response.ok){const type=response.headers.get('content-type')||'';if(!/text\/html|application\/json/i.test(type))blob=await response.blob();}}catch{}finally{clearTimeout(timer);}
      if(blob&&blob.size){await saveBlob(blob,{url,name:'Video URL (saved locally)'});status('Wallpaper saved.');}
      else{const poster=await probe(url);await commit({kind:'url',url,poster});status('Wallpaper saved. This URL will be streamed.');}
    }catch(err){status(err.message||'Unable to load video.',true);}finally{setBusy(false);}
  });
  $('choose').addEventListener('click',()=>$('file').click());
  $('file').addEventListener('change',async()=>{
    const file=$('file').files?.[0];if(!file||busy)return;setBusy(true);status('Saving videoâ€¦');
    try{await saveBlob(file,{name:file.name});status('Wallpaper saved.');}catch(err){status(err.message||'Unable to save video.',true);}finally{setBusy(false);$('file').value='';}
  });
  function saveClock(){try{LT.write(LT.keys.clock,{format:$('format').value,seconds:$('seconds').checked});status('');}catch(e){refresh(false);status('Could not save settings.',true);}}
  $('format').addEventListener('change',saveClock);$('seconds').addEventListener('change',saveClock);
  $('open-new').addEventListener('change',()=>{try { LT.write(LT.keys.openNew,$('open-new').checked); } catch { refresh(false); status('Could not save settings.',true); }});
  $('reset').addEventListener('click',async()=>{
    if(busy)return;try{await commit(LT.builtIn);status('Original wallpaper restored.');}catch(e){status(e.message,true);}
  });
  window.addEventListener('storage',e=>{if(e.key===LT.keys.clock||e.key===LT.keys.openNew)refresh(false);else if(e.key===LT.keys.wallpaper||e.key===null)refresh();});refresh();
})();
