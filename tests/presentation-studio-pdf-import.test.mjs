import {deflateSync} from "node:zlib";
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

test("imports embedded JPEG image XObjects as local editable image elements",async()=>{
 const parts=["%PDF-1.4\n",
 "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
 "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
 "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources 5 0 R /Contents 4 0 R >> endobj\n",
 "4 0 obj << /Length 33 >> stream\nq 120 0 0 90 72 500 cm /Im0 Do Q\nendstream endobj\n",
 "5 0 obj << /XObject 6 0 R >> endobj\n",
 "6 0 obj << /Im0 7 0 R >> endobj\n",
 "7 0 obj << /Type /XObject /Subtype /Image /Filter /DCTDecode /Width 1 /Height 1 /Length 4 >> stream\n",
 String.fromCharCode(255,216,255,217),"\nendstream endobj\n%%EOF"];
 const result=await parsePdfForPresentation(new Blob(parts,{type:"application/pdf"}));
 const image=result.slides[0].elements.find(element=>element.type==="image");
 assert.equal(result.imagesImported,1);
 assert.match(image.content.src,/^data:image\/jpeg;base64,/);
 assert.ok(image.geometry.width>0&&image.geometry.height>0);
});

test("reads compressed PDF object streams used by modern PDF files",async()=>{
 const definitions=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>"];
 let offset=0;const offsets=definitions.map(value=>{const current=offset;offset+=value.length+1;return current;});
 const header=[1,offsets[0],2,offsets[1],3,offsets[2]].join(" ")+" ";
 const body=definitions.join(" ")+" ";const first=header.length;const compressed=deflateSync(Buffer.from(header+body,"latin1"));
 const parts=["%PDF-1.5\n",
  "4 0 obj << /Length 47 >> stream\nBT /F1 18 Tf 60 700 Td (Compressed page) Tj ET\nendstream endobj\n",
  \`5 0 obj << /Type /ObjStm /N 3 /First \${first} /Filter /FlateDecode /Length \${compressed.length} >> stream\n\`,
  compressed,"\nendstream endobj\n%%EOF"];
 const result=await parsePdfForPresentation(new Blob(parts,{type:"application/pdf"}));
 assert.equal(result.pageCount,1);
 assert.equal(result.slides[0].elements[0].content.text,"Compressed page");
});

test("editor exposes PDF import and replaces the preview deck with parsed slides",async()=>{
 const {readFileSync}=await import("node:fs");
 const editor=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
 assert.match(editor,/import \{parsePdfForPresentation\} from "\.\/pdf-import\.js"/);
 assert.match(editor,/parsePdfForPresentation\(file\)/);
 assert.match(editor,/state\.doc\.slides=result\.slides/);
 assert.match(editor,/setSelection\(\[\]\);commit\(\)/);
 assert.match(html,/id="importPdfBtn"/);
 assert.match(html,/id="pdfFile" type="file" accept="application\/pdf,\.pdf"/);
});
