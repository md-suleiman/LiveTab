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
    for (const node of document.querySelectorAll('#folder,.tile')) {
      for (const animation of node.getAnimations()) animation.finish();
    }
    const source = press.node;
    drag = {mode:'dragging',source,revision:Shelf.revision(),id:source.dataset.id,group:source.classList.contains('folder'), x:e.clientX,y:e.clientY,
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
  function cancelHold() {
    clearTimeout(drag.timer);
    drag.hold=null;
  }
  function clearProjection() {
    drag.emptyParent?.node.classList.remove('vacated');
    drag.target?.node.classList.remove('merge-ready','swapping');
    drag.preview?.remove();
    drag.preview=null;
    drag.ghost.classList.remove('merging');
    drag.marker.hidden=true;
    drag.marker.classList.remove('exchange');
    for (const slot of drag.projected || []) slot.node.style.translate='';
    drag.projected=null;
    drag.target=null;
    drag.intent=null;
    drag.mode='dragging';
  }
  function holdForFolder(slot,px,py) {
    const anchor=drag.hold;
    if (anchor?.slot===slot && Math.hypot(px-anchor.x,py-anchor.y)<=7) return;
    cancelHold();
    drag.hold={slot,x:px,y:py};
    drag.timer=setTimeout(()=>{
      if (drag?.hold?.slot!==slot || drag.saving) return;
      clearProjection();
      const folder=slot.node.classList.contains('folder');
      drag.mode=folder?'add':'create';
      drag.target=slot;
      drag.intent={parent:slot.id,target:null,after:false};
      drag.ghost.classList.add('merging');
      slot.node.classList.add('merge-ready');
      const preview=document.createElement('span');
      preview.className='merge-preview cluster';
      const current=slot.node.querySelector('.logo');
      const children=folder?[...current.children].slice(0,3):[current];
      for (const logo of children) preview.append(logo.cloneNode(true));
      preview.append(drag.source.querySelector('.logo').cloneNode(true));
      slot.node.append(preview);
      drag.preview=preview;
    },1000);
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
  function mark(dest,viewport) {
    const bounds=viewport.getBoundingClientRect(), el=drag.marker;
    const left=bounds.left+dest.left-viewport.scrollLeft;
    const top=bounds.top+dest.top-viewport.scrollTop;
    el.style.setProperty('--hover',getComputedStyle(viewport).getPropertyValue('--hover'));
    el.style.left=left+'px'; el.style.top=top+'px';
    el.style.width=dest.width+'px'; el.style.height=dest.height+'px';
    el.hidden=!within(left+dest.width/2,top+dest.height/2,bounds);
  }
  function translate(slot,dest) {
    slot.node.style.translate=(dest.left-slot.left)+'px '+(dest.top-slot.top)+'px';
  }
  // Exactly one mode owns the preview and the corresponding write. A hold
  // is only a timer until it replaces that mode. No order is mutated here.
  function exchange(slots,slot,viewport) {
    if (drag.mode!=='swap' || drag.target!==slot) {
      clearProjection();
      drag.mode='swap';
      drag.target=slot;
      drag.intent={target:slot.id};
      drag.projected=[slot];
      slot.node.classList.add('swapping');
      translate(slot,slots.find(s=>s.id===drag.id));
      drag.marker.classList.add('exchange');
    }
    mark(slot,viewport);
  }
  function insert(slots,position,main,viewport) {
    if (drag.mode!=='insert' || drag.projected!==slots || drag.position!==position) {
      clearProjection();
      drag.mode='insert';
      drag.projected=slots;
      drag.position=position;
      if (main) drag.emptyParent?.node.classList.add('vacated');
      const remains=slot=>slot.id!==drag.id && slot!==drag.emptyParent;
      const sequence=slots.filter(remains);
      const index=slots.slice(0,position).filter(remains).length;
      drag.intent={parent:main?null:Shelf.folderId(),target:sequence[index]?.id||null,after:false};
      sequence.splice(index,0,null);
      sequence.forEach((slot,i)=>{
        const dest=slotAt(i,slots,main);
        if (!slot) drag.destination=dest;
        else if (slot!==dest) translate(slot,dest);
      });
    }
    mark(drag.destination,viewport);
  }
  function invalidate() {
    cancelHold();
    clearProjection();
  }
  function update() {
    const {x,y}=drag;
    drag.ghost.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-38%)';
    const main=popup.hidden || !within(x,y,popup.getBoundingClientRect());
    const viewport=main?scroll:inside, slots=main?drag.main:drag.inner;
    const r=viewport.getBoundingClientRect();
    if (!within(x,y,r) || !slots.length || (!main && drag.group)) return invalidate();
    const px=x-r.left+viewport.scrollLeft, py=y-r.top+viewport.scrollTop;
    let best, distance=Infinity;
    for (const slot of slots) {
      const dx=px-slot.left-slot.width/2, dy=py-slot.top-slot.height/2;
      const score=dx*dx+dy*dy;
      if (score<distance) {best=slot;distance=score;}
    }
    const fx=(px-best.left)/best.width, fy=(py-best.top)/best.height;
    if (fx<-.25 || fx>1.25 || fy<-.25 || fy>1.25) return invalidate();
    const same=main?!drag.from:!!drag.from;
    // Use a small exit margin so a hand resting on the boundary can't
    // alternate between an insertion and a swap on successive pixels.
    const margin=(drag.target===best || drag.hold?.slot===best) ? .035 : 0;
    // A second quick drag can start before the last FLIP has settled.
    // Accept the painted center as well as the final center, but only
    // within the same destination cell. Keep all four edges available.
    const painted=performance.now()-press.time<320 && press.painted.get(best.node);
    const arriving=painted && Math.abs(x-painted.x)<best.width*.23 &&
      Math.abs(y-painted.y)<best.height*.27 && fx>.1 && fx<.9 && fy>.06 && fy<.85;
    const center=best.id && (arriving ||
      (fx>.26-margin && fx<.74+margin && fy>.10-margin && fy<.69+margin));
    if (center && (best.id===drag.id || best.id===drag.from)) return invalidate();
    const canHold=center && fx>.22 && fx<.78 && fy>.06 && fy<.73 && main && !drag.group && (same || best.node.classList.contains('folder'));
    if (!canHold) cancelHold();
    else {
      if (drag.target===best && (drag.mode==='create' || drag.mode==='add')) return;
      holdForFolder(best,px,py);
    }
    if (center && same) return exchange(slots,best,viewport);
    // At the top or bottom of a column choose vertically. Side edges
    // select before/after explicitly. Folder grids read left to right.
    const after=main && fx>.25 && fx<.75 ? fy>=.5 : fx>=.5;
    insert(slots,best.id?slots.indexOf(best)+Number(after):1,main,viewport);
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
    // Finish the entire read / reconcile / FLIP sequence in one frame.
    // Keep the source invisible until its animation starts at the ghost.
    const previous=new Map([...drag.main,...drag.inner].map(({node,id})=>
      [id,(node===drag.source && !drag.ghost.hidden ? drag.ghost : node).getBoundingClientRect()]));
    const pair=drag.mode==='committing' && drag.preview && drag.ghost.hidden
      ? previous.get(drag.target.id) : null;
    const root=document.documentElement;
    root.classList.add('settling');
    clearProjection();
    Shelf.refresh();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const node of [...grid.children,...inside.children]) {
        const from=previous.get(node.dataset.id) || (node.classList.contains('folder') && pair);
        if (!from?.width) continue;
        const to=node.getBoundingClientRect(), dx=from.left-to.left, dy=from.top-to.top;
        if (Math.abs(dx)+Math.abs(dy)<.5) continue;
        node.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],
          {id:'settle',duration:300,easing:'cubic-bezier(.13,.86,.22,1)'});
      }
    }
    drag.source.classList.remove('sorting');
    drag.ghost.remove(); drag.marker.remove();
    root.classList.remove('settling','is-sorting');
    drag=null;
  }

  async function finish(commit=false) {
    if (drag?.saving) return;
    release();
    if (!drag) return;
    cancelHold();
    drag.saving=true;
    const {id,mode,intent,revision}=drag;
    if (!commit || !intent) return restore();
    drag.mode='committing';
    if (mode==='create') {
      drag.ghost.hidden=true;
      Shelf.edit({kind:'group',source:id,target:intent.parent,expected:revision,onClose:restore});
      return;
    }
    try {
      await Bookmarks.change(entries=>{
        if (mode==='swap') Bookmarks.swap(entries,id,intent.target);
        else Bookmarks.move(entries,id,intent);
      },revision);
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
      const painted=new Map();
      for (const animation of document.getAnimations()) {
        const tile=animation.effect?.target;
        if (tile?.matches('.tile') && animation.id==='settle') {
          const box=tile.getBoundingClientRect();
          painted.set(tile,{x:box.left+box.width/2,y:box.top+box.height*.38});
        }
      }
      press={node,pointer:e.pointerId,x:e.clientX,y:e.clientY,painted,time:performance.now()};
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
    if (drag && (e.clientX!==drag.x || e.clientY!==drag.y)) {
      drag.x=e.clientX; drag.y=e.clientY; update();
    }
    finish(true);
  });
  document.addEventListener('click',e=>{
    if ((suppressClick && e.detail) || (drag && !e.target.closest('#editor'))) { e.preventDefault(); e.stopImmediatePropagation(); suppressClick=false; }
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
  document.addEventListener('shelfchange',e=>{
    // Keep the active snapshot stable. The locked write compares revisions
    // before saving and restore() always reads the latest committed data.
    if (drag) e.preventDefault();
    else if (press) release();
  });
  window.addEventListener('blur',()=>finish());
  window.addEventListener('resize',()=>finish());
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finish();});
})();
