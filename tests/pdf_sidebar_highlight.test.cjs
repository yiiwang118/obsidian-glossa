const path = require('node:path');

function makeDocument() {
  const listeners = new Map();
  const registry = new Map([['another-plugin', 'untouched']]);
  let native = null;
  const doc = {
    defaultView: { CSS: { highlights: registry }, Highlight: class { constructor(range) { this.range = range; } } },
    getSelection: () => ({
      isCollapsed: !native, rangeCount: native ? 1 : 0, getRangeAt: () => native,
      removeAllRanges: () => { native = null; },
    }),
    addEventListener(type, fn, capture) {
      if (!capture) throw new Error('Capture must run before pointerdown moves focus');
      listeners.set(type, fn);
    },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  };
  function el(selector, parent = null) {
    return {
      ownerDocument: doc, nodeType: 1, parentElement: parent, isConnected: true,
      closest(query) { return query.split(', ').includes(selector) ? this : parent?.closest(query) ?? null; },
    };
  }
  function select(start, end = start, offset = 0) {
    native = {
      startContainer: start, endContainer: end, startOffset: offset, endOffset: offset + 4, collapsed: false,
      cloneRange() { return { ...this }; },
    };
    return native;
  }
  return {
    doc, registry, el, select, listeners,
    press: (target, options = {}) => listeners.get('pointerdown')?.({ target, button: 0, ...options }),
    collapse: () => { native = null; },
    painted: () => registry.get('glossa-pdf-sidebar-selection')?.range,
  };
}

exports.run = async (t, load) => {
  const { registerPdfSidebarHighlight } = await load(path.resolve(__dirname, '../src/features/pdf_sidebar_highlight.ts'));
  const main = makeDocument(), popout = makeDocument();
  const events = new Map(), unload = [];
  registerPdfSidebarHighlight({
    app: { workspace: {
      containerEl: { ownerDocument: main.doc },
      iterateAllLeaves: fn => fn({ getContainer: () => ({ doc: main.doc }) }),
      on: (name, fn) => events.set(name, fn),
    } },
    registerEvent() {}, register: fn => unload.push(fn),
  });
  const pdf = main.el('.pdf-container');
  const text = main.el('span', main.el('.textLayer', pdf));
  const nextPage = main.el('span', main.el('.textLayer', pdf));
  const chat = main.el('textarea', main.el('.glossa-view'));
  const left = main.el('button', main.el('.mod-left-split'));
  const menu = main.el('button', main.el('.nc-popup'));

  main.press(text);
  const original = main.select(text, nextPage);
  t.eq(main.painted(), undefined, 'dragging in the PDF leaves selection rendering to the reader');
  main.press(chat);
  t.ok(main.painted() !== original && main.painted()?.endContainer === nextPage, 'entering chat saves the entire cross-page passage');
  main.collapse(); // The textarea receives focus after pointerdown.
  main.press(menu);
  main.press(left);
  t.ok(main.painted()?.startContainer === text, 'typing, opening a sidebar menu and clicking the other sidebar keep the passage visible');
  main.press(pdf);
  t.eq(main.painted(), undefined, 'one press on the PDF margin removes the highlight after native focus loss');

  main.select(nextPage, nextPage, 8);
  main.press(chat);
  t.eq(main.painted()?.startOffset, 8, 'a fresh drag captures only the new passage');
  main.press(text, { button: 2 });
  t.ok(main.painted(), 'opening the context menu preserves the selection');
  main.press(text, { shiftKey: true });
  t.ok(!main.painted() && main.doc.getSelection().rangeCount === 1, 'shift-click can extend the native selection');
  main.press(chat);
  main.press(pdf);
  t.ok(!main.painted() && !main.doc.getSelection().rangeCount, 'clicking the PDF also clears the old native range when a sidebar button left it selected');
  main.select(text);
  main.press(left);
  main.select(nextPage);
  main.press(pdf);
  t.ok(main.doc.getSelection().getRangeAt(0)?.startContainer === nextPage, 'returning to the PDF never clears a different native selection');
  main.select(main.el('p'));
  main.press(chat);
  t.eq(main.painted(), undefined, 'Markdown and sidebar text do not create a PDF highlight');

  events.get('window-open')(null, { document: popout.doc });
  main.press(pdf);
  main.select(text);
  popout.press(popout.el('.glossa-view'));
  t.ok(main.painted() && !popout.painted(), 'a detached sidebar paints in the source PDF window');
  const otherPdf = popout.el('.pdf-container');
  popout.press(otherPdf);
  t.ok(!main.painted() && !main.doc.getSelection().rangeCount, 'returning to a PDF in a second window releases the first passage');
  const otherText = popout.el('span', popout.el('.textLayer', otherPdf));
  popout.select(otherText);
  popout.press(popout.el('.mod-right-split'));
  events.get('window-close')(null, { document: popout.doc });
  t.ok(!popout.painted() && popout.listeners.size === 0, 'closing a source window releases its ranges and listeners');
  main.select(text);
  main.press(chat);
  unload.forEach(fn => fn());
  t.eq([...main.registry.entries()], [['another-plugin', 'untouched']], 'unloading removes only the Glossa highlight');
  t.eq(main.listeners.size, 0, 'unloading releases the document listener');
};
