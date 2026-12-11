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
    node.title = item.name;
    if (folder) {
      node.classList.add('folder');
      node.setAttribute('aria-expanded', String(folderId === item.id));
      node.setAttribute('aria-controls', 'folder');
    } else {
      node.href = item.url;
      if (LT.openNew()) { node.target = '_blank'; node.rel = 'noopener'; }
    }
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = item.name;
    node.append(logo(item), label);
    return node;
  }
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
    const below = innerHeight-anchor.bottom-margin*2, above = anchor.top-margin*2;
    const lower = below >= Math.min(265,popup.scrollHeight) || below >= above;
    popup.style.maxHeight = Math.max(86,lower?below:above)+'px';
    popup.style.left = Math.max(margin,Math.min(innerWidth-width-margin,anchor.left+(anchor.width-width)/2))+'px';
    popup.style.top = Math.max(margin, Math.min(innerHeight-popup.offsetHeight-margin, lower?anchor.bottom+margin:anchor.top-popup.offsetHeight-margin))+'px';
  }
  function drawFolder() {
    if (!folderId) return;
    const group = entries.find(item => item.id === folderId);
    if (!Bookmarks.isFolder(group)) return closeFolder();
    byId('folder-name').textContent = group.name;
    popup.hidden = false;
    folderTile()?.setAttribute('aria-expanded','true');
    inside.replaceChildren(...group.children.map(tile));
    positionPopup();
  }
  function columns() {
    const style = getComputedStyle(grid), gap = parseFloat(style.columnGap);
    return Math.max(1, Math.floor((scroll.clientWidth-12+gap+.5)/(parseFloat(style.gridAutoColumns)+gap)));
  }
  function cell(i,cols) {
    const offset = i%(cols*2);
    return [Math.floor(i/(cols*2))*cols+offset%cols+1, Math.floor(offset/cols)+1];
  }
  function layout() {
    const cols = columns();
    [...grid.children].forEach((node,i) => {
      const [col,row] = cell(i,cols);
      node.style.gridArea = row+' / '+col;
    });
    positionPopup();
  }
  function render() {
    grid.classList.toggle('empty', !entries.length);
    grid.replaceChildren(tile(null), ...entries.map(tile));
    layout();
    drawFolder();
  }
  function refresh() {
    try { entries = Bookmarks.read(); render(); }
    catch { render(); notice('Saved shortcuts could not be read. Your stored data has been preserved.'); }
  }
  async function save(operation) {
    await Bookmarks.change(operation);
    refresh();
  }
  function edit(next) {
    menu.hidden = true;
    action = next;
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
  byId('cancel').onclick = () => editor.close();
  byId('edit-form').onsubmit = async e => {
    e.preventDefault();
    const submit = editor.querySelector('[type=submit]');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const name = byId('name').value.trim(), task = action;
      if (!name) throw Error('Enter a name.');
      const url = task.kind === 'link' ? LT.webURL(byId('url').value) : null;
      await save(list => {
        if (task.kind === 'group') return Bookmarks.group(list, task.source, task.target, name);
        if (!task.id) { list.push({id:LT.id(),name,url}); return; }
        const item = Bookmarks.locate(list,task.id).item;
        item.name = name;
        if (url) item.url = url;
      });
      editor.close();
    } catch (err) { byId('error').textContent = err.message; byId('error').hidden = false; }
    finally { submit.disabled = false; }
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
    if (node) { e.preventDefault(); context(node,e.clientX,e.clientY); }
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
      else { folderId = node.dataset.id; inside.scrollTop=0; drawFolder(); }
    } else if (!inside.contains(node)) closeFolder();
  });
  document.addEventListener('keydown',e => {
    if (e.key === 'Escape' && !editor.open) {
      if (!menu.hidden) menu.hidden=true;
      else { folderTile()?.focus(); closeFolder(); }
    }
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
  new ResizeObserver(layout).observe(scroll);
  window.addEventListener('resize',positionPopup);
  window.addEventListener('storage',e => {
    if ([LT.keys.links,LT.keys.openNew,null].includes(e.key)) {
      document.dispatchEvent(new Event('shelfchange'));
      menu.hidden=true; refresh();
    }
  });
  refresh();
  return {grid,scroll,popup,inside,cell,columns,save,edit,notice,folderId:()=>folderId};
})();
