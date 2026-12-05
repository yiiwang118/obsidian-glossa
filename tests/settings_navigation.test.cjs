const path = require('path');

class Element {
  constructor(options = {}) {
    this.cls = options.cls;
    this.children = [];
    this.dataset = {};
    this.attrs = { ...options.attr };
  }
  createEl(_tag, options) {
    const element = new Element(options);
    this.children.push(element);
    return element;
  }
  createDiv(options) { return this.createEl('div', options); }
  createSpan(options) { return this.createEl('span', options); }
  empty() { this.children = []; }
  addClass(name) { this.cls = [this.cls, name].filter(Boolean).join(' '); }
  setAttribute(key, value) { this.attrs[key] = value; }
  focus() { this.focused = true; }
}

exports.run = async (t, load) => {
  const { GlossaSettingTab } = await load(path.join(__dirname, '../src/settings.ts'), {
    PluginSettingTab: class {}, Plugin: class {}, ItemView: class {},
    Setting: class {
      constructor(parent) { this.settingEl = parent.createDiv(); }
      setName() { return this; }
      setHeading() { return this; }
    },
  });
  for (const wrapped of [false, true]) {
    const host = new Element();
    const root = wrapped ? host.createDiv() : host;
    const tab = new GlossaSettingTab({}, { register() {}, settings: { endpoints: [] } });
    tab.containerEl = host;
    tab.renderAll = () => {};
    tab.applyTabFilter = () => {};
    tab.update = () => wrapped
      ? tab.getSettingDefinitions()[0].render({ settingEl: root })
      : tab.display();
    const buttons = () => root.children[0].children;
    const selected = () => buttons().find(button => button.attrs['aria-selected'] === 'true');
    host.querySelector = () => selected();

    tab.update();
    t.ok(host.cls.includes('nc-settings-scrollport'), 'the scroll inset is reset on the host in both layouts');
    t.eq(root.children[0].attrs.role, 'tablist', 'navigation precedes the header and scrollable settings');
    t.eq(buttons().length, 5, 'all five tabs remain accessible');
    host.scrollTop = 400;
    buttons()[1].onclick();
    t.ok(host.scrollTop === 0 && selected() === buttons()[1] && selected().focused, 'switching by click starts the new section at the top and restores focus');
    host.scrollTop = 300;
    selected().onclick();
    tab.update();
    t.eq(host.scrollTop, 300, 'same-tab selection and ordinary settings refresh keep the reading position');
    selected().onkeydown({ key: 'ArrowLeft', preventDefault() {} });
    t.ok(host.scrollTop === 0 && selected() === buttons()[0] && selected().focused, 'keyboard navigation scrolls the host and focuses the new tab');
  }
};
