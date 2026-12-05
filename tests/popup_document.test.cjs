const path = require('path');

function createDocument(width, height) {
  let nextId = 0;
  const frames = new Map(), timers = new Map(), listeners = new Map();
  const doc = {
    defaultView: {
      innerWidth: width, innerHeight: height,
      requestAnimationFrame(fn) { const id = ++nextId; frames.set(id, fn); return id; },
      cancelAnimationFrame(id) { frames.delete(id); },
      setTimeout(fn) { const id = ++nextId; timers.set(id, fn); return id; },
      clearTimeout(id) { timers.delete(id); },
    },
    frames, timers, listeners,
    flush() {
      for (const queue of [frames, timers]) {
        const callbacks = [...queue.values()]; queue.clear();
        for (const fn of callbacks) fn();
      }
    },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    fire(type, props = {}) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn({ preventDefault() {}, stopPropagation() {}, ...props });
    },
    querySelectorAll() { return this.body.children.filter(el => el.className === 'nc-popup'); },
    createElement(tag) {
      const attrs = new Map(), handlers = new Map();
      const element = {
        ownerDocument: doc, children: [], style: {}, className: '', value: '',
        rect: { left: 0, top: 0, bottom: 0, width: 180, height: 120 },
        classList: { add() {}, remove() {} },
        setAttribute(name, value) { attrs.set(name, value); },
        getAttribute(name) { return attrs.get(name); },
        hasAttribute(name) { return attrs.has(name); },
        removeAttribute(name) { attrs.delete(name); },
        setCssStyles(styles) { Object.assign(this.style, styles); },
        addEventListener(type, fn) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(fn); },
        fire(type, event = {}) { for (const fn of handlers.get(type) ?? []) fn({preventDefault() {}, ...event}); },
        scrollIntoView() {}, focus() { doc.activeElement = this; },
        createEl(tag) { return this.appendChild(doc.createElement(tag)); },
        querySelector(selector) { return this.children.find(child => '.' + child.className === selector); },
        getBoundingClientRect() { return this.rect; },
        appendChild(child) { this.children.push(child); child.parent = this; return child; },
        insertBefore(child, next) { child.remove(); this.children.splice(this.children.indexOf(next), 0, child); child.parent = this; return child; },
        removeChild(child) { this.children.splice(this.children.indexOf(child), 1); child.parent = null; },
        get firstChild() { return this.children[0]; },
        remove() { this.parent?.removeChild(this); },
        contains(other) { return this === other || this.children.some(child => child.contains(other)); },
      };
      return element;
    },
  };
  doc.body = doc.createElement('body');
  return doc;
}

