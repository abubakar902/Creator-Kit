const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const num=(v,fallback=0)=>Number.isFinite(Number(v))?Number(v):fallback;

export function normalizeRect(rect={}) {
  const width=clamp(num(rect.width,0.2),0.005,1);
  const height=clamp(num(rect.height,0.15),0.005,1);
  return {x:clamp(num(rect.x),0,1-width),y:clamp(num(rect.y),0,1-height),width,height,rotation:num(rect.rotation)};
}
export function moveRect(rect,dx,dy,{bounds=true}={}) {
  const r=normalizeRect(rect);
  return {...r,x:bounds?clamp(r.x+num(dx),0,1-r.width):r.x+num(dx),y:bounds?clamp(r.y+num(dy),0,1-r.height):r.y+num(dy)};
}
export function resizeRect(rect,handle,dx,dy,{minWidth=0.015,minHeight=0.015,lockAspect=false,bounds=true}={}) {
  const r=normalizeRect(rect),right=r.x+r.width,bottom=r.y+r.height;
  let left=r.x,top=r.y,nextRight=right,nextBottom=bottom;
  if(handle.includes("w")) left+=num(dx);
  if(handle.includes("e")) nextRight+=num(dx);
  if(handle.includes("n")) top+=num(dy);
  if(handle.includes("s")) nextBottom+=num(dy);
  if(lockAspect){
    const ratio=r.width/r.height;
    const w=Math.max(minWidth,nextRight-left),h=Math.max(minHeight,nextBottom-top);
    const useWidth=Math.abs(num(dx))>=Math.abs(num(dy));
    if(useWidth){const target=h===0?0:w/ratio; if(handle.includes("n"))top=bottom-target;else nextBottom=top+target;}
    else {const target=w===0?0:h*ratio;if(handle.includes("w"))left=right-target;else nextRight=left+target;}
  }
  let width=Math.max(minWidth,nextRight-left),height=Math.max(minHeight,nextBottom-top);
  if(handle.includes("w"))left=right-width;
  if(handle.includes("n"))top=bottom-height;
  if(bounds){
    width=Math.min(width,1);height=Math.min(height,1);
    left=clamp(left,0,1-width);top=clamp(top,0,1-height);
    width=Math.min(width,1-left);height=Math.min(height,1-top);
  }
  return {x:left,y:top,width,height,rotation:r.rotation};
}
export function rectsIntersect(a,b) {
  const x=normalizeRect(a),y=normalizeRect(b);
  return x.x<y.x+y.width&&x.x+x.width>y.x&&x.y<y.y+y.height&&x.y+x.height>y.y;
}
export function unionRects(rects=[]) {
  if(!rects.length)return null;
  const items=rects.map(normalizeRect),left=Math.min(...items.map(r=>r.x)),top=Math.min(...items.map(r=>r.y));
  const right=Math.max(...items.map(r=>r.x+r.width)),bottom=Math.max(...items.map(r=>r.y+r.height));
  return {x:left,y:top,width:right-left,height:bottom-top,rotation:0};
}
export function snapValue(value,candidates=[],threshold=0.008) {
  const v=num(value);
  let best=v,distance=threshold;
  for(const candidate of candidates){const d=Math.abs(v-num(candidate));if(d<=distance){best=num(candidate);distance=d;}}
  return best;
}


export function snapRectToGuides(rect, peers=[], threshold=0.008) {
  const r=normalizeRect(rect), xTargets=[0,.5,1], yTargets=[0,.5,1];
  for(const peer of peers){const p=normalizeRect(peer);xTargets.push(p.x,p.x+p.width/2,p.x+p.width);yTargets.push(p.y,p.y+p.height/2,p.y+p.height);}
  const candidatesX=[{value:r.x,offset:0},{value:r.x+r.width/2,offset:r.width/2},{value:r.x+r.width,offset:r.width}];
  const candidatesY=[{value:r.y,offset:0},{value:r.y+r.height/2,offset:r.height/2},{value:r.y+r.height,offset:r.height}];
  let bestX=null,bestY=null;
  for(const c of candidatesX)for(const target of xTargets){const delta=target-c.value;if(Math.abs(delta)<=threshold&&(!bestX||Math.abs(delta)<Math.abs(bestX.delta)))bestX={delta,target};}
  for(const c of candidatesY)for(const target of yTargets){const delta=target-c.value;if(Math.abs(delta)<=threshold&&(!bestY||Math.abs(delta)<Math.abs(bestY.delta)))bestY={delta,target};}
  const next={...r,x:clamp(r.x+(bestX?.delta||0),0,1-r.width),y:clamp(r.y+(bestY?.delta||0),0,1-r.height)};
  return {rect:next,guides:{x:bestX?[bestX.target]:[],y:bestY?[bestY.target]:[]}};
}
