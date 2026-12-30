const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function rgb(hex){
 const value=String(hex||"").replace("#","");
 if(!/^[0-9a-f]{6}$/i.test(value))return null;
 return [0,2,4].map(i=>parseInt(value.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
}
function luminance(hex){const c=rgb(hex);return c?c[0]*.2126+c[1]*.7152+c[2]*.0722:null;}
export function contrastRatio(foreground,background){
 const a=luminance(foreground),b=luminance(background);
 if(a===null||b===null)return null;
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
function plainText(element){
 const content=element?.content;
 return String(typeof content==="string"?content:content?.text||"").trim();
}
export function auditPresentationAccessibility(doc){
 const findings=[];
 const slides=Array.isArray(doc?.slides)?doc.slides:[];
 const add=(severity,code,message,slideIndex,elementId=null)=>findings.push({severity,code,message,slideIndex,elementId});
 if(!slides.length)add("error","no-slides","Presentation has no slides.",0);
 slides.forEach((slide,index)=>{
  const visible=(slide.elements||[]).filter(item=>item.visible!==false);
  const texts=visible.filter(item=>item.type==="text");
  if(!texts.length)add("warning","missing-text","Slide has no readable text or heading.",index);
  else if(!texts.some(item=>plainText(item).length>0))add("warning","empty-text","Slide contains text objects, but they are empty.",index);
  const title=texts.find(item=>item.name?.toLowerCase().includes("title"))||texts.find(item=>Number(item.style?.fontSize)>=28);
  if(!title)add("warning","missing-heading","Add a clear slide heading to help viewers follow the presentation.",index);
  visible.forEach(item=>{
   if(item.type==="image"&&!String(item.content?.alt||"").trim())add("error","missing-image-alt","Image is missing alternative text.",index,item.id);
   if(item.type==="text"){
    const text=plainText(item),size=Number(item.style?.fontSize)||22;
    if(text&&size<14)add("warning","small-text","Text is smaller than 14 px and may be difficult to read.",index,item.id);
    const background=slide.background?.color||doc.theme?.background||"#ffffff";
    const ratio=contrastRatio(item.style?.color||doc.theme?.foreground||"#202020",background);
    if(ratio!==null&&ratio<(size>=24?3:4.5))add("warning","low-contrast",`Text contrast is ${ratio.toFixed(1)}:1; aim for at least ${size>=24?"3":"4.5"}:1.`,index,item.id);
   }
  });
  const chars=texts.reduce((sum,item)=>sum+plainText(item).length,0);
  if(chars>900)add("warning","dense-slide","Slide contains a lot of text. Consider splitting it into two slides.",index);
  if(!visible.length)add("warning","empty-slide","Slide has no visible content.",index);
 });
 const counts={error:findings.filter(x=>x.severity==="error").length,warning:findings.filter(x=>x.severity==="warning").length};
 return {findings,counts,slidesChecked:slides.length,passed:counts.error===0};
}
export function buildPresentationCoachPrompt(doc){
 const slides=(doc?.slides||[]).map((slide,index)=>{
  const content=(slide.elements||[]).filter(item=>item.visible!==false).map(item=>{
   const value=item.type==="text"?(typeof item.content==="string"?item.content:item.content?.text||""):item.type==="image"?"[image: "+(item.content?.alt||"missing alt text")+"]":item.type==="chart"?"[chart: "+(item.content?.title||"untitled")+"]":item.type==="table"?"[table]":"";
   return String(value).slice(0,1200);
  }).filter(Boolean).join("\n");
  return "Slide "+(index+1)+" — "+String(slide.name||"Untitled").slice(0,100)+"\n"+content.slice(0,2400);
 }).join("\n\n");
 return ["Act as a practical presentation coach. Review the slide outline below and return concise, specific feedback grouped under: Story flow, Clarity, Visual consistency, and Accessibility. Identify only issues supported by the supplied content. Give up to 3 prioritized actions. Do not invent facts or claim to inspect visual details that are not present in the outline. Do not rewrite the whole presentation.","Presentation: "+String(doc?.name||"Untitled").slice(0,160),"Slide outline:\n"+slides.slice(0,12000)].join("\n\n");
}
