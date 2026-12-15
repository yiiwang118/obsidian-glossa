const fs = require('node:fs');
const path = require('path');

class Element {
  constructor(options = {}) {
    this.cls = options.cls;
    this.text = options.text;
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
  const styles = fs.readFileSync(path.join(__dirname, '../styles.css'), 'utf8');
  const popoutStyle = styles.match(/body\.is-frameless\.is-popout-modal \.nc-settings-scrollport\s*\{([^}]*)\}/)?.[1] ?? '';
  const spacerStyle = styles.match(/\.nc-settings-scrollport::before\s*\{([^}]*)\}/)?.[1] ?? '';
  const barStyle = styles.match(/\.nc-settings-tabs\s*\{([^}]*)\}/)?.[1] ?? '';
  t.ok(popoutStyle.includes('--glossa-settings-inset: max(0px, var(--titlebar-height, 0px) - var(--glossa-settings-host-top, 0px))'),
    'only overlapping popout title bars require extra space');
  t.ok(spacerStyle.includes('height: var(--glossa-settings-inset)') && spacerStyle.includes('pointer-events: none'),
    'the window drag region is reserved outside the settings card');
  t.ok(barStyle.includes('position: sticky') && barStyle.includes('top: var(--glossa-settings-inset, 0px)') &&
    !barStyle.includes('padding:'), 'only the navigation sticks below the title bar without a second blank strip');
  t.ok(styles.includes('scroll-padding-block-start: calc(var(--glossa-settings-inset, 0px)'),
    'scrolling to a setting also accounts for the title bar');

  const { GlossaSettingTab } = await load(path.join(__dirname, '../src/settings.ts'), {
    PluginSettingTab: class {}, Plugin: class {}, ItemView: class {},
    setIcon(el, icon) { el.icon = icon; },
    Setting: class {
      constructor(parent) { this.settingEl = parent.createDiv(); }
      setName() { return this; }
      setHeading() { return this; }
    },
  });
  for (const wrapped of [false, true]) {
    const host = new Element();
    const classes = new Set();
    host.ownerDocument = { body: { classList: { contains: name => classes.has(name) } } };
    const vars = {};
    host.setCssProps = props => Object.assign(vars, props);
    const root = wrapped ? host.createDiv() : host;
    const settings = { endpoints: [], uiLanguage: 'auto' };
    let saves = 0;
    const tab = new GlossaSettingTab({}, { register() {}, settings, async saveSettings() { saves++; } });
    tab.containerEl = host;
    tab.renderAll = () => {};
    tab.applyTabFilter = () => {};
    tab.update = () => wrapped
      ? tab.getSettingDefinitions()[0].render({ settingEl: root })
      : tab.display();
    const header = () => root.children.find(child => child.cls === 'nc-settings-header');
    const languages = () => header().children.find(child => child.attrs.role === 'group').children;
    const bar = () => root.children.find(child => child.attrs.role === 'tablist');
    const buttons = () => bar().children;
    const selected = () => buttons().find(button => button.attrs['aria-selected'] === 'true');
    host.querySelector = () => selected();

    tab.update();
    t.ok(host.cls.includes('nc-settings-scrollport'), 'the scroll inset belongs to the host in both layouts');
    t.eq(vars, {}, 'in-app settings do not reserve a second title bar');
    t.ok(root.children[0] === header() && root.children[1] === bar(), 'compact header scrolls away before the tab strip');
    t.eq(header().children[0].children[0].icon, 'glossa', 'settings uses the registered Glossa icon');
    t.eq(languages().map(button => button.attrs['aria-pressed']), ['true', 'false', 'false'], 'language control shows current choice');
    await languages()[2].onclick();
    t.ok(saves === 1 && settings.uiLanguage === 'zh' && languages()[2].attrs['aria-pressed'] === 'true',
      'switching the interface language persists and re-renders the control');
    const label = 'A very long model endpoint '.repeat(10);
    settings.activeEndpointId = 'work';
    settings.endpoints.push({ id: 'work', label });
    settings.runMode = 'act';
    tab.update();
    const [model, mode] = header().children[1].children;
    t.ok(model.text === label && model.attrs.title === label && mode.text === 'Act', 'the full endpoint name and mode remain available');
    t.eq(buttons().length, 5, 'all five tabs remain accessible');
    t.ok(buttons().every(button => button.attrs['aria-label'] === button.children[0].text), 'tabs retain full accessible names at any width');
    t.eq(buttons().map(button => button.children.at(-1).text), ['General', 'Models', 'Agent', 'Tools', 'Advanced'],
      'compact tab labels keep all five destinations in order');
    host.scrollTop = 400;
    buttons()[1].onclick();
    t.ok(host.scrollTop === 0 && selected() === buttons()[1] && selected().focused, 'switching by click starts the new section at the top and restores focus');
    host.scrollTop = 300;
    selected().onclick();
    tab.update();
    t.eq(host.scrollTop, 300, 'same-tab selection and ordinary settings refresh keep the reading position');
    selected().onkeydown({ key: 'ArrowLeft', preventDefault() {} });
    t.ok(host.scrollTop === 0 && selected() === buttons()[0] && selected().focused, 'keyboard navigation scrolls the host and focuses the new tab');

    classes.add('is-popout-modal');
    host.getBoundingClientRect = () => ({ top: 30 });
    tab.update();
    t.eq(vars['--glossa-settings-host-top'], '30px', 'a popout reports space already reserved by Obsidian');
    host.getBoundingClientRect = () => ({ top: 0 });
    for (const i of [1, 2, 3, 4, 0]) {
      host.scrollTop = 600;
      buttons()[i].onclick();
      t.eq(vars['--glossa-settings-host-top'], '0px', 'a theme extending under the title bar gets the full inset');
      t.ok(host.scrollTop === 0 && selected() === buttons()[i] && selected().focused, 'each popout tab can be selected while scrolled');
    }
  }
};
