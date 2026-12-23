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
