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
    for (const node of document.querySelectorAll('.tile')) {
      for (const animation of node.getAnimations()) animation.finish();
    }
    const source = press.node;
    drag = {source,revision:Shelf.revision(),id:source.dataset.id,group:source.classList.contains('folder'), x:e.clientX,y:e.clientY,
      main:snapshot(grid,scroll), inner:snapshot(inside,inside), from:inside.contains(source)?Shelf.folderId():null};
    // Pulling out the final member also vacates its parent slot.
    if (drag.from && drag.inner.length===1) drag.emptyParent=drag.main.find(slot=>slot.id===drag.from);
    drag.ghost = source.cloneNode(true);
    drag.ghost.classList.add('ghost');
    const style=getComputedStyle(source);
    for (const prop of ['width','height','--logo','--hover']) drag.ghost.style.setProperty(prop,style.getPropertyValue(prop));
    drag.ghost.tabIndex=-1;
    drag.ghost.removeAttribute('href'); drag.ghost.setAttribute('aria-hidden','true');
    document.body.append(drag.ghost);
    drag.marker = document.createElement('div');
    drag.marker.className='slot-marker'; drag.marker.hidden=true;
    document.body.append(drag.marker);
    source.classList.add('sorting');
    document.documentElement.classList.add('is-sorting');
    try { document.documentElement.setPointerCapture(e.pointerId); }
    catch { finish(); return false; }
    suppressClick=true;
    return true;
  }
  function resetHover() {
    clearTimeout(drag.timer); clearTimeout(drag.settleHover);
    drag.ghost.classList.remove('merging');
    drag.hover?.node.classList.remove('merge-ready');
    drag.preview?.remove(); drag.preview=null; drag.hover=null; drag.armed=false;
  }
  function arm(slot) {
    if (drag.hover===slot) return;
    resetHover();
    drag.hover=slot;
    // Crossing a tile shouldn't undo the space already made for a drop.
    // Let a deliberate hover settle on the fixed slot before showing the pair.
    drag.settleHover=setTimeout(() => {
      if (drag?.hover===slot) { clearProjection(); drag.marker.hidden=true; }
    },150);
    drag.timer=setTimeout(() => {
      if (!drag || drag.hover!==slot) return;
      drag.armed=true;
      drag.ghost.classList.add('merging');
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
    drag.emptyParent?.node.classList.remove('vacated');
    if (!drag.projected) return;
    for (const slot of drag.projected) slot.node.style.translate='';
    drag.projected=null; drag.insert=null;
  }
  function slotAt(index, slots, main) {
    if (slots[index]) return slots[index];
    const first=slots[0];
    const style=getComputedStyle(main?grid:inside);
    const cols=main?2:style.gridTemplateColumns.split(' ').length;
    const [col,row]=main?Shelf.cell(index):[index%cols+1,Math.floor(index/cols)+1];
    return {...first,left:first.left+(col-1)*(first.width+parseFloat(style.columnGap)),
      top:first.top+(row-1)*(first.height+parseFloat(style.rowGap))};
  }
  function project(slots, index, main, viewport) {
    const changed=drag.projected!==slots || drag.insert!==index;
    if(changed) clearProjection();
    drag.insert=index;
    if (main) drag.emptyParent?.node.classList.add('vacated');
    const sequence=slots.filter(s=>s.id!==drag.id && s!==drag.emptyParent);
    sequence.splice(index,0,null);
    drag.projected=slots;
    const bounds=viewport.getBoundingClientRect();
    sequence.forEach((slot,i)=>{
      const dest=slotAt(i,slots,main);
      if (slot) {
        if(changed) slot.node.style.translate=(dest.left-slot.left)+'px '+(dest.top-slot.top)+'px';
      } else {
        const el=drag.marker;
        if (changed) el.style.setProperty('--hover',getComputedStyle(viewport).getPropertyValue('--hover'));
        el.style.left=(bounds.left+dest.left-viewport.scrollLeft)+'px';
        el.style.top=(bounds.top+dest.top-viewport.scrollTop)+'px';
        el.style.width=dest.width+'px'; el.style.height=dest.height+'px';
        el.hidden=!within(parseFloat(el.style.left)+dest.width/2,parseFloat(el.style.top)+dest.height/2,bounds);
      }
    });
  }
  function update() {
    const {x,y}=drag;
    drag.ghost.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-38%)';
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
    // Horizontal edges indicate explicit before/after. Within a column use
    // vertical position. The popup has a conventional left-to-right grid.
    const index=slots.indexOf(best);
    const center=main && !drag.group && best.id && best.id!==drag.id &&
      best.id!==drag.from && fx>.26 && fx<.74 && fy>.05 && fy<.73;
    const after=center && !drag.from ? index>slots.findIndex(slot=>slot.id===drag.id)
      : main && fx>.25 && fx<.75 ? fy>=.5 : fx>=.5;
    const position=!best.id ? 1 : index+Number(after);
    const remains=slot=>slot.id!==drag.id && slot!==drag.emptyParent;
    const remaining=slots.filter(remains);
    const insert=slots.slice(0,position).filter(remains).length;
    const before=remaining[insert];
    drag.intent={parent,target:before?.id||null,after:false};
    if (center) {
      if (drag.hover!==best) project(slots,insert,main,viewport);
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
  function release() {
    const pointer=press?.pointer;
    press=null;
    cancelAnimationFrame(frame);
    const root=document.documentElement;
    if (pointer!=null && root.hasPointerCapture(pointer)) root.releasePointerCapture(pointer);
  }

  function restore() {
    // Record the last painted positions, including partially finished transitions.
    // Reconcile the final DOM and remove all projection styles before the next paint.
    const previous=new Map([...drag.main,...drag.inner].map(({node,id})=>
      [id,(node===drag.source && !drag.ghost.hidden ? drag.ghost : node).getBoundingClientRect()]));
    document.documentElement.classList.remove('is-sorting');
    clearProjection();
    resetHover();
    drag.source.classList.remove('sorting');
    drag.ghost.remove(); drag.marker.remove();
    drag=null;
    Shelf.refresh();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const node of [...grid.children,...inside.children]) {
      const from=previous.get(node.dataset.id);
      if (!from || !from.width) continue;
      const to=node.getBoundingClientRect(), dx=from.left-to.left, dy=from.top-to.top;
      if (Math.abs(dx)+Math.abs(dy)<.5) continue;
      node.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],
        {duration:155,easing:'cubic-bezier(.2,.75,.3,1)'});
    }
  }

  async function finish(commit=false) {
    if (drag?.saving) return;
    release();
    if (!drag) return;
    drag.saving=true;
    clearTimeout(drag.timer); clearTimeout(drag.settleHover);
    const {id,hover,armed,intent,revision}=drag;
    if (!commit || !intent) return restore();
    if (armed && !hover.node.classList.contains('folder')) {
      // The naming dialog owns this pending operation until Save or Cancel.
      drag.ghost.hidden=true;
      document.getElementById('editor').addEventListener('close',restore,{once:true});
      Shelf.edit({kind:'group',source:id,target:hover.id,expected:revision});
      return;
    }
    const dest=armed ? {parent:hover.id,target:null,after:false} : intent;
    try {
      // Never reveal the old position while another tab holds the write lock.
      await Bookmarks.change(entries=>Bookmarks.move(entries,id,dest),revision);
    } catch (err) { Shelf.notice(err.message); }
    finally { restore(); }
  }

  document.addEventListener('dragstart',e=>{
    if (press || drag || e.target.closest?.('.tile')) e.preventDefault();
  },true);
  document.addEventListener('selectstart',e=>{
    if (press || (drag && !drag.saving) || e.target.closest?.('.tile')) e.preventDefault();
  });
  document.addEventListener('pointerdown',e=>{
    if (drag?.saving) { if (e.target.closest('#editor')) suppressClick=false; return; }
    if (drag || press) return;
    suppressClick=false;
    const node=e.target.closest('.tile[data-id]');
    if (node && e.button===0 && e.isPrimary && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      press={node,pointer:e.pointerId,x:e.clientX,y:e.clientY};
    }
  });
  document.addEventListener('pointermove',e=>{
    if (!press || e.pointerId!==press.pointer) return;
    if (!(e.buttons&1)) return finish();
    if (!drag) {
      if (Math.hypot(e.clientX-press.x,e.clientY-press.y)<6) return;
      if (!start(e)) return;
      frame=requestAnimationFrame(autoScroll);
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
    if (drag && !drag.saving && e.key==='Escape') {e.preventDefault();e.stopImmediatePropagation();finish();}
  },true);
  for (const event of ['pointercancel','lostpointercapture']) {
    document.addEventListener(event,e=>{
      if (press?.pointer===e.pointerId && (event==='pointercancel' || e.target===document.documentElement)) finish();
    });
  }
  for (const view of [scroll,inside,window]) {
    view.addEventListener('scroll',()=>{ if (drag && !drag.saving) update(); });
  }
  document.addEventListener('shelfchange',()=>finish());
  window.addEventListener('blur',()=>finish());
  window.addEventListener('resize',()=>finish());
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finish();});
})();
