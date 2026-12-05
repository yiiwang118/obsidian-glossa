const path = require('path');
exports.run = async (t,load) => {
  class TFile { path='a.pdf'; extension='pdf'; name='a.pdf'; stat={mtime:1}; }
  const { pickPdfRegion, revealPdf } = await load(path.resolve(__dirname,'../src/ui/pdf_region.ts'), { TFile, Notice: class {} });
  const file=new TFile(), crops=[], items=[], links=[], handlers={};
  const canvas={width:800,height:1200,isConnected:true,getBoundingClientRect:()=>({left:10,top:20,width:400,height:600})};
  const doc={addEventListener(name,fn,{signal}){handlers[name]=fn;signal.addEventListener('abort',()=>delete handlers[name]);},
    win:{createEl:()=>({getContext:()=>({drawImage:(...args)=>crops.push(args.slice(1))}),toDataURL:()=>'data:image/png;base64,crop'})}};
  const page={dataset:{pageNumber:'3'},querySelector:s=>s.includes('canvas')?canvas:null,
    createDiv:()=>({setCssStyles(){},remove(){}})};
  const view={file,containerEl:{ownerDocument:doc,contains:n=>n===page,addClass(){},removeClass(){}}};
  const drag=(x,y)=>({button:0,pointerId:7,target:{closest:()=>page},clientX:x,clientY:y,preventDefault(){},stopPropagation(){}});
  pickPdfRegion(view,item=>items.push(item));
  handlers.pointerdown(drag(310,470));
  handlers.pointerup(drag(110,170));
  t.eq(crops[0],[200,300,400,600,0,0,400,600],'reverse drag maps zoomed screen positions to actual PDF pixels');
  t.eq(items[0].pdfAnchor.rect,[.25,.25,.75,.75],'stored coordinates do not depend on zoom');
  t.eq(Object.keys(handlers),[],'picking releases all listeners');
  pickPdfRegion(view,item=>items.push(item));
  handlers.pointerdown(drag(110,170));handlers.keydown({key:'Escape'});
  t.eq([items.length,Object.keys(handlers).length],[1,0],'Esc cancels without attaching');
  const leaf={view,openFile:async(f,opts)=>links.push(opts.eState.subpath)};
  const app={vault:{getAbstractFileByPath:()=>file},workspace:{getLeavesOfType:()=>[leaf],revealLeaf:async()=>{}}};
  const anchor={path:file.path,page:3,modified:1,selection:[0,0,1,3]};
  await revealPdf(app,anchor); file.stat.mtime++;
  await revealPdf(app,anchor);
  t.eq(links,['#page=3&selection=0,0,1,3','#page=3'],'modified PDF never reuses old offsets');
};
