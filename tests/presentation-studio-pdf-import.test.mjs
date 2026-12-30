import test from "node:test";
import assert from "node:assert/strict";
import {parsePdfForPresentation} from "../presentation-studio/rebuild/pdf-import.js";

function makePdf(){return new Blob(["%PDF-1.7\nfixture"],{type:"application/pdf"});}
function mockPdfJs({numPages=1,textForPage=page=>[{str:"Editable PDF text",width:120,height:12,transform:[12,0,0,12,72,720],fontName:"f1"}],failure=null}={}){
 const calls={options:[],rendered:[],destroyed:false};
 globalThis.document={createElement(tag){assert.equal(tag,"canvas");return {width:0,height:0,getContext(){return {fillRect(){}};},toDataURL(type){assert.equal(type,"image/png");return "data:image/png;base64,UE5H";}};}};
 globalThis.pdfjsLib={
  GlobalWorkerOptions:{},
  getDocument(options){
   calls.options.push(options);
   const promise=failure?Promise.reject(failure):Promise.resolve({
    numPages,
    getPage:async pageNumber=>({
     getViewport({scale}){return {width:612*scale,height:792*scale,scale,convertToViewportPoint:(x,y)=>[x*scale,(792-y)*scale]};},
     render({canvasContext,viewport}){calls.rendered.push({pageNumber,width:viewport.width,height:viewport.height});return {promise:Promise.resolve()};},
     getTextContent:async()=>({items:textForPage(pageNumber),styles:{f1:{fontFamily:"Arial"}}}),
     cleanup(){}
    })
   });
   return {promise,destroy(){calls.destroyed=true;}};
  }
 };
 return calls;
}
function cleanup(){delete globalThis.document;delete globalThis.pdfjsLib;}

test("renders every PDF page locally and retains editable text as a separate layer",async t=>{
 const calls=mockPdfJs({numPages:2,textForPage:n=>[{str:"Page "+n,width:90,height:12,transform:[12,0,0,12,72,720],fontName:"f1"}]});t.after(cleanup);
 const result=await parsePdfForPresentation(makePdf());
 assert.equal(result.pageCount,2);
 assert.equal(result.renderedPages,2);
 assert.equal(result.extractedTextObjects,2);
 assert.equal(result.slides[0].elements[0].type,"image");
 assert.match(result.slides[0].elements[0].content.src,/^data:image\/png;base64,/);
 assert.equal(result.slides[0].elements[0].visible,true);
 assert.equal(result.slides[0].elements[1].content.text,"Page 1");
 assert.equal(result.slides[0].elements[1].visible,false);
 assert.ok(result.slides[0].elements[1].geometry.width>0);
 assert.equal(calls.rendered.length,2);
 assert.equal(calls.options[0].isEvalSupported,false);
 assert.match(calls.options[0].data.constructor.name,/Uint8Array/);
 assert.match(calls.options[0].data.byteLength+"","\\d+");
 assert.equal(calls.options[0].isEvalSupported,false);
 assert.equal(calls.options[0].enableXfa,true);
 assert.equal(calls.destroyed,true);
});

test("preserves scanned pages visually and clearly reports that OCR is not included",async t=>{
 mockPdfJs({textForPage:()=>[]});t.after(cleanup);
 const result=await parsePdfForPresentation(makePdf());
 assert.equal(result.renderedPages,1);
 assert.equal(result.extractedTextObjects,0);
 assert.equal(result.slides[0].elements.length,1);
 assert.deepEqual(result.scannedPages,[1]);
 assert.ok(result.warnings.some(message=>message.includes("OCR is not included")));
});

test("rejects invalid PDFs and reports password-protected documents clearly",async t=>{
 mockPdfJs({failure:Object.assign(new Error("password required"),{name:"PasswordException"})});t.after(cleanup);
 await assert.rejects(()=>parsePdfForPresentation(new Blob(["not a PDF"])),/not a valid PDF/i);
 await assert.rejects(()=>parsePdfForPresentation(makePdf()),/password protected/i);
});

test("sets a local worker, renders within a safe canvas size, and destroys the loading task",async t=>{
 const calls=mockPdfJs();t.after(cleanup);
 await parsePdfForPresentation(makePdf());
 assert.match(globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc,/presentation-studio\/vendor\/pdfjs\/pdf\.worker\.min\.js/);
 assert.ok(calls.rendered[0].width<=4096);
 assert.ok(calls.rendered[0].height<=4096);
 assert.equal(calls.destroyed,true);
});

test("editor exposes PDF import and the original/editable text mode switch",async()=>{
 const {readFileSync}=await import("node:fs");
 const editor=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
 assert.match(editor,/parsePdfForPresentation\(file\)/);
 assert.match(editor,/state\.doc\.slides=result\.slides/);
 assert.match(editor,/function togglePdfTextMode/);
 assert.match(editor,/element\.visible=editable/);
 assert.match(editor,/state\.doc\.aspectRatio=result\.aspectRatio/);
 assert.match(html,/id="importPdfBtn"/);
 assert.match(html,/id="pdfTextModeBtn"/);
 assert.match(html,/src="\.\.\/vendor\/pdfjs\/pdf\.min\.js"/);
 assert.match(html,/id="pdfFile" type="file" accept="application\/pdf,\.pdf"/);
});

test("ships the PDF.js browser build, matching worker, and license locally",async()=>{
 const {readFileSync,statSync}=await import("node:fs");
 const root=new URL("../presentation-studio/vendor/pdfjs/",import.meta.url);
 assert.ok(statSync(new URL("pdf.min.js",root)).size>100000);
 assert.ok(statSync(new URL("pdf.worker.min.js",root)).size>500000);
 assert.match(readFileSync(new URL("LICENSE",root),"utf8"),/Apache License/);
 assert.match(readFileSync(new URL("README.md",root),"utf8"),/3\.2\.146/);
});
