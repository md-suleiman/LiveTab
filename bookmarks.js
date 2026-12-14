'use strict';

// Existing flat records keep their IDs and storage key. A folder owns its children.
const Bookmarks = (() => {
  const isFolder = item => Array.isArray(item?.children);
  function validateCollection(entries) {
    const ids = new Set();
    function validate(item, inFolder) {
      if (!item || typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id) ||
          typeof item.name !== 'string' || !item.name.trim()) return false;
      ids.add(item.id);
      if ('children' in item) {
        return !inFolder && !('url' in item) && isFolder(item) && item.children.length>0 &&
          item.children.every(child => validate(child, true));
      }
      if (typeof item.url !== 'string' || !/^https?:\/\//i.test(item.url)) return false;
      try {
        LT.webURL(item.url);
        return true;
      } catch { return false; }
    }
    if (!Array.isArray(entries) || !entries.every(item => validate(item, false))) throw Error('Unreadable shortcuts');
    return entries;
  }
  function read() {
    const raw=localStorage.getItem(LT.keys.links);
    return raw===null ? [] : validateCollection(JSON.parse(raw));
  }
  function locate(entries, id) {
    for (const list of [entries, ...entries.filter(isFolder).map(folder => folder.children)]) {
      const index = list.findIndex(item => item.id === id);
      if (index >= 0) return {list, index, item:list[index]};
    }
    throw Error('This shortcut changed in another tab. Please try again.');
  }
  function move(entries, id, intent) {
    const source = locate(entries, id);
    if (id === intent.target || id === intent.parent) return;
    const destination = intent.parent ? locate(entries, intent.parent).item.children : entries;
    if (!destination || (destination !== entries && isFolder(source.item))) throw Error('Groups cannot be nested.');
    if (intent.target && !destination.some(item => item.id === intent.target)) throw Error('The destination changed.');
    source.list.splice(source.index, 1);
    const index = intent.target ? destination.findIndex(item => item.id === intent.target) + Number(intent.after) : destination.length;
    destination.splice(index, 0, source.item);
  }
  function swap(entries, id, targetId) {
    const a = locate(entries, id), b = locate(entries, targetId);
    if (a.list !== b.list) throw Error('The destination changed.');
    a.list[a.index] = b.item;
    b.list[b.index] = a.item;
  }
  function group(entries, sourceId, targetId, name) {
    const source = locate(entries, sourceId), target = locate(entries, targetId);
    if (sourceId === targetId || source.list !== entries || target.list !== entries || isFolder(source.item) || isFolder(target.item)) throw Error('The destination changed.');
    source.list.splice(source.index, 1);
    entries.splice(entries.indexOf(target.item), 1, {id:LT.id(), name, children:[target.item, source.item]});
  }
  async function change(operation, expected) {
    return navigator.locks.request(LT.keys.links, () => {
      let entries;
      try { entries = read(); } catch { throw Error('Saved shortcuts could not be read. Your stored data has been preserved.'); }
      const before = JSON.stringify(entries);
      if (expected !== undefined && before !== expected) throw Error('Shortcuts changed in another tab. Please try again.');
      operation(entries);
      const next = entries.filter(item => !isFolder(item) || item.children.length);
      validateCollection(next);
      if (JSON.stringify(next) !== before) LT.write(LT.keys.links, next);
      return next;
    });
  }
  return {read, change, move, swap, group, isFolder, locate};
})();
