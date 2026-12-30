export const PRESENTATION_SCHEMA_VERSION = 1;
export const ELEMENT_TYPES = Object.freeze(["text","shape","line","image","table","chart","diagram"]);

const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
const finite = (value,fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const makeId = (prefix="item") => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,9)}`;

export function normalizeGeometry(input={}) {
  const width=clamp(finite(input.width,0.3),0.005,1);
  const height=clamp(finite(input.height,0.15),0.005,1);
  return {
    x:clamp(finite(input.x,0.1),0,1-width),
    y:clamp(finite(input.y,0.1),0,1-height),
    width,height,
    rotation:finite(input.rotation,0)
  };
}

export function createElement(type, options={}) {
  if (!ELEMENT_TYPES.includes(type)) throw new TypeError(`Unsupported presentation element type: ${type}`);
  return {
    id:String(options.id||makeId(type)),
    type,
    name:String(options.name||type[0].toUpperCase()+type.slice(1)),
    geometry:normalizeGeometry(options.geometry),
    style:structuredCloneSafe(options.style||{}),
    content:structuredCloneSafe(options.content??(type==="text"?"":{})),
    locked:Boolean(options.locked),
    visible:options.visible!==false,
    groupId:options.groupId?String(options.groupId):null,
    zIndex:finite(options.zIndex,0),
    metadata:structuredCloneSafe(options.metadata||{})
  };
}

export function createSlide(options={}) {
  const elements=Array.isArray(options.elements)?options.elements.map(normalizeElement):[];
  return {
    id:String(options.id||makeId("slide")),
    name:String(options.name||"Untitled slide"),
    background:structuredCloneSafe(options.background??{type:"solid",color:"#ffffff"}),
    elements,
    speakerNotes:String(options.speakerNotes||""),
    transition:structuredCloneSafe(options.transition??{type:"none",duration:0.4})
  };
}

export function createPresentation(options={}) {
  const slides=Array.isArray(options.slides)&&options.slides.length?options.slides.map(normalizeSlide):[createSlide({name:"Slide 1"})];
  return {
    schemaVersion:PRESENTATION_SCHEMA_VERSION,
    id:String(options.id||makeId("presentation")),
    name:String(options.name||"Untitled Presentation"),
    aspectRatio:["16:9","4:3","9:16"].includes(options.aspectRatio)?options.aspectRatio:"16:9",
    slides,
    theme:structuredCloneSafe(options.theme||{}),
    createdAt:finite(options.createdAt,Date.now()),
    updatedAt:finite(options.updatedAt,Date.now()),
    metadata:structuredCloneSafe(options.metadata||{})
  };
}

export function normalizeElement(input={}) {
  const type=ELEMENT_TYPES.includes(input.type)?input.type:"text";
  return createElement(type,input);
}
export function normalizeSlide(input={}) {
  return createSlide(input);
}
export function normalizePresentation(input={}) {
  return createPresentation(input);
}
export function structuredCloneSafe(value) {
  if (typeof structuredClone==="function") return structuredClone(value);
  return value===undefined?undefined:JSON.parse(JSON.stringify(value));
}
