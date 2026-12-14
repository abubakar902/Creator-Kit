import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../channel-doctor/styles.css",import.meta.url),"utf8");
test("checkup report and medical history expose browser-native PDF export",()=>{
 assert.match(html,/id="exportPdf"/);
 assert.match(html,/id="exportMedicalPdf"/);
 assert.match(app,/window\.print\(\)/);
 assert.match(app,/exportAsPdf/);
 assert.match(css,/@media print/);
 assert.match(css,/\.print-target/);
});
