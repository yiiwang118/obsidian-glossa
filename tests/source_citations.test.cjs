const path = require('path');

exports.run = async(t,load) => {
  const {pdfPageCitation,pdfSourceReferences}=await load(path.resolve(__dirname,'../src/utils/source_citations.ts'));
  t.eq(pdfPageCitation('Papers/A #1 (测试).pdf',7),'[p. 7](<Papers/A%20%231%20%28%E6%B5%8B%E8%AF%95%29.pdf#page=7>)','citation encodes path delimiters without corrupting the page fragment');
  t.ok(!pdfPageCitation('a.pdf',0) && !pdfPageCitation('a.pdf',1.5) && !pdfPageCitation('a\n.pdf',1),'invalid paths and pages do not become links');
  t.eq((pdfSourceReferences('a.pdf',[2,2,5,-1]).match(/#page=/g)||[]).length,2,'page links deduplicate and omit invalid numbers');
  t.eq(pdfSourceReferences('a.pdf',[]),'','no evidence pages means no fabricated citations');
  t.eq((pdfSourceReferences('a.pdf',Array.from({length:100},(_,i)=>i+1)).match(/#page=/g)||[]).length,24,'citation overhead remains bounded');
  const mod=await load(path.resolve(__dirname,'../src/agent/tools/read_pdf.ts'));
  const native=mod.nativePdfToolResult('p.pdf',{bytes:new Uint8Array([1]),totalPages:20,pageLabel:'7,12',pages:[7,12]});
  t.ok(native.text.includes('#page=7')&&native.text.includes('#page=12')&&!native.text.includes('#page=1>'),'native crop citations use original pages, not crop numbering');
  t.ok(native.text.includes('correspond to source pages 7, 12'),'native crop retains its mapping for the model');
  const visual=mod.visualPdfToolResult('p.pdf',{totalPages:20,pageLabel:'9',pages:[{page:9,width:800,height:1000,mime:'image/jpeg',data:'AA'}]});
  t.ok(visual.text.includes('#page=9')&&visual.contentBlocks[1].source.data==='AA','visual citations retain image payloads');
  class TFile { constructor(){this.path='Papers/Test.pdf';this.extension='pdf';this.basename='Test';this.stat={size:1,mtime:1}} }
  const file=new TFile();
  const app={vault:{getAbstractFileByPath:()=>file,readBinary:async()=>new Uint8Array([1]).buffer}};
  const pdfjs={getDocument:()=>({promise:Promise.resolve({numPages:3,getMetadata:async()=>({info:{}}),getPage:async()=>({getTextContent:async()=>({items:[{str:'Evidence '.repeat(200),transform:[1,0,0,1,0,0],width:200,height:10}]}),cleanup(){}}),destroy(){}}),destroy(){}})};
  const live=await load(path.resolve(__dirname,'../src/agent/tools/read_pdf.ts'),{TFile,loadPdfJs:async()=>pdfjs});
  const read=await live.readPdf.run(app,{path:file.path,mode:'pages',max_chars:1000,max_pages:2});
  t.ok(typeof read==='string'&&read.includes('read 1,')&&read.includes('#page=1'),'actual read tool cites the bounded evidence page');
  t.ok(!read.includes('#page=2')&&!read.includes('2 selected page(s) were read'),'char cap never claims or cites selected but unread pages');
  const sources=await load(path.resolve(__dirname,'../src/context/sources.ts'),{TFile,loadPdfJs:async()=>pdfjs});
  const attached=await sources.resolveFile(app,file);
  t.ok(attached.content.includes('Papers/Test.pdf#page=1'),'attached PDF context also exposes native page links');
};
