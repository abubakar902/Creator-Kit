export function makeId(prefix="slide"){return prefix+"_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,9)}
export function normalizeOutline(value){
 const raw=Array.isArray(value)?value:Array.isArray(value?.slides)?value.slides:[];
 return raw.slice(0,30).map((item,index)=>{
  const body=String(item?.body||item?.content||item?.bullets||"").replace(/^\s*[-*]\s*/gm,"").trim().slice(0,1800);
  const title=String(item?.title||item?.heading||"").trim().slice(0,140);
  return {id:makeId(),title:title||(body?"Slide "+(index+1):""),body};
 }).filter(s=>s.title||s.body);
}
export function moveSlide(slides,from,to){if(!Array.isArray(slides)||from<0||to<0||from>=slides.length||to>=slides.length)return slides;const next=[...slides];const [item]=next.splice(from,1);next.splice(to,0,item);return next}
export function normalizeAspectRatio(value){return ["16:9","4:3","9:16"].includes(value)?value:"16:9"}
export function safeProjectName(value){return String(value||"Untitled Presentation").trim().replace(/[\\/:*?"<>|]/g,"-").slice(0,90)||"Untitled Presentation"}
export const PRESENTATION_TEMPLATES=Object.freeze(["general","pitch","lesson","report","product","portfolio"]);
export function normalizeSourceText(value,maxLength=100000){return String(value??"").replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").trim().slice(0,maxLength)}
export function isSupportedSourceFile(name){return /\.(txt|md|markdown|csv|docx|pptx)$/i.test(String(name||""))}

export function resolvePptxSlideOrder(presentationXml,relationshipsXml,availablePaths){
 const available=new Set(availablePaths||[]),rels=new Map();
 for(const match of String(relationshipsXml||"").matchAll(/<Relationship\\b([^>]*)\\/?\s*>/g)){const attrs=match[1],id=attrs.match(/\bId="([^"]+)"/)?.[1],target=attrs.match(/\bTarget="([^"]+)"/)?.[1],mode=attrs.match(/\bTargetMode="([^"]+)"/)?.[1];if(!id||!target||mode==="External")continue;const parts=("ppt/"+target).split("/"),path=[];for(const part of parts){if(part==="..")path.pop();else if(part&&part!==".")path.push(part)}rels.set(id,path.join("/"))}
 const ordered=[];for(const match of String(presentationXml||"").matchAll(/<p:sldId\b([^>]*)\/?\s*>/g)){const id=match[1].match(/\br:id="([^"]+)"/)?.[1],path=rels.get(id);if(path&&available.has(path))ordered.push(path)}
 return ordered.length?ordered:[...available].filter(path=>/^ppt\/slides\/slide\d+\.xml$/i.test(path)).sort((a,b)=>Number(a.match(/slide(\d+)/i)[1])-Number(b.match(/slide(\d+)/i)[1]))
}