exports.run = async (t, loadModule) => {
  const { Popup } = await loadModule(path.resolve(__dirname, '../src/ui/popup.ts'));
  const main = createDocument(1400, 1000), popout = createDocument(400, 300);
  const oldDocument = globalThis.activeDocument, oldWindow = globalThis.activeWindow;
  globalThis.activeDocument = main;
  globalThis.activeWindow = { createEl() { throw new Error('Must create in anchor document'); } };
  const popup = new Popup();
  try {
    t.eq(main.body.children.length, 0, 'constructor does not mount into active document');
    const anchor = popout.createElement('button');
    anchor.rect = { left: 370, top: 50, bottom: 80, width: 20, height: 30 };
    let selected = '';
    const items = ['First', 'Second'].map(label => ({ label, onSelect() { selected = label; } }));
    popup.show(anchor, items);
    popout.flush();
    const menu = popout.body.children[0];
    t.ok(menu.ownerDocument === popout, 'menu belongs to trigger document');
    t.eq(main.body.children.length, 0, 'main window remains empty');
    t.eq(menu.style.left, '214px', 'clamps to popout width, not main width');
    t.eq(menu.style.top, '86px', 'positions below trigger in popout');
    t.eq(popout.listeners.get('keydown').size, 1, 'keyboard listener belongs to popout');
    main.fire('keydown', { key: 'Escape' });
    t.ok(popup.isOpen(), 'main window keyboard does not consume popout menu');
    popout.fire('keydown', { key: 'ArrowDown' });
    popout.fire('keydown', { key: 'ArrowDown' });
    popout.fire('keydown', { key: 'Enter' });
    t.eq(selected, 'Second', 'owner document keyboard selects correct option');
    t.eq(anchor.getAttribute('aria-expanded'), 'false', 'selection closes trigger ARIA state');
    t.eq(popout.listeners.get('keydown').size, 0, 'keyboard listener removed from original document');
    t.eq(popout.listeners.get('mousedown').size, 0, 'outside listener removed from original document');
    t.eq(popup.currentAnchor(), null, 'closed menu releases its anchor');
    t.eq(popout.body.children.length, 0, 'closed menu releases its owner-document DOM');

    popup.show(anchor, items);
    popup.hide();
    t.eq(popout.timers.size, 0, 'hide cancels deferred outside listener');
    t.eq(popout.frames.size, 0, 'hide cancels stale positioning frame');
    popout.flush();
    t.eq(popout.listeners.get('mousedown').size, 0, 'no listener leaks after immediate close');

    popup.show(anchor, items);
    popout.flush();
    const mainAnchor = main.createElement('button');
    mainAnchor.rect = { left: 30, top: 300, bottom: 330, width: 20, height: 30 };
    popup.show(mainAnchor, items);
    main.flush();
    t.eq(anchor.getAttribute('aria-expanded'), 'false', 'moving menu clears previous anchor state');
    t.eq(popout.body.children.length, 0, 'moving between documents removes old menu');
    t.eq(popout.listeners.get('mousedown').size, 0, 'moving between documents removes old listeners');
    t.eq(main.body.children[0].style.top, '174px', 'reopened menu uses new anchor coordinates');
    popout.fire('mousedown', { target: popout.body });
    t.ok(popup.isOpen(), 'old document cannot dismiss moved menu');
    main.fire('mousedown', { target: main.body });
    t.ok(!popup.isOpen(), 'outside click in owner document dismisses menu');
    let resolveRead, signal, reads = 0;
    const provider = { label: 'Codex', onSelect() {}, readHint(value) {
      signal = value;
      reads++;
      return new Promise(resolve => { resolveRead = resolve; });
    } };
    popup.show(anchor, [provider]);
    const providerRow = popout.body.children[0].children[0];
    t.eq(providerRow.getAttribute('aria-label'), 'Codex', 'picker is ready while local detection is pending');
    resolveRead('Not found');
    await Promise.resolve();
    t.eq(providerRow.getAttribute('aria-label'), 'Codex, Not found', 'new availability updates the same row');
    popup.hide();
    t.ok(signal.aborted, 'closing picker cancels installation checks');
    popup.show(anchor, [provider]);
    t.eq(reads, 2, 'opening again starts a fresh check');
    popup.hide();
    resolveRead('stale result');
    await Promise.resolve();
    t.eq(provider.hint, 'Not found', 'a closed picker ignores late detection results');
    popup.show(anchor, [{label:'New CLI',showAfterDetection:true,readHint:async()=>''}, {label:'Current CLI'}]);
    const retained = popup.itemEls[0];
    popup.onKey({key:'ArrowDown'});
    t.eq(popup.items.map(item=>item.label),['Current CLI'],'unknown executables are hidden until found');
    await Promise.resolve();
    t.eq(popup.items.map(item=>item.label),['New CLI','Current CLI'],'detected executables join the live selector');
    t.ok(popup.itemEls[1] === retained && popup.selectedIdx === 1 && retained.getAttribute('aria-selected') === 'true','inserting above the current choice preserves its row and keyboard position');
    popup.show(anchor, [{ label: 'Absent CLI', readHint: async () => null }, { label: 'Installed', onSelect() { selected = 'Installed'; } }]);
    const installed = popup.itemEls[1];
    popup.onKey({key:'ArrowDown'});
    await Promise.resolve();
    t.eq(popup.items.map(item=>item.label), ['Installed'], 'an absent unconfigured executable leaves the keyboard picker too');
    t.ok(popup.itemEls[0] === installed && installed.getAttribute('aria-selected') === 'true','removing selected row moves keyboard selection to its existing neighbour');
    popup.onKey({key:'Enter'});
    t.eq(selected,'Installed','Enter after a removal picks the visible neighbour');
    popup.show(anchor,[{key:'b',label:'Model B',onSelect() {}}],{searchPlaceholder:'Search'});
    popout.flush();
    const search = popup.searchEl, list = popup.listEl;
    search.value = 'model'; list.scrollTop = 75;
    popup.onKey({key:'ArrowDown'});
    popup.updateSearchResults([{key:'a',label:'Model A'},{key:'b',label:'Model B2'},{key:'c',label:'Filtered out'}]);
    t.ok(search === popup.searchEl && popout.activeElement === search && search.value === 'model' && list.scrollTop === 75,'catalog change keeps search focus, text and scroll');
    t.eq(popup.items.map(item=>item.key),['a','b'],'catalog change retains the model filter');
    t.eq(popup.items[popup.selectedIdx].key,'b','catalog change retains selected model by id');
    popup.hide();
    const { GlossaView } = await loadModule(path.resolve(__dirname,'../src/ui/view.ts'), {ItemView:class {}, Plugin:class {}, PluginSettingTab:class {}});
    const settings = {permissionLevel:'workspace-write',runMode:'plan'};
    const saved = [];
    const view = Object.assign(Object.create(GlossaView.prototype), {
      plugin:{settings, saveSettings:async()=>{saved.push(settings.permissionLevel);}},
      popup, permPillEl:anchor, closeHistoryPopover(){},activeEndpoint:()=>({kind:'codex-cli'}),
    });
    const parser = globalThis.DOMParser;
    globalThis.DOMParser = class {parseFromString(){return {documentElement:{localName:'placeholder'}};}};
    try {
      view.updatePermPill();
      t.eq(anchor.getAttribute('aria-haspopup'),'menu','permission trigger announces the menu');
      view.openPermissionMenu(); popout.flush();
      const panel = popout.body.children[0];
      const choices = panel.children.filter(node=>node.getAttribute('role')==='menuitemradio');
      t.eq(panel.getAttribute('aria-label'),'Local CLI permissions','local CLI menu identifies the correct runtime');
      t.eq(choices.map(row=>row.getAttribute('aria-checked')),['false','true','false'],'one radio choice matches the saved permission');
      t.ok(choices.every(row=>row.getAttribute('aria-description') && row.querySelector('.nc-permission-icon')),'all three choices retain their descriptions and leading icons');
      t.ok(choices[1].querySelector('.nc-permission-check') && choices[1].children[1].children[0].querySelector('.nc-permission-badge'),'saved permission has both a checkmark and global setting badge');
      t.ok(popout.activeElement === choices[1] && panel.getAttribute('aria-description').includes('Plan'),'opening focuses the saved choice and explains Plan mode');
      panel.fire('keydown',{key:'ArrowDown'});
      t.ok(popout.activeElement === choices[2] && saved.length===0,'navigating permissions never changes the setting');
      popout.fire('keydown',{key:'Escape'});
      t.ok(!popup.isOpen() && popout.activeElement===anchor && saved.length===0,'Escape restores trigger focus and keeps the permission');
      view.openPermissionMenu(); popout.flush();
      const radioRows = () => popout.body.children[0].children.filter(node=>node.getAttribute('role')==='menuitemradio');
      radioRows()[2].fire('click');
      t.eq([saved,settings.permissionLevel,anchor.getAttribute('aria-expanded')],[['full'],'full','false'],'explicit selection saves once and dismisses the menu');
      t.ok(anchor.getAttribute('aria-label').includes('Full access'),'composer reflects the saved permission');
      view.activeEndpoint=()=>({kind:'pi-cli'});
      view.openPermissionMenu(); popout.flush();
      t.ok(popout.body.children[0].getAttribute('aria-description').includes('text only'),'text-only CLI explains its actual capability');
      radioRows()[2].fire('click');
      t.eq(saved.length,1,'reselecting current permission closes without another settings write');
      view.activeEndpoint=()=>({kind:'custom-api'}); settings.runMode='act';
      view.openPermissionMenu(); popout.flush();
      t.eq(popout.body.children[0].getAttribute('aria-label'),'Agent permissions','API menu uses the agent permission heading');
      popout.body.children[0].fire('keydown',{key:'Tab'});
      t.ok(!popup.isOpen() && saved.length===1,'Tab leaves the menu without committing another permission');
    } finally {
      globalThis.DOMParser = parser;
    }
    popup.show(anchor, items);
    popup.destroy();
    t.eq(popout.frames.size + popout.timers.size, 0, 'destroy cancels pending callbacks');
    t.eq(popout.body.children.length, 0, 'destroy removes menu');
  } finally {
    popup.destroy();
    globalThis.activeDocument = oldDocument;
    globalThis.activeWindow = oldWindow;
  }
};
