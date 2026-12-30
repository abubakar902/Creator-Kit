import {createPresentation,createSlide,createElement,PRESENTATION_SCHEMA_VERSION} from "./document-model.js";

const safeClone=value=>value==null?value:typeof structuredClone==="function"?structuredClone(value):JSON.parse(JSON.stringify(value));
const id=(prefix,index)=>`${prefix}_legacy_${index+1}`;
const fraction=(value,fallback)=>{const n=Number(value);return Number.isFinite(n)?Math.max(0,Math.min(1,n>1?n/100:n)):fallback};
const legacyGeometry=(item={},fallback={x:.08,y:.12,width:.84,height:.18})=>({
  x:fraction(item.x??item.left,fallback.x),y:fraction(item.y??item.top,fallback.y),
  width:Math.max(.005,Math.min(1,fraction(item.width,fallback.width))),
  height:Math.max(.005,Math.min(1,fraction(item.height,fallback.height))),
  rotation:Number.isFinite(Number(item.rotation))?Number(item.rotation):0
});
const textStyle=(style={},fallback={})=>({
  fontFamily:style.fontFamily||fallback.fontFamily||"Inter",
  fontSize:Number(style.fontSize??fallback.fontSize)||22,
  fontWeight:Number(style.fontWeight??fallback.fontWeight)||400,
  color:style.color||fallback.color||"#251637",
  textAlign:style.textAlign||style.alignment||fallback.textAlign||"left",
  lineHeight:Number(style.lineHeight??style.bodyLineHeight??fallback.lineHeight)||1.3,
  fontStyle:style.italic?"italic":style.fontStyle||"normal",
  textDecoration:style.textDecoration||"none"
});

function migrateLegacyElement(item,index,slideIndex){
  const oldType=String(item?.type||"text").toLowerCase();
  const geometry=legacyGeometry(item,{x:.12,y:.62,width:.32,height:.2});
  const common={id:String(item.id||id(oldType,slideIndex*100+index)),name:item.name,geometry,locked:item.locked,visible:item.visible!==false,groupId:item.groupId,zIndex:item.zIndex,metadata:{...(item.metadata||{}),legacyElement:true}};
  if(oldType==="shape"&&typeof item.text==="string"){
    return createElement("text",{...common,content:{text:item.text},style:textStyle({fontSize:item.fontSize,color:item.color,textAlign:item.align})});
  }
  if(oldType==="table"){
    const cells=Array.isArray(item.cells)?item.cells:[];
    const headers=cells[0]||[];
    return createElement("table",{...common,content:{headers,rows:cells.slice(1),columns:Math.max(1,...cells.map(row=>Array.isArray(row)?row.length:0))},style:{headerFill:item.headerFill||"#39264f",headerColor:item.headerColor||"#ffffff",cellFill:item.cellFill||"#ffffff",cellColor:item.cellColor||"#251b30",borderColor:item.borderColor||"#d8cce4",alternateRows:item.alternateRows!==false}});
  }
  if(oldType==="chart"){
    return createElement("chart",{...common,content:{chartType:item.chartType||"bar",title:item.title||"",labels:Array.isArray(item.labels)?item.labels:["A","B","C"],values:Array.isArray(item.values)?item.values:[35,60,85],seriesName:item.seriesName||"Series 1"},style:{palette:item.palette||["#a968e7","#6e9ee8","#62c6aa"],showLegend:item.showLegend!==false,showValues:item.showValues!==false,gridLines:item.gridLines!==false}});
  }
  if(oldType==="image"){
    return createElement("image",{...common,content:{src:item.src||item.imageData||"",alt:item.alt||"",fit:item.fit||"contain",sourceName:item.sourceName||""}});
  }
  const supported=["text","shape","line","diagram"].includes(oldType)?oldType:"text";
  const content=item.content??(supported==="text"?{text:String(item.text||"")}:supported==="diagram"?{label:item.label||"Diagram"}:{shapeType:item.shapeType||"rectangle"});
  return createElement(supported,{...common,content:typeof content==="string"&&supported==="text"?{text:content}:content,style:item.style||textStyle({fontSize:item.fontSize,color:item.color,textAlign:item.align})});
}

export function migrateLegacyProject(legacy={}){
  if(!legacy||typeof legacy!=="object"||Array.isArray(legacy))throw new TypeError("A saved presentation record is required.");
  if(legacy.schemaVersion===PRESENTATION_SCHEMA_VERSION&&Array.isArray(legacy.slides)){
    const project=safeClone(legacy);
    return {project,migrated:false,sourceVersion:PRESENTATION_SCHEMA_VERSION};
  }
  const oldSlides=Array.isArray(legacy.slides)?legacy.slides:[];
  if(!oldSlides.length)throw new Error("This saved presentation has no slides to migrate.");
  const slides=oldSlides.map((old,index)=>{
    const style=old.style||{},elements=[];
    const title=String(old.title||"").trim(),body=String(old.body||"").trim();
    if(title)elements.push(createElement("text",{id:id("title",index),name:"Slide title",geometry:{x:.08,y:.12,width:.84,height:.2},content:{text:title},style:textStyle({fontSize:style.fontSize||32,fontWeight:750,color:style.textColor||"#f7f2ff",textAlign:style.alignment||"left",fontFamily:style.fontFamily})}));
    if(body)elements.push(createElement("text",{id:id("body",index),name:"Slide body",geometry:{x:.08,y:.36,width:.84,height:.48},content:{text:body},style:textStyle({fontSize:style.bodyFontSize||14,color:style.textColor||"#f7f2ff",textAlign:style.alignment||"left",lineHeight:style.bodyLineHeight||1.45,fontFamily:style.fontFamily})}));
    for(const [elementIndex,item] of (Array.isArray(old.elements)?old.elements:[]).entries())elements.push(migrateLegacyElement(item||{},elementIndex,index));
    if(old.imageData)elements.push(createElement("image",{id:id("image",index),name:"Slide image",geometry:{x:.62,y:.22,width:.3,height:.56},content:{src:String(old.imageData),alt:"",fit:"contain",sourceName:"Legacy slide image"}}));
    const background=old.background||{type:"solid",color:style.background||"#25183d"};
    return createSlide({id:String(old.id||id("slide",index)),name:old.name||title||`Slide ${index+1}`,background,elements,speakerNotes:old.speakerNotes||old.notes||"",transition:old.transition||{type:"none",duration:.4}});
  });
  const project=createPresentation({id:legacy.id,name:legacy.name||legacy.projectName,aspectRatio:legacy.aspectRatio||legacy.settings?.aspectRatio||legacy.slideSize,slides,theme:legacy.theme||legacy.settings?.theme,createdAt:legacy.createdAt,updatedAt:legacy.updatedAt||Date.now(),metadata:{...(legacy.metadata||{}),migratedFromSchema:Number(legacy.schemaVersion)||0,legacyBackupRequired:true,legacySettings:safeClone(legacy.settings||{})}});
  if(legacy.ownerUid)project.ownerUid=String(legacy.ownerUid);
  return {project,migrated:true,sourceVersion:Number(legacy.schemaVersion)||0};
}
