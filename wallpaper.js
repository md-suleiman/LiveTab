'use strict';
(() => {
  const video=document.getElementById('wallpaper'), still=document.getElementById('still');
  video.muted=true;video.defaultMuted=true;
  let generation=0,objectURL=null,loaded=false,windowActive=true,active=null,frameRequest=0,frameTimer=0;
  const ctx=still.getContext('2d',{alpha:false});
  let tabActive=true, minimized=false;
  const canAnimate=()=>!document.hidden && windowActive && tabActive && !minimized;
  // Tab activation also covers transitions where the compositor keeps a
  // background tab visible briefly for a thumbnail.
  if (chrome.tabs?.onActivated) {
    let ownTab, lastActivation;
    chrome.tabs.onActivated.addListener(info=>{
      lastActivation=info;
      if (ownTab && info.windowId===ownTab.windowId) {
        tabActive=info.tabId===ownTab.id;
        syncPlayback();
      }
    });
    chrome.tabs.onAttached.addListener((id,info)=>{
      if (id!==ownTab?.id) return;
      ownTab.windowId=info.newWindowId;
      chrome.tabs.getCurrent(tab=>{
        if (!chrome.runtime.lastError && tab) { tabActive=tab.active; syncPlayback(); }
      });
      refreshWindow();
    });
    chrome.tabs.getCurrent(tab=>{
      if (!tab || chrome.runtime.lastError) return;
      ownTab=tab;
      tabActive=lastActivation?.windowId===tab.windowId ? lastActivation.tabId===tab.id : tab.active;
      syncPlayback();
    });
  }
  function cancelReveal(){
    if(frameRequest&&video.cancelVideoFrameCallback)video.cancelVideoFrameCallback(frameRequest);
    if(frameTimer)clearTimeout(frameTimer);frameRequest=frameTimer=0;
  }
  function captureStill(){
    if(!ctx||video.readyState<2||!video.videoWidth||!video.videoHeight)return;
    try{
      const scale=Math.min(1,1920/video.videoWidth);
      const width=Math.round(video.videoWidth*scale),height=Math.round(video.videoHeight*scale);
      if(still.width!==width||still.height!==height){still.width=width;still.height=height;}
      ctx.drawImage(video,0,0,width,height);
      still.classList.add('ready');
    }catch{/* The permanent poster layer remains visible if frame capture is unavailable. */}
  }
  function revealVideo(){
    if(!canAnimate()||!loaded||video.readyState<2)return;
    video.classList.add('ready');
    // Keep the captured frame on top until a new decoded video frame arrives.
    if(!still.classList.contains('ready'))return;
    if(frameRequest||frameTimer)return;
    const g=generation;
    function reveal(){
      cancelReveal();
      if(g===generation&&canAnimate()&&video.readyState>=2&&!video.paused){
        still.classList.remove('ready');
        still.width=still.height=1;
      }
    }
    if(video.requestVideoFrameCallback)frameRequest=video.requestVideoFrameCallback(reveal);
    frameTimer=setTimeout(reveal,400);
  }
  function syncPlayback(){
    const next=canAnimate();
    if(!next){
      cancelReveal();
      // A separate canvas/ordinary image survives video overlay suspension.
      if(active!==false||!still.classList.contains('ready'))captureStill();
      video.pause();video.classList.remove('ready');
    }else if(loaded&&video.src){
      video.play().then(revealVideo).catch(()=>{if(canAnimate()&&video.readyState>=2&&!still.classList.contains('ready'))video.classList.add('ready');});
      revealVideo();
    }
    active=next;
  }
  video.addEventListener('loadeddata',()=>{
    if(!canAnimate())captureStill();
    syncPlayback();
  });
  video.addEventListener('canplay',syncPlayback);
  video.addEventListener('playing',revealVideo);
  function showFallback() {
    cancelReveal();
    video.classList.remove('ready');
    if (!LT.poster(LT.wallpaper())) showPoster(LT.builtIn);
  }
  video.addEventListener('error',showFallback);
  document.addEventListener('visibilitychange',syncPlayback);
  window.addEventListener('pageshow',syncPlayback);
  window.addEventListener('pagehide',()=>{captureStill();cancelReveal();video.pause();video.classList.remove('ready');active=false;});
  // Chrome window focus events handle Alt+Tab without pausing when the
  // user simply focuses the browser's own address bar. No new permission.
  let refreshWindow=()=>{};
  if(globalThis.chrome?.windows?.getCurrent&&chrome.windows.onFocusChanged){
    let ownWindow=null,lastFocus=null;
    chrome.windows.onFocusChanged.addListener(id=>{
      lastFocus=id;if(ownWindow!==null){windowActive=id===ownWindow;syncPlayback();}
    });
    chrome.windows.onBoundsChanged?.addListener(w=>{
      if(w.id!==ownWindow) return;
      minimized=w.state==='minimized';
      syncPlayback();
    });
    refreshWindow=()=>chrome.windows.getCurrent(w=>{
      if(chrome.runtime?.lastError||!w)return;
      minimized=w.state==='minimized';ownWindow=w.id;windowActive=lastFocus===null?w.focused:lastFocus===ownWindow;syncPlayback();
    });
    refreshWindow();
  }else{
    window.addEventListener('blur',()=>{windowActive=false;syncPlayback();});
    window.addEventListener('focus',()=>{windowActive=true;syncPlayback();});
  }
  async function load(w){
    const g=++generation;
    cancelReveal();loaded=false;video.pause();video.classList.remove('ready');still.classList.remove('ready');still.width=1;still.height=1;
    showPoster(w);video.removeAttribute('src');video.load();
    if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}
    try{
      let source;
      if(w.kind==='builtin')source='assets/wallpaper.mp4';
      else if(w.kind==='url')source=LT.videoURL(w.url);
      else{
        const blob=await LT.getBlob(w.id);if(g!==generation)return;
        if(!blob)throw Error('Wallpaper not found');
        objectURL=URL.createObjectURL(blob);source=objectURL;
      }
      if(g!==generation)return;
      video.src=source;loaded=true;syncPlayback();
    }catch(e){if(g===generation)showFallback();console.warn('LiveTab wallpaper:',e.message);}
  }
  window.addEventListener('storage',e=>{if(e.key===LT.keys.wallpaper||e.key===null)load(LT.wallpaper());});
  load(LT.wallpaper());
})();
