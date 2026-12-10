'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const scroller=$('scroll'), grid=$('grid'), dialog=$('editor');
  let entries=LT.links(), editId=null, dragged=null, dropTile=null, dragX=null, edgeRAF=0, wheelRAF=0, wheelTarget=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const plus='<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 4v24M4 16h24" stroke="currentColor" stroke-width="3.1" stroke-linecap="round"/></svg>';
  const globe='<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><circle cx="16" cy="16" r="12"/><ellipse cx="16" cy="16" rx="5.5" ry="12"/><path d="M4.5 16h23M7 9h18M7 23h18"/></svg>';
  function updateClock() {
    const d=new Date(), settings=LT.clock();
    let h=d.getHours(), suffix='';
    if(settings.format==='12'){suffix=h>=12?'PM':'AM';h=h%12||12;}
    const pad=n=>String(n).padStart(2,'0');
    const t=pad(h)+':'+pad(d.getMinutes())+(settings.seconds?':'+pad(d.getSeconds()):'');
    if($('clock-digits').textContent!==t)$('clock-digits').textContent=t;
    if($('clock-period').textContent!==suffix)$('clock-period').textContent=suffix;
    $('clock-period').hidden=!suffix;
    $('clock').dateTime=d.toISOString();
    $('date').textContent=d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  }
  updateClock(); setInterval(updateClock,250);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){updateClock();renderIfChanged();}});
  $('search').addEventListener('submit',e=>{
    e.preventDefault(); const q=$('query').value.trim(); if(!q)return;
    let destination;
    if(/^(https?:\/\/|localhost(?::\d+)?(?:\/|$))|^[^\s/]+\.[^\s/]+(?:\/|$)/i.test(q)&&!/\s/.test(q)){
      try{destination=LT.webURL(q);}catch{}
    }
    location.href=destination||'https://www.google.com/search?q='+encodeURIComponent(q);
  });
  function applyIcon(logo,url){
    logo.innerHTML=globe;
    LTIcons.resolve(url).then(icon=>{
      if(!icon||!logo.isConnected)return;
      const img=icon.img.cloneNode();
      img.alt='';img.draggable=false;img.referrerPolicy='no-referrer';
      if(icon.round)img.classList.add('round-favicon');
      logo.replaceChildren(img);
    }).catch(()=>{});
  }
  function makeTile(entry){
    const tile=document.createElement(entry?'a':'button');tile.className='tile'+(entry?'':' add');
    const logo=document.createElement('span');logo.className='logo';tile.append(logo);
    if(!entry){tile.type='button';tile.setAttribute('aria-label','Add shortcut');logo.innerHTML=plus;tile.addEventListener('click',()=>openEditor(null));return tile;}
    tile.href=entry.url;tile.dataset.id=entry.id;tile.draggable=true;tile.title=entry.name;tile.setAttribute('aria-label',entry.name);
    const label=document.createElement('span');label.className='label';label.textContent=entry.name;tile.append(label);applyIcon(logo,entry.url);
    tile.addEventListener('contextmenu',e=>{e.preventDefault();openEditor(entry.id);});
    tile.addEventListener('keydown',e=>{if(e.key==='F2'||e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();openEditor(entry.id);}});
    tile.addEventListener('dragstart',e=>{
      dragged=entry.id;tile.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',entry.id);
    });
    tile.addEventListener('dragend',finishDrag);
    return tile;
  }
  function positionTiles(){
    const style=getComputedStyle(grid), gap=parseFloat(style.columnGap)||0, cell=parseFloat(style.gridAutoColumns)||100;
    const cols=Math.max(1,Math.floor((scroller.clientWidth-12+gap+.5)/(cell+gap)));
    [...grid.children].forEach((tile,i)=>{
      const page=Math.floor(i/(cols*2)), within=i%(cols*2);
      tile.style.gridRow=String(Math.floor(within/cols)+1);
      tile.style.gridColumn=String(page*cols+(within%cols)+1);
    });
  }
  function render(){
    const old=scroller.scrollLeft;grid.classList.toggle('empty',entries.length===0);
    const frag=document.createDocumentFragment();frag.append(makeTile(null));entries.forEach(x=>frag.append(makeTile(x)));grid.replaceChildren(frag);positionTiles();scroller.scrollLeft=old;
  }
  function renderIfChanged(){const latest=LT.links();if(JSON.stringify(latest)!==JSON.stringify(entries)){entries=latest;render();}}
  function save(next){LT.write(LT.keys.links,next);entries=next;render();}
  new ResizeObserver(positionTiles).observe(scroller);
  render();
  window.addEventListener('storage',e=>{
    if(e.key===LT.keys.links||e.key===null){if(!dragged)renderIfChanged();}
    if(e.key===LT.keys.clock||e.key===null)updateClock();
  });
  function openEditor(id){
    entries=LT.links();editId=id;const entry=entries.find(x=>x.id===id);
    if(id&&!entry){render();return;}
    $('editor-title').textContent=entry?'Edit shortcut':'Add shortcut';$('name').value=entry?.name||'';$('url').value=entry?.url||'';
    $('remove').hidden=!entry;$('error').hidden=true;dialog.showModal();$('name').focus();$('name').select();
  }
  $('cancel').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
  $('edit-form').addEventListener('submit',e=>{
    e.preventDefault();try{
      const name=$('name').value.trim();if(!name)throw Error('Enter a name.');const url=LT.webURL($('url').value);
      const current=LT.links();
      if(editId){if(!current.some(x=>x.id===editId))throw Error('This shortcut was removed.');save(current.map(x=>x.id===editId?{id:editId,name,url}:x));}
      else save([...current,{id:LT.id(),name,url}]);dialog.close();
    }catch(err){$('error').textContent=err.message;$('error').hidden=false;}
  });
  $('remove').addEventListener('click',()=>{if(editId){try{save(LT.links().filter(x=>x.id!==editId));dialog.close();}catch(e){$('error').textContent=e.message;$('error').hidden=false;}}});
  function finishDrag(){dragged=null;dragX=null;if(edgeRAF)cancelAnimationFrame(edgeRAF);edgeRAF=0;grid.querySelectorAll('.dragging,.drop-target').forEach(x=>x.classList.remove('dragging','drop-target'));dropTile=null;renderIfChanged();}
  function edgeScroll(){
    if(dragX===null||!dragged){edgeRAF=0;return;}const r=scroller.getBoundingClientRect(), edge=58;
    const v=dragX<r.left+edge?-Math.min(20,(r.left+edge-dragX)/3):dragX>r.right-edge?Math.min(20,(dragX-r.right+edge)/3):0;
    if(v)scroller.scrollLeft+=v;edgeRAF=requestAnimationFrame(edgeScroll);
  }
  scroller.addEventListener('dragover',e=>{
    if(!dragged)return;e.preventDefault();e.dataTransfer.dropEffect='move';dragX=e.clientX;
    if(wheelRAF){cancelAnimationFrame(wheelRAF);wheelRAF=0;}if(!edgeRAF)edgeRAF=requestAnimationFrame(edgeScroll);
    const target=e.target.closest('.tile');if(dropTile!==target){dropTile?.classList.remove('drop-target');dropTile=target;if(target?.dataset.id!==dragged)target?.classList.add('drop-target');}
  });
  scroller.addEventListener('dragleave',e=>{if(!scroller.contains(e.relatedTarget)){dragX=null;dropTile?.classList.remove('drop-target');dropTile=null;}});
  scroller.addEventListener('drop',e=>{
    if(!dragged)return;e.preventDefault();const target=e.target.closest('.tile');const source=dragged;
    const list=LT.links();const from=list.findIndex(x=>x.id===source);
    let to=target?.classList.contains('add')?0:target?.dataset.id?list.findIndex(x=>x.id===target.dataset.id):list.length-1;
    if(from>=0&&to>=0&&from!==to){const next=list.slice();const [x]=next.splice(from,1);next.splice(to,0,x);save(next);}finishDrag();
  });
  function wheelStep(){
    wheelTarget=Math.max(0,Math.min(scroller.scrollWidth-scroller.clientWidth,wheelTarget));
    const d=wheelTarget-scroller.scrollLeft;
    if(Math.abs(d)<3){scroller.scrollLeft=wheelTarget;wheelRAF=0;return;}
    scroller.scrollLeft+=d*.24;wheelRAF=requestAnimationFrame(wheelStep);
  }
  scroller.addEventListener('wheel',e=>{
    if(e.ctrlKey||dragged||scroller.scrollWidth<=scroller.clientWidth+1)return;
    if(!e.deltaY&&!e.deltaX)return;e.preventDefault();
    const unit=e.deltaMode===1?22:e.deltaMode===2?scroller.clientWidth:1;
    const delta=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*unit;
    const max=scroller.scrollWidth-scroller.clientWidth;
    if(!wheelRAF)wheelTarget=scroller.scrollLeft;
    wheelTarget=Math.max(0,Math.min(max,wheelTarget+delta));
    if(reduced.matches||Math.abs(e.deltaX)>Math.abs(e.deltaY)){if(wheelRAF)cancelAnimationFrame(wheelRAF);wheelRAF=0;scroller.scrollLeft=wheelTarget;}
    else if(!wheelRAF)wheelRAF=requestAnimationFrame(wheelStep);
  },{passive:false});
})();
