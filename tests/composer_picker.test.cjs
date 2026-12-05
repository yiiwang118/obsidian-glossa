const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

function element(tag = 'div') {
  return {
    tag, children: [], attrs: {}, dataset: {}, listeners: {},
    classList: {values:new Set(), toggle(key,enabled) { if (enabled) this.values.add(key); else this.values.delete(key); }, remove(key) { this.values.delete(key); }},
    createEl(type) { const node = element(type); this.children.push(node); return node; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    setAttribute(key, value) { this.attrs[key] = value; },
    setCssProps(props) { this.css = props; },
  };
}

exports.run = async (t, load) => {
  const { providerIcon } = await load(path.resolve(__dirname, '../src/ui/provider_icon.ts'));
  const ep = {kind:'custom-api', id:'gateway-1', label:'OpenAI', model:'gpt-demo'};
  const icon = (url, options) => providerIcon({...ep, baseUrl:url}, options);
  t.eq(icon('https://api.deepseek.com/v1/').mark, 'deepseek', 'API base URL determines the mark independently of model and display name');
  t.eq(icon('https://api.anthropic.com').mark, 'anthropic', 'brand recognition is independent of API format');
  t.eq(icon('https://api.z.ai/api/paas/v4').mark, 'zai', 'Z.ai uses its own brand mark');
  t.eq(icon('http://localhost:1234/v1').mark, 'lmstudio', 'LM Studio local preset is recognized');
  const gateway = icon('https://api.openai.com.example.org/v1');
  t.ok(gateway.mark !== 'openai' && !!gateway.color, 'custom gateway receives an independent symbol and color');
  t.eq(icon('https://other.test/v1').mark, gateway.mark, 'fallback stays consistent for an existing endpoint');
  const choice = {mark:'spark',color:'#ea9631',style:'outline'};
  const saved = providerIcon(JSON.parse(JSON.stringify({...ep,baseUrl:'https://api.openai.com',iconAppearance:choice})));
  t.eq([saved.mark,saved.color,saved.className], ['spark','#ea9631','nc-api-mark nc-api-mark-outline'], 'saved appearance overrides brand after reloading');
  t.eq(icon('https://api.openai.com',{mark:'toString',style:'bad',color:'url(bad)'}).mark,'openai','unknown persisted icon falls back to host');
  const { renderEffortSlider } = await load(path.resolve(__dirname, '../src/ui/effort_slider.ts'));
  const { reasoningProfile, selectedReasoningEntry } = await load(path.resolve(__dirname, '../src/providers/reasoning_catalog.ts'));
  const root = element(), writes = [];
  const profile = reasoningProfile({...ep,kind:'codex-cli',model:'fixture',cliModels:[{id:'fixture',efforts:['max','low','high']}]});
  const initial = selectedReasoningEntry(profile, 'off');
  renderEffortSlider(root,profile,initial,undefined,entry=>writes.push(entry.value),()=>{},()=>{});
  const slider = root.children.find(child=>child.tag==='input');
  t.eq(slider.attrs.max,'2','slider uses only the three CLI-reported levels');
  t.eq(writes.length,0,'opening a slider leaves Auto selected');
  slider.listeners.pointerup();
  t.eq(writes,['low'],'selecting the initial thumb position replaces Auto');
  slider.value='2'; slider.oninput();
  t.eq(writes.length,1,'previewing a drag keeps settings untouched');
  slider.onchange(); slider.listeners.pointerup();
  t.eq(writes,['low','max'],'releasing and changing produce a single committed setting');
  const actions=root.children.at(-1);
  actions.children[0].listeners.click();
  t.eq(writes.at(-1),'off','selecting CLI default restores the original provider setting');

  const {GlossaView} = await load(path.resolve(__dirname,'../src/ui/view.ts'), {ItemView:class {}, Plugin:class {}, PluginSettingTab:class {}});
  const inputs = [];
  const view = Object.assign(Object.create(GlossaView.prototype), {
    messagesEl:element(),rootEl:element(),resetThreadRail(){},
    inputEl:{value:'',focus(){this.focused=true;},dispatchEvent(e){inputs.push([e.type,this.value,this.focused]);}},
  });
  const previousParser = globalThis.DOMParser;
  const parsedIcons = [];
  globalThis.DOMParser = class {
    parseFromString(source) {
      parsedIcons.push(source);
      return {documentElement:{localName:'placeholder'}};
    }
  };
  try {
    view.renderEmpty();
    const brand = view.emptyEl.children.find(n=>n.className==='nc-empty-brand');
    const logo = parsedIcons.find(svg=>svg.includes('class="g-pivot-mark"'));
    t.ok(brand?.children.some(n=>n.textContent==='Glossa') && logo, 'welcome header includes the app mark and wordmark');
    for (const [theme, hiddenLayer, foreground, background] of [
      ['light', 'g-pivot-contrast', '#242424', '#ffffff'],
      ['dark', 'g-pivot-color', '#eeeeee', '#202020'],
    ]) {
      const size = 56;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" color="${foreground}">
        <style>.${hiddenLayer} { display: none; }</style>${logo}</svg>`;
      const { pixels } = new Resvg(svg, { background }).render();
      const backgroundRed = parseInt(background.slice(1, 3), 16);
      let visible = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (Math.abs(pixels[i] - backgroundRed) > 45) visible++;
      }
      const coverage = visible / (size * size);
      t.ok(coverage > 0.1 && coverage < 0.6, `welcome logo paints a visible silhouette on the ${theme} background`);
    }
    const group = view.emptyEl.children.find(n=>n.attrs.role==='group');
    t.ok(group.children.every(n=>n.tag==='button' && !n.attrs.role && n.attrs.type==='button'),'starter shortcuts expose native keyboard button semantics');
    t.ok(group.children.every(n=>n.children.length===1 && n.children[0].className==='nc-shortcut-glyph' && n.children[0].attrs['aria-hidden']==='true'),'each shortcut displays only its icon');
    t.ok(group.children.every(n=>n.title && n.title===n.attrs['aria-label']) && new Set(group.children.map(n=>n.title)).size===group.children.length,'each icon has a distinct tooltip and accessible name');
    t.eq(group.children.filter(n=>n.dataset.scope).map(n=>[n.dataset.scope,n.attrs['data-command']]),[['note','/diagram'],['selection','/explain']],'diagram and explanation share the contextual slot');
    t.ok(!view.emptyEl.classList.values.has('has-selection'),'new chat offers the note actions');
    for (const button of group.children) {
      view.inputEl.focused = false;
      button.onclick();
    }
    t.eq(inputs,[['input','/summarize ',true],['input','/diagram ',true],['input','/explain ',true],['input','/translate ',true],['input','@',true]],'all starters focus the composer and invoke its normal command or attachment handling exactly once');
    view.currentSelection={text:'An excerpt'};
    view.renderSelectionPreview();
    t.ok(view.emptyEl.classList.values.has('has-selection'),'attaching a passage switches the shortcut group in place');
    view.currentSelection=null;
    view.renderSelectionPreview();
    t.ok(!view.emptyEl.classList.values.has('has-selection'),'detaching the passage restores the note shortcuts');
  } finally {
    globalThis.DOMParser = previousParser;
  }
};
