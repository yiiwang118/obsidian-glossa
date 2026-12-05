const path = require('node:path');

exports.run = async (t, load) => {
  const { GlossaView } = await load(path.resolve(__dirname, '../src/ui/view.ts'), {
    ItemView: class {}, Plugin: class {}, PluginSettingTab: class {},
  });
  const view = Object.create(GlossaView.prototype);
  const input = { value: '草稿', selectionStart: 0, selectionEnd: 0,
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; } };
  Object.assign(view, {
    inputEl: input, session: { messages: [
      { role: 'user', content: '第一条\n第二行' }, { role: 'assistant', content: '回答' },
      { role: 'user', content: '全文上下文', displayContent: '这个文章标题是什么' },
    ] }, popup: { onKey: () => false }, historyCursor: -1, recomputeInputHeight() {},
  });
  function press(key, options = {}) {
    let consumed = false;
    view.onComposerKeyDown({ key, ...options, preventDefault: () => { consumed = true; } });
    return consumed;
  }
  t.ok(press('ArrowUp') && input.value === '这个文章标题是什么', 'up recalls the most recent visible prompt');
  t.ok(press('ArrowUp') && input.value === '第一条\n第二行', 'the very next up recalls the older prompt from the parked caret');
  t.ok(press('ArrowDown') && input.value === '这个文章标题是什么', 'down recalls the newer prompt');
  t.ok(press('ArrowDown') && input.value === '草稿', 'down past the newest prompt restores the original draft');
  input.value = '段一\n段二';
  input.setSelectionRange(4, 4);
  t.ok(!press('ArrowUp') && !press('ArrowDown'), 'vertical movement inside a draft stays native');
  input.setSelectionRange(0, 2);
  t.ok(!press('ArrowUp'), 'an active text selection is preserved');
  input.setSelectionRange(0, 0);
  t.ok(!press('ArrowUp', { shiftKey: true }) && !press('ArrowUp', { isComposing: true }), 'selection shortcuts and IME candidates stay native');
};
