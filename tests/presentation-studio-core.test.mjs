import test from "node:test";
import assert from "node:assert/strict";
import {normalizeOutline,moveSlide,safeProjectName} from "../presentation-studio/core.js";
test("normalizes outline slide fields and limits slide count",()=>{const slides=normalizeOutline([{heading:"Intro",content:"Welcome"},{title:"Plan",bullets:"- One\n- Two"}]);assert.equal(slides.length,2);assert.equal(slides[0].title,"Intro");assert.equal(slides[1].body,"One\nTwo")});
test("drops empty outline and caps at thirty slides",()=>{assert.equal(normalizeOutline([{title:"",body:""}]).length,0);assert.equal(normalizeOutline(Array.from({length:35},(_,i)=>({title:"Slide "+i}))).length,30)});
test("moves slides without mutating the original",()=>{const input=[{id:"a"},{id:"b"},{id:"c"}];const output=moveSlide(input,0,2);assert.deepEqual(output.map(x=>x.id),["b","c","a"]);assert.deepEqual(input.map(x=>x.id),["a","b","c"])});
test("sanitizes project names",()=>{assert.equal(safeProjectName("  My/Slides: Deck  "),"My-Slides- Deck");assert.equal(safeProjectName(""),"Untitled Presentation")});