import test from "node:test";
import assert from "node:assert/strict";
import {buildPresentationPptx,readZipEntries,parsePptxFile} from "../presentation-studio/rebuild/pptx.js";
import {buildPresentationPrintHtml} from "../presentation-studio/rebuild/exports.js";

const sample={
 schemaVersion:1,id:"sample",name:"Phase 11 Test",aspectRatio:"16:9",
 slides:[
  {id:"s1",name:"Slide One",background:{type:"solid",color:"#ffffff"},speakerNotes:"Presenter notes for slide one.",elements:[
   {id:"t1",type:"text",name:"Heading",geometry:{x:.1,y:.1,width:.7,height:.2,rotation:0},style:{fontSize:34,fontWeight:700,color:"#40116f"},content:{text:"Editable heading"}},
   {id:"sh1",type:"shape",name:"Accent",geometry:{x:.75,y:.2,width:.15,height:.2,rotation:0},style:{fill:"#a968e7",stroke:"#6f3d99",strokeWidth:2},content:{shapeType:"rounded-rectangle"}},
   {id:"tb1",type:"table",name:"Data table",geometry:{x:.1,y:.45,width:.45,height:.3,rotation:0},style:{headerFill:"#39264f",cellFill:"#ffffff"},content:{headers:["Name","Value"],rows:[["A","10"],["B","20"]],columns:2}},
   {id:"ch1",type:"chart",name:"Sales chart",geometry:{x:.6,y:.5,width:.3,height:.3,rotation:0},content:{chartType:"column",labels:["A","B"],values:[10,20]}},
   {id:"im1",type:"image",name:"Photo",geometry:{x:.4,y:.2,width:.2,height:.2,rotation:0},content:{src:"data:image/png;base64,iVBORw0KGgo=",alt:"test photo",fit:"contain"}}
  ]},
  {id:"s2",name:"Slide Two",background:{type:"gradient",color:"#ffffff",secondary:"#eeeeff",angle:135},speakerNotes:"Second slide note.",elements:[
   {id:"t2",type:"text",name:"Body",geometry:{x:.1,y:.2,width:.8,height:.3,rotation:0},style:{fontSize:20,color:"#202020"},content:{text:"Second slide content"}}
  ]}
 ]
};

test("exports a valid multi-slide PowerPoint package with editable object types",async()=>{
 const blob=await buildPresentationPptx(sample);
 assert.equal(blob.type,"application/vnd.openxmlformats-officedocument.presentationml.presentation");
 const entries=await readZipEntries(await blob.arrayBuffer());
 for(const path of ["[Content_Types].xml","_rels/.rels","ppt/presentation.xml","ppt/slides/slide1.xml","ppt/slides/slide2.xml","ppt/slides/_rels/slide1.xml.rels","ppt/media/image1_0.png","ppt/charts/chart1_1.xml","ppt/notesSlides/notesSlide1.xml"])assert.ok(entries.has(path),path+" exists");
 const slide=new TextDecoder().decode(entries.get("ppt/slides/slide1.xml"));
 assert.match(slide,/Editable heading/);
 assert.match(slide,/graphicData uri="http:\/\/schemas\.openxmlformats\.org\/drawingml\/2006\/table"/);
 assert.match(slide,/graphicData uri="http:\/\/schemas\.openxmlformats\.org\/drawingml\/2006\/chart"/);
 assert.match(slide,/p:pic/);
 assert.match(slide,/roundRect/);
 assert.match(new TextDecoder().decode(entries.get("ppt/notesSlides/notesSlide1.xml")),/Presenter notes/);
 const presentation=new TextDecoder().decode(entries.get("ppt/presentation.xml"));
 assert.equal((presentation.match(/<p:sldId /g)||[]).length,2);
});

test("ZIP reader rejects invalid package bytes and PPTX importer rejects non-Office files",async()=>{
 await assert.rejects(()=>readZipEntries(new Uint8Array([1,2,3,4])),/valid ZIP/i);
 await assert.rejects(()=>parsePptxFile(new Blob(["not a powerpoint"],{type:"application/octet-stream"})),/valid ZIP/i);
});

test("PowerPoint import rejects oversized files before parsing",async()=>{
 const file={size:51*1024*1024,arrayBuffer:async()=>new ArrayBuffer(0)};
 await assert.rejects(()=>parsePptxFile(file),/50 MB/i);
});

test("PDF print export contains every slide and preserves text, table and image data",()=>{
 const html=buildPresentationPrintHtml(sample);
 assert.match(html,/Phase 11 Test/);
 assert.match(html,/Editable heading/);
 assert.match(html,/Second slide content/);
 assert.match(html,/data:image\/png;base64/);
 assert.match(html,/Save as PDF|window\.print/);
 assert.equal((html.match(/class="page"/g)||[]).length,2);
});

test("rebuild editor exposes PowerPoint import and all export actions",async()=>{
 const {readFileSync}=await import("node:fs");
 const editor=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
 assert.match(editor,/parsePptxFile\(file\)/);
 assert.match(editor,/buildPresentationPptx\(state\.doc\)/);
 assert.match(editor,/buildPresentationPrintHtml\(state\.doc\)/);
 assert.match(editor,/renderSlidePng\(state\.doc,state\.activeSlide\)/);
 assert.match(editor,/exportPngBundle\(state\.doc\)/);
 for(const id of ["importPptxBtn","pptxFile","exportPptxBtn","exportPdfBtn","exportPngBtn","exportAllPngBtn"])assert.match(html,new RegExp('id="'+id+'"'));
});
