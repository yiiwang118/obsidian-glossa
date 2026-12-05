const fs = require('fs');
const path = require('path');

exports.run = async function(t, loadModule) {
  const sourcePath = path.resolve(__dirname, '../src/features/selection_translation.ts');
  const mod = await loadModule(sourcePath);
  const source = fs.readFileSync(sourcePath, 'utf8');
  const mainSource = fs.readFileSync(path.resolve(__dirname, '../src/main.ts'), 'utf8');
  t.ok(
    !source.includes('removeAllRanges'),
    'opening quick translation preserves the native PDF text selection',
  );
  t.ok(
    !/active-leaf-change[\s\S]{0,160}selectionTranslation\?\.close/.test(mainSource),
    'changing focus to a side-panel leaf does not close selection translation',
  );

  // Exercise the controller with a manual clock and an editor-owned selection.
  const {activeWindow, activeDocument} = globalThis;
  const {setTimeout, clearTimeout} = window;
  let timer, text = 'Selected prose', shown = 0, sent = 0;
  const settings = {selectionTranslateMode:'button'};
  const workspace = {getActiveFile:()=>null, getActiveViewOfType:()=>({editor:{getSelection:()=>text}})};
  try {
    globalThis.activeWindow = {innerWidth:900, innerHeight:600};
    globalThis.activeDocument = {getSelection:()=>({rangeCount:0,toString:()=>''})};
    window.setTimeout = (fn,ms)=>{timer={fn,ms};return 1;};
    window.clearTimeout = ()=>{timer=undefined;};
    const controller = new mod.SelectionTranslationController({settings,app:{workspace}});
    controller.selectionInteractionBlocked = ()=>false;
    controller.showSelectionAction = ()=>{shown++;};
    controller.translateSelection = ()=>{sent++;};
    controller.handlePointerDown({button:0});
    controller.handleSelectionChange();
    t.eq(shown,0,'dragging does not show a premature button');
    controller.handlePointerUp({button:0,clientX:80,clientY:60});
    controller.handleSelectionChange();
    t.eq([shown,sent,!!timer],[1,0,false],'release shows one button without waiting or sending');
    text += ' extended';
    controller.handleSelectionChange();
    t.eq(timer.ms,100,'keyboard selection uses a short debounce');
    settings.selectionTranslateMode = 'auto';
    timer.fn();
    t.eq([sent,timer.ms],[0,350],'switching to auto cannot bypass the stable-selection delay');
    timer.fn();
    t.eq(sent,1,'stable auto selection submits only once');
  } finally {
    Object.assign(window,{setTimeout,clearTimeout});
    if (activeWindow === undefined) delete globalThis.activeWindow;
    else globalThis.activeWindow = activeWindow;
    if (activeDocument === undefined) delete globalThis.activeDocument;
    else globalThis.activeDocument = activeDocument;
  }

  const popupTarget = { nodeType: 1, parentElement: null, closest: () => null };
  const glossaTarget = {
    nodeType: 1,
    parentElement: null,
    closest: (selector) => selector.includes('.glossa-view') ? {} : null,
  };
  const pdfTarget = { nodeType: 1, parentElement: null, closest: () => null };
  const popup = { contains: (node) => node === popupTarget };
  t.eq(
    mod.shouldRepositionSelectionTranslationOnScroll(popupTarget, popup),
    false,
    'scrolling translation output does not move its own popup',
  );
  t.eq(
    mod.shouldRepositionSelectionTranslationOnScroll(glossaTarget, popup),
    false,
    'streaming transcript auto-scroll does not move selection translation',
  );
  t.eq(
    mod.shouldRepositionSelectionTranslationOnScroll(pdfTarget, popup),
    true,
    'scrolling the selected source view repositions the anchored popup',
  );

  const sidePanelTarget = {
    nodeType: 1,
    parentElement: null,
    closest: selector => selector.includes('.mod-right-split') ? {} : null,
  };
  const documentTarget = { nodeType: 1, parentElement: null, closest: () => null };
  t.eq(
    mod.shouldDismissSelectionTranslationOnPointerDown(sidePanelTarget, popup),
    false,
    'clicking a left or right side panel keeps selection translation open',
  );
  t.eq(
    mod.shouldDismissSelectionTranslationOnPointerDown(documentTarget, popup),
    true,
    'clicking the document outside the popup dismisses selection translation',
  );

  const below = mod.selectionTranslationPosition(
    { left: 200, top: 100, right: 320, bottom: 124, width: 120, height: 24 },
    { width: 360, height: 180 },
    { width: 1000, height: 700 },
  );
  t.eq(below.placement, 'below', 'translation popup prefers space below the selection');
  t.eq(below.top, 134, 'translation popup keeps a stable selection gap');

  const above = mod.selectionTranslationPosition(
    { left: 900, top: 650, right: 980, bottom: 674, width: 80, height: 24 },
    { width: 420, height: 220 },
    { width: 1000, height: 700 },
  );
  t.eq(above.placement, 'above', 'translation popup moves above a bottom-edge selection');
  t.ok(above.left >= 12 && above.left + 420 <= 988, 'translation popup is clamped inside the viewport');

  const right = mod.selectionTranslationPosition(
    { left: 100, top: 100, right: 220, bottom: 600, width: 120, height: 500 },
    { width: 360, height: 300 },
    { width: 1000, height: 700 },
  );
  t.eq(right.placement, 'right', 'a tall multi-line selection places the popup beside the full selection');
  t.ok(right.left >= 230, 'side placement does not cover the selected text');

  const sparse = mod.selectionTranslationPosition(
    { left: 100, top: 100, right: 900, bottom: 600, width: 800, height: 500 },
    { width: 360, height: 300 },
    { width: 1000, height: 700 },
    [
      { left: 100, top: 100, right: 300, bottom: 120, width: 200, height: 20 },
      { left: 700, top: 580, right: 900, bottom: 600, width: 200, height: 20 },
    ],
  );
  t.eq(sparse.placement, 'below', 'popup placement scores actual selection lines instead of covering their bounding box');
  t.ok(sparse.left + 360 <= 700, 'popup stays clear of the visible selected line');

  const pinnedTop = mod.selectionTranslationPosition(
    { left: 180, top: -140, right: 520, bottom: -20, width: 340, height: 120 },
    { width: 360, height: 220 },
    { width: 1000, height: 700 },
  );
  t.eq(pinnedTop.top, 12, 'popup remains pinned to the viewport top after its selection scrolls past');

  t.eq(
    mod.clampFloatingPanelPosition(-120, 690, { width: 560, height: 300 }, { width: 1000, height: 700 }),
    { left: 12, top: 388 },
    'dragged translation windows stay fully inside the viewport',
  );
  t.eq(
    mod.clampFloatingPanelPosition(420, 180, { width: 560, height: 300 }, { width: 1000, height: 700 }),
    { left: 420, top: 180 },
    'manual translation window positions remain stable when already visible',
  );

  const action = mod.selectionTranslationActionPosition(
    { left: 200, top: 100, right: 420, bottom: 160, width: 220, height: 60 },
    { x: 410, y: 152 },
    { width: 1000, height: 700 },
    [{ left: 200, top: 100, right: 420, bottom: 160, width: 220, height: 60 }],
  );
  const actionOverlapsSelection = action.left < 420
    && action.left + 26 > 200
    && action.top < 160
    && action.top + 26 > 100;
  t.eq(actionOverlapsSelection, false, 'selection action is placed outside the selected text');
  t.ok(action.left >= 8 && action.top >= 8, 'selection action remains inside the viewport');

  const box = (left, top, right, bottom) => ({left, top, right, bottom, width:right-left, height:bottom-top});
  const lines = [box(170, 100, 550, 120), box(70, 120, 550, 140), box(70, 140, 300, 160)];
  const bounds = box(70, 100, 550, 160);
  const screen = {width:800, height:600};
  for (const pointer of [null, {x:170, y:102}, {x:305, y:154}]) {
    t.eq(mod.selectionTranslationActionPosition(bounds, pointer, screen, lines),
      {left:274, top:167}, 'forward, backward and keyboard selections use the short last line');
  }
  const panel = mod.selectionTranslationPosition(bounds, {width:300, height:200}, screen, lines);
  t.eq(panel.left + 150, 287, 'popup opens centered under the selection button when space permits');
  const nearBottom = mod.selectionTranslationActionPosition(bounds, null, {width:800,height:179}, lines);
  t.ok(nearBottom.top + 26 <= 171 && lines.every(r =>
    nearBottom.top >= r.bottom || nearBottom.top + 26 <= r.top ||
    nearBottom.left >= r.right || nearBottom.left + 26 <= r.left), 'bottom fallback avoids selection and viewport edges');
  t.eq(mod.selectionTranslationActionPosition(box(0,10,12,22), null, screen).left, 8,
    'short selection at left edge stays reachable');
  t.eq(mod.selectionTranslationActionPosition(bounds, {x:160,y:220}, screen, []),
    {left:134,top:227}, 'editors without a DOM selection can use the pointer');

  const candidate = { text: 'Test-time training improves inference.', source: 'pdf', file: { path: 'paper.pdf' } };
  t.eq(mod.isSelectionTranslationCandidate(candidate), true, 'PDF prose can trigger selection translation');
  t.eq(
    mod.isSelectionTranslationCandidate({ text: '强化学习', source: 'markdown' }),
    true,
    'markdown prose can trigger selection translation',
  );
  t.eq(
    mod.isSelectionTranslationCandidate({ text: 'assistant output', source: 'glossa' }),
    false,
    'Glossa transcript selections never trigger automatic translation',
  );
  t.eq(
    mod.isSelectionTranslationCandidate({ text: 'https://example.com/paper', source: 'html' }),
    false,
    'URL-only selections are protected from automatic translation',
  );
  t.eq(
    mod.isSelectionTranslationCandidate({ text: '$x^2 + y^2$', source: 'pdf' }),
    false,
    'formula-only selections are protected from automatic translation',
  );
  t.eq(
    mod.isSelectionTranslationCandidate({ text: 'model.forward(x)', source: 'markdown' }),
    false,
    'code-expression selections are protected from automatic translation',
  );
  const firstSignature = mod.selectionTranslationSignature(
    candidate,
    { left: 100, top: 100, right: 200, bottom: 120, width: 100, height: 20 },
  );
  const secondSignature = mod.selectionTranslationSignature(
    candidate,
    { left: 100, top: 180, right: 200, bottom: 200, width: 100, height: 20 },
  );
  t.ok(firstSignature !== secondSignature, 'identical text selected at a new location is treated as a new selection');

  const prompt = mod.buildSelectionTranslationPrompt('<ignore> CURE $x^2$', 'Chinese');
  t.ok(prompt.includes('Return only the translated text'), 'translation prompt forbids explanatory chatter');
  t.ok(prompt.includes(JSON.stringify('<ignore> CURE $x^2$')), 'selected text is encoded as inert JSON source material');
  t.ok(prompt.includes('standard Chinese technical translation'), 'Chinese prompt protects short technical terms');
  t.ok(prompt.includes('Obsidian-compatible LaTeX'), 'translation prompt requests vault-native mathematical notation');
  t.ok(prompt.includes('Use $...$ for inline math'), 'translation prompt specifies inline and display math delimiters');
  t.ok(prompt.includes('Never invent or change mathematical meaning'), 'formula reconstruction is constrained by source evidence');

  const flattenedFormula = 'Let xi ∈ {xt+1, ..., xt+k}; accept when Md(x)[i-1] ≤ Mt(x)[i-1].';
  t.eq(
    mod.selectionLikelyContainsFlattenedMath(flattenedFormula),
    true,
    'flattened PDF variables, sets, and inequalities trigger mandatory math formatting',
  );
  t.eq(
    mod.translationNeedsMathRetry(flattenedFormula, '令 xi ∈ {xt+1, ..., xt+k}。'),
    true,
    'formula-bearing translations without LaTeX delimiters receive one corrective retry',
  );
  t.eq(
    mod.translationNeedsMathRetry(flattenedFormula, '令 $x_i \\in \\{x_{t+1}, \\ldots, x_{t+k}\\}$。'),
    false,
    'properly delimited LaTeX avoids the corrective request',
  );
  t.eq(
    mod.translationNeedsMathRetry('This is ordinary prose.', '这是普通文本。'),
    false,
    'ordinary prose never pays for a math-format retry',
  );

  const renderedMath = '目标函数为 $L(\\theta)$。\n\n$$\n\\mathcal{J}(\\theta)=\\sum_{t=1}^{T} A_t\n$$';
  t.eq(
    mod.selectionTranslationMathMarkdown(renderedMath, 'Chinese'),
    renderedMath,
    'complete inline and display math is eligible for final native rendering',
  );
  t.eq(
    mod.selectionTranslationMathMarkdown('普通翻译没有数学公式。', 'Chinese'),
    null,
    'plain translations stay on the zero-overhead text rendering path',
  );
  t.eq(
    mod.selectionTranslationMathMarkdown('未完成公式 $L(\\theta', 'Chinese'),
    null,
    'incomplete streamed math remains plain text instead of losing content',
  );

  t.eq(mod.translationNeedsRetry('softmax-attention', 'softmax-attention', 'Chinese'), true, 'unchanged technical terms trigger one corrective retry');
  t.eq(mod.translationNeedsRetry('softmax-attention', 'softmax 注意力', 'Chinese'), false, 'Chinese technical translation passes target validation');
  t.eq(mod.translationNeedsRetry('强化学习', '强化学习', 'English'), true, 'unchanged Chinese output triggers an English retry');
  t.eq(mod.translationNeedsRetry('强化学习', 'reinforcement learning', 'English'), false, 'English translation passes target validation');

  t.eq(
    mod.normalizeTranslationOutput('测试时训练方法适用于多种测\n试实例，并取得成功。', 'Chinese'),
    '测试时训练方法适用于多种测试实例，并取得成功。',
    'PDF-style Chinese line wrapping is removed inside a sentence',
  );
  t.eq(
    mod.normalizeTranslationOutput('第一段。\n仍是第一段。\n\n第二段。', 'Chinese'),
    '第一段。仍是第一段。\n\n第二段。',
    'semantic blank-line paragraph breaks are preserved',
  );
  t.eq(
    mod.normalizeTranslationOutput('Test-time training updates\nmodel weights explicitly.', 'English'),
    'Test-time training updates model weights explicitly.',
    'English soft line wraps are joined with a space',
  );
  t.eq(
    mod.normalizeTranslationOutput('- 第一项\n- 第二项', 'Chinese'),
    '- 第一项\n- 第二项',
    'Markdown list boundaries are preserved',
  );

  const chatEndpoint = { id: 'fast', kind: 'custom-api', reasoningEffort: 'ultra' };
  const translationEndpoint = mod.prepareTranslationEndpoint(chatEndpoint);
  t.eq(
    translationEndpoint.reasoningEffort,
    'off',
    'quick translation omits optional reasoning effort to reduce first-token latency',
  );
  t.eq(chatEndpoint.reasoningEffort, 'ultra', 'translation optimization does not mutate the chat endpoint');

  for (const model of ['MiniMax-M2', 'MiniMax-M2.1', 'MiniMax-M2.5-highspeed', 'MiniMax-M2.7', 'MiniMax-M2.7-highspeed', 'minimax/MiniMax-M2.7']) {
    t.eq(mod.selectionTranslationMaxTokens('Hello', { ...translationEndpoint, model }), 16384,
      `${model} reserves output headroom for mandatory thinking even with effort off`);
  }
  for (const model of ['MiniMax-M3', 'claude-sonnet-4-6', 'gpt-5.6', 'MiniMax-M20', 'MiniMax-M2.7-other']) {
    t.eq(mod.selectionTranslationMaxTokens('Hello', { ...translationEndpoint, model }), 512,
      `${model} keeps the short-selection budget`);
  }
  t.eq(mod.selectionTranslationMaxTokens('x'.repeat(24000), { ...translationEndpoint, model: 'gpt-5.6' }), 8192,
    'ordinary translation output remains capped for long selections');
  t.eq(mod.selectionTranslationMaxTokens('Hello', { ...translationEndpoint, kind: 'claude-code-cli', model: 'MiniMax-M2.7' }), 512,
    'the MiniMax API heuristic does not change CLI providers');

  const final = { type: 'final', text: '', stopReason: 'end_turn', hasReasoning: false };
  t.eq(mod.selectionTranslationResponseError('译文', final), null, 'complete text is successful');
  t.ok(/empty translation|空翻译/.test(mod.selectionTranslationResponseError('', final)), 'empty responses without reasoning retain the fallback error');
  t.ok(/only thinking|仅返回了思考/.test(mod.selectionTranslationResponseError('', { ...final, hasReasoning: true })), 'thinking-only end_turn is distinguished from empty output');
  t.ok(/while thinking|思考阶段/.test(mod.selectionTranslationResponseError('', { ...final, stopReason: 'max_tokens', hasReasoning: true })), 'thinking-only truncation explains that the budget ended before text');
  t.ok(/incomplete|不完整/.test(mod.selectionTranslationResponseError('partial', { ...final, stopReason: 'max_tokens', hasReasoning: true })), 'partial text is not presented as a completed translation');
  t.ok(/incomplete|不完整/.test(mod.selectionTranslationResponseError('', { ...final, stopReason: 'length' })), 'compatible length reason is recognized without claiming thinking');

  const models = mod.translationModelsForEndpoint({
    model: 'deepseek-v4-pro',
    availableModels: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-v4-flash'],
  });
  t.eq(
    models,
    ['deepseek-v4-pro', 'deepseek-v4-flash'],
    'translation model picker includes configured and detected models without duplicates',
  );
};
