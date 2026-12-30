import {createPresentation,createSlide,createElement,PRESENTATION_SCHEMA_VERSION} from "./document-model.js";

const safeClone=value=>value==null?value:JSON.parse(JSON.stringify(value));
const id=(prefix,index)=>`${prefix}_legacy_${index+1}`;

export function migrateLegacyProject(legacy={}) {
  if(legacy.schemaVersion===PRESENTATION_SCHEMA_VERSION&&Array.isArray(legacy.slides))return {project:safeClone(legacy),migrated:false,sourceVersion:PRESENTATION_SCHEMA_VERSION};
  const oldSlides=Array.isArray(legacy.slides)?legacy.slides:[];
  const slides=oldSlides.map((old,index)=>{
    const elements=[];
    const addText=(text,geometry,name)=>{if(String(text||"").trim())elements.push(createElement("text",{id:id("text",index*10+elements.length),name,geometry,content:{text:String(text),format:{}}}));};
    addText(old.title,{x:0.08,y:0.12,width:0.84,height:0.18},"Slide title");
    addText(old.body,{x:0.08,y:0.34,width:0.84,height:0.48},"Slide body");
    for(const [n,item] of (Array.isArray(old.elements)?old.elements:[]).entries()){
      const type=["text","shape","line","image","table","chart","diagram"].includes(item.type)?item.type:"text";
      const geometry=item.geometry||{x:(Number(item.left)||8)/100,y:(Number(item.top)||8)/100,width:(Number(item.width)||30)/100,height:(Number(item.height)||15)/100};
      elements.push(createElement(type,{id:String(item.id||id(type,index*100+n)),name:item.name,geometry,style:item.style||{},content:item.content??item.text??{},visible:item.visible!==false,locked:item.locked,groupId:item.groupId,zIndex:item.zIndex,metadata:{...(item.metadata||{}),legacyElement:true}}));
    }
    return createSlide({id:String(old.id||id("slide",index)),name:old.name||old.title||`Slide ${index+1}`,background:old.background||{type:"solid",color:"#ffffff"},elements,speakerNotes:old.speakerNotes||old.notes||""});
  });
  const project=createPresentation({id:legacy.id,name:legacy.name||legacy.projectName,aspectRatio:legacy.aspectRatio||legacy.slideSize,slides,theme:legacy.theme,createdAt:legacy.createdAt,updatedAt:Date.now(),metadata:{...(legacy.metadata||{}),migratedFromSchema:legacy.schemaVersion||0,legacyBackupRequired:true}});
  return {project,migrated:true,sourceVersion:Number(legacy.schemaVersion)||0};
}
