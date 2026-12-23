export function makeId(prefix="slide"){return prefix+"_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,9)}
export function normalizeOutline(value){
 const raw=Array.isArray(value)?value:Array.isArray(value?.slides)?value.slides:[];
 return raw.slice(0,30).map((item,index)=>({id:makeId(),title:String(item?.title||item?.heading||"Slide "+(index+1)).trim().slice(0,140),body:String(item?.body||item?.content||item?.bullets||"").replace(/^\s*[-*]\s*/gm,"").trim().slice(0,1800)})).filter(s=>s.title||s.body);
}
export function moveSlide(slides,from,to){if(!Array.isArray(slides)||from<0||to<0||from>=slides.length||to>=slides.length)return slides;const next=[...slides];const [item]=next.splice(from,1);next.splice(to,0,item);return next}
export function safeProjectName(value){return String(value||"Untitled Presentation").trim().replace(/[\\/:*?"<>|]/g,"-").slice(0,90)||"Untitled Presentation"}
