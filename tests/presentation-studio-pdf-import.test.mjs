import test from "node:test";
import assert from "node:assert/strict";
import {parsePdfForPresentation} from "../presentation-studio/rebuild/pdf-import.js";

function makePdf(content="BT /F1 24 Tf 72 720 Td (Hello PDF) Tj ET"){
 const objects=[
  "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
  "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
  "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj",
  `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj`
 ];
 return new Blob(["%PDF-1.4\n",...objects,"\n%%EOF"],{type:"application/pdf"});
}

test("imports page order and converts PDF text into editable slide objects",async()=>{
 const result=await parsePdfForPresentation(makePdf());
 assert.equal(result.pageCount,1);
 assert.equal(result.slides.length,1);
 assert.equal(result.extractedTextObjects,1);
 assert.equal(result.slides[0].elements[0].content.text,"Hello PDF");
 assert.equal(result.slides[0].elements[0].type,"text");
 assert.ok(result.slides[0].elements[0].geometry.width>0);
});

test("reports scanned or non-text pages instead of silently claiming full fidelity",async()=>{
 const result=await parsePdfForPresentation(makePdf("q 0 0 612 792 re f Q"));
 assert.equal(result.extractedTextObjects,0);
 assert.ok(result.warnings.some(message=>message.includes("No editable text")));
 assert.equal(result.slides[0].elements.length,0);
});

test("rejects invalid and encrypted PDFs with clear errors",async()=>{
 await assert.rejects(()=>parsePdfForPresentation(new Blob(["not a PDF"])),/not a valid PDF/i);
 await assert.rejects(()=>parsePdfForPresentation(new Blob(["%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj"])),/Password-protected/);
});

test("detects embedded image objects and explains the current fidelity limitation",async()=>{
 const pdf=new Blob(["%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj\n4 0 obj << /Length 0 >> stream\n\nendstream endobj\n5 0 obj << /Type /XObject /Subtype /Image /Width 2 /Height 2 >> stream\nxx\nendstream endobj"],{type:"application/pdf"});
 const result=await parsePdfForPresentation(pdf);
 assert.equal(result.imageObjects,1);
 assert.ok(result.warnings.some(message=>message.includes("image extraction is not supported")));
});
