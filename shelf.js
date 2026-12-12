'use strict';

const Shelf = (() => {
  const byId = id => document.getElementById(id);
  const grid = byId('grid'), scroll = byId('scroll'), popup = byId('folder'), inside = byId('contents');
  const menu = byId('menu'), editor = byId('editor');
  const plus = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 5v22M5 16h22" stroke="currentColor" fill="none" stroke-width="3" stroke-linecap="round"/></svg>';
  const globe = '<svg viewBox="0 0 32 32" aria-hidden="true"><g stroke="currentColor" stroke-width="1.6" fill="none"><circle cx="16" cy="16" r="12"/><ellipse cx="16" cy="16" rx="5" ry="12"/><path d="M4 16h24M6 10h20M6 22h20"/></g></svg>';
  let entries = [], folderId = null, action = null, menuId = null;
  let noticeTimer;
  function notice(message) {
    const status = byId('notice');
    clearTimeout(noticeTimer);
    status.textContent = message;
    status.hidden = false;
    noticeTimer = setTimeout(() => status.hidden = true, 6000);
  }
  function logo(item) {
    const node = document.createElement('span');
    node.className = 'logo';
    if (Bookmarks.isFolder(item)) {
      node.classList.add('cluster');
      node.append(...item.children.slice(0,4).map(logo));
    } else {
      node.innerHTML = globe;
      LTIcons.resolve(item.url).then(icon => {
        if (!icon || !node.isConnected) return;
        const img = icon.img.cloneNode();
        img.alt = ''; img.draggable = false;
        node.replaceChildren(img);
      }).catch(() => {});
    }
    return node;
  }
  function tile(item) {
    const folder = Bookmarks.isFolder(item);
    const node = document.createElement(item && !folder ? 'a' : 'button');
    node.className = 'tile';
    node.draggable = false;
    if (!item) {
      node.classList.add('add');
      node.setAttribute('aria-label','Add shortcut');
      node.innerHTML = '<span class="logo">'+plus+'</span>';
      return node;
    }
    node.dataset.id = item.id;
    if (folder) {
      node.classList.add('folder');
      node.setAttribute('aria-controls', 'folder');
    }
    const label = document.createElement('span');
    label.className = 'label';
    node.append(label);
    return node;
  }
  // A reorder changes positions, never image URLs. Keep the original loaded
  // elements in both collections and update only fields that actually changed.
  const artwork = new WeakMap();
  function reconcile(container, items, pool) {
    const nodes = items.map(item => {
      if (!item) return container.querySelector('.add') || tile(null);
      let node = pool.get(item.id);
      const folder = Bookmarks.isFolder(item);
      if (!node || node.classList.contains('folder') !== folder) node = tile(item);
      if (node.title !== item.name) {
        node.title = item.name;
        node.lastElementChild.textContent = item.name;
        node.setAttribute('aria-label', item.name);
      }
      if (folder) node.setAttribute('aria-expanded', String(folderId === item.id));
      else {
        if (node.href !== item.url) node.href = item.url;
        node.target = LT.openNew() ? '_blank' : '_self';
        node.rel = 'noopener noreferrer';
      }
      const key = folder ? JSON.stringify(item.children.slice(0,4).map(child => child.url)) : item.url;
      if (artwork.get(node) !== key) {
        const old = node.querySelector(':scope > .logo');
        if (old) old.replaceWith(logo(item));
        else node.prepend(logo(item));
        artwork.set(node, key);
      }
      return node;
    });
    nodes.forEach((node,index) => {
      const next = container.children[index] || null;
      if (next === node) return;
      if (node.isConnected && container.moveBefore) container.moveBefore(node,next);
      else container.insertBefore(node,next);
    });
    while (container.children.length > nodes.length) container.lastElementChild.remove();
  }
  const tilePool = () => new Map([...document.querySelectorAll('#grid > [data-id],#contents > [data-id]')]
    .map(node => [node.dataset.id,node]));
  const folderTile = () => [...grid.children].find(el => el.dataset.id === folderId);
  function closeFolder() {
    folderTile()?.setAttribute('aria-expanded','false');
    folderId = null; popup.hidden = true; inside.replaceChildren();
  }
  function positionPopup() {
    if (popup.hidden) return;
    const anchor = folderTile()?.getBoundingClientRect();
    if (!anchor) return closeFolder();
    const margin = 8, width = popup.offsetWidth;
    // Leave both rows reachable when dragging members out to another tile.
    const shelf = grid.getBoundingClientRect();
    const below = innerHeight-shelf.bottom-margin*2, above = shelf.top-margin*2;
    const lower = below >= Math.min(265,popup.scrollHeight) || below >= above;
    popup.style.maxHeight = Math.max(86,lower?below:above)+'px';
    popup.style.left = Math.max(margin,Math.min(innerWidth-width-margin,anchor.left+(anchor.width-width)/2))+'px';
    popup.style.top = Math.max(margin, Math.min(innerHeight-popup.offsetHeight-margin, lower?shelf.bottom+margin:shelf.top-popup.offsetHeight-margin))+'px';
  }
  function drawFolder(pool = tilePool()) {
    if (!folderId) return;
    const group = entries.find(item => item.id === folderId);
    if (!Bookmarks.isFolder(group)) return closeFolder();
    byId('folder-name').textContent = group.name;
    popup.hidden = false;
    folderTile()?.setAttribute('aria-expanded','true');
    reconcile(inside, group.children, pool);
    positionPopup();
  }
  // Slot zero is the add button. Width changes only the visible range.
  const cell = index => [Math.floor(index / 2) + 1, index % 2 + 1];
  function render() {
    const pool = tilePool();
    grid.classList.toggle('empty', !entries.length);
    reconcile(grid, [null, ...entries], pool);
    drawFolder(pool);
  }
  function refresh() {
    try { entries = Bookmarks.read(); }
    catch { notice('Saved shortcuts could not be read. Your stored data has been preserved.'); }
    render();
  }
  async function save(operation, expected) {
    await Bookmarks.change(operation, expected);
    refresh();
  }
  function edit(next) {
    menu.hidden = true;
    action = next.id ? {...next,expected:JSON.stringify(entries)} : next;
    const item = next.id && Bookmarks.locate(entries,next.id).item;
    const group = next.kind !== 'link';
    byId('name-label').textContent = group ? 'Group name' : 'Name';
    byId('url-field').hidden = group;
    byId('url').disabled = group;
    byId('url').value = item?.url || '';
    byId('name').value = item?.name || '';
    byId('error').hidden = true;
    editor.showModal();
    byId('name').focus(); byId('name').select();
  }
  const cancel = byId('cancel');
  cancel.onclick = () => editor.close();
  editor.addEventListener('cancel',event=>{ if (cancel.disabled) event.preventDefault(); });
  byId('edit-form').onsubmit = async e => {
    e.preventDefault();
    const submit = editor.querySelector('[type=submit]');
    if (submit.disabled) return;
    submit.disabled = cancel.disabled = true;
    try {
      const name = byId('name').value.trim(), task = action;
      if (!name) throw Error('Enter a name.');
      const url = task.kind === 'link' ? LT.webURL(byId('url').value) : null;
      // A pending pair is still projected behind the dialog. Its close handler
      // performs the single animated reconciliation after the write succeeds.
      const commit = task.kind === 'group' ? Bookmarks.change : save;
      await commit(list => {
        if (task.kind === 'group') return Bookmarks.group(list, task.source, task.target, name);
        if (!task.id) { list.push({id:LT.id(),name,url}); return; }
        const item = Bookmarks.locate(list,task.id).item;
        item.name = name;
        if (url) item.url = url;
      }, task.expected);
      editor.close();
    } catch (err) { byId('error').textContent = err.message; byId('error').hidden = false; }
    finally { submit.disabled = cancel.disabled = false; }
  };
  function context(node, x, y) {
    menuId = node.dataset.id;
    const group = node.classList.contains('folder');
    byId('modify').textContent = group ? 'Rename' : 'Edit';
    byId('remove').textContent = group ? 'Ungroup' : 'Remove';
    menu.hidden = false;
    menu.style.left = Math.max(5,Math.min(x,innerWidth-menu.offsetWidth-5))+'px';
    menu.style.top = Math.max(5,Math.min(y,innerHeight-menu.offsetHeight-5))+'px';
    byId('modify').focus();
  }
  document.addEventListener('contextmenu', e => {
    const node = e.target.closest('.tile[data-id]');
    if (!node) return;
    e.preventDefault();
    if (document.documentElement.classList.contains('is-sorting')) return;
    const rect = node.getBoundingClientRect();
    context(node, e.clientX || rect.left, e.clientY || rect.bottom);
  });
  byId('modify').onclick = () => {
    try { edit({kind:Bookmarks.isFolder(Bookmarks.locate(entries,menuId).item)?'rename':'link',id:menuId}); }
    catch (err) { menu.hidden = true; notice(err.message); }
  };
  byId('remove').onclick = () => {
    const id = menuId;
    menu.hidden = true;
    save(list => {
      const {list:parent,index,item} = Bookmarks.locate(list,id);
      parent.splice(index,1,...(item.children||[]));
    }).catch(err => notice(err.message));
  };
  document.addEventListener('pointerdown',e => {
    if (!menu.contains(e.target)) menu.hidden = true;
    if (!popup.hidden && !e.target.closest('#folder,#menu,#editor,.tile')) closeFolder();
  });
  document.addEventListener('click',e => {
    const node = e.target.closest('.tile');
    if (!node) return;
    if (node.classList.contains('add')) { closeFolder(); edit({kind:'link'}); }
    else if (node.classList.contains('folder')) {
      if (folderId === node.dataset.id) closeFolder();
      else {
        folderTile()?.setAttribute('aria-expanded','false');
        folderId = node.dataset.id;
        inside.scrollTop=0;
        drawFolder();
        if (!e.detail) inside.querySelector('.tile')?.focus({preventScroll:true});
      }
    } else if (!inside.contains(node)) closeFolder();
  });
  document.addEventListener('keydown',e => {
    if (e.key === 'Escape' && !editor.open) {
      if (!menu.hidden) {
        menu.hidden=true;
        tilePool().get(menuId)?.focus({preventScroll:true});
      }
      else { folderTile()?.focus(); closeFolder(); }
    }
    if (document.documentElement.classList.contains('is-sorting')) return;
    const node = e.target.closest('.tile[data-id]');
    if (node && (e.key==='F2' || e.key==='ContextMenu' || (e.shiftKey && e.key==='F10'))) {
      e.preventDefault();
      const r = node.getBoundingClientRect(); context(node,r.left,r.bottom);
      if (e.key==='F2') byId('modify').click();
    }
  });
  scroll.addEventListener('wheel',e => {
    if (e.ctrlKey || scroll.scrollWidth <= scroll.clientWidth+1) return;
    e.preventDefault();
    const unit = e.deltaMode===1 ? 18 : e.deltaMode===2 ? scroll.clientWidth : 1;
    scroll.scrollLeft += unit*(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY);
  },{passive:false});
  scroll.addEventListener('scroll',positionPopup);
  window.addEventListener('scroll',positionPopup,{passive:true});
  new ResizeObserver(positionPopup).observe(scroll);
  window.addEventListener('resize',positionPopup);
  window.addEventListener('storage',e => {
    if ([LT.keys.links,LT.keys.openNew,null].includes(e.key)) {
      document.dispatchEvent(new Event('shelfchange'));
      menu.hidden=true; refresh();
    }
  });
  refresh();
  return {grid,scroll,popup,inside,cell,edit,notice,refresh,revision:()=>JSON.stringify(entries),folderId:()=>folderId};
})();
