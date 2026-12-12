'use strict';

(() => {
  const {grid, scroll, popup, inside} = Shelf;
  const threshold = 2;
  const motion = new WeakMap();
  let press, drag, frame;
  const within = (x,y,r) => x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;

  // Hit testing uses the original slots in scroll-content coordinates. The visual
  // marker and ghost never change those slots or the stored order.
  function snapshot(container, viewport) {
    const origin = viewport.getBoundingClientRect();
    return [...container.children].map(node => {
      const r = node.getBoundingClientRect();
      // Subtract a running FLIP's translation, without forcing it to finish.
      const offset = motion.has(node) ? new DOMMatrixReadOnly(getComputedStyle(node).transform) : null;
      return {node,id:node.dataset.id,left:r.left-origin.left+viewport.scrollLeft-(offset?.m41||0),
        top:r.top-origin.top+viewport.scrollTop-(offset?.m42||0),width:r.width,height:r.height};
    });
  }
  function start(e) {
    try { document.documentElement.setPointerCapture(e.pointerId); }
    catch { release(); return false; }
    const source = press.node;
    drag = {mode:'dragging',source,revision:Shelf.revision(),id:source.dataset.id,group:source.classList.contains('folder'), x:e.clientX,y:e.clientY,
      main:snapshot(grid,scroll), inner:snapshot(inside,inside), from:inside.contains(source)?Shelf.folderId():null};
    drag.shelfBounds=scroll.getBoundingClientRect();
    // Pulling out the final member also vacates its parent slot.
    if (drag.from && drag.inner.length===1) drag.emptyParent=drag.main.find(slot=>slot.id===drag.from);
    drag.ghost=document.createElement('div');
    drag.ghost.className='tile ghost';
    drag.ghost.inert=true;
    drag.ghost.setAttribute('aria-hidden','true');
    const logo=source.querySelector('.logo');
    drag.size=logo.offsetWidth;
    drag.ghost.style.setProperty('--logo',drag.size+'px');
    drag.ghost.append(copyLogo(logo));
    document.body.append(drag.ghost);
    drag.marker = document.createElement('div');
    drag.marker.className='slot-marker'; drag.marker.hidden=true;
    drag.marker.setAttribute('aria-hidden','true');
    document.body.append(drag.marker);
    source.classList.add('sorting');
    document.documentElement.classList.add('is-sorting');
    return true;
  }
  function copyLogo(logo) {
    const copy=logo.cloneNode(true);
    for (const image of copy.querySelectorAll('img')) image.decoding='sync';
    return copy;
  }
  function cancelHold() {
    clearTimeout(drag.timer);
    drag.hold=null;
  }
  function clearProjection() {
    drag.emptyParent?.node.classList.remove('vacated');
    drag.target?.node.classList.remove('merge-ready');
    drag.preview?.remove();
    drag.preview=null;
    drag.ghost.classList.remove('merging','exchanging');
    drag.marker.hidden=true;
    drag.marker.className='slot-marker';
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
      for (const logo of children) preview.append(copyLogo(logo));
      preview.append(copyLogo(drag.source.querySelector('.logo')));
      slot.node.append(preview);
      drag.preview=preview;
    },1000);
  }
  // Previews are overlays. Even a slow journey across five edges and four
  // centers is not an instruction to move any of the tiles along the way.
  // Only a committed drop supplies a new layout for FLIP to animate.
  function placeGhost(x,y,bounds,scale=1) {
    if (bounds) {
      const pad=drag.size*scale/2+2;
      x=Math.max(bounds.left+pad,Math.min(bounds.right-pad,x));
      y=Math.max(bounds.top+pad,Math.min(bounds.bottom-pad,y));
    }
    drag.ghost.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+scale+')';
  }
  function mark(slot,viewport,bounds) {
    const el=drag.marker;
    const left=bounds.left+slot.left-viewport.scrollLeft;
    const top=bounds.top+slot.top-viewport.scrollTop;
    if (left===drag.markerLeft && top===drag.markerTop && !el.hidden) return;
    drag.markerLeft=left; drag.markerTop=top;
    el.style.left=left+'px'; el.style.top=top+'px';
    el.style.width=slot.width+'px'; el.style.height=slot.height+'px';
    const crop=[bounds.top-top,left+slot.width-bounds.right,
      top+slot.height-bounds.bottom,bounds.left-left].map(d=>Math.max(0,d)+'px');
    el.style.clipPath='inset('+crop.join(' ')+')';
    el.hidden=false;
  }
  function exchange(slot,viewport,bounds) {
    if (drag.mode!=='swap' || drag.target!==slot) {
      clearProjection();
      drag.mode='swap';
      drag.target=slot;
      drag.intent={target:slot.id};
      drag.marker.classList.add('exchange');
      const logo=slot.node.firstElementChild;
      drag.centerY=logo.offsetTop+logo.offsetHeight/2;
      drag.marker.style.setProperty('--center',drag.centerY+'px');
      drag.ghost.classList.add('exchanging');
    }
    mark(slot,viewport,bounds);
    // Keep both pieces of artwork visible. Fit the lifted logo on the
    // free side of the target, including at either end of a scrolled shelf.
    const x=drag.markerLeft+slot.width/2, y=drag.markerTop+drag.centerY;
    const offset=drag.size*.88+3;
    const right=x+offset+drag.size*.38<=bounds.right;
    drag.marker.classList.toggle('reverse',!right);
    placeGhost(x+(right?offset:-offset),y-drag.size*.24,bounds,.72);
  }
  function insert(slot,after,main,viewport,bounds,side) {
    const edge=!slot.id?'bottom':side?(after?'right':'left'):(after?'bottom':'top');
    if (drag.mode!=='insert' || drag.target!==slot || drag.edge!==edge) {
      clearProjection();
      drag.mode='insert';
      drag.target=slot;
      drag.edge=edge;
      if (main) drag.emptyParent?.node.classList.add('vacated');
      const slots=main?drag.main:drag.inner;
      const position=!slot.id?1:slots.indexOf(slot)+Number(after);
      const before=slots.slice(position).find(s=>s.id!==drag.id && s!==drag.emptyParent);
      drag.intent={parent:main?null:Shelf.folderId(),target:before?.id||null,after:false};
      drag.marker.classList.add('insertion',edge);
    }
    mark(slot,viewport,bounds);
  }
  function invalidate() {
    cancelHold();
    if (drag.mode!=='dragging') clearProjection();
  }
  function update() {
    const {x,y}=drag;
    const main=popup.hidden || !within(x,y,popup.getBoundingClientRect());
    const viewport=main?scroll:inside, slots=main?drag.main:drag.inner;
    const r=main?drag.shelfBounds:viewport.getBoundingClientRect();
    const over=within(x,y,r);
    placeGhost(x,y,over?r:null);
    if (!over || !slots.length || (!main && drag.group)) return invalidate();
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
    const locked=(drag.mode!=='insert' && drag.target===best) || drag.hold?.slot===best;
    const margin=locked ? .035 : 0;
    // A second quick drag can start before the last FLIP has settled.
    // Use the center seen on press only inside the nearest logical cell.
    // In a diagonal exchange the arriving logo can still touch its top
    // edge. Its center takes priority there until the motion settles.
    const painted=motion.has(best.node) && press.painted.get(best.node);
    const arriving=painted && Math.abs(x-painted.x)<best.width*.29 &&
      Math.abs(y-painted.y)<best.height*.31 && fx>.08 && fx<.92;
    const center=best.id && (arriving ||
      (fx>.26-margin && fx<.74+margin && fy>.10-margin && fy<.69+margin));
    if (center && (best.id===drag.id || best.id===drag.from)) return invalidate();
    const canHold=center && fx>.22 && fx<.78 && fy>.06 && fy<.73 && main && !drag.group && (same || best.node.classList.contains('folder'));
    if (!canHold) cancelHold();
    else {
      if (drag.target===best && (drag.mode==='create' || drag.mode==='add')) return;
      holdForFolder(best,px,py);
    }
    if (center && same) return exchange(best,viewport,r);
    // At the top or bottom of a column choose vertically. Side edges
    // select before/after explicitly. Folder grids read left to right.
    const side=!main || fx<.25 || fx>.75;
    const after=side ? fx>=.5 : fy>=.5;
    insert(best,after,main,viewport,r,side);
  }
  function autoScroll(time) {
    if (!drag || drag.saving) return;
    const dt=Math.min(32,time-(drag.lastFrame||time)); drag.lastFrame=time;
    const vertical=!popup.hidden && within(drag.x,drag.y,popup.getBoundingClientRect());
    const view=vertical?inside:scroll, r=vertical?inside.getBoundingClientRect():drag.shelfBounds;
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
    document.removeEventListener('pointerrawupdate',rawMotion,true);
    cancelAnimationFrame(frame);
    const root=document.documentElement;
    if (pointer!=null && root.hasPointerCapture(pointer)) {
      try { root.releasePointerCapture(pointer); } catch { /* Already cancelled by Chrome. */ }
    }
  }

  function settle(node,from,to) {
    // Retarget from the last painted rectangle. No CSS translation competes
    // with this transform and a new press never finishes an old animation.
    const dx=from.left-to.left, dy=from.top-to.top;
    if (Math.abs(dx)+Math.abs(dy)<.5) return;
    // The departing tile can overlap the landing slot on the first frame.
    // Keep the lifted tile on top for both painting and hit testing.
    const zIndex=node===drag.source?'1':'auto';
    const animation=node.animate([
      {transform:'translate('+dx+'px,'+dy+'px)',zIndex},{transform:'none',zIndex}
    ],{duration:285,easing:'cubic-bezier(.13,.86,.22,1)'});
    motion.set(node,animation);
    animation.onfinish=animation.oncancel=()=>{
      if (motion.get(node)===animation) motion.delete(node);
    };
  }

  function restore() {
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const previous=new Map();
    const lifted=!drag.ghost.hidden && !drag.preview;
    for (const {node,id} of [...drag.main,...drag.inner]) {
      const visible=node===drag.source && lifted ? drag.ghost : node;
      previous.set(id,visible.getBoundingClientRect());
    }
    const pair=drag.preview && drag.ghost.hidden ? previous.get(drag.target.id) : null;
    clearProjection();
    // Read all old positions before writing. Keep the original hidden until
    // its animation is installed, even if the storage lock took several frames.
    Shelf.refresh();
    const nodes=[...grid.children,...inside.children];
    const boxes=nodes.map(node=>node.getBoundingClientRect());
    const retarget=[];
    nodes.forEach((node,i)=>{
      const before=previous.get(node.dataset.id);
      const moving=motion.get(node);
      if (!moving) return;
      if (node!==drag.source && before && !reduced &&
          Math.hypot(before.left-boxes[i].left,before.top-boxes[i].top)<.5) return;
      moving.cancel();
      motion.delete(node);
      retarget.push(node);
    });
    if (!reduced) {
      const finalBoxes=new Map(retarget.map(node=>[node,node.getBoundingClientRect()]));
      nodes.forEach((node,i)=>{
        if (motion.has(node)) return;
        const from=previous.get(node.dataset.id) || (node.classList.contains('folder') && pair);
        if (!from?.width) return;
        const to=finalBoxes.get(node)||boxes[i];
        if (node===drag.source && lifted) {
          // The floating object is a logo, not a whole tile. Match centers
          // and scale independently of the label or destination row height.
          const logo=node.firstElementChild;
          const left=from.left+from.width/2-to.width/2;
          const top=from.top+from.height/2-logo.offsetTop-logo.offsetHeight/2;
          settle(node,{left,top},to);
          const scale=from.width/logo.offsetWidth;
          if (Math.abs(scale-1)>.01) logo.animate([{scale:String(scale)},{scale:'1'}],
            {duration:230,easing:'cubic-bezier(.2,.8,.22,1)'});
          node.lastElementChild.animate([{opacity:0},{opacity:1}],{duration:145});
        } else settle(node,from,to);
      });
    }
    drag.source.classList.remove('sorting','committed');
    drag.ghost.remove(); drag.marker.remove();
    document.documentElement.classList.remove('is-sorting');
    drag=null;
  }

  async function finish(commit=false) {
    release();
    if (drag?.saving) return;
    if (!drag) return;
    cancelHold();
    drag.saving=true;
    const {id,mode,intent,revision}=drag;
    if (!commit || !intent) return restore();
    drag.mode='committing';
    drag.source.classList.add('committed');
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
  // Mouse: pressed -> released -> trusted click, or pressed -> moved ->
  // dragging -> drop/cancel. A moved press cannot become a click again.
  // Neither rendering nor a pending storage write grants navigation.
  const tileFor=e=>e.target.closest?.('#grid > .tile, #contents > .tile');
  const moved=e=>Math.hypot(e.clientX-press.x,e.clientY-press.y)*press.scale>=threshold;
  const matches=e=>press && e.pointerId===press.pointer;
  const discardRelease=()=>{ if (press?.phase==='released') release(); };
  function observeMotion(e) {
    if (press.phase==='pressed' && (moved(e) || e.getCoalescedEvents?.().some(moved))) {
      press.phase='moved';
    }
  }

  document.addEventListener('pointerdown',e=>{
    if (press) finish();
    const node=tileFor(e);
    if (!e.isTrusted || !e.isPrimary || !node || (e.button!==0 && e.button!==1) ||
        e.buttons!==(e.button===1?4:1)) return;
    const sortable=node.dataset.id && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button===0;
    const painted=new Map();
    for (const tile of [...grid.children,...inside.children]) {
      if (!motion.has(tile)) continue;
      const box=tile.getBoundingClientRect();
      painted.set(tile,{x:box.left+box.width/2,y:box.top+box.height*.38});
    }
    press={phase:'pressed',node,pointer:e.pointerId,button:e.button,
      x:e.clientX,y:e.clientY,scale:Math.max(1,devicePixelRatio),painted,sortable:sortable && !drag};
    document.addEventListener('pointerrawupdate',rawMotion,{capture:true,passive:true});
  },true);

  // Raw samples catch out-and-back movement between two browser frames.
  // They only latch movement. Layout work stays on the normal move stream.
  function rawMotion(e) {
    if (matches(e) && press.phase==='pressed') observeMotion(e);
  }
  document.addEventListener('pointermove',e=>{
    if (!matches(e)) return;
    if (press.phase==='released' || e.buttons!==(press.button===1?4:1)) return finish();
    observeMotion(e);
    if (press.phase==='pressed') return;
    if (press.phase==='moved') {
      if (!press.sortable) return release();
      press.phase='dragging';
      if (!start(e)) return;
      frame=requestAnimationFrame(autoScroll);
    }
    drag.x=e.clientX; drag.y=e.clientY; update();
  },true);

  // Middle clicks on buttons may start Chrome autoscroll and never emit
  // auxclick. Prevent autoscroll, then use the matched, stationary release.
  document.addEventListener('mousedown',e=>{
    if (e.button===1 && tileFor(e)) e.preventDefault();
  },true);
  document.addEventListener('pointerup',e=>{
    if (!matches(e)) return;
    if (!e.isTrusted || e.buttons || e.button!==press.button) return finish();
    if (press.phase!=='dragging') {
      observeMotion(e);
      if (press.phase!=='pressed' || tileFor(e)!==press.node) return release();
      if (e.button===1) {
        const {node}=press;
        release();
        if (node.matches('[role=link]')) Shelf.activate(node,e);
        return;
      }
      press.phase='released';
      press.up=e.timeStamp;
      press.endX=e.clientX; press.endY=e.clientY;
      // Chrome dispatches the matching click in this input task. If it
      // never arrives, retire this specific release at the task boundary.
      const released=press;
      scheduler.postTask(()=>{ if (press===released) release(); });
      return;
    }
    if (e.clientX!==drag.x || e.clientY!==drag.y) {
      drag.x=e.clientX; drag.y=e.clientY; update();
    }
    finish(true);
  },true);

  function checkActivation(e) {
    const node=tileFor(e);
    if (!node) return discardRelease();
    if (e.button===2) return;
    // None of these buttons has a default navigation action, including
    // copies in a fading popup. Only this path may open a pointer target.
    e.preventDefault();
    e.stopImmediatePropagation();
    const allowed=press?.phase==='released' && press.node===node &&
      matches(e) && press.button===e.button && e.timeStamp>=press.up &&
      e.type==='click' && e.detail>0 && !!e.pointerType &&
      Math.abs(press.endX-e.clientX)<1 && Math.abs(press.endY-e.clientY)<1;
    const assistive=!press && !drag && !e.detail && !e.pointerType &&
      e.pointerId===-1 && e.type==='click' && node===document.activeElement;
    discardRelease();
    if (e.isTrusted && (allowed || assistive)) Shelf.activate(node,e,assistive);
  }
  document.addEventListener('click',checkActivation,true);
  document.addEventListener('auxclick',checkActivation,true);
  document.addEventListener('keydown',e=>{
    discardRelease();
    if (press && e.key==='Escape') {
      e.preventDefault(); e.stopImmediatePropagation(); finish(); return;
    }
    const node=tileFor(e);
    if (!node || !['Enter',' '].includes(e.key)) return;
    e.preventDefault();
    if (!e.isTrusted || e.repeat || press || drag || node!==document.activeElement) return;
    Shelf.activate(node,e,true);
  },true);
  for (const event of ['pointercancel','lostpointercapture']) {
    document.addEventListener(event,e=>{ if (matches(e)) finish(); },true);
  }
  document.addEventListener('pointerout',e=>{
    if (!e.relatedTarget && matches(e) && press.phase!=='dragging') finish();
  },true);
  for (const event of ['wheel','contextmenu','keyup','focusin']) {
    document.addEventListener(event,discardRelease,true);
  }
  for (const view of [scroll,inside,window]) {
    view.addEventListener('scroll',()=>{
      discardRelease();
      press?.painted.clear();
      if (drag && !drag.saving) {
        if (view===window) drag.shelfBounds=scroll.getBoundingClientRect();
        update();
      }
    });
  }
  document.addEventListener('shelfchange',e=>{
    // Keep the active snapshot stable. The locked write compares revisions
    // before saving and restore() always reads the latest committed data.
    discardRelease();
    if (drag) e.preventDefault();
    else if (press) release();
  });
  document.addEventListener('livetabinactive',()=>finish());
  window.addEventListener('blur',()=>finish());
  window.addEventListener('resize',()=>finish());
  window.addEventListener('pagehide',()=>finish());
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finish();});
})();
