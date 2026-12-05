const path = require('path');

class Element {
  constructor(tag, options = {}) {
    this.tag = tag;
    this.text = options.text;
    this.children = [];
    this.attrs = { ...options.attr };
  }
  createEl(tag, options) {
    const child = new Element(tag, options);
    this.children.push(child);
    child.parent = this;
    return child;
  }
  createDiv(options) { return this.createEl('div', options); }
  createSpan(options) { return this.createEl('span', options); }
  get firstElementChild() { return this.children[0]; }
  get isConnected() { return this.tag === 'root' || !!this.parent?.isConnected; }
  setText(text) { this.text = text; }
  setAttribute(key, value) { this.attrs[key] = value; }
  removeAttribute(key) { delete this.attrs[key]; }
  setCssStyles() {}
  addClass() {}
  removeClass() {}
  empty() { for (const child of this.children) child.parent = null; this.children = []; }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child.find(predicate);
      if (match) return match;
    }
  }
}

class Setting {
  constructor(parent) {
    this.settingEl = parent.createDiv();
    this.descEl = this.settingEl.createDiv();
    this.controlEl = this.settingEl.createDiv();
  }
  setName(text) { this.settingEl.text = text; return this; }
  setDesc(text) { this.descEl.text = text; return this; }
  addControl(tag, callback) {
    const el = this.controlEl.createEl(tag);
    callback({
      inputEl: el, buttonEl: el,
      setValue(value) { el.value = value; return this; },
      setButtonText(text) { el.text = text; return this; },
      onChange(fn) { el.change = fn; return this; },
      onClick(fn) { el.onclick = fn; return this; },
      setDisabled() { return this; }, setPlaceholder() { return this; },
    });
    return this;
  }
  addText(fn) { return this.addControl('input', fn); }
  addTextArea(fn) { return this.addControl('textarea', fn); }
  addButton(fn) { return this.addControl('button', fn); }
  addToggle(fn) { return this.addControl('checkbox', fn); }
}

exports.run = async (t, load) => {
  const { GlossaSettingTab } = await load(path.join(__dirname, '../src/settings.ts'), {
    PluginSettingTab: class { hide() {} }, Setting, ItemView: class {}, Plugin: class {},
    requestUrl: async () => ({ status: 200, json: { data: [{ id: 'model-b' }] } }),
  });
  const previousParser = globalThis.DOMParser;
  globalThis.DOMParser = class { parseFromString() { return { documentElement: { localName: 'unused' } }; } };
  try {
    const api = { id: 'a', label: 'DeepSeek', kind: 'custom-api', baseUrl: 'https://api.example.org/v1', apiKey: 'test' };
    const cli = { id: 'b', label: 'Codex', kind: 'codex-cli' };
    let saves = 0;
    const tab = new GlossaSettingTab({}, { register() {}, settings: { endpoints: [api, cli] },
      saveSettings: async () => { saves++; }, getDecryptedEndpoint: async ep => ep });
    const root = new Element('root');
    tab.update = () => {
      root.empty();
      for (const ep of [api, cli]) tab.renderEndpointCard(root, ep);
    };
    const toggle = (card, open) => { card.open = open; card.ontoggle(); };
    const byText = (card, text) => card.find(el => el.text === text);
    tab.update();
    let [a, b] = root.children;
    t.eq([a.open, b.open], [false, false], 'all endpoints start collapsed');
    t.eq([a.tag, a.firstElementChild.tag], ['details', 'summary'], 'uses a native accessible disclosure');
    t.eq([a, b].map(card => card.firstElementChild.children.slice(1).map(el => el.text)),
      [['DeepSeek', 'API'], ['Codex', 'CLI']], 'collapsed rows identify each endpoint');
    t.ok(!root.find(el => el.tag === 'input' || el.tag === 'button'), 'no hidden form or actions built before opening');

    toggle(a, true);
    const input = byText(a, 'Display name').find(el => el.tag === 'input');
    await input.change('DeepSeek v4');
    t.eq(a.firstElementChild.children[1].text, 'DeepSeek v4', 'renaming updates the summary immediately');
    t.ok(byText(a, 'Test') && byText(a, 'Delete') && byText(a, 'API key') && byText(a, 'Advanced'), 'expanded API retains its actions and fields');
    tab.buildProviderFor = async () => ({ testConnect: async () => ({ ok: true, message: 'Connected' }) });
    await byText(a, 'Test').onclick();
    t.ok(a.open && byText(a, 'Connected'), 'connection test reports its result inside the expanded card');
    toggle(a, false);
    toggle(a, true);
    t.ok(input === byText(a, 'Display name').find(el => el.tag === 'input'), 'reopening preserves the existing input');
    toggle(b, true);
    t.ok(a.open && byText(b, 'Executable path'), 'CLI settings expand independently');
    toggle(b, false);
    t.eq(saves, 1, 'only the name change persists settings');

    await byText(a, '↻ Detect').onclick();
    t.eq(api.availableModels, ['model-b'], 'model detection still works');
    t.ok(root.children[0] !== a && root.children[0].open && byText(root.children[0], 'Detected models'), 'refreshed card stays expanded with the returned models');
    a.open = false;
    a.ontoggle();
    tab.update();
    [a, b] = root.children;
    t.eq([a.open, b.open], [true, false], 'detached toggle cannot change the new cards');
    tab.hide();
    tab.update();
    t.eq(root.children.map(card => card.open), [false, false], 'a fresh settings visit starts collapsed');
  } finally {
    if (previousParser === undefined) delete globalThis.DOMParser;
    else globalThis.DOMParser = previousParser;
  }
};
