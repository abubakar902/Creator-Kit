import test from "node:test";
import assert from "node:assert/strict";
import {normalizeSlideTransition,getTransitionClass,buildPresenterSequence} from "../presentation-studio/rebuild/presenter.js";
import {contrastRatio,auditPresentationAccessibility,buildPresentationCoachPrompt} from "../presentation-studio/rebuild/accessibility.js";

const deck=()=>({name:"Sample deck",theme:{background:"#ffffff",foreground:"#222222"},slides:[
 {name:"Intro",background:{type:"solid",color:"#ffffff"},speakerNotes:"Say hello.",elements:[
  {id:"title",type:"text",name:"Title",geometry:{x:0,y:0,width:.8,height:.2},style:{fontSize:32,color:"#111111"},content:{text:"Welcome"}},
  {id:"photo",type:"image",geometry:{x:.2,y:.3,width:.4,height:.4},content:{src:"data:image/png;base64,AA==",alt:"Audience in a room"}}
 ]},
 {name:"Details",background:{type:"solid",color:"#ffffff"},elements:[
  {id:"tiny",type:"text",name:"Caption",geometry:{x:0,y:0,width:.5,height:.2},style:{fontSize:10,color:"#eeeeee"},content:{text:"Small low contrast text"}}
 ]}
]});

test("slide transitions normalize supported effects and clamp duration",()=>{
 assert.deepEqual(normalizeSlideTransition({type:"fade",duration:3}),{type:"fade",duration:2});
 assert.deepEqual(normalizeSlideTransition({type:"unknown",duration:0}),{type:"none",duration:.1});
 assert.equal(getTransitionClass({type:"zoom"}),"present-transition-zoom");
 assert.equal(getTransitionClass({type:"none"}),"");
});

test("presenter sequence starts at the currently selected slide and retains notes",()=>{
 const sequence=buildPresenterSequence(deck().slides,1);
 assert.equal(sequence.length,2);assert.equal(sequence[0].active,false);assert.equal(sequence[1].active,true);
 assert.equal(sequence[1].notes,"");
 assert.equal(buildPresenterSequence(deck().slides,99)[1].active,true);
 assert.deepEqual(buildPresenterSequence([],0),[]);
});

test("contrast ratio calculates WCAG-style contrast for valid hex colors",()=>{
 assert.equal(contrastRatio("#000000","#ffffff"),21);
 assert.ok(contrastRatio("#777777","#ffffff")<4.5);
 assert.equal(contrastRatio("red","#ffffff"),null);
});

test("accessibility audit detects missing alt text, small text and low contrast",()=>{
 const doc=deck();doc.slides[0].elements[1].content.alt="";
 const result=auditPresentationAccessibility(doc);
 assert.equal(result.slidesChecked,2);assert.equal(result.counts.error,1);
 assert.ok(result.findings.some(item=>item.code==="missing-image-alt"));
 assert.ok(result.findings.some(item=>item.code==="small-text"));
 assert.ok(result.findings.some(item=>item.code==="low-contrast"));
 assert.equal(result.passed,false);
});

test("accessibility audit passes a deck with readable headings and described images",()=>{
 const result=auditPresentationAccessibility(deck());
 assert.equal(result.counts.error,0);
 assert.equal(result.passed,true);
});

test("presentation coach prompt contains slide outline and grounded-feedback guardrails",()=>{
 const prompt=buildPresentationCoachPrompt(deck());
 assert.match(prompt,/Story flow, Clarity, Visual consistency, and Accessibility/);
 assert.match(prompt,/Welcome/);assert.match(prompt,/Audience in a room/);
 assert.match(prompt,/Do not invent facts/);
});

test("editor wires presenter controls, notes, transition and review tools",async()=>{
 const {readFileSync}=await import("node:fs");
 const editor=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const css=readFileSync(new URL("../presentation-studio/rebuild/editor.css",import.meta.url),"utf8");
 assert.match(editor,/function startPresenter\(\)/);
 assert.match(editor,/renderPresenterSlide\(state\.activeSlide\)/);
 assert.match(editor,/ArrowRight/);assert.match(editor,/ArrowLeft/);assert.match(editor,/present-notes-toggle/);
 assert.match(editor,/auditPresentationAccessibility\(state\.doc\)/);
 assert.match(editor,/buildPresentationCoachPrompt\(state\.doc\)/);
 assert.match(editor,/profile\?\.access\?\.videoStudio!==true/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 for(const effect of ["fade","slide","zoom","wipe"])assert.match(css,new RegExp("present-transition-"+effect));
});
