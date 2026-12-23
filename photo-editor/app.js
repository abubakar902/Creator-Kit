import {authReady,auth,workerRequest} from "../auth/auth-client.js";
import {mountCloudProjectSync} from "../shared/cloud-project-sync.js";
const $=id=>document.getElementById(id);
const DB_NAME="trivexaai-photo-editor",STORE="projects";
let pendingDeleteProjectId=null;
let db=null,state=null,selectedId=null,nameModalMode="create",nameModalProjectId=null,undoStack=[],redoStack=[],beforeState=null,compareMode=false,dragging=null,saveTimer=null,selectedLayerIds=new Set(),lastLayerClickId=null,transformGesture=null,draggedLayerId=null;
let activeTool="selectLayer",selectionRect=null,selectionMask=null,selectionMode="rect",selectionPoints=[],paintLayerId=null,activeStroke=null,cloneSource=null,cloneGesture=null,manualPatchSource=null,activePointerMode=null,zoomLevel=100,autoFitZoom=true,cropRect=null,cropStart=null;
let selectionProtectionCache=null;
const canvas=$("editorCanvas"),ctx=canvas.getContext("2d"),mobile=$("mobileCanvas"),mctx=mobile.getContext("2d");
function id(){return "pe_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,8)}
function toast(message){$("toastMessage").textContent=message;$("toast").classList.remove("hidden");clearTimeout(toast.timer);toast.timer=setTimeout(()=>$("toast").classList.add("hidden"),2600)}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE,{keyPath:"id"})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||new Error("Project storage could not open"))})}
async function putProject(project){const userId=auth?.currentUser?.uid;if(!userId)throw new Error("Please sign in again before saving.");project.ownerUid=userId;const d=db||await openDB();return new Promise((resolve,reject)=>{const tx=d.transaction(STORE,"readwrite");tx.objectStore(STORE).put(project);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
async function getProject(projectId){const d=db||await openDB();return new Promise((resolve,reject)=>{const r=d.transaction(STORE).objectStore(STORE).get(projectId);r.onsuccess=()=>{const item=r.result;resolve(item&&item.ownerUid===auth?.currentUser?.uid?item:null)};r.onerror=()=>reject(r.error)})}
async function allProjects(){const d=db||await openDB();const userId=auth?.currentUser?.uid;return new Promise((resolve,reject)=>{const r=d.transaction(STORE).objectStore(STORE).getAll();r.onsuccess=()=>resolve((r.result||[]).filter(item=>item.ownerUid===userId).sort((a,b)=>b.updatedAt-a.updatedAt));r.onerror=()=>reject(r.error)})}
async function deleteProject(projectId){const item=await getProject(projectId);if(!item)return;const d=db||await openDB();return new Promise((resolve,reject)=>{const tx=d.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(projectId);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function openDeleteProjectModal(project){
 if(!project?.id)return;
 pendingDeleteProjectId=project.id;
 $("deleteProjectName").textContent=project.name||"Untitled Photo Project";
 $("deleteProjectError").textContent="";
 $("confirmProjectDelete").disabled=false;
 $("deleteProjectModal").classList.remove("hidden");
 $("deleteProjectModal").setAttribute("aria-hidden","false");
 document.body.classList.add("delete-modal-open");
 $("cancelProjectDelete").focus();
}
function closeDeleteProjectModal(){
 pendingDeleteProjectId=null;
 $("deleteProjectModal").classList.add("hidden");
 $("deleteProjectModal").setAttribute("aria-hidden","true");
 document.body.classList.remove("delete-modal-open");
 $("confirmProjectDelete").disabled=false;
 $("deleteProjectError").textContent="";
}
async function confirmDeleteProject(){
 if(!pendingDeleteProjectId)return;
 const targetProjectId=pendingDeleteProjectId;
 const button=$("confirmProjectDelete");
 button.disabled=true;
 button.textContent="Deleting…";
 $("deleteProjectError").textContent="";
 try{
  await deleteProject(targetProjectId);
  closeDeleteProjectModal();
  await refreshRecent();
  toast("Project deleted successfully.");
 }catch(error){
  $("deleteProjectError").textContent="Could not delete this project. Please try again.";
 }finally{
  button.disabled=false;
  button.innerHTML="<span>⌫</span> Delete Project";
 }
}
function clone(value){return structuredClone(value)}
function pushHistoryEntry(entry){undoStack.push(entry);if(undoStack.length>40)undoStack.shift();redoStack=[];updateHistoryButtons()}
function pushHistory(){if(!state)return;pushHistoryEntry(clone(state))}
function historyValue(entry){
 if(entry.scope==="adjust")return state?.adjust?.[entry.key];
 if(entry.scope==="project")return state?.[entry.key];
 const layer=state?.layers.find(item=>item.id===entry.layerId);if(!layer)return undefined;
 if(entry.key==="position")return{x:layer.x,y:layer.y};
 return entry.key==="perspective"?(layer.perspective?clone(layer.perspective):null):layer[entry.key];
}
function setHistoryValue(entry,value){
 if(entry.scope==="adjust"){if(state?.adjust)state.adjust[entry.key]=value;return}
 if(entry.scope==="project"){if(state)state[entry.key]=value;return}
 const layer=state?.layers.find(item=>item.id===entry.layerId);if(!layer)return;
 if(entry.key==="position"){layer.x=value.x;layer.y=value.y;return}
 layer[entry.key]=value===undefined?undefined:clone(value);
}
function pushPropertyHistory(scope,key,layerId=null){
 if(!state)return;
 const entry={__historyType:"property",scope,key,layerId,value:null};
 if(scope==="adjust")entry.value=state.adjust?.[key];
 else if(scope==="project")entry.value=state[key];
 else{
  const layer=state.layers.find(item=>item.id===layerId);if(!layer)return;
  entry.value=key==="position"?{x:layer.x,y:layer.y}:key==="perspective"?(layer.perspective?clone(layer.perspective):null):layer[key];
 }
 pushHistoryEntry(entry);
}
function pushPaintStrokeHistory(layer,createdLayer,previousLayerIndex,previousSelectedId){
 pushHistoryEntry({__historyType:"paintStroke",layerId:layer.id,createdLayer,previousCount:layer.strokes.length,previousLayerIndex,previousSelectedId});
}
function updateHistoryButtons(){$("undoBtn").disabled=!undoStack.length;$("redoBtn").disabled=!redoStack.length;$("undoSide").disabled=!undoStack.length;$("redoSide").disabled=!redoStack.length}
function openBrandKit(){const w=window.open("../brand-kit/?target=photo-editor","trivexaBrandKit","noopener=false");if(!w)toast("Allow pop-ups to open your Brand Kit.");}
window.addEventListener("message",event=>{if(event.origin!==location.origin||event.source===window||event.data?.type!=="trivexaai:apply-brand-kit")return;const raw=event.data.brand||{},allowedFonts=["Arial, sans-serif","Georgia, serif","Verdana, sans-serif","Trebuchet MS, sans-serif","Impact, sans-serif"],safeColor=value=>/^#[0-9a-f]{6}$/i.test(String(value||""))?String(value):"#9b6cff",b={name:String(raw.name||"Brand Kit").slice(0,70),primary:safeColor(raw.primary),secondary:safeColor(raw.secondary),accent:safeColor(raw.accent),font:allowedFonts.includes(raw.font)?raw.font:"Arial, sans-serif"};if(!state){toast("Open a Photo Editor project before applying a brand kit.");return;}const textLayers=state.layers.filter(layer=>layer.type==="text");if(!textLayers.length){toast("Add a text layer before applying your brand styles.");return;}const summary=textLayers.length+" text layer(s) will receive the selected brand colors and font. Existing text and layout will stay unchanged. Continue?";if(!confirm("Apply “"+String(b.name||"Brand Kit")+"”?\n\n"+summary))return;pushHistory();textLayers.forEach((layer,index)=>{layer.color=[b.primary,b.secondary,b.accent][index%3];layer.fontFamily=String(b.font||"Arial, sans-serif");});render().then(scheduleSave);toast("Brand styles applied to "+textLayers.length+" text layer(s).");});
document.getElementById("brandKitLink")?.addEventListener("click",event=>{event.preventDefault();openBrandKit();});
function selected(){return state?.layers.find(x=>x.id===selectedId)||null}
function selectedTargets(){if(!state)return[];const valid=new Set(state.layers.map(layer=>layer.id));const ids=selectedLayerIds.size?selectedLayerIds:new Set(selectedId?[selectedId]:[]);return state.layers.filter(layer=>ids.has(layer.id)&&valid.has(layer.id))}
function selectedBounds(layers=selectedTargets()){if(!layers.length)return null;const left=Math.min(...layers.map(layer=>Number(layer.x)||0)),top=Math.min(...layers.map(layer=>Number(layer.y)||0)),right=Math.max(...layers.map(layer=>(Number(layer.x)||0)+(Number(layer.w)||0))),bottom=Math.max(...layers.map(layer=>(Number(layer.y)||0)+(Number(layer.h)||0)));return{x:left,y:top,w:Math.max(1,right-left),h:Math.max(1,bottom-top)}}
function pushSelectedHistory(){if(state)pushHistory()}
function updateSelectedLayers(fn,filter=()=>true){const targets=selectedTargets().filter(filter);if(!targets.length)return false;pushSelectedHistory();targets.forEach(fn);render().then(scheduleSave);return true}
function applyGroupBoxTransform(layers,x,y,w,h){const bounds=selectedBounds(layers);if(!bounds)return;const sx=Math.max(.01,Math.min(100,w/bounds.w)),sy=Math.max(.01,Math.min(100,h/bounds.h));layers.forEach(layer=>{layer.x=x+(layer.x-bounds.x)*sx;layer.y=y+(layer.y-bounds.y)*sy;layer.w=Math.max(1,Math.min(6000,layer.w*sx));layer.h=Math.max(1,Math.min(6000,layer.h*sy));if(layer.fontSize)layer.fontSize*=Math.min(sx,sy)})}
function rotateSelectedTargets(degrees,baseLayers=null){const layers=baseLayers||selectedTargets();if(!layers.length)return;const bounds=selectedBounds(layers),cx=bounds.x+bounds.w/2,cy=bounds.y+bounds.h/2,rad=degrees*Math.PI/180;layers.forEach(layer=>{const lx=layer.x+layer.w/2-cx,ly=layer.y+layer.h/2-cy,nx=lx*Math.cos(rad)-ly*Math.sin(rad),ny=lx*Math.sin(rad)+ly*Math.cos(rad);layer.x=cx+nx-layer.w/2;layer.y=cy+ny-layer.h/2;layer.rotation=(Number(layer.rotation)||0)+degrees})}
function showScreen(name){$("startScreen").classList.toggle("hidden",name!=="start");$("workspace").classList.toggle("hidden",name!=="workspace")}
function baseState(name,w,h,bg){return{id:id(),name:name||"Untitled Photo Project",createdAt:Date.now(),updatedAt:Date.now(),width:w,height:h,background:bg||"#ffffff",layers:[],layerGroups:[],selectedLayerId:null,adjust:{brightness:100,contrast:100,saturation:100,hue:0,temperature:0,exposure:0,blur:0,vignette:0,highlights:0,shadows:0,sharpness:0,straighten:0,curveShadows:0,curveMidtones:0,curveHighlights:0,blackPoint:0,whitePoint:255,curveGamma:100,hslHue:0,hslSaturation:0,hslLightness:0,colorRange:"all",colorMixHue:0,colorMixSaturation:0,colorMixLightness:0,redBalance:0,greenBalance:0,blueBalance:0,filter:"none"},showGuides:false}}
function makeOriginalSnapshot(project){return{width:project.width,height:project.height,background:project.background,layers:clone(project.layers),adjust:clone(project.adjust),cutouts:clone(project.cutouts||[])}}
function makeTemplate(kind){
 const themes={
  youtube:{width:1280,height:720,name:"YouTube Thumbnail",background:"#101526",from:"#26346c",to:"#0b1020",accent:"#ff4568",badge:"NEW VIDEO",title:"WATCH THIS!",subtitle:"YOUR NEXT BIG IDEA"},
  gaming:{width:1280,height:720,name:"Gaming Thumbnail",background:"#100821",from:"#421078",to:"#080716",accent:"#17e6f2",badge:"GAMING HIGHLIGHTS",title:"GAME ON!",subtitle:"THE NEXT LEVEL STARTS HERE"},
  travel:{width:1280,height:720,name:"Travel Thumbnail",background:"#073b49",from:"#138b91",to:"#092a46",accent:"#ffd166",badge:"TRAVEL DIARY",title:"EXPLORE MORE",subtitle:"FIND YOUR NEXT ADVENTURE"},
  social:{width:1080,height:1080,name:"Social Post",background:"#281447",from:"#7541a8",to:"#20103e",accent:"#ffcb69",badge:"YOUR DAILY UPDATE",title:"MAKE IT COUNT",subtitle:"SHARE SOMETHING GREAT"},
  story:{width:1080,height:1920,name:"Story Design",background:"#1a1239",from:"#5a2b91",to:"#100d2b",accent:"#55e0d1",badge:"A QUICK STORY",title:"BIG NEWS",subtitle:"TELL YOUR STORY"},
  product:{width:1200,height:1200,name:"Product Design",background:"#252037",from:"#6c5b8f",to:"#171522",accent:"#f5d6a1",badge:"FEATURED PRODUCT",title:"MADE TO STAND OUT",subtitle:"DISCOVER THE DIFFERENCE"},
   cricket:{width:1280,height:720,name:"Cricket Thumbnail",background:"#062c37",from:"#087956",to:"#08172a",accent:"#f6df68",badge:"MATCH DAY",title:"WHAT A SHOT!",subtitle:"CRICKET HIGHLIGHTS"},
   tech:{width:1280,height:720,name:"Tech Review Thumbnail",background:"#111a38",from:"#235db1",to:"#080f20",accent:"#66e7f4",badge:"TECH REVIEW",title:"THE NEXT BIG THING",subtitle:"NEW GEAR REVEALED"},
   podcast:{width:1280,height:720,name:"Podcast Thumbnail",background:"#351a38",from:"#8d3e36",to:"#111324",accent:"#ffbc78",badge:"THE CREATOR POD",title:"REAL TALK",subtitle:"NEW EPISODE"},
   reaction:{width:1280,height:720,name:"Reaction Thumbnail",background:"#171a51",from:"#6d2fd2",to:"#09152b",accent:"#ff73bd",badge:"WAIT FOR IT",title:"NO WAY!",subtitle:"BIG REACTION"},
   news:{width:1280,height:720,name:"News Thumbnail",background:"#3d112a",from:"#a51f36",to:"#0e1424",accent:"#ff6969",badge:"TOP STORY",title:"BREAKING NEWS",subtitle:"THE LATEST UPDATE"},
   cinematic:{width:1280,height:720,name:"Cinematic Thumbnail",background:"#111c3b",from:"#4241a0",to:"#0b1425",accent:"#8be6dd",badge:"THE BIG REVEAL",title:"EPIC MOMENT",subtitle:"WATCH NOW"}
 };
 const theme=themes[kind]||themes.youtube,w=theme.width,h=theme.height;
 const s=baseState(theme.name,w,h,theme.background);
 const add=props=>{const layer={id:id(),opacity:100,rotation:0,visible:true,templateLayer:true,...props};s.layers.push(layer);return layer};
 add({type:"gradient",name:"Template Background",x:0,y:0,w,h,fromColor:theme.from,toColor:theme.to});
 add({type:"shape",name:"Accent Panel",shapeType:"rectangle",x:w*.72,y:-h*.08,w:w*.42,h:h*1.16,color:theme.accent,opacity:16,rotation:-9});
 add({type:"shape",name:"Accent Circle",shapeType:"circle",x:w*.72,y:h*.12,w:Math.min(w*.48,h*.78),h:Math.min(w*.48,h*.78),color:theme.accent,opacity:18});
 add({type:"shape",name:"Accent Bar",shapeType:"rectangle",x:w*.075,y:h*.285,w:w*.16,h:Math.max(7,h*.012),color:theme.accent,opacity:100});
 add({type:"text",name:"Template Label",text:theme.badge,x:w*.075,y:h*.16,w:w*.72,h:Math.max(34,h*.07),fontSize:Math.min(28,w*.027),fontFamily:"Arial",bold:true,italic:false,shadow:false,outlineWidth:0,color:theme.accent,align:"left"});
 const headline=add({type:"text",name:"Headline",text:theme.title,x:w*.075,y:h*.39,w:w*.84,h:h*.25,fontSize:Math.min(92,w*.088),fontFamily:"Arial",bold:true,italic:false,shadow:true,outlineWidth:2,outlineColor:"#100b20",color:"#ffffff",align:"left"});
 add({type:"text",name:"Subtitle",text:theme.subtitle,x:w*.08,y:h*.72,w:w*.82,h:Math.max(42,h*.12),fontSize:Math.min(30,w*.029),fontFamily:"Arial",bold:true,italic:false,shadow:true,outlineWidth:0,color:"#f7f2ff",align:"left"});
 s.selectedLayerId=headline.id;s.templateKind=kind||"youtube";s.originalSnapshot=makeOriginalSnapshot(s);return s;
}
function applyTemplateToCurrentProject(kind){
 const template=makeTemplate(kind);
 if(!state){pendingProject=template;$("projectNameInput").value=template.name;openNameModal();return}
 pushHistory();state.layers=state.layers.filter(layer=>!layer.templateLayer);
 const hasPhoto=state.layers.some(layer=>layer.type==="image"&&layer.visible!==false);
 const sx=state.width/template.width,sy=state.height/template.height,scale=Math.min(sx,sy);
 const scaled=template.layers.map(source=>{const layer=clone(source);layer.x*=sx;layer.y*=sy;layer.w*=sx;layer.h*=sy;for(const key of ["fontSize","outlineWidth","lineWidth"]){if(Number.isFinite(layer[key]))layer[key]*=scale}return layer});
 const backgroundLayer=scaled[0];
 if(hasPhoto){
  backgroundLayer.name="Template Color Overlay";backgroundLayer.opacity=24;
  let lastImage=-1;state.layers.forEach((layer,index)=>{if(layer.type==="image"&&layer.visible!==false)lastImage=index});
  state.layers.splice(lastImage+1,0,backgroundLayer);
 }else{state.background=template.background;state.layers.unshift(backgroundLayer)}
 state.layers.push(...scaled.slice(1));state.templateKind=kind||"youtube";
 const headline=scaled.find(layer=>layer.name==="Headline");selectedId=headline?.id||null;state.selectedLayerId=selectedId;
 $("backgroundColor").value=/^#[0-9a-f]{6}$/i.test(state.background||"")?state.background:"#ffffff";
 $("safeAreaGuidesBtn").textContent=state.showGuides?"Hide Guides":"Show Guides";
 render().then(scheduleSave);toast(hasPhoto?"Template applied. Your photo and existing layers were kept.":"Template applied to the current project.");
}
function imageLayer(blob,name,w,h){return{id:id(),type:"image",name:name||"Image Layer",blob:blob,x:0,y:0,w:w,h:h,opacity:100,rotation:0,visible:true}}
const decodedBlobCache=new WeakMap();
function openBlob(blob){
 if(!blob||typeof blob!=="object")return Promise.reject(new Error("Image data is unavailable"));
 const cached=decodedBlobCache.get(blob);if(cached)return cached;
 const promise=new Promise((resolve,reject)=>{
  let url;
  try{url=URL.createObjectURL(blob)}catch(error){reject(error);return}
  const img=new Image();
  img.onload=()=>{URL.revokeObjectURL(url);resolve(img)};
  img.onerror=()=>{URL.revokeObjectURL(url);decodedBlobCache.delete(blob);reject(new Error("Image could not be loaded"))};
  img.src=url;
 });
 decodedBlobCache.set(blob,promise);
 return promise;
}
function drawMeshTriangle(c,image,s1,s2,s3,d1,d2,d3){
 const ux=s2.x-s1.x,uy=s2.y-s1.y,vx=s3.x-s1.x,vy=s3.y-s1.y,det=ux*vy-vx*uy;
 if(Math.abs(det)<1e-8)return;
 const dx1=d2.x-d1.x,dx2=d3.x-d1.x,dy1=d2.y-d1.y,dy2=d3.y-d1.y;
 const a=(dx1*vy-dx2*uy)/det,cc=(dx2*ux-dx1*vx)/det,bb=(dy1*vy-dy2*uy)/det,dd=(dy2*ux-dy1*vx)/det,ee=d1.x-a*s1.x-cc*s1.y,ff=d1.y-bb*s1.x-dd*s1.y;
 c.save();c.beginPath();c.moveTo(d1.x,d1.y);c.lineTo(d2.x,d2.y);c.lineTo(d3.x,d3.y);c.closePath();c.clip();c.transform(a,bb,cc,dd,ee,ff);c.drawImage(image,0,0);c.restore();
}
function drawPerspectiveMesh(c,image,width,height,warp){
 const corners=["tl","tr","br","bl"].map(key=>({x:(key==="tr"||key==="br"?width/2:-width/2)+(Number(warp?.[key]?.x)||0)*width/100,y:(key==="br"||key==="bl"?height/2:-height/2)+(Number(warp?.[key]?.y)||0)*height/100}));
 const steps=interactiveRenderActive?5:14,grid=[],lerp=(a,b,t)=>a+(b-a)*t;
 for(let y=0;y<=steps;y++){const row=[],v=y/steps;for(let x=0;x<=steps;x++){const u=x/steps,top={x:lerp(corners[0].x,corners[1].x,u),y:lerp(corners[0].y,corners[1].y,u)},bottom={x:lerp(corners[3].x,corners[2].x,u),y:lerp(corners[3].y,corners[2].y,u)};row.push({x:lerp(top.x,bottom.x,v),y:lerp(top.y,bottom.y,v)})}grid.push(row)}
 for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
  const sx0=x/steps*image.width,sx1=(x+1)/steps*image.width,sy0=y/steps*image.height,sy1=(y+1)/steps*image.height;
  const s00={x:sx0,y:sy0},s10={x:sx1,y:sy0},s11={x:sx1,y:sy1},s01={x:sx0,y:sy1};
  const d00=grid[y][x],d10=grid[y][x+1],d11=grid[y+1][x+1],d01=grid[y+1][x];
  drawMeshTriangle(c,image,s00,s10,s11,d00,d10,d11);drawMeshTriangle(c,image,s00,s11,s01,d00,d11,d01);
 }
}
async function drawWarpedLayer(c,layer){
 const width=Math.max(1,Math.abs(layer.w)),height=Math.max(1,Math.abs(layer.h)),maxPixels=interactiveRenderActive?150000:8000000,scale=Math.min(1,Math.sqrt(maxPixels/(width*height))),sw=Math.max(1,Math.round(width*scale)),sh=Math.max(1,Math.round(height*scale));
 const scratch=document.createElement("canvas");scratch.width=sw;scratch.height=sh;const sc=scratch.getContext("2d");
 const plain=clone(layer);delete plain.perspective;plain.x=0;plain.y=0;plain.w=sw;plain.h=sh;plain.opacity=100;plain.rotation=0;plain.skewX=0;plain.skewY=0;plain.flipX=false;plain.flipY=false;
 if(plain.fontSize)plain.fontSize*=scale;if(plain.outlineWidth)plain.outlineWidth*=scale;if(plain.lineWidth)plain.lineWidth*=scale;
 await drawLayer(sc,plain);
 c.save();c.globalAlpha=Math.max(0,Math.min(1,(layer.opacity??100)/100));c.translate(layer.x+layer.w/2,layer.y+layer.h/2);c.rotate((layer.rotation||0)*Math.PI/180);
 if(layer.skewX||layer.skewY)c.transform(1,Math.tan((layer.skewY||0)*Math.PI/180),Math.tan((layer.skewX||0)*Math.PI/180),1,0,0);
 if(layer.flipX)c.scale(-1,1);if(layer.flipY)c.scale(1,-1);
 drawPerspectiveMesh(c,scratch,layer.w,layer.h,layer.perspective);c.restore();
}
const layerRasterCache=new WeakMap(),blobIdentityCache=new WeakMap();let nextBlobIdentity=1;
function blobIdentity(blob){if(!blob||typeof blob!=="object")return 0;let value=blobIdentityCache.get(blob);if(!value){value=nextBlobIdentity++;blobIdentityCache.set(blob,value)}return value}
function paintLayerSignature(layer,excludeStroke=null){
 const strokes=(layer.strokes||[]).filter(stroke=>stroke!==excludeStroke);
 return strokes.map(stroke=>{
  const points=stroke.points||[],src=stroke.sourceRect||{};
  // Hash every point so same-length edits with an unchanged endpoint invalidate the raster.
  let pathHash=2166136261;
  for(const point of points){
   const x=Math.round((Number(point.x)||0)*100),y=Math.round((Number(point.y)||0)*100);
   pathHash=Math.imul(pathHash^x,16777619);pathHash=Math.imul(pathHash^y,16777619);
  }
  return [stroke.tool,stroke.color,stroke.size,stroke.opacity,points.length,pathHash,stroke.offsetX,stroke.offsetY,src.x,src.y,src.w,src.h,blobIdentity(stroke.sourceBlob)].join(":");
 }).join("|");
}
async function getRasterizedLayer(layer,excludeActive=false){
 const isFill=layer.type==="fill",pixels=isFill?layer.pixels:null;
 const useScaledPreview=false; // Paint and Eraser rasters stay at the document’s full resolution.
 const width=useScaledPreview?Math.max(1,Math.round(state.width*currentRenderScaleX)):state.width;
 const height=useScaledPreview?Math.max(1,Math.round(state.height*currentRenderScaleY)):state.height;
 const excluded=excludeActive?activeStroke:null;
 const signature=isFill?null:paintLayerSignature(layer,excluded),cached=layerRasterCache.get(layer);
 if(cached&&cached.width===width&&cached.height===height&&(isFill?cached.pixels===pixels:cached.signature===signature))return cached.canvas;
 const scratch=document.createElement("canvas");scratch.width=width;scratch.height=height;
 const sc=scratch.getContext("2d");
 if(useScaledPreview)sc.setTransform(width/state.width,0,0,height/state.height,0,0);
 if(isFill){
  const source=pixels instanceof Uint8ClampedArray?pixels:new Uint8ClampedArray(pixels);
  const image=sc.createImageData(width,height);
  if(width===state.width&&height===state.height)image.data.set(source);
  else{
   const sx=state.width/width,sy=state.height/height;
   for(let y=0;y<height;y++){
    const sourceRow=Math.min(state.height-1,Math.floor(y*sy))*state.width*4,targetRow=y*width*4;
    for(let x=0;x<width;x++){
     const from=sourceRow+Math.min(state.width-1,Math.floor(x*sx))*4,to=targetRow+x*4;
     image.data[to]=source[from];image.data[to+1]=source[from+1];image.data[to+2]=source[from+2];image.data[to+3]=source[from+3];
    }
   }
  }
  sc.putImageData(image,0,0);
 }else{
  for(const stroke of (layer.strokes||[])){
   if(stroke===excluded)continue;
   if((stroke.tool==="clone"||stroke.tool==="healing")&&stroke.sourceBlob){
    try{
     const source=await openBlob(stroke.sourceBlob),src=stroke.sourceRect||{x:0,y:0,w:source.width,h:source.height};
     const dx=src.x-(stroke.offsetX||0),dy=src.y-(stroke.offsetY||0);
     sc.save();sc.globalAlpha=(stroke.opacity??100)/100;sc.filter=stroke.tool==="healing"?"blur(0.75px)":"none";
     const points=stroke.points||[],radius=Math.max(1,(stroke.size||24)/2);
     if(points.length){
      sc.beginPath();
      const addDot=point=>{sc.moveTo(point.x+radius,point.y);sc.arc(point.x,point.y,radius,0,Math.PI*2)};
      addDot(points[0]);
      for(let i=1;i<points.length;i++){
       const from=points[i-1],to=points[i],distance=Math.hypot(to.x-from.x,to.y-from.y),steps=Math.max(1,Math.ceil(distance/Math.max(1,radius*.4)));
       for(let step=1;step<=steps;step++){const t=step/steps;addDot({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t})}
      }
      // Clip directly to the soft brush footprint; do not paint an underlay beneath the sampled pixels.
      sc.clip();sc.drawImage(source,dx,dy,src.w,src.h);
     }
     sc.restore();
    }catch(error){}
    continue;
   }
   sc.save();sc.globalAlpha=(stroke.opacity??100)/100;sc.globalCompositeOperation=stroke.tool==="eraser"?"destination-out":"source-over";
   sc.strokeStyle=stroke.color||"#ffffff";sc.fillStyle=stroke.color||"#ffffff";sc.lineWidth=stroke.size||20;sc.lineCap="round";sc.lineJoin="round";
   const points=stroke.points||[];
   if(points.length===1){sc.beginPath();sc.arc(points[0].x,points[0].y,sc.lineWidth/2,0,Math.PI*2);sc.fill()}
   else if(points.length>1){sc.beginPath();sc.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)sc.lineTo(points[i].x,points[i].y);sc.stroke()}
   sc.restore();
  }
 }
 layerRasterCache.set(layer,{width,height,pixels,signature,canvas:scratch});
 return scratch;
}
function extendLivePaintRaster(){
 const live=livePaintRasterState;
 if(!live||!activeStroke||live.stroke!==activeStroke)return;
 const points=activeStroke.points||[],sc=live.context;
 if(!points.length)return;
 sc.save();sc.globalAlpha=(activeStroke.opacity??100)/100;
 sc.globalCompositeOperation=activeStroke.tool==="eraser"?"destination-out":"source-over";
 sc.strokeStyle=activeStroke.color||"#ffffff";sc.fillStyle=activeStroke.color||"#ffffff";
 sc.lineWidth=activeStroke.size||20;sc.lineCap="round";sc.lineJoin="round";
 if(live.renderedPoints===0){
  sc.beginPath();sc.arc(points[0].x,points[0].y,sc.lineWidth/2,0,Math.PI*2);sc.fill();
  live.renderedPoints=1;
 }
 for(let i=live.renderedPoints;i<points.length;i++){
  const prev=points[i-1],next=points[i];
  sc.beginPath();sc.moveTo(prev.x,prev.y);sc.lineTo(next.x,next.y);sc.stroke();
 }
 live.renderedPoints=points.length;sc.restore();
}
async function drawLayer(c,layer){
 if(!layer.visible)return;
 if(layer.perspective&&layer.type!=="paint"&&layer.type!=="fill"&&["tl","tr","br","bl"].some(k=>(Number(layer.perspective[k]?.x)||0)!==0||(Number(layer.perspective[k]?.y)||0)!==0)){await drawWarpedLayer(c,layer);return}
 if(layer.type==="fill"&&layer.pixels){
  const scratch=await getRasterizedLayer(layer);c.save();c.globalAlpha=Math.max(0,Math.min(1,(layer.opacity??100)/100));c.drawImage(scratch,0,0,state.width,state.height);c.restore();return;
 }
 if(layer.type==="paint"){
  const live=activePointerMode==="paint"&&activeStroke&&activeStroke.tool!=="clone"&&activeStroke.tool!=="healing"&&layer.id===paintLayerId&&layer.strokes.includes(activeStroke);
  const scratch=await getRasterizedLayer(layer,!!live);
  if(live){
   if(!livePaintRasterState||livePaintRasterState.layer!==layer||livePaintRasterState.canvas!==scratch){
    livePaintRasterState={layer,canvas:scratch,context:scratch.getContext("2d"),stroke:activeStroke,renderedPoints:0};
   }
   extendLivePaintRaster();
  }
  c.save();c.globalAlpha=Math.max(0,Math.min(1,(layer.opacity??100)/100));c.drawImage(scratch,0,0,state.width,state.height);c.restore();return;
 }
 c.save();c.globalAlpha=Math.max(0,Math.min(1,(layer.opacity??100)/100));const cx=layer.x+layer.w/2,cy=layer.y+layer.h/2;c.translate(cx,cy);c.rotate((layer.rotation||0)*Math.PI/180);if(layer.skewX||layer.skewY)c.transform(1,Math.tan((layer.skewY||0)*Math.PI/180),Math.tan((layer.skewX||0)*Math.PI/180),1,0,0);if(layer.flipX)c.scale(-1,1);if(layer.flipY)c.scale(1,-1);if(layer.type==="image"&&layer.missingMedia){c.fillStyle="#21183a";c.fillRect(-layer.w/2,-layer.h/2,layer.w,layer.h);c.strokeStyle="#9b6cff";c.lineWidth=3;c.setLineDash([10,7]);c.strokeRect(-layer.w/2+2,-layer.h/2+2,Math.max(1,layer.w-4),Math.max(1,layer.h-4));c.setLineDash([]);c.fillStyle="#f7f2ff";c.font="600 18px Arial";c.textAlign="center";c.fillText("Missing image · reimport",0,0,Math.max(40,layer.w-20))}else if(layer.type==="image"&&layer.blob){try{const img=await openBlob(layer.blob);c.drawImage(img,-layer.w/2,-layer.h/2,layer.w,layer.h);for(const stroke of (layer.eraserStrokes||[])){const points=stroke.points||[];if(!points.length)continue;c.save();c.globalCompositeOperation="destination-out";c.globalAlpha=(stroke.opacity??100)/100;c.lineWidth=stroke.size||24;c.lineCap="round";c.lineJoin="round";c.beginPath();if(points.length===1){c.arc(points[0].x,points[0].y,c.lineWidth/2,0,Math.PI*2);c.fill()}else{c.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)c.lineTo(points[i].x,points[i].y);c.stroke()}c.restore()}}catch(error){}}else if(layer.type==="text"){c.fillStyle=layer.color||"#fff";c.textAlign=layer.align||"left";c.textBaseline="middle";const family=layer.fontFamily||"Arial",weight=layer.bold===false?"500":"800",italic=layer.italic?"italic ":"";c.font=italic+weight+" "+(layer.fontSize||64)+"px "+family;c.shadowColor=layer.shadow===false?"transparent":"rgba(0,0,0,.55)";c.shadowBlur=layer.shadow===false?0:6;const tx=layer.align==="center"?0:layer.align==="right"?layer.w/2:-layer.w/2;if((layer.outlineWidth||0)>0){c.lineWidth=layer.outlineWidth*2;c.lineJoin="round";c.strokeStyle=layer.outlineColor||"#000000";c.strokeText(layer.text||"Text",tx,0,layer.w)}c.fillText(layer.text||"Text",tx,0,layer.w)}else if(layer.type==="shape"){c.fillStyle=layer.color||"#9b6cff";const shape=layer.shapeType||"rectangle";if(shape==="arrow"){const shaft=Math.max(4,Math.min(Math.abs(layer.h)*.18,Math.abs(layer.w)*.055)),head=Math.max(14,Math.min(Math.abs(layer.w)*.24,Math.abs(layer.h)*.62));c.strokeStyle=layer.color||"#9b6cff";c.lineWidth=shaft;c.lineCap="round";c.beginPath();c.moveTo(-layer.w/2,0);c.lineTo(layer.w/2-head*.55,0);c.stroke();c.beginPath();c.moveTo(layer.w/2-head,-head*.68);c.lineTo(layer.w/2,0);c.lineTo(layer.w/2-head,head*.68);c.closePath();c.fill()}else if(shape==="circle"){c.beginPath();c.ellipse(0,0,Math.abs(layer.w/2),Math.abs(layer.h/2),0,0,Math.PI*2);c.fill()}else if(shape==="rounded"){c.beginPath();c.roundRect(-layer.w/2,-layer.h/2,layer.w,layer.h,Math.min(38,Math.min(layer.w,layer.h)*.12));c.fill()}else if(shape==="triangle"){c.beginPath();c.moveTo(0,-layer.h/2);c.lineTo(layer.w/2,layer.h/2);c.lineTo(-layer.w/2,layer.h/2);c.closePath();c.fill()}else{c.fillRect(-layer.w/2,-layer.h/2,layer.w,layer.h)}}else if(layer.type==="gradient"){const g=c.createLinearGradient(-layer.w/2,-layer.h/2,layer.w/2,layer.h/2);g.addColorStop(0,layer.fromColor||"#9b6cff");g.addColorStop(1,layer.toColor||"#4f46e5");c.fillStyle=g;c.fillRect(-layer.w/2,-layer.h/2,layer.w,layer.h)}else if(layer.type==="line"){c.strokeStyle=layer.color||"#ffffff";c.lineWidth=layer.lineWidth||8;c.lineCap="round";c.beginPath();c.moveTo(-layer.w/2,-layer.h/2);c.lineTo(layer.w/2,layer.h/2);c.stroke()}else if(layer.type==="frame"){c.strokeStyle=layer.color||"#ffffff";c.lineWidth=layer.lineWidth||24;c.strokeRect(-layer.w/2+layer.lineWidth/2,-layer.h/2+layer.lineWidth/2,Math.max(1,layer.w-layer.lineWidth),Math.max(1,layer.h-layer.lineWidth))}c.restore()
}
let renderRunning=false,renderPending=false,renderNeedsFull=true,renderTask=Promise.resolve();
let adjustmentPreviewActive=false,adjustmentPreviewFrame=0;
let interactionPreviewCanvas=null,interactionPreviewContext=null;
let currentRenderScaleX=1,currentRenderScaleY=1;
// Keep interactive canvas renders at native resolution; downscaled previews made the image look blurry while editing.
const INTERACTION_PREVIEW_MAX_PIXELS=Number.POSITIVE_INFINITY;
let layerTransformPreviewActive=false,layerPreviewFrame=0,interactiveRenderActive=false;
let livePaintRasterState=null;
function requestLayerPreview(){
 if(!layerPreviewFrame)layerPreviewFrame=requestAnimationFrame(()=>{layerPreviewFrame=0;render(true)});
}
function render(interactive=false){
 if(!state)return Promise.resolve();
 renderPending=true;
 if(!interactive)renderNeedsFull=true;
 if(renderRunning)return renderTask;
 renderRunning=true;
 renderTask=(async()=>{
  try{
   while(renderPending){
    const full=renderNeedsFull;renderPending=false;renderNeedsFull=false;
    await renderPass(!full);
    if(renderPending)await new Promise(resolve=>requestAnimationFrame(resolve));
   }
  }finally{renderRunning=false;if(renderPending)render()}
 })();
 return renderTask;
}
async function renderPass(interactive=false){
 if(!state)return;
 interactiveRenderActive=interactive;
 if(!interactive)syncAdjustmentControls();
 if(canvas.width!==state.width)canvas.width=state.width;
 if(canvas.height!==state.height)canvas.height=state.height;
 if(!interactive)applyZoom();
 const width=canvas.width,height=canvas.height;
 let c=ctx,usingPreviewCanvas=false;
 if(interactive&&width*height>INTERACTION_PREVIEW_MAX_PIXELS){
  const scale=Math.sqrt(INTERACTION_PREVIEW_MAX_PIXELS/(width*height));
  const previewWidth=Math.max(1,Math.round(width*scale)),previewHeight=Math.max(1,Math.round(height*scale));
  if(!interactionPreviewCanvas){
   interactionPreviewCanvas=document.createElement("canvas");
   interactionPreviewContext=interactionPreviewCanvas.getContext("2d",{willReadFrequently:true});
  }
  if(interactionPreviewCanvas.width!==previewWidth)interactionPreviewCanvas.width=previewWidth;
  if(interactionPreviewCanvas.height!==previewHeight)interactionPreviewCanvas.height=previewHeight;
  currentRenderScaleX=previewWidth/width;currentRenderScaleY=previewHeight/height;
  c=interactionPreviewContext;c.setTransform(currentRenderScaleX,0,0,currentRenderScaleY,0,0);
  usingPreviewCanvas=true;
 }else{
  currentRenderScaleX=1;currentRenderScaleY=1;
  c=ctx;c.setTransform(1,0,0,1,0,0);
 }
 c.clearRect(0,0,width,height);
 if(state.background!=="transparent"){c.fillStyle=state.background||"#fff";c.fillRect(0,0,width,height)}
 const a=state.adjust;
 const exposureFactor=Math.pow(2,(a.exposure||0)/100);
 c.save();
 c.filter="brightness("+(a.brightness*exposureFactor)+"%) contrast("+a.contrast+"%) saturate("+a.saturation+"%) hue-rotate("+(a.hue||0)+"deg) blur("+(a.blur||0)+"px)";
 if((a.temperature||0)>0)c.filter+=" sepia("+Math.min(.45,a.temperature/220)+")";
 else if((a.temperature||0)<0)c.filter+=" hue-rotate("+Math.round(Math.abs(a.temperature)*.48)+"deg) saturate(1.08)";
 if(a.filter==="mono")c.filter+=" grayscale(1)";
 if(a.filter==="warm")c.filter+=" sepia(.28) saturate(1.12)";
 if(a.filter==="cinematic")c.filter+=" contrast(1.12) saturate(.88)";
 if(a.filter==="vintage")c.filter+=" sepia(.48) contrast(1.08) saturate(.82)";
 if((a.straighten||0)!==0){c.translate(width/2,height/2);c.rotate((a.straighten||0)*Math.PI/180);c.translate(-width/2,-height/2)}
 for(const layer of state.layers){
  if(layer.type==="paint"||layer.type==="fill"){
   c.save();c.filter="none";await drawLayer(c,layer);c.restore();
  }else if(layer.type==="cutout"){
   if(layer.visible!==false){try{const mask=await openBlob(layer.blob);c.save();c.filter="none";c.globalCompositeOperation="destination-out";c.drawImage(mask,layer.x,layer.y,layer.w,layer.h);c.restore()}catch(error){}}
  }else await drawLayer(c,layer);
 }
 c.restore();
 if((a.vignette||0)>0){
  const amount=Math.min(.72,(a.vignette||0)/140),radius=Math.max(width,height)*.72;
  const vg=c.createRadialGradient(width/2,height/2,Math.min(width,height)*.12,width/2,height/2,radius);
  vg.addColorStop(0,"rgba(0,0,0,0)");vg.addColorStop(1,"rgba(0,0,0,"+amount+")");
  c.fillStyle=vg;c.fillRect(0,0,width,height);
 }
 const livePainting=activePointerMode==="paint"&&!!activeStroke;
 if(!livePainting)await applyAdvancedColorAdjustments(c);

 if(usingPreviewCanvas){
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.filter="none";ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
  ctx.clearRect(0,0,width,height);ctx.drawImage(interactionPreviewCanvas,0,0,width,height);ctx.restore();
 }
 await applySelectionProtection();
 $("stageEmpty").classList.add("hidden");$("canvasShell").classList.remove("hidden");
 if(!interactive){
  mobile.width=canvas.width;mobile.height=canvas.height;
  mctx.clearRect(0,0,mobile.width,mobile.height);mctx.drawImage(canvas,0,0);
  updateLayerList();updateProperties();updateSelectionOverlay();
  $("canvasWidth").value=state.width;$("canvasHeight").value=state.height;
 }
 updateTransformOverlay();
 currentRenderScaleX=1;currentRenderScaleY=1;
 interactiveRenderActive=false;
}
function scheduleSave(){if(!state)return;state.updatedAt=Date.now();$("saveState").textContent="Saving…";clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{try{const thumb=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.72));state.thumbnail=thumb;await putProject(state);$("saveState").textContent="✓ Auto-saved";}catch(e){$("saveState").textContent="Save failed";toast("Could not save this project: "+e.message)}},650)}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&state)saveProjectImmediately().catch(error=>console.warn("Photo Editor background save failed:",error));});
window.addEventListener("pagehide",()=>{if(state)saveProjectImmediately().catch(error=>console.warn("Photo Editor page-exit save failed:",error));});
function setState(next){manualPatchSource=null;selectionProtectionCache=null;selectionRect=null;selectionMask=null;selectionPoints=[];livePaintRasterState=null;state=next;state.showGuides=!!state.showGuides;if(!state.adjust)state.adjust={brightness:100,contrast:100,saturation:100,hue:0,temperature:0,exposure:0,blur:0,vignette:0,highlights:0,shadows:0,sharpness:0,straighten:0,blackPoint:0,whitePoint:255,curveGamma:100,hslHue:0,hslSaturation:0,hslLightness:0,colorRange:"all",colorMixHue:0,colorMixSaturation:0,colorMixLightness:0,redBalance:0,greenBalance:0,blueBalance:0,filter:"none"};else Object.assign(state.adjust,{highlights:state.adjust.highlights??0,shadows:state.adjust.shadows??0,sharpness:state.adjust.sharpness??0,straighten:state.adjust.straighten??0,blackPoint:state.adjust.blackPoint??0,whitePoint:state.adjust.whitePoint??255,curveGamma:state.adjust.curveGamma??100,hslHue:state.adjust.hslHue??0,hslSaturation:state.adjust.hslSaturation??0,hslLightness:state.adjust.hslLightness??0,colorRange:state.adjust.colorRange||"all",colorMixHue:state.adjust.colorMixHue??0,colorMixSaturation:state.adjust.colorMixSaturation??0,colorMixLightness:state.adjust.colorMixLightness??0,redBalance:state.adjust.redBalance??0,greenBalance:state.adjust.greenBalance??0,blueBalance:state.adjust.blueBalance??0});if(!state.originalSnapshot)state.originalSnapshot=makeOriginalSnapshot(state);selectedId=state.selectedLayerId||null;selectedLayerIds=new Set(selectedId?[selectedId]:[]);lastLayerClickId=selectedId;transformGesture=null;if(!Array.isArray(state.layerGroups))state.layerGroups=[];const validGroups=new Set(state.layerGroups.map(group=>group.id));state.layers.forEach(layer=>{if(layer.groupId&&!validGroups.has(layer.groupId))delete layer.groupId});state.layerGroups=state.layerGroups.filter(group=>state.layers.some(layer=>layer.groupId===group.id));paintLayerId=state.layers.find(layer=>layer.type==="paint")?.id||null;cloneSource=null;cloneGesture=null;cropRect=null;cropStart=null;$("cropModal").classList.add("hidden");activeStroke=null;activePointerMode=null;dragging=null;selectionRect=null;setActiveTool("selectLayer");zoomLevel=100;autoFitZoom=true;$("backgroundColor").value=/^#[0-9a-f]{6}$/i.test(state.background||"")?state.background:"#ffffff";$("safeAreaGuidesBtn").textContent=state.showGuides?"Hide Guides":"Show Guides";activateRail("basic");showScreen("workspace");fitZoom();render().then(scheduleSave);updateHistoryButtons()}
async function openExisting(projectId){const project=await getProject(projectId);if(!project){toast("This saved project could not be found.");return}try{history.replaceState(null,"",location.pathname+"?id="+encodeURIComponent(projectId))}catch(e){}$("backgroundColor").value=/^#[0-9a-f]{6}$/i.test(project.background||"")?project.background:"#ffffff";$("safeAreaGuidesBtn").textContent=project.showGuides?"Hide Guides":"Show Guides";undoStack=[];redoStack=[];compareMode=false;setState(project)}
async function openNew(project){try{history.replaceState(null,"",location.pathname)}catch(e){}$("backgroundColor").value=/^#[0-9a-f]{6}$/i.test(project.background||"")?project.background:"#ffffff";$("safeAreaGuidesBtn").textContent=project.showGuides?"Hide Guides":"Show Guides";undoStack=[];redoStack=[];setState(project)}
async function refreshRecent(){const list=$("recentGrid");try{const items=await allProjects();$("recentCount").textContent=items.length+" saved on this device";if(!items.length){list.innerHTML='<div class="empty-state">No saved projects yet. Create a project or upload a photo to get started.</div>';return}list.replaceChildren();items.slice(0,8).forEach(item=>{const card=document.createElement("article");card.className="recent-card";const thumb=document.createElement("div");thumb.className="recent-thumb";if(item.thumbnail){const img=document.createElement("img");img.src=URL.createObjectURL(item.thumbnail);img.alt="";thumb.append(img)}else thumb.textContent="🖼️";const info=document.createElement("div");info.className="recent-info";const title=document.createElement("strong");title.textContent=item.name||"Untitled";const date=document.createElement("small");date.textContent=new Date(item.updatedAt||Date.now()).toLocaleString();const buttons=document.createElement("div");buttons.className="recent-buttons";const open=document.createElement("button");open.className="btn small primary";open.textContent="Open";open.addEventListener("click",()=>openExisting(item.id));const rename=document.createElement("button");rename.className="btn small";rename.textContent="Rename";rename.addEventListener("click",()=>openRenameModal(item));const copy=document.createElement("button");copy.className="btn small";copy.textContent="Duplicate";copy.addEventListener("click",()=>duplicateProject(item.id));const del=document.createElement("button");del.className="btn small";del.textContent="Delete";del.addEventListener("click",()=>openDeleteProjectModal(item));buttons.append(open,rename,copy,del);info.append(title,date,buttons);card.append(thumb,info);list.append(card)})}catch(e){list.innerHTML='<div class="empty-state">Project storage is unavailable in this browser.</div>'}}
function openTemplatePicker(){if(state){toast("Templates are chosen when starting a new project. Go back to Projects first.");return}$("templatePickerModal").classList.remove("hidden")}
function closeTemplatePicker(){$("templatePickerModal").classList.add("hidden")}
function openMobilePreview(){if(!state)return;render().then(()=>$("mobilePreviewModal").classList.remove("hidden"))}
function closeMobilePreview(){$("mobilePreviewModal").classList.add("hidden")}
function openNameModal(){nameModalMode="create";nameModalProjectId=null;$("nameModalTitle").textContent="Name your project";$("nameModalDescription").textContent="Choose a name that will help you find this project later.";$("confirmName").textContent="Create Project";$("nameModal").classList.remove("hidden");$("projectNameInput").focus();$("projectNameInput").select()}
function openRenameModal(project){nameModalMode="rename";nameModalProjectId=project.id;$("nameModalTitle").textContent="Rename project";$("nameModalDescription").textContent="Give this saved project a new name.";$("confirmName").textContent="Save Name";$("projectNameInput").value=project.name||"Untitled Photo Project";$("nameModal").classList.remove("hidden");$("projectNameInput").focus();$("projectNameInput").select()}
async function duplicateProject(projectId){try{const original=await getProject(projectId);if(!original){toast("This project is not available for this account.");return}const copy=clone(original);copy.id=id();copy.name=((original.name||"Untitled Photo Project")+" Copy").slice(0,70);copy.createdAt=Date.now();copy.updatedAt=Date.now();await putProject(copy);await refreshRecent();toast("Project duplicated on this device.")}catch(error){toast("Could not duplicate project: "+(error.message||"Please try again."))}}
function createCanvas(){const s=baseState("New Photo Project",1280,720,"#ffffff");s.originalSnapshot=makeOriginalSnapshot(s);$("projectNameInput").value=s.name;pendingProject=s;openNameModal()}
let pendingProject=null;
function makeProjectFromImage(file){if(!file||!file.type.startsWith("image/")){toast("Please choose an image file.");return}const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const max=2400,scale=Math.min(1,max/Math.max(img.width,img.height));const w=Math.max(100,Math.round(img.width*scale)),h=Math.max(100,Math.round(img.height*scale));const s=baseState(file.name.replace(/\.[^.]+$/,"")||"Photo Project",w,h,"#ffffff");s.layers.push(imageLayer(file,file.name||"Original Photo",w,h));s.selectedLayerId=s.layers[0].id;s.originalSnapshot=makeOriginalSnapshot(s);pendingProject=s;$("projectNameInput").value=s.name;openNameModal()};img.onerror=()=>toast("This image could not be opened.");img.src=reader.result};reader.readAsDataURL(file)}
function addImageToCurrentProject(file){if(!state||!file||!file.type.startsWith("image/"))return;const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{URL.revokeObjectURL(url);const scale=Math.min(1,(state.width*.72)/img.width,(state.height*.72)/img.height);const w=Math.max(1,img.width*scale),h=Math.max(1,img.height*scale);pushHistory();const layer=imageLayer(file,file.name||"Image Layer",w,h);layer.x=(state.width-w)/2;layer.y=(state.height-h)/2;state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;setActiveTool("selectLayer");render().then(scheduleSave)};img.onerror=()=>{URL.revokeObjectURL(url);toast("This image could not be opened.")};img.src=url}
function setLayerSelection(ids,activeId=ids.at(-1)||null){
 if(!state)return;
 const valid=new Set(state.layers.map(layer=>layer.id));
 selectedLayerIds=new Set(ids.filter(layerId=>valid.has(layerId)));
 selectedId=activeId&&selectedLayerIds.has(activeId)?activeId:(selectedLayerIds.values().next().value||null);
 state.selectedLayerId=selectedId;lastLayerClickId=selectedId;updateLayerList();updateProperties();updateTransformOverlay();
}
function clearLayerSelection(){if(!state)return;setLayerSelection([],null)}
function updateLayerList(){
 const list=$("layerList");list.replaceChildren();if(!state)return;
 const validIds=new Set(state.layers.map(layer=>layer.id));selectedLayerIds=new Set([...selectedLayerIds].filter(layerId=>validIds.has(layerId)));if(selectedId&&!selectedLayerIds.has(selectedId))selectedLayerIds=new Set([selectedId]);
 const layers=[...state.layers].reverse(),groups=Array.isArray(state.layerGroups)?state.layerGroups:[];
 const groupById=new Map(groups.map(group=>[group.id,group])),emitted=new Set();
 const createLayerRow=(layer,depth=0)=>{
  const row=document.createElement("div");
  row.className="layer-row"+(layer.id===selectedId?" selected":"")+(selectedLayerIds.has(layer.id)?" multi-selected":"");
  row.style.marginLeft=depth?"16px":"0";
  row.draggable=true;
  row.addEventListener("dragstart",e=>{
   if(e.target.closest("button")){e.preventDefault();return}
   draggedLayerId=layer.id;row.classList.add("dragging");
   e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",layer.id);
  });
  row.addEventListener("dragover",e=>{
   if(!draggedLayerId||draggedLayerId===layer.id)return;
   e.preventDefault();e.dataTransfer.dropEffect="move";
   row.classList.remove("drop-before","drop-after");
   const rect=row.getBoundingClientRect();
   row.classList.add(e.clientY<rect.top+rect.height/2?"drop-before":"drop-after");
  });
  row.addEventListener("dragleave",()=>row.classList.remove("drop-before","drop-after"));
  row.addEventListener("drop",e=>{
   e.preventDefault();e.stopPropagation();
   const sourceId=draggedLayerId||e.dataTransfer.getData("text/plain");
   const rect=row.getBoundingClientRect(),placement=e.clientY<rect.top+rect.height/2?"above":"below";
   clearLayerDragIndicators();draggedLayerId=null;reorderLayerBetween(sourceId,layer.id,placement);
  });
  row.addEventListener("dragend",()=>{draggedLayerId=null;clearLayerDragIndicators()});
  row.addEventListener("click",e=>{
   const order=layers.map(item=>item.id);
   if(e.ctrlKey||e.metaKey){
    const next=new Set(selectedLayerIds);
    if(next.has(layer.id))next.delete(layer.id);else next.add(layer.id);
    selectedLayerIds=next;selectedId=next.has(layer.id)?layer.id:[...next].at(-1)||null;
   }else if(e.shiftKey&&lastLayerClickId&&order.includes(lastLayerClickId)){
    const first=order.indexOf(lastLayerClickId),last=order.indexOf(layer.id),start=Math.min(first,last),end=Math.max(first,last);
    selectedLayerIds=new Set(order.slice(start,end+1));selectedId=layer.id;
   }else{selectedLayerIds=new Set([layer.id]);selectedId=layer.id}
   state.selectedLayerId=selectedId;lastLayerClickId=layer.id;updateLayerList();updateProperties();updateTransformOverlay();
  });
  const eye=document.createElement("button");eye.className="layer-eye";eye.textContent=layer.visible?"◉":"○";eye.title="Show or hide";
  eye.addEventListener("click",e=>{e.stopPropagation();pushHistory();layer.visible=!layer.visible;render();scheduleSave()});
  const type=document.createElement("span");type.className="layer-type";type.textContent=layer.type==="text"?"T":layer.type==="image"?"▧":layer.type==="paint"?"✎":layer.type==="gradient"?"◩":layer.type==="frame"?"▣":layer.type==="line"?"／":"◇";
  const name=document.createElement("span");name.className="layer-name";name.textContent=layer.name||layer.type;
  row.append(eye,type,name);list.append(row);
 };
 for(const layer of layers){
  const group=layer.groupId?groupById.get(layer.groupId):null;
  if(!group){createLayerRow(layer);continue}
  if(emitted.has(group.id))continue;
  emitted.add(group.id);
  const members=layers.filter(item=>item.groupId===group.id);
  const header=document.createElement("div");header.className="layer-group-row"+(members.length&&members.every(item=>selectedLayerIds.has(item.id))?" active":"");
  const toggle=document.createElement("button");toggle.className="layer-group-toggle";toggle.type="button";toggle.textContent=group.collapsed?"▸":"▾";toggle.title=group.collapsed?"Expand group":"Collapse group";
  toggle.addEventListener("click",e=>{e.stopPropagation();group.collapsed=!group.collapsed;updateLayerList();scheduleSave()});
  const label=document.createElement("span");label.className="layer-group-name";label.textContent=group.name||"Layer Group";
  const count=document.createElement("span");count.className="layer-group-count";count.textContent=members.length+" layers";
  header.addEventListener("click",()=>setLayerSelection(members.map(item=>item.id),members[0]?.id||null));
  header.append(toggle,label,count);list.append(header);
  if(!group.collapsed)members.forEach(member=>createLayerRow(member,1));
 }
 const groupBtn=$("groupSelectedBtn"),ungroupBtn=$("ungroupLayersBtn");
 if(groupBtn)groupBtn.disabled=selectedLayerIds.size<2;
 if(ungroupBtn)ungroupBtn.disabled=!state.layers.some(layer=>selectedLayerIds.has(layer.id)&&!!layer.groupId);
}
function clearLayerDragIndicators(){
 document.querySelectorAll(".layer-row.dragging,.layer-row.drop-before,.layer-row.drop-after").forEach(row=>row.classList.remove("dragging","drop-before","drop-after"));
}
function reorderLayerBetween(sourceId,targetId,placement){
 if(!state||!sourceId||!targetId||sourceId===targetId)return;
 const sourceIndex=state.layers.findIndex(layer=>layer.id===sourceId),targetIndex=state.layers.findIndex(layer=>layer.id===targetId);
 if(sourceIndex<0||targetIndex<0)return;
 const moving=state.layers[sourceIndex],target=state.layers[targetIndex];
 if(!moving||!target)return;
 const previousGroupId=moving.groupId||null,nextGroupId=target.groupId||null;
 pushHistory();state.layers.splice(sourceIndex,1);
 const nextTargetIndex=state.layers.findIndex(layer=>layer.id===targetId);
 const insertAt=placement==="above"?nextTargetIndex+1:nextTargetIndex;
 state.layers.splice(Math.max(0,insertAt),0,moving);
 if(nextGroupId)moving.groupId=nextGroupId;else delete moving.groupId;
 if(previousGroupId&&previousGroupId!==nextGroupId)state.layerGroups=(state.layerGroups||[]).filter(group=>state.layers.some(layer=>layer.groupId===group.id));
 selectedId=moving.id;selectedLayerIds=new Set([moving.id]);state.selectedLayerId=selectedId;lastLayerClickId=selectedId;
 render().then(scheduleSave);toast((moving.name||"Layer")+" moved "+(placement==="above"?"above ":"below ")+(target.name||"the selected layer")+".");
}
function groupSelectedLayers(){
 if(!state)return;
 const ids=[...selectedLayerIds].filter(layerId=>state.layers.some(layer=>layer.id===layerId));
 if(ids.length<2){toast("Select at least 2 layers to create a group.");return}
 pushHistory();
 const number=(state.layerGroups?.length||0)+1,group={id:id(),name:"Group "+number,collapsed:false};
 state.layerGroups=state.layerGroups||[];state.layerGroups.push(group);
 ids.forEach(layerId=>{const layer=state.layers.find(item=>item.id===layerId);if(layer){delete layer.groupId;layer.groupId=group.id}});state.layerGroups=state.layerGroups.filter(item=>state.layers.some(layer=>layer.groupId===item.id));
 selectedLayerIds=new Set(ids);selectedId=[...state.layers].reverse().find(layer=>selectedLayerIds.has(layer.id))?.id||ids[0];state.selectedLayerId=selectedId;
 render().then(scheduleSave);toast(ids.length+" layers grouped successfully.");
}
function ungroupSelectedLayers(){
 if(!state)return;
 const groupIds=new Set(state.layers.filter(layer=>selectedLayerIds.has(layer.id)&&layer.groupId).map(layer=>layer.groupId));
 if(!groupIds.size){toast("Select a layer inside a group first.");return}
 pushHistory();
 state.layers.forEach(layer=>{if(groupIds.has(layer.groupId))delete layer.groupId});
 state.layerGroups=(state.layerGroups||[]).filter(group=>!groupIds.has(group.id));
 render().then(scheduleSave);toast("The selected group has been ungrouped.");
}
function updateProperties(){
 const layer=selected(),targets=selectedTargets(),multi=targets.length>1,bounds=multi?selectedBounds(targets):null;$("noSelection").classList.toggle("hidden",!layer);$("selectedProperties").classList.toggle("hidden",!layer);if(!layer)return;
 $("layerName").value=multi?"Group ("+targets.length+" layers)":(layer.name||"");
 const opacity=multi?targets.reduce((sum,item)=>sum+(Number(item.opacity??100)),0)/targets.length:(layer.opacity??100);$("layerOpacity").value=Math.round(opacity);$("opacityValue").textContent=Math.round(opacity)+"%";
 $("layerRotation").value=layer.rotation||0;$("rotationValue").textContent=(layer.rotation||0)+"°";
 $("layerX").value=Math.round(bounds?bounds.x:layer.x);$("layerY").value=Math.round(bounds?bounds.y:layer.y);$("layerWidth").value=Math.round(bounds?bounds.w:layer.w);$("layerHeight").value=Math.round(bounds?bounds.h:layer.h);
 $("layerSkewX").value=layer.skewX||0;$("skewXValue").textContent=(layer.skewX||0)+"°";$("layerSkewY").value=layer.skewY||0;$("skewYValue").textContent=(layer.skewY||0)+"°";
 const warp=layer.perspective||{};
 for(const [corner,short] of [["tl","TL"],["tr","TR"],["br","BR"],["bl","BL"]])for(const axis of ["x","y"]){const key="warp"+short+axis.toUpperCase(),value=Number(warp[corner]?.[axis])||0;$(key).value=value;$(key+"Value").textContent=value+"%"}
 const isText=targets.length?targets.every(item=>item.type==="text"):layer.type==="text",isShape=targets.length?targets.every(item=>["shape","line","frame"].includes(item.type)):["shape","line","frame"].includes(layer.type);
 ["textSettings","fontSettings","fontSizeSettings","colorSettings","textStyleSettings","textStyleToggles","textOutlineSettings","textOutlineWidthSettings"].forEach(key=>$(key).classList.toggle("hidden",!isText));
 $("shapeSettings").classList.toggle("hidden",!isShape);
 if(isShape)$("layerShapeColor").value=layer.color||"#9b6cff";
 if(isText){
  $("layerText").value=layer.text||"";$("fontSize").value=layer.fontSize||64;$("fontFamily").value=layer.fontFamily||"Arial";$("textColor").value=layer.color||"#ffffff";
  $("textAlign").value=layer.align||"left";$("textBold").checked=layer.bold!==false;$("textItalic").checked=!!layer.italic;$("textShadow").checked=layer.shadow!==false;
  $("textOutlineColor").value=layer.outlineColor||"#000000";$("textOutlineWidth").value=layer.outlineWidth||0;
 }
}
function updateTransformOverlay(){
 const overlay=$("transformOverlay");if(!overlay)return;
 const layer=selected();
 if(!state||!layer||!["move","selectLayer"].includes(activeTool)||!["image","text","shape","line","frame","gradient"].includes(layer.type)||!Number.isFinite(layer.x)||!Number.isFinite(layer.y)||!Number.isFinite(layer.w)||!Number.isFinite(layer.h)){
  overlay.classList.add("hidden");return;
 }
 const rect=canvas.getBoundingClientRect(),scaleX=rect.width/Math.max(1,state.width),scaleY=rect.height/Math.max(1,state.height);
 overlay.style.left=(layer.x*scaleX)+"px";overlay.style.top=(layer.y*scaleY)+"px";
 overlay.style.width=Math.max(8,layer.w*scaleX)+"px";overlay.style.height=Math.max(8,layer.h*scaleY)+"px";
 overlay.style.transform="rotate("+(Number(layer.rotation)||0)+"deg)";
 overlay.classList.remove("hidden");
}
function addText(){if(!state)return;pushHistory();const layer={id:id(),type:"text",name:"Text Layer",text:"Your Text",x:state.width*.12,y:state.height*.5,w:state.width*.76,h:90,fontSize:Math.max(28,Math.round(state.width*.055)),fontFamily:"Arial",bold:true,italic:false,shadow:true,outlineColor:"#000000",outlineWidth:0,color:"#ffffff",opacity:100,rotation:0,visible:true,align:"left"};state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;render().then(scheduleSave)}
function addShape(){if(!state)return;pushHistory();const layer={id:id(),type:"shape",name:"Shape",shapeType:$("shapeType").value,x:state.width*.3,y:state.height*.35,w:state.width*.4,h:state.height*.18,color:$("shapeColor").value||"#9b6cff",opacity:75,rotation:0,visible:true};state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;render().then(scheduleSave)}
function addGradientLayer(){
 if(!state)return;
 pushHistory();
 const layer={id:id(),type:"gradient",name:"Gradient",x:0,y:0,w:state.width,h:state.height,fromColor:$("gradientFromColor").value||"#ff3b9d",toColor:$("gradientToColor").value||"#4f46e5",opacity:Math.max(5,Math.min(100,Number($("gradientOpacity").value)||40)),rotation:0,visible:true};
 const targetIndex=state.layers.findIndex(item=>item.id===selectedId);
 if(targetIndex>=0)state.layers.splice(targetIndex+1,0,layer);else state.layers.push(layer);
 selectedId=layer.id;state.selectedLayerId=selectedId;
 render().then(scheduleSave);toast("Gradient added above the selected layer. Adjust its opacity or move it in Layers.");
}
function addLine(){if(!state)return;pushHistory();const layer={id:id(),type:"line",name:"Line",x:state.width*.3,y:state.height*.3,w:state.width*.4,h:state.height*.4,color:$("shapeColor").value||"#9b6cff",lineWidth:Math.max(2,Number($("shapeStrokeWidth").value)||12),opacity:100,rotation:0,visible:true};state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;render().then(scheduleSave)}
function addArrow(){if(!state)return;pushHistory();const layer={id:id(),type:"shape",name:"Arrow",shapeType:"arrow",x:state.width*.3,y:state.height*.38,w:state.width*.4,h:state.height*.24,color:$("shapeColor").value||"#9b6cff",opacity:100,rotation:0,visible:true};state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;render().then(scheduleSave)}
function addFrame(){if(!state)return;pushHistory();const layer={id:id(),type:"frame",name:"Frame Border",x:0,y:0,w:state.width,h:state.height,color:$("shapeColor").value||"#9b6cff",lineWidth:Math.max(2,Math.min(100,Number($("shapeStrokeWidth").value)||12)),opacity:100,rotation:0,visible:true};state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;render().then(scheduleSave)}
function addSticker(){if(!state)return;pushHistory();const glyph=$("stickerChoice").value||"⭐";const layer={id:id(),type:"text",name:"Sticker",text:glyph,x:state.width*.32,y:state.height*.30,w:state.width*.36,h:state.height*.4,fontSize:Math.round(Math.min(state.width,state.height)*.27),fontFamily:"Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, Arial",bold:true,italic:false,shadow:true,color:"#ffffff",opacity:100,rotation:0,visible:true,align:"center"};state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;render().then(scheduleSave)}
function setActiveTool(tool){
 const ids={move:"moveToolTop",selectLayer:"moveToolTop",select:"toolSelect",lasso:"toolLasso",magicWand:"toolMagicWand",quickSelect:"toolQuickSelect",ellipseSelect:"toolEllipseSelect",brush:"toolBrush",eraser:"toolEraser",clone:"toolClone",eyedropper:"toolEyedropper",healing:"toolHealing",fill:"toolFill",crop:"cropBtn"};
 if(activeTool!==tool){cloneSource=null;cloneGesture=null;if(activePointerMode==="clonePending")activePointerMode=null}
 const exitingCrop=activeTool==="crop"&&tool!=="crop";if(exitingCrop){cropRect=null;cropStart=null;$("cropModal")?.classList.add("hidden")}
 // Image-editing and pixel-selection tools should always start on a usable photo layer.
 const imageTargetTools=new Set(["select","lasso","magicWand","quickSelect","ellipseSelect","brush","eraser","clone","eyedropper","healing","fill","crop"]);
 if(state&&imageTargetTools.has(tool)){
  const current=selected();
  const target=current?.type==="image"&&current.visible!==false?current:[...state.layers].reverse().find(layer=>layer.type==="image"&&layer.visible!==false);
  if(target){selectedId=target.id;selectedLayerIds=new Set([target.id]);state.selectedLayerId=target.id;lastLayerClickId=target.id;}
  else{selectedId=null;selectedLayerIds.clear();state.selectedLayerId=null;}
  updateLayerList();updateProperties();updateTransformOverlay();
 }
 activeTool=tool;Object.values(ids).forEach(id=>$(id)?.classList.remove("active"));$(ids[tool])?.classList.add("active");
 canvas.style.cursor=tool==="move"||tool==="selectLayer"?"default":tool==="clone"||tool==="healing"?"copy":"crosshair";
 if(tool==="crop")toast("Drag over the area you want to remove. Everything outside the selection will stay.");
 if(tool==="clone")toast("Alt-click a clean area on one photo to set the source. Select another image layer, then drag to paint from that source.");
 if(tool==="healing")toast("Alt-click a clean area on the selected photo, then drag over the mark to repair it.");
 if(tool==="eyedropper")toast("Click any visible canvas color to sample it.");
 if(tool==="fill")toast("Click a connected colour area to fill it. Adjust Paint Bucket tolerance for larger or smaller regions.");
 if(tool==="magicWand")toast("Click an area to select connected pixels of a similar color.");
 if(tool==="lasso"||tool==="ellipseSelect"||tool==="select")toast("Drag on the canvas to create a selection.");
 if(tool==="quickSelect")toast("Paint over the area to grow a selection.");
 if(exitingCrop&&state)updateSelectionOverlay();updateTransformOverlay();
}
function clearSelection(showMessage=true){selectionRect=null;selectionMask=null;selectionPoints=[];selectionMode="rect";updateSelectionOverlay();if(showMessage)toast("Selection cleared.")}
function updateSelectionOverlay(){const overlay=$("selectionOverlayCanvas");if(!overlay||!state)return;const scale=Math.min(1,1100/state.width,850/state.height);overlay.width=Math.max(1,Math.round(state.width*scale));overlay.height=Math.max(1,Math.round(state.height*scale));overlay.style.width=canvas.style.width||state.width+"px";overlay.style.height=canvas.style.height||state.height+"px";const oc=overlay.getContext("2d");oc.clearRect(0,0,overlay.width,overlay.height);if(selectionMask){const img=oc.createImageData(overlay.width,overlay.height),d=img.data;for(let y=0;y<overlay.height;y++)for(let x=0;x<overlay.width;x++){const sy=Math.min(state.height-1,Math.floor(y/scale)),sx=Math.min(state.width-1,Math.floor(x/scale)),index=sy*state.width+sx;if(!selectionMask[index])continue;const at=(y*overlay.width+x)*4,edge=sx===0||sy===0||sx===state.width-1||sy===state.height-1||!selectionMask[index-1]||!selectionMask[index+1]||!selectionMask[index-state.width]||!selectionMask[index+state.width];d[at]=edge?255:82;d[at+1]=edge?255:142;d[at+2]=255;d[at+3]=edge?210:48}oc.putImageData(img,0,0)}else if(selectionPoints.length>1){oc.save();oc.scale(scale,scale);oc.strokeStyle="#fff";oc.lineWidth=2/scale;oc.setLineDash([8/scale,5/scale]);oc.beginPath();oc.moveTo(selectionPoints[0].x,selectionPoints[0].y);selectionPoints.slice(1).forEach(p=>oc.lineTo(p.x,p.y));oc.stroke();oc.restore()}else if(selectionRect){oc.save();oc.scale(scale,scale);oc.strokeStyle="#fff";oc.lineWidth=2/scale;oc.setLineDash([8/scale,5/scale]);oc.strokeRect(selectionRect.x,selectionRect.y,selectionRect.w,selectionRect.h);oc.restore()}if(state.showGuides){oc.save();oc.scale(scale,scale);oc.strokeStyle="rgba(255,255,255,.86)";oc.lineWidth=2/scale;oc.setLineDash([12/scale,8/scale]);const mx=state.width*.1,my=state.height*.1;oc.strokeRect(mx,my,state.width-2*mx,state.height-2*my);oc.strokeStyle="rgba(255,255,255,.35)";oc.lineWidth=1/scale;oc.setLineDash([6/scale,7/scale]);oc.beginPath();oc.moveTo(state.width/3,0);oc.lineTo(state.width/3,state.height);oc.moveTo(state.width*2/3,0);oc.lineTo(state.width*2/3,state.height);oc.moveTo(0,state.height/3);oc.lineTo(state.width,state.height/3);oc.moveTo(0,state.height*2/3);oc.lineTo(state.width,state.height*2/3);oc.stroke();oc.restore()}if(activeTool==="crop"&&cropRect){oc.save();oc.scale(scale,scale);oc.fillStyle="rgba(4,4,12,.62)";oc.fillRect(cropRect.x,cropRect.y,cropRect.w,cropRect.h);oc.strokeStyle="#fff";oc.lineWidth=2/scale;oc.setLineDash([9/scale,5/scale]);oc.strokeRect(cropRect.x,cropRect.y,cropRect.w,cropRect.h);oc.setLineDash([]);oc.strokeStyle="rgba(255,255,255,.48)";oc.lineWidth=1/scale;oc.beginPath();oc.moveTo(cropRect.x+cropRect.w/3,cropRect.y);oc.lineTo(cropRect.x+cropRect.w/3,cropRect.y+cropRect.h);oc.moveTo(cropRect.x+cropRect.w*2/3,cropRect.y);oc.lineTo(cropRect.x+cropRect.w*2/3,cropRect.y+cropRect.h);oc.moveTo(cropRect.x,cropRect.y+cropRect.h/3);oc.lineTo(cropRect.x+cropRect.w,cropRect.y+cropRect.h/3);oc.moveTo(cropRect.x,cropRect.y+cropRect.h*2/3);oc.lineTo(cropRect.x+cropRect.w,cropRect.y+cropRect.h*2/3);oc.stroke();oc.restore()}$("selectionOutline").classList.add("hidden");syncSelectionActions()}
function ensurePaintLayer(){let layer=state.layers.find(item=>item.id===paintLayerId&&item.type==="paint");if(!layer){layer={id:id(),type:"paint",name:"Brush & Eraser",strokes:[],opacity:100,visible:true,x:0,y:0,w:state.width,h:state.height};state.layers.push(layer);paintLayerId=layer.id}return layer}
function readBrushColor(){const value=String($("brushColor").value||"").trim();return /^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():"#ff3b9d"}
function beginPaint(point,tool){
 const previousSelectedId=selectedId,existing=state.layers.find(item=>item.id===paintLayerId&&item.type==="paint");
 const layer=ensurePaintLayer(),oldIndex=state.layers.indexOf(layer);
 pushPaintStrokeHistory(layer,!existing,oldIndex,previousSelectedId);
 // Keep an existing paint layer at its user-defined stack position. Starting a
 // new brush/eraser stroke must not silently move it above text or image layers.
 selectedId=layer.id;state.selectedLayerId=layer.id;
 activeStroke={tool,points:[point],size:Number($("brushSize").value)||24,color:readBrushColor(),opacity:Number($("brushOpacity").value)||100};
 layer.strokes.push(activeStroke);activePointerMode="paint";livePaintRasterState=null;render(true);
}
function finishPaint(){
 if(activeStroke){
  const layer=state.layers.find(item=>item.id===paintLayerId&&item.type==="paint");
  if(livePaintRasterState&&livePaintRasterState.stroke===activeStroke)extendLivePaintRaster();
  const cached=layer&&layerRasterCache.get(layer);
  if(cached&&livePaintRasterState&&cached.canvas===livePaintRasterState.canvas){
   cached.signature=paintLayerSignature(layer);layerRasterCache.set(layer,cached);
  }
  const finishedTool=activeStroke.tool;
  activeStroke=null;livePaintRasterState=null;
  if(finishedTool==="clone"||finishedTool==="healing")paintLayerId=null;
  render().then(scheduleSave);
 }
 activePointerMode=null;
}
function bucketFill(point){
 if(!state)return;
 const width=canvas.width,height=canvas.height,total=width*height;
 if(total>4500000){toast("Paint Bucket is limited to 4.5 megapixels for safe memory use. Resize the canvas smaller first.");return}
 const startX=Math.max(0,Math.min(width-1,Math.floor(point.x))),startY=Math.max(0,Math.min(height-1,Math.floor(point.y)));
 const startIndex=startY*width+startX;
 if(selectionMask&&!selectionMask[startIndex]){toast("Click inside the active selection to fill it.");return}
 if(!selectionMask&&selectionRect){
  const sx=Math.min(selectionRect.x,selectionRect.x+selectionRect.w),sy=Math.min(selectionRect.y,selectionRect.y+selectionRect.h);
  if(startX<sx||startX>sx+Math.abs(selectionRect.w)||startY<sy||startY>sy+Math.abs(selectionRect.h)){toast("Click inside the active selection to fill it.");return}
 }
 let source;
 try{source=ctx.getImageData(0,0,width,height).data}catch(error){toast("Could not read the canvas pixels for Paint Bucket.");return}
 const base=(startIndex*4),baseR=source[base],baseG=source[base+1],baseB=source[base+2],baseA=source[base+3];
 const tolerance=Math.max(1,Math.min(100,Number($("fillTolerance").value)||28))*2.55;
 const hex=readBrushColor(),rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 const opacity=Math.max(5,Math.min(100,Number($("brushOpacity").value)||100));
 const pixels=new Uint8ClampedArray(total*4),visited=new Uint8Array(total),stack=new Uint32Array(total);
 let top=0,filled=0;stack[top++]=startIndex;visited[startIndex]=1;
 while(top){
  const index=stack[--top],offset=index*4;
  const x=index%width,y=(index/width)|0;
  if(selectionMask&&!selectionMask[index])continue;
  if(!selectionMask&&selectionRect){
   const sx=Math.min(selectionRect.x,selectionRect.x+selectionRect.w),sy=Math.min(selectionRect.y,selectionRect.y+selectionRect.h);
   if(x<sx||x>sx+Math.abs(selectionRect.w)||y<sy||y>sy+Math.abs(selectionRect.h))continue;
  }
  if(Math.abs(source[offset]-baseR)>tolerance||Math.abs(source[offset+1]-baseG)>tolerance||Math.abs(source[offset+2]-baseB)>tolerance||Math.abs(source[offset+3]-baseA)>tolerance)continue;
  pixels[offset]=rgb[0];pixels[offset+1]=rgb[1];pixels[offset+2]=rgb[2];pixels[offset+3]=Math.round(opacity*2.55);filled++;
  if(x>0&&!visited[index-1]){visited[index-1]=1;stack[top++]=index-1}
  if(x<width-1&&!visited[index+1]){visited[index+1]=1;stack[top++]=index+1}
  if(y>0&&!visited[index-width]){visited[index-width]=1;stack[top++]=index-width}
  if(y<height-1&&!visited[index+width]){visited[index+width]=1;stack[top++]=index+width}
 }
 if(!filled){toast("No matching area found. Try a higher Paint Bucket tolerance.");return}
 pushHistory();
 const layer={id:id(),type:"fill",name:"Paint Bucket Fill",pixels,opacity:100,visible:true,x:0,y:0,w:width,h:height};
 state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;
 render().then(scheduleSave);toast("Paint Bucket filled "+filled.toLocaleString()+" pixels on a new layer.");
}
function selectionBounds(){if(!selectionMask||!state)return null;let minX=state.width,minY=state.height,maxX=-1,maxY=-1;for(let y=0;y<state.height;y++)for(let x=0;x<state.width;x++)if(selectionMask[y*state.width+x]){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}return maxX<minX?null:{x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1}}
function makeSelectionMaskFromShape(type){if(!state||!selectionRect)return null;const total=state.width*state.height;if(total>24000000){toast("This canvas is too large for a full selection mask. Resize it smaller first.");return null}const off=document.createElement("canvas");off.width=state.width;off.height=state.height;const o=off.getContext("2d");o.fillStyle="#ffffff";const x=selectionRect.x,y=selectionRect.y,w=selectionRect.w,h=selectionRect.h;if(type==="ellipse"){o.beginPath();o.ellipse(x+w/2,y+h/2,Math.abs(w/2),Math.abs(h/2),0,0,Math.PI*2);o.fill()}else if(type==="lasso"){if(selectionPoints.length<3)return null;o.beginPath();o.moveTo(selectionPoints[0].x,selectionPoints[0].y);selectionPoints.slice(1).forEach(p=>o.lineTo(p.x,p.y));o.closePath();o.fill()}else{o.fillRect(Math.min(x,x+w),Math.min(y,y+h),Math.abs(w),Math.abs(h))}const data=o.getImageData(0,0,state.width,state.height).data,mask=new Uint8Array(total);for(let i=0,j=3;i<total;i++,j+=4)mask[i]=data[j]>0?1:0;return mask}
function rectSelectionBounds(){
 if(!state||!selectionRect)return null;
 const left=Math.max(0,Math.floor(Math.min(selectionRect.x,selectionRect.x+selectionRect.w)));
 const top=Math.max(0,Math.floor(Math.min(selectionRect.y,selectionRect.y+selectionRect.h)));
 const right=Math.min(state.width,Math.ceil(Math.max(selectionRect.x,selectionRect.x+selectionRect.w)));
 const bottom=Math.min(state.height,Math.ceil(Math.max(selectionRect.y,selectionRect.y+selectionRect.h)));
 if(right<=left||bottom<=top)return null;
 return{x:left,y:top,w:right-left,h:bottom-top};
}
function maskBounds(){const b=selectionMask?selectionBounds():rectSelectionBounds();if(b)selectionRect={x:b.x,y:b.y,w:b.w,h:b.h};return b}
function syncSelectionActions(){
 const has=!!selectionMask||!!rectSelectionBounds(),locked=!!state?.selectionLock;
 const status=$("selectionStatus"),lockStatus=$("selectionLockStatus"),lockButton=$("lockSelectionBtn"),unlockButton=$("unlockSelectionBtn");
 if(status)status.textContent=has?"Selection ready. Remove this area, make a patch copy, or edit only this area.":"No selection yet. Choose a selection tool and drag over the photo.";
 ["cropToSelection","patchFromSelection","clearSelection"].forEach(key=>{const button=$(key);if(button)button.disabled=!has});
 if(lockButton){lockButton.disabled=!has;lockButton.textContent=locked?"Update Locked Area":"Lock Edit Area"}
 if(unlockButton)unlockButton.disabled=!locked;
 if(lockStatus){lockStatus.classList.toggle("active",locked);lockStatus.textContent=locked?"Protection ON: every tool and adjustment is visible only inside the locked area. Make a new selection and lock it again to change the protected area. Unlocking can reveal hidden edits outside the area.": "Select an area to automatically protect everything outside it while editing."}
}
async function lockSelectionToActiveArea(){
 if(!state)return;
 const total=state.width*state.height;
 if(total>4500000){toast("Selection protection supports up to 4.5 megapixels. Resize this project smaller first.");return}
 let mask=selectionMask?selectionMask.slice():makeSelectionMaskFromShape(selectionMode||"rect");
 if(!mask||mask.length!==total){toast("Make a valid selection first, then lock the edit area.");return}
 let selectedPixels=0;for(let i=0;i<mask.length;i++)if(mask[i])selectedPixels++;
 if(!selectedPixels){toast("The selection is empty. Select an area first.");return}
 try{
  await render();
  const baseBlob=await canvasToBlobSafe(canvas,"image/png");
  pushHistory();
  state.selectionLock={width:state.width,height:state.height,mask,baseBlob,createdAt:Date.now()};
  selectionProtectionCache=null;
  await render();scheduleSave();syncSelectionActions();
  toast("Edit-area protection is ON. Changes outside the selected area will stay hidden.");
 }catch(error){toast("Could not lock this selection: "+(error?.message||"Please try again."))}
}
function unlockSelectionProtection(){
 if(!state?.selectionLock)return;
 if(!confirm("Unlock area protection? Any edits made outside the locked area will become visible again."))return;
 pushHistory();delete state.selectionLock;selectionProtectionCache=null;syncSelectionActions();render().then(scheduleSave);toast("Area protection is off. The full project is editable again.");
}
async function applySelectionProtection(){
 const lock=state?.selectionLock;if(!lock?.baseBlob||!lock.mask)return;
 const width=canvas.width,height=canvas.height,total=width*height;
 if(total>4500000){return}
 if(!selectionProtectionCache||selectionProtectionCache.lock!==lock||selectionProtectionCache.width!==width||selectionProtectionCache.height!==height){
  const baseImage=await openBlob(lock.baseBlob),baseCanvas=document.createElement("canvas");baseCanvas.width=width;baseCanvas.height=height;
  const baseCtx=baseCanvas.getContext("2d",{willReadFrequently:true});baseCtx.drawImage(baseImage,0,0,width,height);
  const basePixels=baseCtx.getImageData(0,0,width,height).data,sourceMask=lock.mask,maskWidth=lock.width||width,maskHeight=lock.height||height,mask=new Uint8Array(total);
  if(sourceMask.length===total&&maskWidth===width&&maskHeight===height)mask.set(sourceMask);
  else for(let y=0;y<height;y++){const sy=Math.min(maskHeight-1,Math.floor(y*maskHeight/height)),row=sy*maskWidth;for(let x=0;x<width;x++)mask[y*width+x]=sourceMask[row+Math.min(maskWidth-1,Math.floor(x*maskWidth/width))]?1:0}
  selectionProtectionCache={lock,width,height,basePixels,mask};
 }
 const image=ctx.getImageData(0,0,width,height),pixels=image.data,base=selectionProtectionCache.basePixels,mask=selectionProtectionCache.mask;
 for(let i=0,p=0;i<total;i++,p+=4){if(!mask[i]){pixels[p]=base[p];pixels[p+1]=base[p+1];pixels[p+2]=base[p+2];pixels[p+3]=base[p+3]}}
 ctx.putImageData(image,0,0);
}
function addQuickSelectCircle(point){if(!state)return;const total=state.width*state.height;if(total>24000000){toast("Canvas is too large for selection masks.");activePointerMode=null;return}if(!selectionMask)selectionMask=new Uint8Array(total);const radius=Math.max(2,Number($("brushSize").value)||24),x0=Math.max(0,Math.floor(point.x-radius)),x1=Math.min(state.width-1,Math.ceil(point.x+radius)),y0=Math.max(0,Math.floor(point.y-radius)),y1=Math.min(state.height-1,Math.ceil(point.y+radius)),r2=radius*radius;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if((x-point.x)**2+(y-point.y)**2<=r2)selectionMask[y*state.width+x]=1;selectionMode="quick";maskBounds();updateSelectionOverlay()}
function magicWandSelect(point){if(!state)return;const w=state.width,h=state.height,total=w*h;if(total>8000000){toast("Magic Wand works on canvases up to 8 megapixels. Resize smaller to use it.");return}const image=ctx.getImageData(0,0,w,h).data,startX=Math.max(0,Math.min(w-1,Math.floor(point.x))),startY=Math.max(0,Math.min(h-1,Math.floor(point.y))),start=(startY*w+startX)*4,seed=[image[start],image[start+1],image[start+2]],tol=Number($("wandTolerance").value)||28,mask=new Uint8Array(total),queue=new Int32Array(total);let head=0,tail=0;const startIndex=startY*w+startX;queue[tail++]=startIndex;mask[startIndex]=1;while(head<tail){const index=queue[head++],x=index%w,y=(index/w)|0;const candidates=[x>0?index-1:-1,x<w-1?index+1:-1,y>0?index-w:-1,y<h-1?index+w:-1];for(const next of candidates){if(next<0||mask[next])continue;const p=next*4;if(Math.abs(image[p]-seed[0])<=tol*2.55&&Math.abs(image[p+1]-seed[1])<=tol*2.55&&Math.abs(image[p+2]-seed[2])<=tol*2.55){mask[next]=1;queue[tail++]=next}}}selectionMask=mask;selectionMode="magic";maskBounds();updateSelectionOverlay();syncSelectionActions();toast("Magic Wand selected "+tail.toLocaleString()+" connected pixels.");void lockSelectionToActiveArea()}
function invertSelection(){if(!state)return;const total=state.width*state.height;if(total>24000000){toast("Canvas is too large to invert this selection.");return}if(!selectionMask){if(!selectionRect){toast("First make a selection, then invert it.");return}selectionMask=makeSelectionMaskFromShape("rect");if(!selectionMask){toast("Could not invert this selection.");return}}for(let i=0;i<total;i++)selectionMask[i]=selectionMask[i]?0:1;maskBounds();updateSelectionOverlay();toast("Selection inverted.");void lockSelectionToActiveArea()}
async function selectionBlob(){const bounds=maskBounds();if(!bounds)return null;const {x,y,w,h}=bounds,out=document.createElement("canvas");out.width=w;out.height=h;const o=out.getContext("2d");o.drawImage(canvas,x,y,w,h,0,0,w,h);if(selectionMask){const maskCanvas=document.createElement("canvas");maskCanvas.width=w;maskCanvas.height=h;const mc=maskCanvas.getContext("2d"),img=mc.createImageData(w,h);for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){const at=(yy*w+xx)*4;img.data[at]=255;img.data[at+1]=255;img.data[at+2]=255;img.data[at+3]=selectionMask[(y+yy)*state.width+x+xx]?255:0}mc.putImageData(img,0,0);o.globalCompositeOperation="destination-in";o.drawImage(maskCanvas,0,0);o.globalCompositeOperation="source-over"}return await new Promise(resolve=>out.toBlob(resolve,"image/png"))}
async function createCutoutEntry(bounds,maskSelection){
 const width=Math.max(1,Math.round(bounds.w)),height=Math.max(1,Math.round(bounds.h));
 if(maskSelection&&width*height>4500000)throw new Error("This irregular selection is too large to remove safely. Use a smaller selection.");
 const maskCanvas=document.createElement("canvas");maskCanvas.width=width;maskCanvas.height=height;
 const maskContext=maskCanvas.getContext("2d",{willReadFrequently:true});if(!maskContext)throw new Error("Could not prepare the selected area.");
 if(maskSelection&&selectionMask){
  const pixels=maskContext.createImageData(width,height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const sourceIndex=(bounds.y+y)*state.width+bounds.x+x;
   if(selectionMask[sourceIndex]){const at=(y*width+x)*4;pixels.data[at]=255;pixels.data[at+1]=255;pixels.data[at+2]=255;pixels.data[at+3]=255}
  }
  maskContext.putImageData(pixels,0,0);
 }else{maskContext.fillStyle="#fff";maskContext.fillRect(0,0,width,height)}
 const blob=await new Promise(resolve=>maskCanvas.toBlob(resolve,"image/png"));
 if(!blob)throw new Error("Could not save the selected-area mask.");
 return{id:id(),type:"cutout",name:"Removed Area",visible:true,opacity:100,blob,x:Math.round(bounds.x),y:Math.round(bounds.y),w:width,h:height};
}
async function cropCurrentSelection(){
 if(!state)return;
 const bounds=maskBounds();
 if(!bounds){toast("First make a selection on the canvas.");return}
 if(bounds.w<2||bounds.h<2){toast("Choose a larger selection area.");return}
 try{
  const cutout=await createCutoutEntry(bounds,!!selectionMask);
  pushHistory();state.layers.push(cutout);
  delete state.selectionLock;selectionProtectionCache=null;clearSelection(false);setActiveTool("move");
  await render();scheduleSave();toast("Selected area removed. Everything outside it has been preserved. You can undo this.");
 }catch(error){toast("Could not remove this selection: "+(error.message||"Please try again."))}
}
async function createPatchFromSelection(){if(!state||(!selectionMask&&!selectionRect)){toast("First make a selection.");return}const bounds=maskBounds();if(!bounds){toast("The selection is empty.");return}const blob=await selectionBlob();if(!blob){toast("Could not create patch.");return}pushHistory();const layer=imageLayer(blob,"Patch Copy",bounds.w,bounds.h);layer.x=bounds.x;layer.y=bounds.y;state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;clearSelection(false);render().then(scheduleSave);toast("Masked Patch Copy added as a new movable layer.")}
async function setManualPatchSource(){if(!state||(!selectionMask&&!selectionRect)){toast("Select a clean source area first.");return}const bounds=maskBounds();if(!bounds){toast("The source selection is empty.");return}if(bounds.w*bounds.h>4500000){toast("Keep the source selection below 4.5 megapixels.");return}const blob=await selectionBlob();if(!blob){toast("Could not save this source area.");return}manualPatchSource={blob,width:bounds.w,height:bounds.h};clearSelection(false);toast("Patch source saved. Now select the area you want to repair.")}
async function applyManualSmartPatch(){if(!state||!manualPatchSource){toast("First select a clean area and click Set Patch Source.");return}if(!selectionMask&&!selectionRect){toast("Now select the area you want to repair.");return}if(!selectionMask)selectionMask=makeSelectionMaskFromShape("rect");const bounds=maskBounds();if(!bounds){toast("The target selection is empty.");return}if(bounds.w*bounds.h>4500000){toast("Keep the Smart Patch selection below 4.5 megapixels.");return}const source=await openBlob(manualPatchSource.blob),out=document.createElement("canvas");out.width=bounds.w;out.height=bounds.h;const oc=out.getContext("2d");oc.drawImage(source,0,0,source.width,source.height,0,0,bounds.w,bounds.h);const mask=document.createElement("canvas");mask.width=bounds.w;mask.height=bounds.h;const mc=mask.getContext("2d"),mi=mc.createImageData(bounds.w,bounds.h);for(let y=0;y<bounds.h;y++)for(let x=0;x<bounds.w;x++){const idx=(y*bounds.w+x)*4,selected=selectionMask[(bounds.y+y)*state.width+bounds.x+x];mi.data[idx]=255;mi.data[idx+1]=255;mi.data[idx+2]=255;mi.data[idx+3]=selected?255:0}mc.putImageData(mi,0,0);const soft=document.createElement("canvas");soft.width=bounds.w;soft.height=bounds.h;const sc=soft.getContext("2d");sc.filter="blur(7px)";sc.drawImage(mask,0,0);const feathered=document.createElement("canvas");feathered.width=bounds.w;feathered.height=bounds.h;const fc=feathered.getContext("2d");fc.drawImage(out,0,0);fc.globalCompositeOperation="destination-in";fc.drawImage(soft,0,0);const blob=await new Promise(resolve=>feathered.toBlob(resolve,"image/png"));if(!blob){toast("Could not create the blended patch.");return}pushHistory();const layer=imageLayer(blob,"Smart Patch Blend",bounds.w,bounds.h);layer.x=bounds.x;layer.y=bounds.y;state.layers.push(layer);selectedId=layer.id;state.selectedLayerId=selectedId;clearSelection(false);render().then(scheduleSave);toast("A feathered manual patch layer was added. You can move it or undo it.")}
const PHOTO_AI_MAX_INPUT_SIDE=768;
function photoAiStatus(message,isError=false){const el=$("photoAiStatus");el.textContent=message;el.style.color=isError?"#ff9c9c":"var(--muted,#b8accd)"}
function blobToDataUrl(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(reader.error||new Error("Could not read the image"));reader.readAsDataURL(blob)})}
function canvasToBlobSafe(source,type="image/png",quality){return new Promise((resolve,reject)=>source.toBlob(blob=>blob?resolve(blob):reject(new Error("Could not prepare the image for AI.")),type,quality))}
async function resizeBlobForPhotoAI(blob,maxSide=PHOTO_AI_MAX_INPUT_SIDE){
 const img=await openBlob(blob),scale=Math.min(1,maxSide/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height));
 const width=Math.max(1,Math.round((img.naturalWidth||img.width)*scale)),height=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));
 const out=document.createElement("canvas");out.width=width;out.height=height;const oc=out.getContext("2d",{alpha:false});
 oc.fillStyle="#ffffff";oc.fillRect(0,0,width,height);oc.drawImage(img,0,0,width,height);
 return canvasToBlobSafe(out,"image/jpeg",0.82);
}
async function copyPhotoAiPrompt(){
 const value=$("photoAiPrompt").value.trim();
 if(!value){photoAiStatus("Enter a prompt or click Improve Prompt first.",true);return}
 try{
  await navigator.clipboard.writeText(value);
  photoAiStatus("Improved prompt copied to the clipboard.");
 }catch(error){
  $("photoAiPrompt").focus();$("photoAiPrompt").select();
  photoAiStatus("Prompt selected. Press Ctrl+C to copy.");
 }
}
async function improvePhotoAiPrompt(){
 const prompt=$("photoAiPrompt").value.trim();if(!prompt){photoAiStatus("Enter your editing instructions first.",true);return}
 const button=$("improvePhotoAiPrompt");button.disabled=true;button.textContent="Improving...";
 try{await authReady;const result=await workerRequest({action:"photo_editor_prompt_writer",toolId:"photo-editor-ai",prompt});if(result.needsClarification&&result.question){photoAiStatus(result.question,true);return}if(!result.prompt)throw new Error("The AI prompt writer returned an empty response.");$("photoAiPrompt").value=result.prompt;photoAiStatus("Prompt improved. Copy it into another image editor, or use the manual editing tools here.")}
 catch(error){photoAiStatus(error.message||"The prompt could not be improved.",true)}
 finally{button.disabled=false;button.textContent="Improve Prompt"}
}
async function saveProjectImmediately(){
 if(!state)return;
 clearTimeout(saveTimer);saveTimer=null;
 state.updatedAt=Date.now();$("saveState").textContent="Saving…";
 const thumbnail=await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Could not create a project preview.")),"image/jpeg",.72));
 state.thumbnail=thumbnail;
 await putProject(state);
 $("saveState").textContent="✓ Auto-saved";
}
async function applyThumbnailCriticSuggestion(suggestion,accept,reject,reason){
 if(!state){reason.textContent="Project is no longer open. Open it again and retry.";return}
 const ranges={brightness:[0,200],contrast:[0,200],saturation:[0,200],exposure:[-100,100],temperature:[-100,100],sharpness:[0,100],vignette:[0,100],hue:[-180,180]};
 const defaults={brightness:100,contrast:100,saturation:100,exposure:0,temperature:0,sharpness:0,vignette:0,hue:0};
 const labels={brightness:"Brightness",contrast:"Contrast",saturation:"Saturation",exposure:"Exposure",temperature:"Temperature",sharpness:"Sharpness",vignette:"Vignette",hue:"Hue"};
 const safe={};
 for(const [key,value] of Object.entries(suggestion?.adjustment||{})){
  const range=ranges[key];if(range&&typeof value==="number"&&Number.isFinite(value)&&value>=range[0]&&value<=range[1])safe[key]=value;
 }
 if(!Object.keys(safe).length){accept.disabled=true;reason.textContent="This suggestion did not include any valid adjustment slider values. No image changes were made.";return}
 const changes=Object.fromEntries(Object.entries(safe).filter(([key,value])=>Math.abs(Number(state.adjust?.[key]??defaults[key])-value)>.01));
 if(!Object.keys(changes).length){accept.disabled=true;reason.textContent="These settings already have the same values. No further changes are needed.";return}
 const previous=Object.fromEntries(Object.keys(changes).map(key=>[key,state.adjust?.[key]??defaults[key]]));
 accept.disabled=true;reject.disabled=true;accept.textContent="Applying…";reason.textContent="Applying changes and saving this project…";
 pushHistory();
 try{
  if(compareMode){compareMode=false;$("beforeAfterBtn").classList.remove("primary")}
  Object.assign(state.adjust,changes);syncAdjustmentControls();
  await render();
  await saveProjectImmediately();
  accept.textContent="Applied & Saved";
  const applied=Object.entries(changes).map(([key,value])=>labels[key]+": "+value+(["brightness","contrast","saturation","vignette"].includes(key)?"%":key==="hue"?"°":"")).join(", ");
  reason.textContent="Applied and saved: "+applied+(state.selectionLock?" (Visible only inside your protected edit area.)":"")+".";
  toast("Thumbnail Critic changes applied and project saved.");
 }catch(error){
  Object.assign(state.adjust,previous);
  undoStack.pop();updateHistoryButtons();syncAdjustmentControls();
  try{await render()}catch(renderError){}
  accept.disabled=false;reject.disabled=false;accept.textContent="Apply & Save";
  reason.textContent="The save failed, so the changes have been reverted. "+String(error?.message||"Try again.");
  $("saveState").textContent="Save failed";
 }
}
function renderAiThumbnailCritic(result){
 const host=$("aiThumbnailCriticResults");host.replaceChildren();
 const summary=document.createElement("p");summary.className="muted";summary.style.cssText="font-size:11px;line-height:1.55;margin:0";
 summary.textContent=(result.score!==null&&result.score!==undefined?"Score: "+result.score+"/100. ":"")+(result.summary||"Analysis complete.");host.append(summary);
 const suggestions=Array.isArray(result.suggestions)?result.suggestions:[];
 if(!suggestions.length){const note=document.createElement("p");note.className="muted";note.style.fontSize="10px";note.textContent="No safe automatic adjustment suggestions were returned. Use the summary as manual guidance.";host.append(note);return}
 suggestions.forEach(suggestion=>{
  const card=document.createElement("div");card.style.cssText="border:1px solid var(--border,#392951);border-radius:10px;padding:9px;display:grid;gap:6px";
  const title=document.createElement("strong");title.style.fontSize="12px";title.textContent=suggestion.title||"Suggested improvement";
  const reason=document.createElement("p");reason.className="muted";reason.style.cssText="font-size:10px;line-height:1.45;margin:0";reason.textContent=suggestion.reason||"";
  const actions=document.createElement("div");actions.className="quick-actions";
  const accept=document.createElement("button");accept.className="btn small primary";accept.textContent="Apply & Save";
  const reject=document.createElement("button");reject.className="btn small";reject.textContent="Reject";
  accept.addEventListener("click",()=>applyThumbnailCriticSuggestion(suggestion,accept,reject,reason));
  reject.addEventListener("click",()=>{accept.disabled=true;reject.disabled=true;reject.textContent="Rejected";reason.textContent="The suggestion was rejected. No adjustments were applied."});
  actions.append(accept,reject);card.append(title,reason,actions);host.append(card);
 });
}
async function runAiThumbnailCritic(){
 if(!state){$("aiThumbnailCriticResults").textContent="Open a project before running the AI Thumbnail Critic.";return}
 const button=$("runAiThumbnailCritic"),host=$("aiThumbnailCriticResults");button.disabled=true;button.textContent="Analyzing...";
 try{
  await render();host.textContent="Analyzing thumbnail...";
  const raw=await canvasToBlobSafe(canvas,"image/png"),small=await resizeBlobForPhotoAI(raw,PHOTO_AI_MAX_INPUT_SIDE),imageBase64=await blobToDataUrl(small);
  await authReady;
  const payload={action:"photo_editor_thumbnail_critic",toolId:"photo-editor-ai",imageBase64,mimeType:small.type||"image/jpeg"};
  let result;
  try{
   result=await workerRequest(payload);
  }catch(firstError){
   const message=String(firstError?.message||"");
   const networkFailure=firstError instanceof TypeError||/failed to fetch|networkerror|load failed/i.test(message);
   if(!networkFailure)throw firstError;
   host.textContent="Retrying connection...";
   await new Promise(resolve=>setTimeout(resolve,850));
   try{result=await workerRequest(payload)}
   catch(retryError){retryError.connectionIssue=true;throw retryError}
  }
  renderAiThumbnailCritic(result);
 }catch(error){
  const message=String(error?.message||"");
  const networkFailure=error?.connectionIssue||error instanceof TypeError||/failed to fetch|networkerror|load failed/i.test(message);
  if(networkFailure){
   host.textContent="Could not connect to the TrivexaAI AI service. The automatic retry also failed. Refresh Photo Editor with Ctrl+F5 and try again. If the problem persists, check the Cloudflare Worker deployment or CORS configuration.";
  }else{
   const detail=[error?.message,error?.details,error?.code?("Code: "+error.code):"",error?.status?("HTTP "+error.status):""].filter(Boolean).join("\n");
   host.textContent=detail||"The AI Thumbnail Critic could not analyze the image.";
  }
 }
 finally{button.disabled=false;button.textContent="Analyze Current Design"}
}
function applyTransform(){const layer=selected(),targets=selectedTargets();if(!layer||!targets.length)return;const x=Number($("layerX").value),y=Number($("layerY").value),w=Number($("layerWidth").value),h=Number($("layerHeight").value);if(![x,y,w,h].every(Number.isFinite)||w<1||h<1){toast("Enter valid layer position and size values.");return}pushHistory();if(targets.length>1)applyGroupBoxTransform(targets,x,y,Math.min(6000,w),Math.min(6000,h));else{layer.x=x;layer.y=y;layer.w=Math.min(6000,w);layer.h=Math.min(6000,h)}render().then(scheduleSave)}
function centerSelectedLayer(){const targets=selectedTargets();if(!targets.length)return;const bounds=selectedBounds(targets),dx=(state.width-bounds.w)/2-bounds.x,dy=(state.height-bounds.h)/2-bounds.y;pushHistory();targets.forEach(layer=>{layer.x+=dx;layer.y+=dy});render().then(scheduleSave)}
function restoreOriginal(){if(!state||!state.originalSnapshot){toast("This project has no original snapshot to restore.");return}if(!confirm("Restore this project to its original photo and starting layers? Your current edits will be replaced."))return;pushHistory();const original=clone(state.originalSnapshot);state={...state,...original,updatedAt:Date.now(),originalSnapshot:clone(state.originalSnapshot)};delete state.selectionLock;selectionProtectionCache=null;state.layerGroups=[];state.layers.forEach(layer=>delete layer.groupId);state.selectedLayerId=state.layers.find(layer=>layer.type==="image")?.id||state.layers[0]?.id||null;selectedId=state.selectedLayerId;selectedLayerIds=new Set(selectedId?[selectedId]:[]);lastLayerClickId=selectedId;paintLayerId=state.layers.find(layer=>layer.type==="paint")?.id||null;cloneSource=null;cloneGesture=null;cropRect=null;cropStart=null;$("cropModal").classList.add("hidden");selectionRect=null;setActiveTool("move");activeStroke=null;activePointerMode=null;dragging=null;compareMode=false;$("backgroundColor").value=/^#[0-9a-f]{6}$/i.test(state.background||"")?state.background:"#ffffff";$("safeAreaGuidesBtn").textContent=state.showGuides?"Hide Guides":"Show Guides";if(autoFitZoom)fitZoom();render().then(scheduleSave);toast("Original project restored. Use Undo to bring back your edits.")}
function moveLayerOrder(direction){if(!state||!selectedId)return;const index=state.layers.findIndex(layer=>layer.id===selectedId),target=index+direction;if(index<0||target<0||target>=state.layers.length)return;pushHistory();const item=state.layers.splice(index,1)[0];state.layers.splice(target,0,item);render().then(scheduleSave);toast(direction>0?"Layer brought forward.":"Layer sent backward.")}
function undo(){
 if(!undoStack.length||!state)return;
 const entry=undoStack.pop();
 if(entry?.__historyType==="property"){
  const current=historyValue(entry);redoStack.push({...entry,value:current===undefined?undefined:clone(current)});
  setHistoryValue(entry,entry.value);
 }else if(entry?.__historyType==="paintStroke"){
  const layer=state.layers.find(item=>item.id===entry.layerId);
  if(layer){
   if(entry.createdLayer){
    const index=state.layers.indexOf(layer);state.layers.splice(index,1);
    redoStack.push({...entry,layer,index});
   }else{
    const removed=layer.strokes.splice(entry.previousCount);
    const currentIndex=state.layers.indexOf(layer);
    if(entry.previousLayerIndex>=0&&currentIndex!==entry.previousLayerIndex){
     state.layers.splice(currentIndex,1);state.layers.splice(Math.min(entry.previousLayerIndex,state.layers.length),0,layer);
    }
    redoStack.push({...entry,strokes:removed});
   }
  }
  selectedId=entry.previousSelectedId||null;state.selectedLayerId=selectedId;
 }else{
  redoStack.push(state);state=entry;selectedId=state.selectedLayerId;
 }
 compareMode=false;syncAdjustmentControls();render().then(scheduleSave);updateHistoryButtons();
}
function redo(){
 if(!redoStack.length||!state)return;
 const entry=redoStack.pop();
 if(entry?.__historyType==="property"){
  const current=historyValue(entry);undoStack.push({...entry,value:current===undefined?undefined:clone(current)});
  if(undoStack.length>40)undoStack.shift();setHistoryValue(entry,entry.value);
 }else if(entry?.__historyType==="paintStroke"){
  let layer=state.layers.find(item=>item.id===entry.layerId);
  if(entry.createdLayer&&entry.layer){
   layer=entry.layer;const insertAt=Number.isInteger(entry.index)?entry.index:state.layers.length;state.layers.splice(Math.max(0,Math.min(insertAt,state.layers.length)),0,layer);paintLayerId=layer.id;
  }else if(layer&&entry.strokes){
   const index=state.layers.indexOf(layer),insertAt=Number.isInteger(entry.previousLayerIndex)?entry.previousLayerIndex:index;
   if(index>=0&&index!==insertAt){state.layers.splice(index,1);state.layers.splice(Math.max(0,Math.min(insertAt,state.layers.length)),0,layer)}
   layer.strokes.push(...entry.strokes);
  }
  selectedId=entry.layerId;state.selectedLayerId=selectedId;undoStack.push(entry);
  if(undoStack.length>40)undoStack.shift();
 }else{
  undoStack.push(state);if(undoStack.length>40)undoStack.shift();state=entry;selectedId=state.selectedLayerId;
 }
 compareMode=false;syncAdjustmentControls();render().then(scheduleSave);updateHistoryButtons();
}
function changeLayer(fn){const targets=selectedTargets();if(!targets.length)return;pushHistory();targets.forEach(fn);render().then(scheduleSave)}
function bindLayerSkew(key,axis,valueId){
 let started=false;const el=$(key);
 const begin=()=>{if(state&&selectedTargets().length&&!started){pushHistory();started=true;layerTransformPreviewActive=true}};
 el.addEventListener("pointerdown",begin);el.addEventListener("keydown",begin);
 el.addEventListener("change",()=>{started=false;layerTransformPreviewActive=false;if(state)render().then(scheduleSave)});
 el.addEventListener("input",e=>{const targets=selectedTargets();if(!targets.length)return;if(!started)begin();layerTransformPreviewActive=true;targets.forEach(layer=>layer[axis]=Number(e.target.value)||0);$(valueId).textContent=e.target.value+"°";requestLayerPreview()});
}
function bindPerspectiveControl(key,corner,axis,valueId){
 let started=false;const el=$(key);
 const begin=()=>{if(state&&selectedTargets().length&&!started){pushHistory();started=true;layerTransformPreviewActive=true}};
 el.addEventListener("pointerdown",begin);el.addEventListener("keydown",begin);
 el.addEventListener("change",()=>{started=false;layerTransformPreviewActive=false;if(state)render().then(scheduleSave)});
 el.addEventListener("input",e=>{const targets=selectedTargets();if(!targets.length)return;if(!started)begin();layerTransformPreviewActive=true;targets.forEach(layer=>{if(!layer.perspective)layer.perspective={tl:{x:0,y:0},tr:{x:0,y:0},br:{x:0,y:0},bl:{x:0,y:0}};layer.perspective[corner][axis]=Number(e.target.value)||0});$(valueId).textContent=e.target.value+"%";requestLayerPreview()});
}
function getCropRatio(){const value=$("cropRatio").value;if(value==="free")return null;const parts=value.split(":").map(Number);return parts.length===2&&parts[1]>0?parts[0]/parts[1]:null}
function makeCropRect(a,b,ratio){const sx=Math.max(0,Math.min(state.width,a.x)),sy=Math.max(0,Math.min(state.height,a.y)),dx=Math.max(0,Math.min(state.width,b.x)),dy=Math.max(0,Math.min(state.height,b.y));let w=Math.abs(dx-sx),h=Math.abs(dy-sy);if(ratio){if(w/(h||.0001)>ratio)h=w/ratio;else w=h*ratio;const maxW=dx>=sx?state.width-sx:sx,maxH=dy>=sy?state.height-sy:sy;if(w>maxW){w=maxW;h=w/ratio}if(h>maxH){h=maxH;w=h*ratio}}return{x:Math.max(0,Math.min(state.width-Math.max(1,w),dx>=sx?sx:sx-w)),y:Math.max(0,Math.min(state.height-Math.max(1,h),dy>=sy?sy:sy-h)),w,h}}
function fitCropRectToRatio(){if(!state||!cropRect)return;const ratio=getCropRatio();if(!ratio){updateSelectionOverlay();return}const cx=cropRect.x+cropRect.w/2,cy=cropRect.y+cropRect.h/2;let w=cropRect.w,h=w/ratio;if(h>cropRect.h){h=cropRect.h;w=h*ratio}w=Math.max(2,w);h=Math.max(2,h);cropRect={x:Math.max(0,Math.min(state.width-w,cx-w/2)),y:Math.max(0,Math.min(state.height-h,cy-h/2)),w,h};updateSelectionOverlay()}
function crop(){if(!state)return;if(selectionMask||selectionRect){cropCurrentSelection();return}selectionRect=null;selectionMask=null;cropStart=null;cropRect={x:0,y:0,w:state.width,h:state.height};$("cropRatio").value="free";setActiveTool("crop");$("cropModal").classList.remove("hidden");updateSelectionOverlay();toast("Drag across the photo to mark your crop, then press Apply Crop.")}
function cancelCrop(){cropRect=null;cropStart=null;activePointerMode=null;$("cropModal").classList.add("hidden");setActiveTool("move");updateSelectionOverlay()}
async function applyCrop(){
 if(!state||!cropRect){cancelCrop();return}
 const x=Math.max(0,Math.min(state.width-1,Math.round(cropRect.x))),y=Math.max(0,Math.min(state.height-1,Math.round(cropRect.y)));
 const w=Math.max(1,Math.min(state.width-x,Math.round(cropRect.w))),h=Math.max(1,Math.min(state.height-y,Math.round(cropRect.h)));
 if(w<8||h<8){toast("Choose a larger area to remove.");return}
 try{
  const cutout=await createCutoutEntry({x,y,w,h},false);
  pushHistory();state.layers.push(cutout);
  delete state.selectionLock;selectionProtectionCache=null;
  cropRect=null;cropStart=null;selectionRect=null;selectionMask=null;selectionPoints=[];activePointerMode=null;$("cropModal").classList.add("hidden");setActiveTool("move");
  await render();scheduleSave();toast("Selected area removed. The rest of the image and canvas size are preserved. You can undo this.");
 }catch(error){toast("Could not remove this area: "+(error.message||"Please try again."))}
}

function resizeCanvas(){if(!state)return;const oldWidth=state.width,oldHeight=state.height,w=Math.max(100,Math.min(6000,Number($("canvasWidth").value)||oldWidth)),h=Math.max(100,Math.min(6000,Number($("canvasHeight").value)||oldHeight));if(w===oldWidth&&h===oldHeight)return;const sx=w/oldWidth,sy=h/oldHeight,scale=Math.min(sx,sy);pushHistory();state.layers.forEach(layer=>{layer.x*=sx;layer.y*=sy;layer.w*=sx;layer.h*=sy;if(layer.fontSize)layer.fontSize*=scale;if(layer.type==="image"&&Array.isArray(layer.eraserStrokes)){layer.eraserStrokes.forEach(stroke=>{(stroke.points||[]).forEach(point=>{point.x*=sx;point.y*=sy});if(Number.isFinite(stroke.size))stroke.size*=scale})}if(layer.type==="paint"&&Array.isArray(layer.strokes)){layer.strokes.forEach(stroke=>{if(Array.isArray(stroke.points))stroke.points.forEach(point=>{point.x*=sx;point.y*=sy});if(Number.isFinite(stroke.size))stroke.size*=scale;if(Number.isFinite(stroke.offsetX))stroke.offsetX*=sx;if(Number.isFinite(stroke.offsetY))stroke.offsetY*=sy;});}else if(layer.type==="fill"&&layer.pixels){const source=layer.pixels instanceof Uint8ClampedArray?layer.pixels:new Uint8ClampedArray(layer.pixels),resized=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++){const sourceY=Math.min(oldHeight-1,Math.floor(y/sy));for(let x=0;x<w;x++){const sourceX=Math.min(oldWidth-1,Math.floor(x/sx)),from=(sourceY*oldWidth+sourceX)*4,to=(y*w+x)*4;resized[to]=source[from];resized[to+1]=source[from+1];resized[to+2]=source[from+2];resized[to+3]=source[from+3];}}layer.pixels=resized;}});state.width=w;state.height=h;layerRasterCache=new WeakMap();livePaintRasterState=null;if(autoFitZoom)fitZoom();render().then(scheduleSave);toast("Canvas size updated. Paint, Eraser, Clone and Fill layers were scaled with the canvas.")}
function rotateLayer(){const targets=selectedTargets();if(!targets.length)return;pushHistory();rotateSelectedTargets(90,targets);render().then(scheduleSave)}
function flipLayer(){const targets=selectedTargets();if(!targets.length)return;pushHistory();if(targets.length>1){const b=selectedBounds(targets);targets.forEach(l=>{l.x=b.x+b.w-(l.x-b.x)-l.w;l.flipX=!l.flipX})}else targets[0].flipX=!targets[0].flipX;render().then(scheduleSave)}
function flipLayerVertical(){const targets=selectedTargets();if(!targets.length)return;pushHistory();if(targets.length>1){const b=selectedBounds(targets);targets.forEach(l=>{l.y=b.y+b.h-(l.y-b.y)-l.h;l.flipY=!l.flipY})}else targets[0].flipY=!targets[0].flipY;render().then(scheduleSave)}
function exportImage(){if(!state)return;$("exportModal").classList.remove("hidden")}
function downloadExport(){if(!state)return;const format=$("exportFormat").value;const mime={png:"image/png",jpg:"image/jpeg",webp:"image/webp"}[format]||"image/png";const quality=Math.max(.5,Math.min(1,(Number($("exportQuality").value)||90)/100));const out=document.createElement("canvas");out.width=canvas.width;out.height=canvas.height;const oc=out.getContext("2d");if(format!=="png"){oc.fillStyle=state.background==="transparent"?"#ffffff":(state.background||"#ffffff");oc.fillRect(0,0,out.width,out.height)}oc.drawImage(canvas,0,0);out.toBlob(blob=>{if(!blob){toast("Export failed. Please try again.");return}const actualMime=blob.type||mime;const extension=actualMime==="image/jpeg"?"jpg":actualMime==="image/webp"?"webp":"png";const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(state.name||"trivexaai-photo").replace(/[^\w-]+/g,"-")+"."+extension;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);$("exportModal").classList.add("hidden");toast("Image exported as "+extension.toUpperCase())},mime,format==="png"?undefined:quality)}
function syncAdjustmentControls(){if(!state)return;const keys=["brightness","contrast","saturation","hue","temperature","exposure","blur","vignette","highlights","shadows","sharpness","straighten","curveShadows","curveMidtones","curveHighlights","blackPoint","whitePoint","curveGamma","hslHue","hslSaturation","hslLightness","colorMixHue","colorMixSaturation","colorMixLightness","redBalance","greenBalance","blueBalance"];for(const key of keys){const value=state.adjust[key]??(key==="brightness"||key==="contrast"||key==="saturation"?100:key==="whitePoint"?255:key==="curveGamma"?100:0),input=$(key),output=$(key+"Value");if(input)input.value=value;if(output)output.textContent=key==="hue"||key==="hslHue"||key==="straighten"||key==="colorMixHue"?value+"°":key==="blur"?value+" px":key==="vignette"?value+"%":key==="brightness"||key==="contrast"||key==="saturation"?value+"%":key==="curveGamma"?(value/100).toFixed(2):String(value)}const range=$("colorRange");if(range)range.value=state.adjust.colorRange||"all"}
function updateAdjustment(key,value){
 if(!state)return;
 state.adjust[key]=Number(value);
 const output=$(key+"Value"),number=Number(value);
 if(output)output.textContent=key==="hue"||key==="hslHue"||key==="straighten"||key==="colorMixHue"?number+"°":key==="blur"?number+" px":key==="vignette"?number+"%":key==="brightness"||key==="contrast"||key==="saturation"?number+"%":key==="curveGamma"?(number/100).toFixed(2):String(number);
 adjustmentPreviewActive=true;
 if(!adjustmentPreviewFrame)adjustmentPreviewFrame=requestAnimationFrame(()=>{adjustmentPreviewFrame=0;render(true)});
}
async function applyAdvancedColorAdjustments(targetCtx=ctx){
 if(!state)return;
 const a=state.adjust,black=a.blackPoint??0,white=Math.max(black+1,a.whitePoint??255),gamma=Math.max(.5,Math.min(2,(a.curveGamma??100)/100));
 const curveShadows=a.curveShadows??0,curveMidtones=a.curveMidtones??0,curveHighlights=a.curveHighlights??0;
 const light=a.hslLightness??0,hslHue=a.hslHue??0,hslSat=a.hslSaturation??0,rb=a.redBalance??0,gb=a.greenBalance??0,bb=a.blueBalance??0;
 const highlights=a.highlights??0,shadows=a.shadows??0,sharpness=a.sharpness??0,mixHue=a.colorMixHue??0,mixSat=a.colorMixSaturation??0,mixLight=a.colorMixLightness??0;
 const centers={reds:0,oranges:30,yellows:60,greens:120,cyans:180,blues:220,purples:270,magentas:320},range=a.colorRange||"all",center=centers[range];
 const hslActive=hslHue!==0||hslSat!==0||light!==0||(range!=="all"&&(mixHue!==0||mixSat!==0||mixLight!==0));
 const hasColor=black!==0||white!==255||gamma!==1||curveShadows!==0||curveMidtones!==0||curveHighlights!==0||hslActive||rb!==0||gb!==0||bb!==0||highlights!==0||shadows!==0;
 if(!hasColor&&!sharpness)return;
 const targetWidth=targetCtx.canvas.width,targetHeight=targetCtx.canvas.height;
 const image=targetCtx.getImageData(0,0,targetWidth,targetHeight),d=image.data,w=targetWidth,h=targetHeight,span=white-black,clamp=v=>Math.max(0,Math.min(255,v));
 const chunkPixels=interactiveRenderActive?30000:70000;
 for(let i=0,pixel=0;i<d.length;i+=4,pixel++){
  let r=d[i],g=d[i+1],b=d[i+2],lum=(r*.2126+g*.7152+b*.0722)/255,sw=(1-lum)*(1-lum),hw=lum*lum;
  if(black!==0||white!==255||gamma!==1){
   for(let ch=0;ch<3;ch++){let v=clamp((d[i+ch]-black)*255/span);v=255*Math.pow(v/255,1/gamma);d[i+ch]=clamp(v)}
   r=d[i];g=d[i+1];b=d[i+2];
  }
  if(curveShadows||curveMidtones||curveHighlights){
   for(let ch=0;ch<3;ch++){let v=d[i+ch]/255;const shadowWeight=(1-v)*(1-v),midWeight=4*v*(1-v),highlightWeight=v*v;v+=curveShadows/100*.28*shadowWeight+curveMidtones/100*.20*midWeight+curveHighlights/100*.28*highlightWeight;d[i+ch]=clamp(v*255)}
   r=d[i];g=d[i+1];b=d[i+2];
  }
  if(highlights||shadows){r=clamp(r+highlights*hw*.72+shadows*sw*.72);g=clamp(g+highlights*hw*.72+shadows*sw*.72);b=clamp(b+highlights*hw*.72+shadows*sw*.72)}
  if(hslActive){
   const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;let hh=0,ss=0,ll=(max+min)/510;
   if(delta){ss=delta/(1-Math.abs(2*ll-1));if(max===r)hh=60*(((g-b)/delta)%6);else if(max===g)hh=60*((b-r)/delta+2);else hh=60*((r-g)/delta+4);if(hh<0)hh+=360}
   let weight=1;if(range!=="all"&&Number.isFinite(center)){let diff=Math.abs(hh-center);diff=Math.min(diff,360-diff);weight=Math.max(0,1-diff/58)}
   hh=(hh+hslHue+mixHue*weight*.9+360)%360;
   ss=Math.max(0,Math.min(1,ss*(1+hslSat/100)*(1+mixSat/100*weight)));
   ll=Math.max(0,Math.min(1,ll+light/200+mixLight/200*weight));
   const c=(1-Math.abs(2*ll-1))*ss,x=c*(1-Math.abs((hh/60)%2-1)),m=ll-c/2;let rr=0,gg=0,bl=0;
   if(hh<60){rr=c;gg=x}else if(hh<120){rr=x;gg=c}else if(hh<180){gg=c;bl=x}else if(hh<240){gg=x;bl=c}else if(hh<300){rr=x;bl=c}else{rr=c;bl=x}
   r=clamp((rr+m)*255);g=clamp((gg+m)*255);b=clamp((bl+m)*255);
  }
  const lum2=(r*.2126+g*.7152+b*.0722)/255,shadow=1-lum2;
  d[i]=clamp(r+rb*(.65+.7*shadow));d[i+1]=clamp(g+gb*(.65+.7*shadow));d[i+2]=clamp(b+bb*(.65+.7*shadow));
  if(pixel>0&&pixel%chunkPixels===0)await new Promise(resolve=>requestAnimationFrame(resolve));
 }
 if(sharpness){
  const sharpBase=new Uint8ClampedArray(d),amount=sharpness/100*.75;
  for(let y=1;y<h-1;y++){
   for(let x=1;x<w-1;x++){
    const i=(y*w+x)*4;
    for(let ch=0;ch<3;ch++){const avg=(sharpBase[i-4+ch]+sharpBase[i+4+ch]+sharpBase[i-w*4+ch]+sharpBase[i+w*4+ch])/4;d[i+ch]=clamp(sharpBase[i+ch]+(sharpBase[i+ch]-avg)*amount)}
   }
   if(y%28===0)await new Promise(resolve=>requestAnimationFrame(resolve));
  }
 }
 targetCtx.putImageData(image,0,0);
}
function bindAdjustmentSlider(key){
 let started=false;const input=$(key);
 input.addEventListener("pointerdown",()=>{if(state&&!started){pushPropertyHistory("adjust",key);started=true;adjustmentPreviewActive=true}});
 input.addEventListener("keydown",()=>{if(state&&!started){pushPropertyHistory("adjust",key);started=true;adjustmentPreviewActive=true}});
 input.addEventListener("change",()=>{started=false;adjustmentPreviewActive=false;if(state)render().then(scheduleSave)});
 input.addEventListener("input",()=>{if(!started&&state){pushPropertyHistory("adjust",key);started=true;adjustmentPreviewActive=true}updateAdjustment(key,input.value)});
}
function addBackgroundImageLayer(file){
 if(!state||!file)return;
 const url=URL.createObjectURL(file),img=new Image();
 img.onload=()=>{
  URL.revokeObjectURL(url);
  pushHistory();
  const scale=Math.max(state.width/img.naturalWidth,state.height/img.naturalHeight);
  const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
  const layer=imageLayer(file,"Background Image",w,h);
  layer.x=(state.width-w)/2;layer.y=(state.height-h)/2;
  state.layers.unshift(layer);state.background="transparent";
  $("backgroundColor").value="#ffffff";selectedId=layer.id;state.selectedLayerId=layer.id;
  render().then(scheduleSave);
  toast("Background image added behind the other layers. Hide an opaque photo layer to see it.");
 };
 img.onerror=()=>{URL.revokeObjectURL(url);toast("Could not open that background image.")};
 img.src=url;
}
function applyPhotoPreset(name){
 if(!state)return;
 const base={brightness:100,contrast:100,saturation:100,hue:0,temperature:0,exposure:0,blur:0,vignette:0,highlights:0,shadows:0,sharpness:0,straighten:0,curveShadows:0,curveMidtones:0,curveHighlights:0,blackPoint:0,whitePoint:255,curveGamma:100,hslHue:0,hslSaturation:0,hslLightness:0,colorRange:"all",colorMixHue:0,colorMixSaturation:0,colorMixLightness:0,redBalance:0,greenBalance:0,blueBalance:0,filter:"none"};
 const looks={
  cinematic:{filter:"cinematic",contrast:118,saturation:88,exposure:-4,vignette:24,shadows:12,highlights:-10},
  gaming:{contrast:128,saturation:142,sharpness:34,vignette:18,hue:5},
  horror:{contrast:138,saturation:62,temperature:-18,vignette:48,shadows:-8,hue:8},
  cricket:{contrast:116,saturation:122,sharpness:24,highlights:-8,shadows:12,temperature:4},
  luxury:{contrast:112,saturation:82,temperature:14,highlights:-12,shadows:8,vignette:20},
  vibrant:{contrast:110,saturation:150,sharpness:28,highlights:-6,shadows:8}
 };
 pushHistory();state.adjust={...base,...(looks[name]||looks.vibrant)};
 syncAdjustmentControls();render().then(scheduleSave);
 toast(name.charAt(0).toUpperCase()+name.slice(1)+" preset applied.");
}
async function runThumbnailQualityCheck(){
 if(!state){$("thumbnailCriticResults").textContent="Open a project first.";return}
 await render();
 let sum=0,sumSq=0,saturation=0,count=0;
 try{
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const step=Math.max(4,Math.floor(pixels.length/72000/4)*4);
  for(let i=0;i<pixels.length;i+=step){
   const lum=(pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722)/255;
   sum+=lum;sumSq+=lum*lum;
   saturation+=(Math.max(pixels[i],pixels[i+1],pixels[i+2])-Math.min(pixels[i],pixels[i+1],pixels[i+2]))/255;
   count++;
  }
 }catch(error){toast("Could not check this canvas. Try a smaller image.");return}
 const avg=sum/Math.max(1,count);
 const contrast=Math.sqrt(Math.max(0,sumSq/Math.max(1,count)-avg*avg));
 const sat=saturation/Math.max(1,count);
 const hasText=state.layers.some(l=>l.visible&&l.type==="text"&&(l.text||"").trim().length>1);
 const hasImage=state.layers.some(l=>l.visible&&l.type==="image");
 const ratio=state.width/state.height;
 let score=50,notes=[];
 if(hasText){score+=20;notes.push("Headline layer found — keep it short and readable on a phone.");}
 else{score-=12;notes.push("Add one bold headline that explains the video quickly.");}
 if(contrast>.12){score+=15;notes.push("Tonal contrast looks useful in the sampled image.");}
 else{score-=8;notes.push("Increase contrast or separate the subject from the background.");}
 if(avg>.16&&avg<.86){score+=10;notes.push("Average brightness looks balanced.");}
 else{score-=7;notes.push(avg<=.16?"Image looks dark; lift shadows or exposure.":"Image looks bright; reduce highlights or exposure.");}
 if(ratio>1.45&&ratio<2.05){score+=5;notes.push("Canvas shape is close to a wide thumbnail.");}
 else{notes.push("Check platform dimensions; this is not a standard wide thumbnail shape.");}
 if(hasImage){notes.push("Photo layer found — make the main subject large and recognisable.");}
 else{notes.push("Add a strong focal image if the design needs one.");}
 if(sat<.08)notes.push("Colors are muted; a controlled accent color may help.");
 score=Math.max(0,Math.min(100,score));
 $("thumbnailCriticResults").innerHTML="<strong>Quick check score: "+score+"/100</strong><br>"+notes.map(n=>"• "+n).join("<br>")+"<br><span style='opacity:.75'>Local design checklist only — not the AI Thumbnail Critic.</span>";
}
function setupToolGroups(){
 const heads=[...document.querySelectorAll("#basicTools .group > .group-head")];
 heads.forEach((head,index)=>{
  const group=head.parentElement,initiallyOpen=false;
  group.classList.toggle("collapsed",!initiallyOpen);
  head.setAttribute("role","button");head.setAttribute("tabindex","0");head.setAttribute("aria-expanded",initiallyOpen?"true":"false");
  const toggle=()=>{
   if(activeTool==="crop")cancelCrop();
   const shouldOpen=group.classList.contains("collapsed");
   heads.forEach(other=>{other.parentElement.classList.add("collapsed");other.setAttribute("aria-expanded","false")});
   if(shouldOpen){group.classList.remove("collapsed");head.setAttribute("aria-expanded","true")}
  };
  head.addEventListener("click",toggle);
  head.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle()}});
 });
}
function applyPhotoToolCategory(category){
 const groups=[...$("basicTools").querySelectorAll(":scope > .group")];
 const allowed={basic:["Basic Editing"],selection:["Selection Tools"],paint:["Paint & Fill"],retouch:["Retouch & Repair"],adjustments:["Adjustments","Advanced Color","Tone Curves & Levels","HSL & Color Balance","Filters & Effects","Creative Presets"],design:["Background","Shapes & Lines","Gradient","Stickers","Text","Images"]};
 groups.forEach(group=>{const title=group.querySelector(":scope > .group-head")?.textContent.trim().replace(/\s+/g," ").replace(/\s*⌃\s*$/,"");group.classList.toggle("hidden",!((allowed[category]||[]).includes(title)))});
}
function activateRail(which){
 if(activeTool==="crop")cancelCrop();
 document.querySelectorAll(".rail-btn").forEach(b=>b.classList.toggle("active",b.dataset.rail===which));
 if(which==="layers"){selectTab("layers");return}
 const category=["basic","selection","paint","retouch","adjustments","design"].includes(which);
 const map={basic:"basicTools",selection:"basicTools",paint:"basicTools",retouch:"basicTools",adjustments:"basicTools",design:"basicTools",ai:"aiTools",thumbnail:"thumbnailTools",history:"historyTools",settings:"settingsTools"};
 ["basicTools","aiTools","thumbnailTools","historyTools","settingsTools","layersTools"].forEach(id=>$(id).classList.add("hidden"));
 if(map[which])$(map[which]).classList.remove("hidden");
 if(category)applyPhotoToolCategory(which);
}
function selectTab(tab){if(activeTool==="crop")cancelCrop();document.querySelectorAll(".right-tabs button").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));$("layersTab").classList.toggle("hidden",tab!=="layers");$("propertiesTab").classList.toggle("hidden",tab!=="properties")}
function applyZoom(){if(state){canvas.style.width=Math.round(state.width*zoomLevel/100)+"px";canvas.style.height=Math.round(state.height*zoomLevel/100)+"px"}const shell=$("canvasShell");if(shell)shell.style.transform="none";const label=$("zoomLabel");if(label)label.textContent=zoomLevel+"%";updateTransformOverlay()}
function changeZoom(amount){autoFitZoom=false;zoomLevel=Math.max(5,Math.min(200,zoomLevel+amount));applyZoom()}
function fitZoom(){if(!state)return;const stage=$("stage");if(!stage||stage.clientWidth<=0||stage.clientHeight<=0){requestAnimationFrame(fitZoom);return}const style=getComputedStyle(stage),paddingX=(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0),paddingY=(parseFloat(style.paddingTop)||0)+(parseFloat(style.paddingBottom)||0),availableW=Math.max(1,stage.clientWidth-paddingX),availableH=Math.max(1,stage.clientHeight-paddingY);/* Fit both dimensions so portrait and landscape canvases stay fully visible without leaving avoidable empty space. */const fitRatio=Math.min(availableW/Math.max(1,state.width),availableH/Math.max(1,state.height));autoFitZoom=true;zoomLevel=Math.max(5,Math.min(200,Math.floor(fitRatio*1000)/10));applyZoom();stage.scrollLeft=0;stage.scrollTop=0}
function pointerPos(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height}}
function beginTransformResize(e){
 const handle=e.target.closest("[data-handle]");if(!handle||!state)return;
 const layer=selected();if(!layer)return;
 e.preventDefault();e.stopPropagation();if(activeTool!=="selectLayer")setActiveTool("selectLayer");
 pushHistory();
 transformGesture={pointerId:e.pointerId,layerId:layer.id,handle:handle.dataset.handle,start:pointerPos(e),x:layer.x,y:layer.y,w:layer.w,h:layer.h,fontSize:layer.fontSize,rotation:(Number(layer.rotation)||0)*Math.PI/180};
 try{$("transformOverlay").setPointerCapture(e.pointerId)}catch(error){}
}
function moveTransformResize(e){
 const gesture=transformGesture;if(!gesture||gesture.pointerId!==e.pointerId||!state)return;
 const layer=state.layers.find(item=>item.id===gesture.layerId);if(!layer)return;
 const current=pointerPos(e),dx=current.x-gesture.start.x,dy=current.y-gesture.start.y,cos=Math.cos(gesture.rotation),sin=Math.sin(gesture.rotation);
 const localX=dx*cos+dy*sin,localY=-dx*sin+dy*cos,handle=gesture.handle;
 const west=handle.includes("w"),east=handle.includes("e"),north=handle.includes("n"),south=handle.includes("s");
 let width=gesture.w,height=gesture.h,shiftX=0,shiftY=0;
 if(east){width=Math.max(8,gesture.w+localX);shiftX=(width-gesture.w)/2}
 else if(west){width=Math.max(8,gesture.w-localX);shiftX=-(width-gesture.w)/2}
 if(south){height=Math.max(8,gesture.h+localY);shiftY=(height-gesture.h)/2}
 else if(north){height=Math.max(8,gesture.h-localY);shiftY=-(height-gesture.h)/2}
 const worldShiftX=shiftX*cos-shiftY*sin,worldShiftY=shiftX*sin+shiftY*cos;
 const centerX=gesture.x+gesture.w/2+worldShiftX,centerY=gesture.y+gesture.h/2+worldShiftY;
 layer.w=Math.min(6000,width);layer.h=Math.min(6000,height);layer.x=centerX-layer.w/2;layer.y=centerY-layer.h/2;
 if(layer.type==="text"&&Number.isFinite(gesture.fontSize)){const sx=layer.w/Math.max(1,gesture.w),sy=layer.h/Math.max(1,gesture.h),fontScale=(west||east)&&(north||south)?Math.sqrt(sx*sy):(west||east?sx:sy);layer.fontSize=Math.max(8,Math.min(220,gesture.fontSize*fontScale))}
 updateTransformOverlay();render(true);
}
function finishTransformResize(e){
 if(!transformGesture||(e&&transformGesture.pointerId!==e.pointerId))return;
 transformGesture=null;updateProperties();render().then(scheduleSave);
}
const transformOverlayElement=$("transformOverlay");
transformOverlayElement.addEventListener("pointerdown",beginTransformResize);
transformOverlayElement.addEventListener("pointermove",moveTransformResize);
transformOverlayElement.addEventListener("pointerup",finishTransformResize);
transformOverlayElement.addEventListener("pointercancel",finishTransformResize);
function pointToLayerLocal(layer,point){const dx=point.x-(Number(layer.x)||0)-(Number(layer.w)||0)/2,dy=point.y-(Number(layer.y)||0)-(Number(layer.h)||0)/2;const a=-(Number(layer.rotation)||0)*Math.PI/180,co=Math.cos(a),si=Math.sin(a);let x=co*dx-si*dy,y=si*dx+co*dy;const sx=Math.tan((Number(layer.skewX)||0)*Math.PI/180),sy=Math.tan((Number(layer.skewY)||0)*Math.PI/180),det=1-sx*sy;if(Math.abs(det)<.05)return null;const ox=x,oy=y;x=(ox-sx*oy)/det;y=(-sy*ox+oy)/det;if(layer.flipX)x=-x;if(layer.flipY)y=-y;return{x,y}}
function pointHitsLayer(layer,point){
 const width=Math.abs(Number(layer.w)||0),height=Math.abs(Number(layer.h)||0);if(!width||!height)return false;
 const dx=point.x-(Number(layer.x)||0)-(Number(layer.w)||0)/2,dy=point.y-(Number(layer.y)||0)-(Number(layer.h)||0)/2;
 const angle=-(Number(layer.rotation)||0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);let x=cos*dx-sin*dy,y=sin*dx+cos*dy;
 const skewX=Math.tan((Number(layer.skewX)||0)*Math.PI/180),skewY=Math.tan((Number(layer.skewY)||0)*Math.PI/180),det=1-skewX*skewY;
 if(Math.abs(det)<.05)return false;const oldX=x,oldY=y;x=(oldX-skewX*oldY)/det;y=(-skewY*oldX+oldY)/det;
 return Math.abs(x)<=width/2&&Math.abs(y)<=height/2;
}
canvas.addEventListener("pointerdown",async e=>{
 if(!state)return;const p=pointerPos(e);
 if(activeTool==="crop"){cropStart=p;cropRect={x:p.x,y:p.y,w:1,h:1};activePointerMode="crop";canvas.setPointerCapture(e.pointerId);updateSelectionOverlay();return}
 if(activeTool==="select"||activeTool==="ellipseSelect"){selectionMask=null;selectionPoints=[];selectionRect={x:p.x,y:p.y,w:0,h:0};activePointerMode=activeTool==="ellipseSelect"?"ellipseSelect":"select";canvas.setPointerCapture(e.pointerId);updateSelectionOverlay();return}
 if(activeTool==="lasso"){selectionMask=null;selectionRect={x:p.x,y:p.y,w:0,h:0};selectionPoints=[p];activePointerMode="lasso";canvas.setPointerCapture(e.pointerId);updateSelectionOverlay();return}
 if(activeTool==="magicWand"){magicWandSelect(p);return}
 if(activeTool==="fill"){bucketFill(p);return}
 if(activeTool==="quickSelect"){activePointerMode="quickSelect";canvas.setPointerCapture(e.pointerId);addQuickSelectCircle(p);return}
 if(activeTool==="eyedropper"){const px=ctx.getImageData(Math.max(0,Math.min(canvas.width-1,Math.floor(p.x))),Math.max(0,Math.min(canvas.height-1,Math.floor(p.y))),1,1).data;const hex="#"+[px[0],px[1],px[2]].map(v=>v.toString(16).padStart(2,"0")).join("");$("brushColor").value=hex;toast("Sampled "+hex.toUpperCase());setActiveTool("move");return}
 if(activeTool==="eraser"){const image=selected();if(!image||image.type!=="image"||image.visible===false||!pointHitsLayer(image,p)){toast("Select an image layer and erase inside that image. Other layers will be preserved.");return}const local=pointToLayerLocal(image,p);if(!local)return;pushHistory();if(!Array.isArray(image.eraserStrokes))image.eraserStrokes=[];const stroke={points:[local],size:Number($("brushSize").value)||24,opacity:Number($("brushOpacity").value)||100};image.eraserStrokes.push(stroke);activeStroke=stroke;activePointerMode="imageEraser";selectedId=image.id;state.selectedLayerId=image.id;canvas.setPointerCapture(e.pointerId);render(true);return}if(activeTool==="brush"){beginPaint(p,"brush");canvas.setPointerCapture(e.pointerId);return}
 if(activeTool==="clone"||activeTool==="healing"){
  const image=selected();
  if(e.altKey){
   if(!image||image.type!=="image"){toast("Select an image layer first, then Alt-click a clean source area.");return}
   if(!pointHitsLayer(image,p)){toast("Alt-click inside the selected image to set a Clone or Healing source.");return}
   const sourceCanvas=document.createElement("canvas");sourceCanvas.width=state.width;sourceCanvas.height=state.height;const sourceContext=sourceCanvas.getContext("2d");await drawLayer(sourceContext,image);const sourceBlob=await new Promise(resolve=>sourceCanvas.toBlob(resolve,"image/png"));if(!sourceBlob){toast("Could not capture the selected image source.");return}cloneSource={x:p.x,y:p.y,layer:{blob:sourceBlob,x:0,y:0,w:state.width,h:state.height}};
   toast(activeTool==="healing"?"Healing source set. Drag over the mark to repair it.":"Clone source set. Drag where you want to copy pixels.");return;
  }
  if(!cloneSource||!cloneSource.layer||!cloneSource.layer.blob||!image||image.type!=="image"){
   toast("Select a destination image layer, then drag to copy from your saved source image.");return;
  }
  cloneGesture={tool:activeTool,start:{x:p.x,y:p.y},source:cloneSource};activePointerMode="clonePending";canvas.setPointerCapture(e.pointerId);return;
 }
 const hit=[...state.layers].reverse().find(l=>l.visible!==false&&!["paint","fill","cutout"].includes(l.type)&&pointHitsLayer(l,p));
 if(hit){pushPropertyHistory("layer","position",hit.id);selectedId=hit.id;selectedLayerIds=new Set([hit.id]);lastLayerClickId=hit.id;state.selectedLayerId=hit.id;dragging={id:hit.id,offsetX:p.x-hit.x,offsetY:p.y-hit.y};activePointerMode="move";canvas.setPointerCapture(e.pointerId);updateLayerList();updateProperties();updateTransformOverlay();render(true)}else{clearLayerSelection();render(true)}
});
canvas.addEventListener("pointermove",e=>{
 if(!state)return;const p=pointerPos(e);
 if((activePointerMode==="select"||activePointerMode==="ellipseSelect")&&selectionRect){selectionRect.w=p.x-selectionRect.x;selectionRect.h=p.y-selectionRect.y;updateSelectionOverlay();return}
 if(activePointerMode==="lasso"&&selectionPoints.length){const last=selectionPoints[selectionPoints.length-1];if(Math.hypot(p.x-last.x,p.y-last.y)>=3){selectionPoints.push(p);updateSelectionOverlay()}return}
 if(activePointerMode==="quickSelect"){addQuickSelectCircle(p);return}
 if(activePointerMode==="crop"&&cropStart){cropRect=makeCropRect(cropStart,p,getCropRatio());updateSelectionOverlay();return}
 if(activePointerMode==="clonePending"&&cloneGesture){
  const start=cloneGesture.start;if(Math.hypot(p.x-start.x,p.y-start.y)<2.5)return;
  const source=cloneGesture.source,tool=cloneGesture.tool,previousSelectedId=selectedId,destination=selected();
  if(!destination||destination.type!=="image"){cloneGesture=null;activePointerMode=null;toast("Select the destination image again, then retry Clone or Healing.");return}
  const previousLayerIndex=state.layers.indexOf(destination)+1,layer={id:id(),type:"paint",name:tool==="healing"?"Healing Strokes":"Clone Strokes",strokes:[],opacity:100,visible:true,x:0,y:0,w:state.width,h:state.height};
  state.layers.splice(Math.max(0,previousLayerIndex),0,layer);paintLayerId=layer.id;pushPaintStrokeHistory(layer,true,previousLayerIndex,previousSelectedId);
  // Keep clone/healing pixels directly above their destination image and below higher layers.
  selectedId=layer.id;state.selectedLayerId=layer.id;
  activeStroke={tool,points:[start,p],size:Number($("brushSize").value)||24,opacity:Number($("brushOpacity").value)||100,sourceBlob:source.layer.blob,sourceRect:{x:source.layer.x,y:source.layer.y,w:source.layer.w,h:source.layer.h},offsetX:source.x-start.x,offsetY:source.y-start.y};
  layer.strokes.push(activeStroke);cloneGesture=null;activePointerMode="paint";render(true);return;
 }
 if(activePointerMode==="imageEraser"&&activeStroke){const image=selected(),local=image&&pointToLayerLocal(image,p);if(local){const last=activeStroke.points[activeStroke.points.length-1];if(!last||Math.hypot(local.x-last.x,local.y-last.y)>=1.2)activeStroke.points.push(local);render(true)}return}if(activePointerMode==="paint"&&activeStroke){activeStroke.points.push(p);render(true);return}
 if(activePointerMode==="move"&&dragging){const l=state.layers.find(x=>x.id===dragging.id);if(l){l.x=p.x-dragging.offsetX;l.y=p.y-dragging.offsetY;updateTransformOverlay();render(true)}}
});
function endPointer(){
 if(activePointerMode==="crop"){activePointerMode=null;cropStart=null;updateSelectionOverlay();return}
 if(activePointerMode==="clonePending"){cloneGesture=null;activePointerMode=null;return}
 if(activePointerMode==="paint")finishPaint();
 else if(activePointerMode==="imageEraser"){activeStroke=null;activePointerMode=null;render().then(scheduleSave);toast("Selected image erased. Other layers were preserved.");}
 else if(activePointerMode==="move"&&dragging){dragging=null;activePointerMode=null;render().then(scheduleSave)}
 else if(activePointerMode==="quickSelect"){activePointerMode=null;maskBounds();updateSelectionOverlay();syncSelectionActions();toast("Quick Selection updated.");void lockSelectionToActiveArea()}
 else if(activePointerMode==="lasso"){activePointerMode=null;if(selectionPoints.length>=3){const xs=selectionPoints.map(p=>p.x),ys=selectionPoints.map(p=>p.y);selectionRect={x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};selectionMask=makeSelectionMaskFromShape("lasso");maskBounds();updateSelectionOverlay();toast("Lasso selection created.");void lockSelectionToActiveArea()}else clearSelection(false)}
 else if(activePointerMode==="select"||activePointerMode==="ellipseSelect"){const mode=activePointerMode;activePointerMode=null;if(selectionRect){const x=Math.min(selectionRect.x,selectionRect.x+selectionRect.w),y=Math.min(selectionRect.y,selectionRect.y+selectionRect.h);selectionRect={x,y,w:Math.abs(selectionRect.w),h:Math.abs(selectionRect.h)};if(selectionRect.w<2||selectionRect.h<2)clearSelection(false);else if(mode==="ellipseSelect"){selectionMask=makeSelectionMaskFromShape("ellipse");maskBounds();updateSelectionOverlay();toast("Ellipse selection created.");void lockSelectionToActiveArea()}else{updateSelectionOverlay();void lockSelectionToActiveArea()}}}
}
canvas.addEventListener("pointerup",endPointer);canvas.addEventListener("pointercancel",endPointer);
$("layersTab").addEventListener("pointerdown",e=>{
 if(!state)return;
 const target=e.target instanceof Element?e.target:null;if(!target)return;
 if(target.closest(".layer-row,.layer-group-row,button,input,select,textarea,a,[contenteditable='true']"))return;
 clearLayerSelection();
});
$("blankCard").addEventListener("click",createCanvas);$("templateCard").addEventListener("click",openTemplatePicker);$("closeTemplatePicker").addEventListener("click",closeTemplatePicker);$("heroCreateProject").addEventListener("click",createCanvas);$("heroOpenPresets").addEventListener("click",openTemplatePicker);$("quickPresetBrowse").addEventListener("click",openTemplatePicker);document.querySelectorAll("[data-start-template]").forEach(button=>button.addEventListener("click",()=>applyTemplateToCurrentProject(button.dataset.startTemplate)));
function triggerUpload(){$("photoInput").click()}$("uploadCard").addEventListener("click",triggerUpload);$("photoInput").addEventListener("change",e=>{if(e.target.files?.[0]){if(state)addImageToCurrentProject(e.target.files[0]);else makeProjectFromImage(e.target.files[0])}e.target.value=""});
$("addImageBtn").addEventListener("click",()=>{$("photoInput").click()});$("stageUploadBtn").addEventListener("click",()=>{$("photoInput").click()});
$("cancelName").addEventListener("click",()=>{$("nameModal").classList.add("hidden");pendingProject=null;nameModalMode="create";nameModalProjectId=null});$("confirmName").addEventListener("click",async()=>{const newName=$("projectNameInput").value.trim().slice(0,70)||"Untitled Photo Project";if(nameModalMode==="rename"&&nameModalProjectId){try{const item=await getProject(nameModalProjectId);if(!item){toast("Saved project not found.");return}item.name=newName;item.updatedAt=Date.now();await putProject(item);$("nameModal").classList.add("hidden");nameModalMode="create";nameModalProjectId=null;await refreshRecent();toast("Project renamed.")}catch(error){toast("Could not rename project: "+(error.message||"Please try again."))}return}if(!pendingProject)return;pendingProject.name=newName;pendingProject.createdAt=Date.now();pendingProject.updatedAt=Date.now();await putProject(pendingProject);const next=clone(pendingProject);pendingProject=null;$("nameModal").classList.add("hidden");nameModalMode="create";await openNew(next)});
document.querySelectorAll("#templatePickerModal [data-template]").forEach(b=>b.addEventListener("click",()=>{closeTemplatePicker();applyTemplateToCurrentProject(b.dataset.template)}));
$("cropBtn").addEventListener("click",crop);$("cancelCrop").addEventListener("click",cancelCrop);$("applyCrop").addEventListener("click",applyCrop);$("cropRatio").addEventListener("change",fitCropRectToRatio);$("applySize").addEventListener("click",resizeCanvas);$("rotateBtn").addEventListener("click",rotateLayer);$("flipBtn").addEventListener("click",flipLayer);
bindAdjustmentSlider("brightness");bindAdjustmentSlider("contrast");bindAdjustmentSlider("saturation");bindAdjustmentSlider("hue");bindAdjustmentSlider("temperature");bindAdjustmentSlider("exposure");bindAdjustmentSlider("blur");bindAdjustmentSlider("vignette");bindAdjustmentSlider("curveShadows");bindAdjustmentSlider("curveMidtones");bindAdjustmentSlider("curveHighlights");bindAdjustmentSlider("blackPoint");bindAdjustmentSlider("whitePoint");bindAdjustmentSlider("curveGamma");bindAdjustmentSlider("highlights");bindAdjustmentSlider("shadows");bindAdjustmentSlider("sharpness");bindAdjustmentSlider("straighten");bindAdjustmentSlider("hslHue");bindAdjustmentSlider("hslSaturation");bindAdjustmentSlider("hslLightness");bindAdjustmentSlider("colorMixHue");bindAdjustmentSlider("colorMixSaturation");bindAdjustmentSlider("colorMixLightness");bindAdjustmentSlider("redBalance");bindAdjustmentSlider("greenBalance");bindAdjustmentSlider("blueBalance");$("colorRange").addEventListener("change",e=>{if(!state)return;pushPropertyHistory("adjust","colorRange");state.adjust.colorRange=e.target.value;render().then(scheduleSave)});
$("brushSize").addEventListener("input",e=>$("brushSizeValue").textContent=e.target.value+" px");$("brushOpacity").addEventListener("input",e=>$("brushOpacityValue").textContent=e.target.value+"%");$("gradientOpacity").addEventListener("input",e=>$("gradientOpacityValue").textContent=e.target.value+"%");$("shapeStrokeWidth").addEventListener("input",e=>$("shapeStrokeWidthValue").textContent=e.target.value+" px");
$("moveToolTop").addEventListener("click",()=>setActiveTool("selectLayer"));$("toolSelect").addEventListener("click",()=>setActiveTool("select"));$("toolLasso").addEventListener("click",()=>setActiveTool("lasso"));$("toolMagicWand").addEventListener("click",()=>setActiveTool("magicWand"));$("toolQuickSelect").addEventListener("click",()=>setActiveTool("quickSelect"));$("toolEllipseSelect").addEventListener("click",()=>setActiveTool("ellipseSelect"));$("toolInvert").addEventListener("click",()=>{invertSelection();setActiveTool("move")});$("toolHealing").addEventListener("click",()=>setActiveTool("healing"));$("toolSetPatchSource").addEventListener("click",setManualPatchSource);$("toolSmartPatchBlend").addEventListener("click",applyManualSmartPatch);$("toolBrush").addEventListener("click",()=>setActiveTool("brush"));$("toolEraser").addEventListener("click",()=>setActiveTool("eraser"));$("toolClone").addEventListener("click",()=>setActiveTool("clone"));$("toolEyedropper").addEventListener("click",()=>setActiveTool("eyedropper"));$("toolFill").addEventListener("click",()=>setActiveTool("fill"));$("fillTolerance").addEventListener("input",e=>$("fillToleranceValue").textContent=e.target.value);
$("cropToSelection").addEventListener("click",cropCurrentSelection);$("patchFromSelection").addEventListener("click",createPatchFromSelection);$("clearSelection").addEventListener("click",()=>clearSelection());$("lockSelectionBtn").addEventListener("click",lockSelectionToActiveArea);$("unlockSelectionBtn").addEventListener("click",unlockSelectionProtection);syncSelectionActions();$("replaceBackgroundBtn").addEventListener("click",()=>$("backgroundImageInput").click());$("backgroundImageInput").addEventListener("change",e=>{const file=e.target.files?.[0];if(file)addBackgroundImageLayer(file);e.target.value=""});document.querySelectorAll("[data-photo-preset]").forEach(button=>button.addEventListener("click",()=>applyPhotoPreset(button.dataset.photoPreset)));$("safeAreaGuidesBtn").addEventListener("click",()=>{if(!state)return;state.showGuides=!state.showGuides;$("safeAreaGuidesBtn").textContent=state.showGuides?"Hide Guides":"Show Guides";render();scheduleSave()});$("runThumbnailCheck").addEventListener("click",runThumbnailQualityCheck);$("improvePhotoAiPrompt").addEventListener("click",improvePhotoAiPrompt);$("copyPhotoAiPrompt").addEventListener("click",copyPhotoAiPrompt);$("runAiThumbnailCritic").addEventListener("click",runAiThumbnailCritic);
["layerX","layerY","layerWidth","layerHeight"].forEach(key=>$(key).addEventListener("change",applyTransform));$("centerLayer").addEventListener("click",centerSelectedLayer);
document.querySelectorAll(".filter-btn").forEach(b=>b.addEventListener("click",()=>{if(!state)return;pushHistory();state.adjust.filter=b.dataset.filter;render().then(scheduleSave)}));
let backgroundHistoryReady=false;$("backgroundColor").addEventListener("pointerdown",()=>{if(state&&!backgroundHistoryReady){pushPropertyHistory("project","background");backgroundHistoryReady=true}});$("backgroundColor").addEventListener("keydown",()=>{if(state&&!backgroundHistoryReady){pushPropertyHistory("project","background");backgroundHistoryReady=true}});$("backgroundColor").addEventListener("change",()=>{backgroundHistoryReady=false;if(state)render().then(scheduleSave)});$("backgroundColor").addEventListener("input",e=>{if(!state)return;if(!backgroundHistoryReady){pushPropertyHistory("project","background");backgroundHistoryReady=true}state.background=e.target.value;render(true)});$("transparentBackground").addEventListener("click",()=>{if(!state)return;pushHistory();state.background="transparent";render().then(scheduleSave);toast("Transparent canvas enabled. PNG keeps transparency; JPG and WebP use white.")});
$("addTextBtn").addEventListener("click",addText);$("layerAddText").addEventListener("click",addText);$("addShapeBtn").addEventListener("click",addShape);$("addGradientBtn").addEventListener("click",addGradientLayer);$("addLineBtn").addEventListener("click",addLine);$("addArrowBtn").addEventListener("click",addArrow);$("addFrameBtn").addEventListener("click",addFrame);$("addStickerBtn").addEventListener("click",addSticker);$("layerUp").addEventListener("click",()=>moveLayerOrder(1));$("layerDown").addEventListener("click",()=>moveLayerOrder(-1));$("flipLayerHorizontal").addEventListener("click",flipLayer);$("flipLayerVertical").addEventListener("click",flipLayerVertical);$("layerDuplicate").addEventListener("click",()=>{const targets=selectedTargets();if(!targets.length)return;pushHistory();const originalGroup=targets.length>1&&targets.every(layer=>layer.groupId&&layer.groupId===targets[0].groupId)?targets[0].groupId:null,newGroupId=originalGroup?id():null;if(newGroupId){const oldGroup=state.layerGroups.find(group=>group.id===originalGroup);state.layerGroups.push({id:newGroupId,name:(oldGroup?.name||"Group")+" copy",collapsed:false})}const copies=targets.map(layer=>{const copy=clone(layer);copy.id=id();copy.name=(layer.name||"Layer")+" copy";copy.x+=24;copy.y+=24;if(newGroupId)copy.groupId=newGroupId;else if(targets.length>1)delete copy.groupId;return copy});state.layers.push(...copies);setLayerSelection(copies.map(layer=>layer.id),copies.at(-1)?.id||null);render().then(scheduleSave)});$("layerDelete").addEventListener("click",()=>{const targets=selectedTargets();if(!targets.length)return;pushHistory();const removedIds=new Set(targets.map(layer=>layer.id));state.layers=state.layers.filter(layer=>!removedIds.has(layer.id));selectedLayerIds.clear();state.layers.forEach(layer=>{if(layer.groupId&&!state.layers.some(member=>member.groupId===layer.groupId))delete layer.groupId});state.layerGroups=(state.layerGroups||[]).filter(group=>state.layers.some(layer=>layer.groupId===group.id));selectedId=state.layers.at(-1)?.id||null;selectedLayerIds=new Set(selectedId?[selectedId]:[]);state.selectedLayerId=selectedId;render().then(scheduleSave)});
$("groupSelectedBtn").addEventListener("click",groupSelectedLayers);$("ungroupLayersBtn").addEventListener("click",ungroupSelectedLayers);$("layerName").addEventListener("change",e=>{const layer=selected();if(!layer)return;pushHistory();layer.name=e.target.value;render().then(scheduleSave)});bindLayerSkew("layerSkewX","skewX","skewXValue");bindLayerSkew("layerSkewY","skewY","skewYValue");$("resetLayerSkew").addEventListener("click",()=>{changeLayer(l=>{l.skewX=0;l.skewY=0});$("layerSkewX").value=0;$("layerSkewY").value=0;$("skewXValue").textContent="0°";$("skewYValue").textContent="0°"});
for(const [corner,short] of [["tl","TL"],["tr","TR"],["br","BR"],["bl","BL"]])for(const axis of ["x","y"]){const key="warp"+short+axis.toUpperCase();bindPerspectiveControl(key,corner,axis,key+"Value")}
$("resetPerspective").addEventListener("click",()=>{changeLayer(l=>{l.perspective={tl:{x:0,y:0},tr:{x:0,y:0},br:{x:0,y:0},bl:{x:0,y:0}}});for(const key of ["warpTLX","warpTLY","warpTRX","warpTRY","warpBRX","warpBRY","warpBLX","warpBLY"]){$(key).value=0;$(key+"Value").textContent="0%"}});let opacityHistoryReady=false,rotationHistoryReady=false,textHistoryReady=false,groupRotationGesture=null;
const beginOpacity=()=>{if(state&&selectedTargets().length&&!opacityHistoryReady){pushHistory();opacityHistoryReady=true}};
const beginRotation=()=>{if(state&&selectedTargets().length&&!rotationHistoryReady){const targets=selectedTargets();pushHistory();groupRotationGesture={layers:targets.map(layer=>clone(layer)),activeId:selectedId,bounds:selectedBounds(targets)};rotationHistoryReady=true}};
$("layerOpacity").addEventListener("pointerdown",beginOpacity);$("layerOpacity").addEventListener("keydown",beginOpacity);
$("layerOpacity").addEventListener("change",()=>{opacityHistoryReady=false;if(state)render().then(scheduleSave)});
$("layerRotation").addEventListener("pointerdown",beginRotation);$("layerRotation").addEventListener("keydown",beginRotation);
$("layerRotation").addEventListener("change",()=>{rotationHistoryReady=false;groupRotationGesture=null;if(state)render().then(scheduleSave)});
$("layerOpacity").addEventListener("input",e=>{const targets=selectedTargets();if(!targets.length)return;if(!opacityHistoryReady)beginOpacity();targets.forEach(layer=>layer.opacity=Number(e.target.value));$("opacityValue").textContent=e.target.value+"%";requestLayerPreview()});
$("layerRotation").addEventListener("input",e=>{const targets=selectedTargets();if(!targets.length)return;if(!rotationHistoryReady)beginRotation();const value=Number(e.target.value)||0;if(groupRotationGesture&&groupRotationGesture.layers.length>1){const base=groupRotationGesture.layers,active=base.find(layer=>layer.id===groupRotationGesture.activeId)||base[0],delta=value-(Number(active.rotation)||0),b=groupRotationGesture.bounds,cx=b.x+b.w/2,cy=b.y+b.h/2,rad=delta*Math.PI/180;for(const original of base){const layer=state.layers.find(item=>item.id===original.id);if(!layer)continue;const lx=original.x+original.w/2-cx,ly=original.y+original.h/2-cy,nx=lx*Math.cos(rad)-ly*Math.sin(rad),ny=lx*Math.sin(rad)+ly*Math.cos(rad);layer.x=cx+nx-original.w/2;layer.y=cy+ny-original.h/2;layer.rotation=(Number(original.rotation)||0)+delta}}else{const layer=selected();if(layer)layer.rotation=value}$("rotationValue").textContent=value+"°";requestLayerPreview()});$("layerText").addEventListener("focus",()=>{if(state&&selectedTargets().some(layer=>layer.type==="text")&&!textHistoryReady){pushHistory();textHistoryReady=true}});$("layerText").addEventListener("blur",()=>{textHistoryReady=false;if(state)render().then(scheduleSave)});$("layerText").addEventListener("input",e=>{const targets=selectedTargets().filter(layer=>layer.type==="text");if(!targets.length)return;if(!textHistoryReady){pushHistory();textHistoryReady=true}targets.forEach(layer=>layer.text=e.target.value);render(true)});$("fontSize").addEventListener("change",e=>changeLayer(l=>l.fontSize=Math.max(8,Math.min(220,Number(e.target.value)||64))));$("fontFamily").addEventListener("change",e=>changeLayer(l=>l.fontFamily=e.target.value));$("textAlign").addEventListener("change",e=>changeLayer(l=>l.align=e.target.value));$("textBold").addEventListener("change",e=>changeLayer(l=>l.bold=e.target.checked));$("textItalic").addEventListener("change",e=>changeLayer(l=>l.italic=e.target.checked));$("textShadow").addEventListener("change",e=>changeLayer(l=>l.shadow=e.target.checked));let textOutlineColorHistoryReady=false;const beginTextOutlineColor=()=>{if(state&&selectedTargets().some(layer=>layer.type==="text")&&!textOutlineColorHistoryReady){pushHistory();textOutlineColorHistoryReady=true}};$("textOutlineColor").addEventListener("pointerdown",beginTextOutlineColor);$("textOutlineColor").addEventListener("keydown",beginTextOutlineColor);$("textOutlineColor").addEventListener("input",e=>{const targets=selectedTargets().filter(layer=>layer.type==="text");if(!targets.length)return;if(!textOutlineColorHistoryReady)beginTextOutlineColor();targets.forEach(layer=>layer.outlineColor=e.target.value);render(true)});$("textOutlineColor").addEventListener("change",()=>{textOutlineColorHistoryReady=false;if(state)render().then(scheduleSave)});$("textOutlineWidth").addEventListener("change",e=>changeLayer(l=>l.outlineWidth=Math.max(0,Math.min(20,Number(e.target.value)||0))));let textColorHistoryReady=false;const beginTextColor=()=>{if(state&&selectedTargets().some(layer=>layer.type==="text")&&!textColorHistoryReady){pushHistory();textColorHistoryReady=true}};$("textColor").addEventListener("pointerdown",beginTextColor);$("textColor").addEventListener("keydown",beginTextColor);$("textColor").addEventListener("input",e=>{const targets=selectedTargets().filter(layer=>layer.type==="text");if(!targets.length)return;if(!textColorHistoryReady)beginTextColor();targets.forEach(layer=>layer.color=e.target.value);render(true)});$("textColor").addEventListener("change",()=>{textColorHistoryReady=false;if(state)render().then(scheduleSave)});
let shapeColorHistoryReady=false;const beginShapeColor=()=>{if(state&&selectedTargets().some(layer=>["shape","line","frame"].includes(layer.type))&&!shapeColorHistoryReady){pushHistory();shapeColorHistoryReady=true}};$("layerShapeColor").addEventListener("pointerdown",beginShapeColor);$("layerShapeColor").addEventListener("keydown",beginShapeColor);$("layerShapeColor").addEventListener("input",e=>{const targets=selectedTargets().filter(layer=>["shape","line","frame"].includes(layer.type));if(!targets.length)return;if(!shapeColorHistoryReady)beginShapeColor();targets.forEach(layer=>layer.color=e.target.value);render(true)});$("layerShapeColor").addEventListener("change",()=>{shapeColorHistoryReady=false;if(state)render().then(scheduleSave)});$("undoBtn").addEventListener("click",undo);$("redoBtn").addEventListener("click",redo);$("undoSide").addEventListener("click",undo);$("redoSide").addEventListener("click",redo);$("zoomIn").addEventListener("click",()=>changeZoom(25));$("zoomOut").addEventListener("click",()=>changeZoom(-25));$("zoomFit").addEventListener("click",fitZoom);$("beforeAfterBtn").addEventListener("click",async()=>{if(!state)return;const button=$("beforeAfterBtn");if(compareMode){compareMode=false;button.classList.remove("primary");await render();toast("Showing edited result.");return;}const liveState=state;const original=liveState.originalSnapshot||makeOriginalSnapshot(liveState);compareMode=true;button.classList.add("primary");state={...liveState,...clone(original),originalSnapshot:liveState.originalSnapshot||clone(original)};try{await render();}finally{state=liveState;syncAdjustmentControls();updateTransformOverlay();}toast("Showing original version. Select Before / After again to return to your edits.");});$("resetBtn").addEventListener("click",()=>{if(!state||!confirm("Reset adjustments, rotations and layer opacity for this project?"))return;pushHistory();state.background="#ffffff";$("backgroundColor").value="#ffffff";state.adjust={brightness:100,contrast:100,saturation:100,hue:0,temperature:0,exposure:0,blur:0,vignette:0,highlights:0,shadows:0,sharpness:0,straighten:0,blackPoint:0,whitePoint:255,curveGamma:100,hslHue:0,hslSaturation:0,hslLightness:0,colorRange:"all",colorMixHue:0,colorMixSaturation:0,colorMixLightness:0,redBalance:0,greenBalance:0,blueBalance:0,filter:"none"};state.layers.forEach(l=>{l.rotation=0;l.opacity=100;l.flipX=false;l.flipY=false});["brightness","contrast","saturation"].forEach(k=>{$(k).value=100;$(k+"Value").textContent="100%"});["hue","temperature","exposure","blur","vignette","highlights","shadows","sharpness","straighten","hslHue","hslSaturation","hslLightness","colorMixHue","colorMixSaturation","colorMixLightness","redBalance","greenBalance","blueBalance","blackPoint"].forEach(k=>{$(k).value=0;$(k+"Value").textContent=k==="hue"?"0°":k==="blur"?"0 px":k==="vignette"?"0%":"0"});$("whitePoint").value=255;$("whitePointValue").textContent="255";$("curveGamma").value=100;$("curveGammaValue").textContent="1.00";$("colorRange").value="all";syncAdjustmentControls();render().then(scheduleSave)});
$("cancelProjectDelete").addEventListener("click",closeDeleteProjectModal);
$("confirmProjectDelete").addEventListener("click",confirmDeleteProject);
$("deleteProjectModal").addEventListener("click",event=>{if(event.target===$("deleteProjectModal"))closeDeleteProjectModal()});
$("exportBtn").addEventListener("click",exportImage);$("restoreOriginalBtn").addEventListener("click",restoreOriginal);$("cancelExport").addEventListener("click",()=>$("exportModal").classList.add("hidden"));$("downloadExport").addEventListener("click",downloadExport);$("exportQuality").addEventListener("input",e=>$("exportQualityValue").textContent=e.target.value+"%");$("exportFormat").addEventListener("change",e=>$("exportQualityWrap").classList.toggle("hidden",e.target.value==="png"));$("backToProjects").addEventListener("click",async()=>{if(activeTool==="crop")cancelCrop();closeMobilePreview();closeTemplatePicker();if(state)await putProject(clone(state));state=null;showScreen("start");await refreshRecent()});
const openHelp=()=>{$("helpModal").classList.remove("hidden");$("closeHelp").focus()};
const closeHelp=()=>{$("helpModal").classList.add("hidden");$("openHelp").focus()};
$("openHelp").addEventListener("click",openHelp);
$("closeHelp").addEventListener("click",closeHelp);
$("doneHelp").addEventListener("click",closeHelp);
$("helpModal").addEventListener("click",event=>{if(event.target===$("helpModal"))closeHelp()});
$("mobilePreviewBtn").addEventListener("click",openMobilePreview);$("closeMobilePreview").addEventListener("click",closeMobilePreview);$("closeMobilePreviewFooter").addEventListener("click",closeMobilePreview);$("runAiThumbnailCriticFromStudio").addEventListener("click",()=>{activateRail("ai");runAiThumbnailCritic()});
$("basicTools").addEventListener("click",e=>{if(activeTool!=="crop")return;const control=e.target.closest("button,input,select");if(control&&control.id!=="cropBtn"&&control.id!=="cropToSelection")cancelCrop()},true);document.querySelectorAll(".rail-btn").forEach(b=>b.addEventListener("click",()=>activateRail(b.dataset.rail)));document.querySelectorAll(".right-tabs button").forEach(b=>b.addEventListener("click",()=>selectTab(b.dataset.tab)));
window.addEventListener("keydown",e=>{const target=e.target,editing=target instanceof HTMLElement&&(target.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(target.tagName));if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"&&!editing&&state){e.preventDefault();setLayerSelection(state.layers.map(layer=>layer.id),state.layers.at(-1)?.id||null);return}if(e.key==="Escape"){if(!$("helpModal").classList.contains("hidden")){closeHelp();return}if(!$("deleteProjectModal").classList.contains("hidden")){closeDeleteProjectModal();return}if(activeTool==="crop"){e.preventDefault();cancelCrop();return}if(!$("templatePickerModal").classList.contains("hidden"))closeTemplatePicker();if(!$("mobilePreviewModal").classList.contains("hidden"))closeMobilePreview()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();e.shiftKey?redo():undo()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();redo()}});
window.addEventListener("resize",()=>{if(state&&autoFitZoom)fitZoom();updateSelectionOverlay()});
let photoAccessVerificationInFlight=false;
async function restoreCloudProject(projectData){
 const userId=auth?.currentUser?.uid;
 if(!userId)throw new Error("Please sign in again before restoring this project.");
 const existing=await allProjects(),names=new Set(existing.map(item=>String(item.name||"").toLowerCase()));
 const base=String(projectData.name||"Untitled Photo Project").replace(/[<>]/g,"").slice(0,60)||"Untitled Photo Project";
 const stem=base+" (Restored)";let name=stem,index=2;while(names.has(name.toLowerCase()))name=stem+" "+index++;
 const restored=clone(projectData),newId=id(),now=Date.now();
 restored.id=newId;restored.name=name;restored.createdAt=now;restored.updatedAt=now;restored.thumbnail=null;restored.ownerUid=userId;
 const markLayers=layers=>{if(!Array.isArray(layers))return;for(const layer of layers){if(layer&&typeof layer==="object"&&layer.type==="image"&&!layer.blob){layer.blob=null;layer.missingMedia=true;}}};
 markLayers(restored.layers);if(restored.originalSnapshot)markLayers(restored.originalSnapshot.layers);
 const d=db||await openDB();
 await new Promise((resolve,reject)=>{
  let tx;
  try{tx=d.transaction(STORE,"readwrite");tx.objectStore(STORE).add(restored);}
  catch(error){reject(error);return;}
  tx.oncomplete=resolve;
  tx.onerror=()=>reject(tx.error||new Error("Could not save the restored Photo Editor project."));
  tx.onabort=()=>reject(tx.error||new Error("The Photo Editor restore was cancelled."));
 });
 await refreshRecent();showScreen("start");
 toast(restored.layers?.some(layer=>layer.type==="image"&&layer.missingMedia)?"Project restored. Reimport its original images to fill the placeholders.":"Cloud project restored as a new local project.");
 return{id:newId,name};
}
async function verifyPhotoEditorAccess(){
 const title=$("photoAccessTitle"),message=$("photoAccessMessage"),status=$("photoAccessStatus"),retry=$("retryPhotoAccess");
 if(photoAccessVerificationInFlight)return;
 photoAccessVerificationInFlight=true;
 document.body.classList.remove("photo-access-granted");
 retry.hidden=true;retry.disabled=true;title.textContent="Verifying premium access";message.textContent="Please wait while we securely confirm your account permissions.";status.textContent="Secure access check in progress";
 try{
  await authReady;
  if(!auth?.currentUser)throw new Error("Please sign in with your Google account to continue.");
  if(typeof workerRequest!=="function")throw new Error("Secure account verification is unavailable. Please refresh and try again.");
  const result=await workerRequest({action:"photo_editor_workspace_access"});
  if(result?.allowed!==true)throw new Error("Premium access is required to open Photo Studio. Please ask the TrivexaAI administrator for approval.");
  window.__photoEditorAccessGranted=true;
  document.body.classList.add("photo-access-granted");
  status.textContent="Premium access verified";
  db=await openDB();
  mountCloudProjectSync({tool:"photo-editor",workerRequest,getCurrent:async()=>state?({id:state.id,name:state.name,projectData:{...state,mediaNote:"Image layer source files remain on this device and must be reselected on another device."}}):null,restoreProject:restoreCloudProject});
  const projectId=new URLSearchParams(location.search).get("id");
  if(projectId){await openExisting(projectId)}else{showScreen("start");await refreshRecent()}
 }catch(e){
  window.__photoEditorAccessGranted=false;
  title.textContent=e?.code==="ADVANCED_ACCESS_REQUIRED"?"Premium access required":"Access verification failed";
  message.textContent=e?.message||"Your account could not be verified. The Photo Studio and saved projects remain locked.";
  status.textContent="Workspace locked until secure verification succeeds";
  retry.hidden=false;
 }finally{
  photoAccessVerificationInFlight=false;
  retry.disabled=false;
 }
}
window.__photoEditorAccessGranted=false;
$("retryPhotoAccess").addEventListener("click",verifyPhotoEditorAccess);
async function boot(){try{setupToolGroups();await verifyPhotoEditorAccess()}catch(e){$("photoAccessTitle").textContent="Access verification failed";$("photoAccessMessage").textContent=e?.message||"Please refresh and try again.";$("retryPhotoAccess").hidden=false}}
boot();
