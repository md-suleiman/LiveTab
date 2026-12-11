'use strict';
(() => {
  const $=id=>document.getElementById(id);
  let timer;
  const dateFormat = new Intl.DateTimeFormat("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});
  function updateClock() {
    clearTimeout(timer);
    if(document.hidden) return;
    const d=new Date(), settings=LT.clock();
    let h=d.getHours(), suffix='';
    if(settings.format==='12'){suffix=h>=12?'PM':'AM';h=h%12||12;}
    const pad=n=>String(n).padStart(2,'0');
    const t=pad(h)+':'+pad(d.getMinutes())+(settings.seconds?':'+pad(d.getSeconds()):'');
    if($('clock-digits').textContent!==t)$('clock-digits').textContent=t;
    if($('clock-period').textContent!==suffix)$('clock-period').textContent=suffix;
    $('clock-period').hidden=!suffix;
    $('clock').dateTime=d.toISOString();
    const date = dateFormat.format(d);
    if ($('date').textContent !== date) $('date').textContent = date;
    const period = settings.seconds ? 1000 : 60000;
    timer = setTimeout(updateClock, period - Date.now()%period);
  }
  updateClock();
  document.addEventListener('visibilitychange',updateClock);
  window.addEventListener('storage', e=>{if(!e.key || e.key===LT.keys.clock) updateClock();});
  $('search').addEventListener('submit',e=>{
    e.preventDefault(); const q=$('query').value.trim(); if(!q)return;
    let destination;
    if(/^(https?:\/\/|localhost(?::\d+)?(?:\/|$))|^[^\s/]+\.[^\s/]+(?:\/|$)/i.test(q)&&!/\s/.test(q)){
      try{destination=LT.webURL(q);}catch{}
    }
    if (destination) location.assign(destination);
    else chrome.search.query({text:q,disposition:'CURRENT_TAB'}).catch(()=>Shelf.notice('Search is unavailable. Please try again.'));
  });
})();
