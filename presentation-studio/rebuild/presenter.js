export const SLIDE_TRANSITIONS=Object.freeze(["none","fade","slide","zoom","wipe"]);
export function normalizeSlideTransition(value={}){
 const type=SLIDE_TRANSITIONS.includes(value.type)?value.type:"none";
 const duration=Number(value.duration);
 return {type,duration:Number.isFinite(duration)?Math.max(.1,Math.min(2,duration)):.4};
}
export function getTransitionClass(value){
 const transition=normalizeSlideTransition(value);
 return transition.type==="none"?"":`present-transition-${transition.type}`;
}
export function buildPresenterSequence(slides,startIndex=0){
 const safe=Array.isArray(slides)?slides:[];
 if(!safe.length)return [];
 const start=Math.max(0,Math.min(safe.length-1,Number(startIndex)||0));
 return safe.map((slide,index)=>({slide,index,active:index===start,notes:String(slide.speakerNotes||"")}));
}
