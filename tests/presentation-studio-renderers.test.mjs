import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../presentation-studio/rebuild/",import.meta.url);
const js=await readFile(new URL("editor.js",root),"utf8");
const html=await readFile(new URL("index.html",root),"utf8");
const css=await readFile(new URL("editor.css",root),"utf8");
const renderer=await readFile(new URL("renderers.js",root),"utf8");
test("new editor connects modular renderers and editable element models",()=>{for(const token of ["renderElementContent","createTextElement","createChartElement","createTableElement","createImageElement"])assert.ok(js.includes(token));});
test("canvas renderer covers text, shapes, charts, tables, images and diagrams",()=>{for(const type of ["text","shape","line","chart","table","image","diagram"])assert.ok(renderer.includes('el.type==="'+type+'"')||renderer.includes('el.type === "'+type+'"'),"missing "+type);});
test("editor exposes table and local image insertion",()=>{assert.match(html,/id="addTableBtn"/);assert.match(html,/id="addImageBtn"/);assert.match(html,/id="imageFile" type="file" accept="image\/\*"/);assert.match(js,/reader\.readAsDataURL/);});
test("text inspector includes typography controls",()=>{for(const id of ["fontFamily","fontSize","fontColor","fontWeight","textAlign","lineHeight","letterSpacing","fontStyle","textDecoration"])assert.ok(js.includes('id="'+id+'"'),"missing "+id);});
test("rendered tables, charts and images have responsive visual styling",()=>{assert.match(css,/\.slide-table/);assert.match(css,/\.chart-plot/);assert.match(css,/\.slide-image/);});
test("local image insertion stays browser-local and does not add external storage",()=>{assert.doesNotMatch(js,/fetch\(|firebase|workers\.dev|indexedDB|localStorage/i);});

test("contextual inspector exposes shape chart table and image controls",()=>{for(const id of ["shapeColor","shapeStroke","shapeStrokeWidth","shapeOpacity","shapeRadius","shapeDash","chartType","chartTitle","chartLabels","chartValues","chartPalette","chartShowLegend","chartShowValues","chartGrid","tableRows","tableColumns","tableHeaders","tableData","tableHeaderFill","tableCellFill","tableBorderColor","tableAlternate","imageAlt","imageFit","replaceImage"])assert.ok(js.includes('id="'+id+'"'),"missing "+id);});
test("chart and table editing helpers are connected",()=>{for(const token of ["updateChartData","resizeTable","updateImageContent","normalizeShapeStyle"])assert.ok(js.includes(token));});
test("renderer supports pie donut line area chart types and legends",()=>{for(const token of ['type==="pie"','type==="donut"','type==="line"','type==="area"',"chart-legend","chart-value"])assert.ok(renderer.includes(token));});
test("table renderer applies configurable cell borders",()=>{assert.match(renderer,/style\.borderColor/);});
