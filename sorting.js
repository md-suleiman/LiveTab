'use strict';

(() => {
  const {grid, scroll, popup, inside} = Shelf;
  const threshold = 2;
  const motion = new WeakMap();
  let gesture=null, frame;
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
    catch { finish(); return false; }
    const source = gesture.node;
    Object.assign(gesture,{phase:'dragging',mode:'dragging',source,revision:Shelf.revision(),
      group:source.classList.contains('folder'),x:e.clientX,y:e.clientY,
      main:snapshot(grid,scroll), inner:snapshot(inside,inside), from:inside.contains(source)?Shelf.folderId():null});
    gesture.shelfBounds=scroll.getBoundingClientRect();
    // Pulling out the final member also vacates its parent slot.
    if (gesture.from && gesture.inner.length===1) gesture.emptyParent=gesture.main.find(slot=>slot.id===gesture.from);
    gesture.ghost=document.createElement('div');
    gesture.ghost.className='tile ghost';
    gesture.ghost.inert=true;
    gesture.ghost.setAttribute('aria-hidden','true');
    const logo=source.querySelector('.logo');
    gesture.size=logo.offsetWidth;
    gesture.ghost.style.setProperty('--logo',gesture.size+'px');
    gesture.ghost.append(copyLogo(logo));
    document.body.append(gesture.ghost);
    gesture.marker = document.createElement('div');
    gesture.marker.className='slot-marker'; gesture.marker.hidden=true;
    gesture.marker.setAttribute('aria-hidden','true');
    document.body.append(gesture.marker);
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
    clearTimeout(gesture.timer);
    gesture.hold=null;
  }
  function clearProjection() {
    gesture.emptyParent?.node.classList.remove('vacated');
    gesture.target?.node.classList.remove('merge-ready');
    gesture.preview?.remove();
    gesture.preview=null;
    gesture.ghost.classList.remove('merging','exchanging');
    gesture.marker.hidden=true;
    gesture.marker.className='slot-marker';
    gesture.target=null;
    gesture.intent=null;
    gesture.mode='dragging';
  }
  function holdForFolder(slot,px,py) {
    const anchor=gesture.hold;
    if (anchor?.slot===slot && Math.hypot(px-anchor.x,py-anchor.y)<=7) return;
    cancelHold();
    const hold=gesture.hold={slot,x:px,y:py};
    gesture.timer=setTimeout(()=>{
      if (gesture?.hold!==hold || gesture.phase!=='dragging') return;
      clearProjection();
      const folder=slot.node.classList.contains('folder');
      gesture.mode=folder?'add':'create';
      gesture.target=slot;
      gesture.intent={parent:slot.id,target:null,after:false};
      gesture.ghost.classList.add('merging');
      slot.node.classList.add('merge-ready');
      const preview=document.createElement('span');
      preview.className='merge-preview cluster';
      const current=slot.node.querySelector('.logo');
      const children=folder?[...current.children].slice(0,3):[current];
      for (const logo of children) preview.append(copyLogo(logo));
      preview.append(copyLogo(gesture.source.querySelector('.logo')));
      slot.node.append(preview);
      gesture.preview=preview;
    },1000);
  }
  // Previews are overlays. Even a slow journey across five edges and four
  // centers is not an instruction to move any of the tiles along the way.
  // Only a committed drop supplies a new layout for FLIP to animate.
  function placeGhost(x,y,bounds,scale=1) {
    if (bounds) {
      const pad=gesture.size*scale/2+2;
      x=Math.max(bounds.left+pad,Math.min(bounds.right-pad,x));
      y=Math.max(bounds.top+pad,Math.min(bounds.bottom-pad,y));
    }
    gesture.ghost.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+scale+')';
  }
  function mark(slot,viewport,bounds) {
    const el=gesture.marker;
    const left=bounds.left+slot.left-viewport.scrollLeft;
    const top=bounds.top+slot.top-viewport.scrollTop;
    if (left===gesture.markerLeft && top===gesture.markerTop && !el.hidden) return;
    gesture.markerLeft=left; gesture.markerTop=top;
    el.style.left=left+'px'; el.style.top=top+'px';
    el.style.width=slot.width+'px'; el.style.height=slot.height+'px';
    const crop=[bounds.top-top,left+slot.width-bounds.right,
      top+slot.height-bounds.bottom,bounds.left-left].map(d=>Math.max(0,d)+'px');
    el.style.clipPath='inset('+crop.join(' ')+')';
    el.hidden=false;
  }
  function exchange(slot,viewport,bounds) {
    if (gesture.mode!=='swap' || gesture.target!==slot) {
      clearProjection();
      gesture.mode='swap';
      gesture.target=slot;
      gesture.intent={target:slot.id};
      gesture.marker.classList.add('exchange');
      const logo=slot.node.firstElementChild;
      gesture.centerY=logo.offsetTop+logo.offsetHeight/2;
      gesture.marker.style.setProperty('--center',gesture.centerY+'px');
      gesture.ghost.classList.add('exchanging');
    }
    mark(slot,viewport,bounds);
    // Keep both pieces of artwork visible. Fit the lifted logo on the
    // free side of the target, including at either end of a scrolled shelf.
    const x=gesture.markerLeft+slot.width/2, y=gesture.markerTop+gesture.centerY;
    const offset=gesture.size*.88+3;
    const right=x+offset+gesture.size*.38<=bounds.right;
    gesture.marker.classList.toggle('reverse',!right);
    placeGhost(x+(right?offset:-offset),y-gesture.size*.24,bounds,.72);
  }
  function insert(slot,after,main,viewport,bounds,side) {
    const edge=!slot.id?'bottom':side?(after?'right':'left'):(after?'bottom':'top');
    if (gesture.mode!=='insert' || gesture.target!==slot || gesture.edge!==edge) {
      clearProjection();
      gesture.mode='insert';
      gesture.target=slot;
      gesture.edge=edge;
      if (main) gesture.emptyParent?.node.classList.add('vacated');
      const slots=main?gesture.main:gesture.inner;
      const position=!slot.id?1:slots.indexOf(slot)+Number(after);
      const before=slots.slice(position).find(s=>s.id!==gesture.id && s!==gesture.emptyParent);
      gesture.intent={parent:main?null:Shelf.folderId(),target:before?.id||null,after:false};
      gesture.marker.classList.add('insertion',edge);
    }
    mark(slot,viewport,bounds);
  }
  function invalidate() {
    cancelHold();
    if (gesture.mode!=='dragging') clearProjection();
  }
  function update() {
    const {x,y}=gesture;
    const main=popup.hidden || !within(x,y,popup.getBoundingClientRect());
    const viewport=main?scroll:inside, slots=main?gesture.main:gesture.inner;
    const r=main?gesture.shelfBounds:viewport.getBoundingClientRect();
    const over=within(x,y,r);
    placeGhost(x,y,over?r:null);
    if (!over || !slots.length || (!main && gesture.group)) return invalidate();
    const px=x-r.left+viewport.scrollLeft, py=y-r.top+viewport.scrollTop;
    let best, distance=Infinity;
    for (const slot of slots) {
      const dx=px-slot.left-slot.width/2, dy=py-slot.top-slot.height/2;
      const score=dx*dx+dy*dy;
      if (score<distance) {best=slot;distance=score;}
    }
    const fx=(px-best.left)/best.width, fy=(py-best.top)/best.height;
    if (fx<-.25 || fx>1.25 || fy<-.25 || fy>1.25) return invalidate();
    const same=main?!gesture.from:!!gesture.from;
    // A moving tile can be picked up above a completely different slot.
    // Returning it to its painted starting box is still a cancellation.
    if (same && within(x,y,gesture.box) && scroll.scrollLeft===gesture.scrollX &&
        inside.scrollTop===gesture.scrollY && window.scrollY===gesture.pageY &&
        window.scrollX===gesture.pageX) return invalidate();
    // Use a small exit margin so a hand resting on the boundary can't
    // alternate between an insertion and a swap on successive pixels.
    const locked=(gesture.mode!=='insert' && gesture.target===best) || gesture.hold?.slot===best;
    const margin=locked ? .035 : 0;
    // A second quick drag can start before the last FLIP has settled.
    // Use the center seen on press only inside the nearest logical cell.
    // In a diagonal exchange the arriving logo can still touch its top
    // edge. Its center takes priority there until the motion settles.
    const painted=motion.has(best.node) && gesture.painted.get(best.node);
    const arriving=painted && Math.abs(x-painted.x)<best.width*.29 &&
      Math.abs(y-painted.y)<best.height*.31 && fx>.08 && fx<.92;
    const center=best.id && (arriving ||
      (fx>.26-margin && fx<.74+margin && fy>.10-margin && fy<.69+margin));
    if (center && (best.id===gesture.id || best.id===gesture.from)) return invalidate();
    const canHold=center && fx>.22 && fx<.78 && fy>.06 && fy<.73 && main && !gesture.group && (same || best.node.classList.contains('folder'));
    if (!canHold) cancelHold();
    else {
      if (gesture.target===best && (gesture.mode==='create' || gesture.mode==='add')) return;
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
    if (gesture?.phase!=='dragging') return;
    const dt=Math.min(32,time-(gesture.lastFrame||time)); gesture.lastFrame=time;
    const vertical=!popup.hidden && within(gesture.x,gesture.y,popup.getBoundingClientRect());
    const view=vertical?inside:scroll, r=vertical?inside.getBoundingClientRect():gesture.shelfBounds;
    if (within(gesture.x,gesture.y,r)) {
      const pos=vertical?gesture.y:gesture.x, lo=vertical?r.top:r.left, hi=vertical?r.bottom:r.right;
      const edge=Math.min(42,(hi-lo)/4);
      const speed=pos<lo+edge ? -(lo+edge-pos)/edge : pos>hi-edge ? (pos-hi+edge)/edge : 0;
      const key=vertical?'scrollTop':'scrollLeft', old=view[key];
      if (speed) view[key]+=speed*dt*.7;
      if (old!==view[key]) update();
    }
    frame=requestAnimationFrame(autoScroll);
  }
  function release() {
    const pointer=gesture?.pointer;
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
    const zIndex=node===gesture.source?'1':'auto';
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
    const lifted=!gesture.ghost.hidden && !gesture.preview;
    for (const {node,id} of [...gesture.main,...gesture.inner]) {
      const visible=node===gesture.source && lifted ? gesture.ghost : node;
      previous.set(id,visible.getBoundingClientRect());
    }
    const pair=gesture.preview && gesture.ghost.hidden ? previous.get(gesture.target.id) : null;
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
      if (node!==gesture.source && before && !reduced &&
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
        if (node===gesture.source && lifted) {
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
    gesture.source.classList.remove('sorting','committed');
    gesture.ghost.remove(); gesture.marker.remove();
    document.documentElement.classList.remove('is-sorting');
    gesture=null;
  }

  async function finish(commit=false) {
    if (!tracking()) return;
    const dropping=gesture.phase==='dragging';
    gesture.phase=commit?'committing':'cancelled';
    release();
    if (!dropping) { gesture=null; return; }
    cancelHold();
    const {id,mode,intent,revision}=gesture;
    if (!commit || !intent) return restore();
    gesture.source.classList.add('committed');
    if (mode==='create') {
      gesture.ghost.hidden=true;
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

  // The current object is the gesture's identity. A drag exclusively owns
  // it through storage and reconciliation. Settling is local to each tile.
  const tileFor=e=>e.target.closest?.('#grid > .tile, #contents > .tile');
  const tracking=()=>gesture?.phase==='pressed' || gesture?.phase==='moved' || gesture?.phase==='dragging';
  const matches=e=>tracking() && e.pointerId===gesture.pointer && e.timeStamp>=gesture.down;
  const moving=node=>motion.has(node) && motion.get(node).playState!=='finished';
  const moved=e=>Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)*gesture.scale>=threshold;

  function observeMotion(e) {
    if (gesture.phase==='pressed' && (moved(e) || e.getCoalescedEvents?.().some(moved))) {
      gesture.phase='moved';
    }
  }
  function rawMotion(e) {
    if (matches(e) && gesture.phase==='pressed') observeMotion(e);
  }
  function stable(g,e) {
    if (!g.clickable || g.phase!=='pressed' || tileFor(e)!==g.node ||
        g.node.dataset.id!==g.id || g.node.parentNode!==g.parent || moving(g.node) ||
        !g.node.contains(document.elementFromPoint(e.clientX,e.clientY)) ||
        g.scrollX!==scroll.scrollLeft || g.scrollY!==inside.scrollTop ||
        g.pageX!==window.scrollX || g.pageY!==window.scrollY) return false;
    const box=g.node.getBoundingClientRect();
    return ['left','top','width','height'].every(k=>Math.abs(box[k]-g.box[k])<.5);
  }
  function activate(g,e) {
    if (g!==gesture || !e.isTrusted || e.defaultPrevented || document.hidden) return;
    const keyboard=g.phase==='keyboard';
    if (!keyboard && !stable(g,e)) return;
    g.phase='authorized';
    // Consume before calling out. No event or callback can reuse a release.
    release();
    gesture=null;
    Shelf.activate(g.node,e,keyboard);
  }
  document.addEventListener('dragstart',e=>{
    if (gesture || e.target.closest?.('.tile')) e.preventDefault();
  },true);
  document.addEventListener('selectstart',e=>{
    if (tracking() || e.target.closest?.('.tile')) e.preventDefault();
  });
  document.addEventListener('pointerdown',e=>{
    if (gesture) {
      if (tracking()) finish();
      return;
    }
    const node=tileFor(e);
    if (!e.isTrusted || !e.isPrimary || e.defaultPrevented || !node ||
        (e.button!==0 && e.button!==1) || e.buttons!==(e.button===1?4:1)) return;
    const painted=new Map();
    for (const tile of [...grid.children,...inside.children]) {
      if (!moving(tile)) continue;
      const box=tile.getBoundingClientRect();
      painted.set(tile,{x:box.left+box.width/2,y:box.top+box.height*.38});
    }
    // A moving tile can be picked up again. A press that began on it
    // cannot become navigation, even if the animation finishes before up.
    gesture={phase:'pressed',node,id:node.dataset.id,parent:node.parentNode,
      pointer:e.pointerId,device:e.pointerType,button:e.button,buttons:e.buttons,down:e.timeStamp,
      x:e.clientX,y:e.clientY,scale:Math.max(1,devicePixelRatio),painted,
      box:node.getBoundingClientRect(),scrollX:scroll.scrollLeft,scrollY:inside.scrollTop,
      pageX:window.scrollX,pageY:window.scrollY,clickable:!painted.has(node),
      sortable:!!node.dataset.id && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button===0};
    document.addEventListener('pointerrawupdate',rawMotion,{capture:true,passive:true});
  },true);

  document.addEventListener('pointermove',e=>{
    if (!matches(e)) return;
    if (e.buttons!==gesture.buttons) return finish();
    observeMotion(e);
    if (gesture.phase==='pressed') return;
    if (gesture.phase==='moved') {
      if (!e.isTrusted || !gesture.sortable || !gesture.node.isConnected) return finish();
      if (!start(e)) return;
      frame=requestAnimationFrame(autoScroll);
    }
    gesture.x=e.clientX; gesture.y=e.clientY; update();
  },true);
  document.addEventListener('mousedown',e=>{
    if (e.button===1 && tileFor(e)) e.preventDefault();
  },true);
  document.addEventListener('pointerup',e=>{
    if (!matches(e)) return;
    if (!e.isTrusted || !e.isPrimary || e.pointerType!==gesture.device ||
        e.buttons || e.button!==gesture.button) return finish();
    if (gesture.phase==='dragging') {
      if (e.clientX!==gesture.x || e.clientY!==gesture.y) {
        gesture.x=e.clientX; gesture.y=e.clientY; update();
      }
      return finish(true);
    }
    const g=gesture;
    observeMotion(e);
    if (!e.button || g.node.matches('[role=link]')) activate(g,e);
    if (gesture===g) finish();
  },true);

  // Pointer actions are complete at up. Click and auxclick have no authority,
  // including delayed clicks, synthetic keyboard-style clicks and replays.
  for (const type of ['click','auxclick']) {
    document.addEventListener(type,e=>{
      if (!tileFor(e) || e.button===2) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },true);
  }
  document.addEventListener('keydown',e=>{
    if (tracking() && e.key==='Escape') {
      e.preventDefault(); e.stopImmediatePropagation(); finish(); return;
    }
    const node=tileFor(e);
    if (!node || !['Enter',' '].includes(e.key)) return;
    if (!gesture && e.isTrusted && !e.repeat && !e.isComposing && !e.defaultPrevented &&
        !document.hidden && node===document.activeElement && !moving(node)) {
      gesture={phase:'keyboard',node};
      activate(gesture,e);
    }
    e.preventDefault();
  },true);
  for (const event of ['pointercancel','lostpointercapture']) {
    document.addEventListener(event,e=>{ if (matches(e)) finish(); },true);
  }
  document.addEventListener('pointerout',e=>{
    if (!e.relatedTarget && matches(e) && gesture.phase!=='dragging') finish();
  },true);
  function invalidatePress() {
    if (tracking() && gesture.phase!=='dragging') finish();
  }
  for (const type of ['wheel','contextmenu']) document.addEventListener(type,invalidatePress,true);
  for (const view of [scroll,inside,window]) {
    view.addEventListener('scroll',()=>{
      invalidatePress();
      if (gesture?.phase==='dragging') {
        gesture.painted.clear();
        if (view===window) gesture.shelfBounds=scroll.getBoundingClientRect();
        update();
      }
    });
  }
  document.addEventListener('shelfchange',e=>{
    if (gesture?.ghost) e.preventDefault();
    else invalidatePress();
  });
  for (const name of ['blur','resize','pagehide']) window.addEventListener(name,()=>finish());
  document.addEventListener('livetabinactive',()=>finish());
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finish();});
})();
