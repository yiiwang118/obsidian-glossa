const path = require('path');
exports.run = async (t,load) => {
  const { pdfAnchor, validRegion } = await load(path.resolve(__dirname,'../src/utils/selection_anchor.ts'));
  const { pdfPageCitation } = await load(path.resolve(__dirname,'../src/utils/source_citations.ts'));
  const page = {dataset:{pageNumber:'8'},contains:item=>item.page===8};
  const node=(idx,p=8)=>({nodeType:3,parentElement:{closest:sel=>{
    if (sel === '.page[data-page-number]') return page;
    if (sel === '.textLayer [data-idx]') return {dataset:{idx},page:p};
    return null;
  }}});
  const range={startContainer:node('0'),startOffset:1,endContainer:node('3'),endOffset:4,
    cloneRange:()=>({selectNodeContents(){},setEnd(n,k){this.k=k},toString(){return 'a'.repeat(this.k)}})};
  const file={path:'Paper #1.pdf',stat:{mtime:123}};
  const a=pdfAnchor(range,file);
  t.eq(pdfPageCitation(a.path,a.page,a.selection),'[p. 8](<Paper%20%231.pdf#page=8&selection=0,1,3,4>)','native text link preserves item zero and encodes filename');
  range.endContainer=node('8',9);
  t.eq(pdfAnchor(range,file).selection,undefined,'cross-page selection only links the starting page');
  t.ok(!validRegion([0,0,1,NaN]) && !validRegion([0,0,2,1]) && validRegion([0,0,1,1]),'reject invalid persisted crop bounds');

  const { GlossaView } = await load(path.resolve(__dirname, '../src/ui/view.ts'), { FileView: class {}, ItemView: class {}, Plugin: class {}, PluginSettingTab: class {} });
  const highlights = new Map([['other-plugin', new Set()]]);
  const document = {defaultView:{CSS:{highlights},Highlight:Set},getSelection:()=>({toString:()=>''})};
  const previewNodes = [];
  function element() {
    return {createEl(){ const child = element(); previewNodes.push(child); return child; },
      classList:{toggle(){}}, setCssStyles(){}, setAttribute(){}, contains(){return false;}};
  }
  const input = {value:'question'}, quote = {text:'Quoted passage',source:'markdown',file,
    editorRange:{view:{containerEl:{classList:new Set()}}}};
  const view = Object.assign(Object.create(GlossaView.prototype), {
    app:{workspace:{getActiveFile:()=>null,getActiveViewOfType:()=>null}}, plugin:{settings:{autoAttachSelection:true}},
    inputEl:input,selectionPreviewEl:element(),currentSelection:quote,updateTokenBadge(){},
  });
  const previousDocument = globalThis.activeDocument, previousParser = globalThis.DOMParser;
  const previousNode = globalThis.Node;
  globalThis.activeDocument = document;
  globalThis.DOMParser = class {parseFromString(){return {documentElement:{localName:'placeholder'}};}};
  try {
    document.activeElement = input;
    view.renderSelectionPreview();
    view.refreshSelection();
    t.ok(view.currentSelection === quote && previewNodes.some(node=>node.textContent===quote.text),'typing keeps the attached passage in the composer after the native selection collapses');
    t.eq([...highlights.keys()],['other-plugin'],'preview leaves the document highlight registry to the host');
    t.eq(quote.editorRange.view.containerEl.classList.size,0,'preview leaves the inactive editor selection style to its theme');
    previewNodes.find(node=>node.className==='nc-selection-preview-close').onclick();
    t.eq(view.currentSelection,null,'detaching still clears the quoted passage');

    const layer = { nodeType: 1, closest: selector => selector.includes('.pdf-viewer') ? layer : null };
    const leaf = { view: { file, getViewType: () => 'pdf', containerEl: { contains: el => el === layer } } };
    Object.assign(view.app.workspace, { getMostRecentLeaf: () => leaf, iterateAllLeaves: visit => visit(leaf) });
    globalThis.Node = { ELEMENT_NODE: 1 };
    document.activeElement = layer;
    range.commonAncestorContainer = layer;
    range.endContainer = node('3');
    let selectionText = 'Selected PDF passage';
    document.getSelection = () => ({ rangeCount: 1, toString: () => selectionText, getRangeAt: () => range });
    view.refreshSelection();
    t.eq(view.currentSelection.pdfAnchor.selection, [0,1,3,4], 'PDF quote records the source offsets');
    t.ok(!view.currentSelection.range && !view.currentSelection.sourceElement, 'anchored PDF quotes hold no live range or page element');
    range.startOffset = 2;
    view.refreshSelection();
    t.eq(view.currentSelection.pdfAnchor.selection, [0,2,3,4], 'selecting identical text elsewhere updates its jump target');
    selectionText = '';
    view.refreshSelection();
    t.eq(view.currentSelection, null, 'one native selection collapse in the PDF clears the attached passage');
    t.eq([...highlights.keys()], ['other-plugin'], 'clearing a PDF quote leaves no Glossa highlight');
  } finally {
    if (previousNode === undefined) delete globalThis.Node;
    else globalThis.Node = previousNode;
    globalThis.activeDocument = previousDocument;
    globalThis.DOMParser = previousParser;
  }
};
