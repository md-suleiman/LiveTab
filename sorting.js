'use strict';

(() => {
  const {grid, scroll, popup, inside} = Shelf;
  let press, drag, frame, suppressClick = false;
  const within = (x,y,r) => x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;

  // Hit testing uses the original slots in scroll-content coordinates. The visual
  // translations below never change those slots or the stored order.
  function snapshot(container, viewport) {
    const origin = viewport.getBoundingClientRect();
    return [...container.children].map(node => {
      const r = node.getBoundingClientRect();
      return {node,id:node.dataset.id,left:r.left-origin.left+viewport.scrollLeft,
        top:r.top-origin.top+viewport.scrollTop,width:r.width,height:r.height};
    });
  }
  function start(e) {
    const source = press.node;
    drag = {source,id:source.dataset.id,group:source.classList.contains('folder'), x:e.clientX,y:e.clientY,
      main:snapshot(grid,scroll), inner:snapshot(inside,inside), from:inside.contains(source)?Shelf.folderId():null};
    drag.ghost = source.cloneNode(true);
    drag.ghost.classList.add('ghost');
    drag.ghost.removeAttribute('href'); drag.ghost.setAttribute('aria-hidden','true');
    document.body.append(drag.ghost);
    drag.marker = document.createElement('div');
    drag.marker.className='slot-marker'; drag.marker.hidden=true;
    document.body.append(drag.marker);
    source.classList.add('sorting');
    document.documentElement.classList.add('is-sorting');
    document.documentElement.setPointerCapture(e.pointerId);
    suppressClick=true;
  }
  function resetHover() {
    clearTimeout(drag.timer);
    drag.hover?.node.classList.remove('merge-ready');
    drag.preview?.remove(); drag.preview=null; drag.hover=null; drag.armed=false;
  }
  function arm(slot) {
    if (drag.hover===slot) return;
    resetHover();
    drag.hover=slot;
    drag.timer=setTimeout(() => {
      if (!drag || drag.hover!==slot) return;
      drag.armed=true;
      slot.node.classList.add('merge-ready');
      if (!slot.node.classList.contains('folder')) {
        const preview=document.createElement('span');
        preview.className='merge-preview cluster';
        preview.append(slot.node.querySelector('.logo').cloneNode(true),drag.source.querySelector('.logo').cloneNode(true));
        slot.node.append(preview); drag.preview=preview;
      }
      drag.marker.hidden=true;
    },450);
  }
  function clearProjection() {
    if (!drag.projected) return;
    for (const slot of drag.projected) slot.node.style.translate='';
    drag.projected=null; drag.insert=null;
  }
  function slotAt(index, slots, main) {
    if (slots[index]) return slots[index];
    const first=slots[0];
    const style=getComputedStyle(main?grid:inside);
    const cols=main?Shelf.columns():style.gridTemplateColumns.split(' ').length;
    const [col,row]=main?Shelf.cell(index,cols):[index%cols+1,Math.floor(index/cols)+1];
    return {...first,left:first.left+(col-1)*(first.width+parseFloat(style.columnGap)),
      top:first.top+(row-1)*(first.height+parseFloat(style.rowGap))};
  }
  function project(slots, index, main, viewport) {
    const changed=drag.projected!==slots || drag.insert!==index;
    if(changed) clearProjection();
    drag.insert=index;
    const sequence=slots.filter(s=>s.id!==drag.id);
    sequence.splice(index,0,null);
    drag.projected=slots;
    const bounds=viewport.getBoundingClientRect();
    sequence.forEach((slot,i)=>{
      const dest=slotAt(i,slots,main);
      if (slot) {
        if(changed) slot.node.style.translate=(dest.left-slot.left)+'px '+(dest.top-slot.top)+'px';
      } else {
        const el=drag.marker;
        el.style.left=(bounds.left+dest.left-viewport.scrollLeft)+'px';
        el.style.top=(bounds.top+dest.top-viewport.scrollTop)+'px';
        el.style.width=dest.width+'px'; el.style.height=dest.height+'px';
        el.hidden=!within(parseFloat(el.style.left)+dest.width/2,parseFloat(el.style.top)+dest.height/2,bounds);
      }
    });
  }
  function update() {
    const {x,y}=drag;
    drag.ghost.style.left=x+'px'; drag.ghost.style.top=y+'px';
    const overPopup=!popup.hidden && within(x,y,popup.getBoundingClientRect());
    const main=!overPopup, viewport=main?scroll:inside, slots=main?drag.main:drag.inner;
    const r=viewport.getBoundingClientRect();
    drag.intent=null;
    if (!within(x,y,r) || !slots.length || (!main && drag.group)) {
      resetHover(); clearProjection(); drag.marker.hidden=true; return;
    }
    const px=x-r.left+viewport.scrollLeft, py=y-r.top+viewport.scrollTop;
    let best, distance=Infinity;
    for (const slot of slots) {
      const dx=px-slot.left-slot.width/2, dy=py-slot.top-slot.height/2;
      const score=dx*dx+dy*dy;
      if (score<distance) {best=slot;distance=score;}
    }
    const fx=(px-best.left)/best.width, fy=(py-best.top)/best.height;
    const parent=main?null:Shelf.folderId();
    const after=fx>=.5;
    const index=slots.indexOf(best);
    const position=!best.id ? 1 : index+Number(after);
    const remaining=slots.filter(slot=>slot.id!==drag.id);
    const insert=slots.slice(0,position).filter(slot=>slot.id!==drag.id).length;
    const before=remaining[insert];
    drag.intent={parent,target:before?.id||null,after:false};
    const center=main && !drag.group && best.id && best.id!==drag.id &&
      best.id!==drag.from && fx>.26 && fx<.74 && fy>.05 && fy<.73;
    if (center) {
      clearProjection(); drag.marker.hidden=true;
      arm(best);
    } else {
      resetHover(); project(slots,insert,main,viewport);
    }
  }
  function autoScroll(time) {
    if (!drag) return;
    const dt=Math.min(32,time-(drag.lastFrame||time)); drag.lastFrame=time;
    const vertical=!popup.hidden && within(drag.x,drag.y,popup.getBoundingClientRect());
    const view=vertical?inside:scroll, r=view.getBoundingClientRect();
    if (within(drag.x,drag.y,r)) {
      const pos=vertical?drag.y:drag.x, lo=vertical?r.top:r.left, hi=vertical?r.bottom:r.right;
      const edge=Math.min(42,(hi-lo)/4);
      const speed=pos<lo+edge ? -(lo+edge-pos)/edge : pos>hi-edge ? (pos-hi+edge)/edge : 0;
      const key=vertical?'scrollTop':'scrollLeft', old=view[key];
      if (speed) view[key]+=speed*dt*.7;
      if (old!==view[key]) update();
    }
    frame=requestAnimationFrame(autoScroll);
  }
  function finish(commit=false) {
    const pointer=press?.pointer; press=null;
    if (!drag) return;
    const {id,hover,armed,intent}=drag;
    clearProjection(); resetHover();
    drag.source.classList.remove('sorting');
    drag.ghost.remove(); drag.marker.remove(); drag=null;
    cancelAnimationFrame(frame);
    document.documentElement.classList.remove('is-sorting');
    if (pointer!=null && document.documentElement.hasPointerCapture(pointer)) document.documentElement.releasePointerCapture(pointer);
    if (!commit || !intent) return;
    if (armed && !hover.node.classList.contains('folder')) {
      Shelf.edit({kind:'group',source:id,target:hover.id}); return;
    }
    const dest=armed ? {parent:hover.id,target:null,after:false} : intent;
    Shelf.save(entries=>Bookmarks.move(entries,id,dest)).catch(err=>Shelf.notice(err.message));
  }
  document.addEventListener('pointerdown',e=>{
    suppressClick=false;
    const node=e.target.closest('.tile[data-id]');
    if (node && e.button===0 && e.isPrimary && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      press={node,pointer:e.pointerId,x:e.clientX,y:e.clientY};
    }
  });
  document.addEventListener('pointermove',e=>{
    if (!press || e.pointerId!==press.pointer) return;
    if (!drag) {
      if (Math.hypot(e.clientX-press.x,e.clientY-press.y)<6) return;
      start(e); frame=requestAnimationFrame(autoScroll);
    }
    drag.x=e.clientX; drag.y=e.clientY; update();
  });
  document.addEventListener('pointerup',e=>{
    if (!press || e.pointerId!==press.pointer) return;
    if (drag) { drag.x=e.clientX; drag.y=e.clientY; update(); }
    finish(true);
  });
  document.addEventListener('click',e=>{
    if (suppressClick && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); suppressClick=false; }
  },true);
  document.addEventListener('keydown',e=>{
    if (drag && e.key==='Escape') {e.preventDefault();e.stopImmediatePropagation();finish();}
  },true);
  for (const event of ['pointercancel','lostpointercapture','shelfchange']) document.addEventListener(event,()=>finish());
  window.addEventListener('blur',()=>finish());
  window.addEventListener('resize',()=>finish());
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finish();});
})();
