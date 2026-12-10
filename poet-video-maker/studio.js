import {authReady,getAccountProfile,authConfigured} from "../auth/auth-client.js";

const screen=document.getElementById("stateScreen");
const workspace=document.getElementById("workspace");
const shell=document.getElementById("appShell");

const templates=[
 {id:"after-rain",name:"After the rain",category:"Sad",mood:"Moody · Cinematic",description:"A quiet, rain-soaked mood for reflective poetry.",scene:"rain",tags:"rain emotional lonely reflection"},
 {id:"midnight-window",name:"Midnight window",category:"Sad",mood:"Deep · Atmospheric",description:"A dark, intimate scene for words that stay unspoken.",scene:"midnight",tags:"night dark lonely"},
 {id:"golden-hour",name:"Golden hour",category:"Romantic",mood:"Warm · Dreamy",description:"Soft sunset warmth for love, memories and gentle lines.",scene:"dusk",tags:"sunset love warm"},
 {id:"rose-evening",name:"Rose evening",category:"Romantic",mood:"Soft · Elegant",description:"A rose-tinted evening palette for romantic poetry.",scene:"rose",tags:"pink romance evening"},
 {id:"new-beginnings",name:"New beginnings",category:"Motivational",mood:"Epic · Inspiring",description:"A rising dawn atmosphere for hope and fresh starts.",scene:"dawn",tags:"sunrise hope success"},
 {id:"summit-light",name:"Summit light",category:"Motivational",mood:"Bold · Uplifting",description:"A bright horizon mood for courage and determination.",scene:"summit",tags:"mountain bold courage"},
 {id:"quiet-places",name:"Quiet places",category:"Nature",mood:"Calm · Atmospheric",description:"A peaceful forest palette for thoughtful, grounded words.",scene:"forest",tags:"forest trees calm"},
 {id:"ocean-breath",name:"Ocean breath",category:"Nature",mood:"Fresh · Serene",description:"Cool ocean tones for stillness and a sense of space.",scene:"ocean",tags:"sea water waves"},
 {id:"stardust",name:"Stardust",category:"Dreamy",mood:"Ethereal · Soft",description:"A floating, celestial mood for imaginative poetry.",scene:"dreamy",tags:"stars space fantasy"},
 {id:"lavender-dream",name:"Lavender dream",category:"Dreamy",mood:"Pastel · Hazy",description:"A gentle lavender atmosphere for delicate, dreamy lines.",scene:"lavender",tags:"purple pastel soft"}
];

let activeCategory="All";
let activeTemplate=templates[0];
let uploadUrl=null;
let uploadFile=null;

function showError(title,message){
 screen.classList.add("error");
 screen.innerHTML="";
 const mark=document.createElement("div");mark.className="loader";mark.textContent="!";
 const heading=document.createElement("h1");heading.textContent=title;
 const detail=document.createElement("p");detail.textContent=message;
 const link=document.createElement("a");link.href="../index.html";link.className="back-link";link.textContent="Return to Creator Hub";
 screen.append(mark,heading,detail,link);
 shell.setAttribute("aria-busy","false");
}

function renderTemplates(){
 const grid=document.getElementById("templateGrid");
 const query=document.getElementById("templateSearch").value.trim().toLowerCase();
 const filtered=templates.filter(item=>{
  const categoryMatch=activeCategory==="All"||item.category===activeCategory;
  const textMatch=[item.name,item.category,item.mood,item.description,item.tags].join(" ").toLowerCase().includes(query);
  return categoryMatch&&textMatch;
 });
 grid.replaceChildren();
 document.getElementById("templateCount").textContent=filtered.length+" SCENES";
 if(!filtered.length){
  const empty=document.createElement("p");empty.className="empty-state";empty.textContent="No scenes match your search. Try another keyword or category.";grid.append(empty);return;
 }
 for(const item of filtered){
  const button=document.createElement("button");button.type="button";button.className="template-card"+(activeTemplate.id===item.id&&!uploadFile?" selected":"");button.dataset.templateId=item.id;button.setAttribute("aria-pressed",String(activeTemplate.id===item.id&&!uploadFile));
  const art=document.createElement("span");art.className="template-art "+item.scene;
  const number=document.createElement("span");number.textContent=String(templates.indexOf(item)+1).padStart(2,"0");
  const title=document.createElement("b");title.textContent=item.name;art.append(number,title);
  const meta=document.createElement("span");meta.className="template-meta";
  const category=document.createElement("strong");category.textContent=item.category;
  const mood=document.createElement("small");mood.textContent=item.mood;meta.append(category,mood);
  button.append(art,meta);
  button.addEventListener("click",()=>selectTemplate(item));
  grid.append(button);
 }
}

function selectTemplate(item){
 activeTemplate=item;
 clearUploadedVideo(false);
 document.getElementById("previewStage").dataset.scene=item.scene;
 document.getElementById("previewCaption").textContent="Scene preset · "+item.name;
 document.getElementById("selectedTemplateName").textContent=item.name;
 document.getElementById("selectedTemplateDescription").textContent=item.description;
 document.getElementById("previewState").textContent="PREVIEW ONLY";
 renderTemplates();
}

function setSourceTab(tab){
 const curated=tab==="curated";
 document.getElementById("curatedPanel").hidden=!curated;
 document.getElementById("uploadsPanel").hidden=curated;
 document.getElementById("curatedTab").classList.toggle("active",curated);
 document.getElementById("uploadsTab").classList.toggle("active",!curated);
 document.getElementById("curatedTab").setAttribute("aria-selected",String(curated));
 document.getElementById("uploadsTab").setAttribute("aria-selected",String(!curated));
}

function clearUploadedVideo(resetStatus=true){
 const video=document.getElementById("backgroundPreview");
 video.onloadedmetadata=null;video.onerror=null;video.pause();video.removeAttribute("src");video.load();video.hidden=true;
 if(uploadUrl){URL.revokeObjectURL(uploadUrl);uploadUrl=null;}
 uploadFile=null;
 document.getElementById("removeUploadButton").hidden=true;
 if(resetStatus)document.getElementById("uploadStatus").textContent="No custom video selected.";
}

function handleVideoUpload(file){
 const status=document.getElementById("uploadStatus");
 if(!file){return;}
 const allowedTypes=["video/mp4","video/webm","video/quicktime","video/ogg"];
 const allowedExtensions=/\.(mp4|webm|mov|m4v|ogv)$/i;
 if(!(allowedTypes.includes(file.type)||allowedExtensions.test(file.name))){
  status.textContent="Unsupported file. Choose an MP4, WebM, MOV or OGV video.";return;
 }
 if(file.size>100*1024*1024){status.textContent="This video is larger than 100 MB. Choose a smaller file.";return;}
 if(file.size===0){status.textContent="The selected file is empty. Choose another video.";return;}
 clearUploadedVideo(false);
 const url=URL.createObjectURL(file);
 uploadUrl=url;uploadFile=file;
 const video=document.getElementById("backgroundPreview");
 video.src=url;video.hidden=false;video.dataset.pendingUrl=url;
 status.textContent="Checking video duration and browser playback…";
 video.onloadedmetadata=()=>{
  if(video.duration>120){
   URL.revokeObjectURL(url);video.pause();video.removeAttribute("src");video.load();video.hidden=true;uploadUrl=null;uploadFile=null;
   status.textContent="This video is longer than 2 minutes. Choose a shorter video.";return;
  }
  if(!Number.isFinite(video.duration)||video.duration<=0){
   URL.revokeObjectURL(url);video.pause();video.removeAttribute("src");video.load();video.hidden=true;uploadUrl=null;uploadFile=null;
   status.textContent="Could not read this video's duration. Try another supported video.";return;
  }
  document.getElementById("previewStage").dataset.scene="uploaded";
  document.getElementById("previewCaption").textContent="Your video · "+file.name;
  document.getElementById("selectedTemplateName").textContent="Custom background video";
  document.getElementById("selectedTemplateDescription").textContent="A local preview of your selected video. It has not been uploaded or saved.";
  document.getElementById("previewState").textContent="LOCAL VIDEO";
  document.getElementById("removeUploadButton").hidden=false;
  status.textContent=file.name+" · "+Math.round(video.duration)+" sec · "+(file.size/1024/1024).toFixed(1)+" MB · local only";
  video.play().catch(()=>{status.textContent+=" · Press play in the video preview controls if needed.";});
  renderTemplates();
 };
 video.onerror=()=>{
  URL.revokeObjectURL(url);video.removeAttribute("src");video.load();video.hidden=true;uploadUrl=null;uploadFile=null;
  status.textContent="This browser could not preview the video. Try an MP4 or WebM file.";
 };
}


function setupTypography(){
 const stage=document.getElementById("previewStage");
 const copy=document.getElementById("previewCopy");
 const title=document.getElementById("previewTitle");
 const controls=["poemText","fontFamily","fontSize","textColor","textAlign","lineSpacing","letterSpacing","textOpacity","textEffect","textPanel"];
 const el=id=>document.getElementById(id);
 const update=()=>{
  title.textContent=el("poemText").value||"Your words appear here";
  const families={serif:'Georgia, "Times New Roman", serif',sans:'Arial, Helvetica, sans-serif',urdu:'"Noto Nastaliq Urdu","Noto Naskh Arabic","Jameel Noori Nastaleeq",serif',elegant:'"Palatino Linotype", "Book Antiqua", serif'};
  title.style.fontFamily=families[el("fontFamily").value];
  title.style.fontSize=el("fontSize").value+"px";
  title.style.color=el("textColor").value;
  title.style.textAlign=el("textAlign").value;
  title.style.lineHeight=el("lineSpacing").value;
  title.style.letterSpacing=el("letterSpacing").value+"px";
  title.style.opacity=String(Number(el("textOpacity").value)/100);
  const effect=el("textEffect").value;
  title.style.webkitTextStroke=effect==="outline"?"1px #171020":"";
  title.style.textShadow=effect==="glow"?"0 0 8px currentColor,0 0 20px currentColor":effect==="shadow"?"0 3px 14px #000b": "none";
  copy.classList.toggle("has-text-panel",el("textPanel").checked);
  el("fontSizeValue").textContent=el("fontSize").value;
  el("lineSpacingValue").textContent=el("lineSpacing").value;
  el("letterSpacingValue").textContent=el("letterSpacing").value;
  el("textOpacityValue").textContent=el("textOpacity").value;
  if(typeof selectedTimelineLayer==="function")applyTypographyToLayer();
 };
 controls.forEach(id=>el(id).addEventListener("input",update));
 el("resetTypography").addEventListener("click",()=>{
  el("fontFamily").value="serif";el("fontSize").value="26";el("textColor").value="#ffffff";
  el("textAlign").value="center";el("lineSpacing").value="1.35";el("letterSpacing").value="0";
  el("textOpacity").value="100";el("textEffect").value="shadow";el("textPanel").checked=false;update();
  el("typeStatus").textContent="Typography style reset.";
 });
 let dragging=false;
 copy.addEventListener("pointerdown",event=>{dragging=true;copy.setPointerCapture(event.pointerId);event.preventDefault();});
 copy.addEventListener("pointermove",event=>{
  if(!dragging)return;
  const rect=stage.getBoundingClientRect();
  const x=Math.max(8,Math.min(92,((event.clientX-rect.left)/rect.width)*100));
  const y=Math.max(8,Math.min(92,((event.clientY-rect.top)/rect.height)*100));
  copy.style.left=x+"%";copy.style.top=y+"%";copy.style.transform="translate(-50%,-50%)";
  el("positionReadout").textContent="Horizontal "+Math.round(x)+"% · Vertical "+Math.round(y)+"%";
 });
 const stop=()=>{dragging=false;};
 copy.addEventListener("pointerup",stop);copy.addEventListener("pointercancel",stop);
 update();
}


let timelineLayers=[{id:1,name:"Text layer 1",text:"Some feelings\nneed no sound.",start:0,end:8,x:50,y:50,entrance:"none",exit:"none",loop:"none",direction:"up",entranceDuration:.8,exitDuration:.8,delay:0,speed:1}];
let selectedLayerId=1;
let projectDuration=30;
let timelinePlaying=false;
let timelineFrame=0;
let timelineLastTime=0;
let timelineDrag=null;

function selectedTimelineLayer(){return timelineLayers.find(layer=>layer.id===selectedLayerId)||timelineLayers[0];}
function formatTime(value){return Number(value).toFixed(1)+"s";}
function updateLayerTiming(layer){
 layer.start=Math.max(0,Math.min(projectDuration-.1,Number(layer.start)||0));
 layer.end=Math.max(layer.start+.1,Math.min(projectDuration,Number(layer.end)||layer.start+.1));
}
function renderTimelinePreview(){
 const stage=document.getElementById("previewStage");
 const existing=new Map([...stage.querySelectorAll(".timeline-layer")].map(node=>[Number(node.dataset.layerId),node]));
 timelineLayers.forEach(layer=>{
  let node=existing.get(layer.id);
  if(!node){
   node=document.createElement("div");node.className="preview-copy timeline-layer";
   const title=document.createElement("strong");node.append(title);stage.append(node);
   node.addEventListener("pointerdown",event=>{selectedLayerId=Number(node.dataset.layerId);loadSelectedLayer();node.setPointerCapture(event.pointerId);event.preventDefault();});
   node.addEventListener("pointermove",event=>{if(!node.hasPointerCapture(event.pointerId))return;const rect=stage.getBoundingClientRect();const layer=timelineLayers.find(item=>item.id===Number(node.dataset.layerId));layer.x=Math.max(8,Math.min(92,((event.clientX-rect.left)/rect.width)*100));layer.y=Math.max(8,Math.min(92,((event.clientY-rect.top)/rect.height)*100));node.style.left=layer.x+"%";node.style.top=layer.y+"%";document.getElementById("positionReadout").textContent="Horizontal "+Math.round(layer.x)+"% · Vertical "+Math.round(layer.y)+"%";});
   node.addEventListener("pointerup",event=>{if(node.hasPointerCapture(event.pointerId))node.releasePointerCapture(event.pointerId);});
   node.addEventListener("pointercancel",()=>{});
  }
  node.dataset.layerId=String(layer.id);
  node.querySelector("strong").textContent=layer.text||"Your words appear here";
  node.style.left=layer.x+"%";node.style.top=layer.y+"%";
  node.style.transform="translate(-50%,-50%)";
  node.style.display=(timelinePlaying?timelineFrame: Number(document.getElementById("playhead").value))>=layer.start &&
   (timelinePlaying?timelineFrame: Number(document.getElementById("playhead").value))<layer.end?"block":"none";
  node.classList.toggle("has-text-panel",Boolean(layer.panel));
  const titleNode=node.querySelector("strong");
  titleNode.style.fontFamily=layer.fontFamily||'Georgia,"Times New Roman",serif';
  titleNode.style.fontSize=(layer.fontSize||26)+"px";
  titleNode.style.color=layer.color||"#ffffff";
  titleNode.style.textAlign=layer.align||"center";
  titleNode.style.lineHeight=layer.lineSpacing||1.35;
  titleNode.style.letterSpacing=(layer.letterSpacing||0)+"px";
  titleNode.style.opacity=String((layer.opacity??100)/100);
  titleNode.style.textShadow=layer.effect==="glow"?"0 0 8px currentColor,0 0 20px currentColor":layer.effect==="none"?"none":layer.effect==="outline"?"-1px -1px 0 #171020,1px -1px 0 #171020,-1px 1px 0 #171020,1px 1px 0 #171020":"0 3px 14px #000b";
  applyLayerAnimation(node,layer);
  existing.delete(layer.id);
 });
 existing.forEach(node=>node.remove());
}
function applyLayerAnimation(node,layer){
 const time=timelinePlaying?timelineFrame:Number(document.getElementById("playhead").value);
 const speed=Math.max(.5,Math.min(2,Number(layer.speed)||1));
 const entranceDuration=Math.max(.1,(Number(layer.entranceDuration)||.8)/speed);
 const exitDuration=Math.max(.1,(Number(layer.exitDuration)||.8)/speed);
 const delay=Math.max(0,Number(layer.delay)||0);
 const duration=layer.end-layer.start;
 const localTime=time-layer.start-delay;
 const activeDuration=Math.max(0,duration-delay);
 let opacity=Number(layer.opacity??100)/100,x=0,y=0,scale=1,clip="inset(0 0 0 0)";
 const direction=layer.direction||"up";
 const vector={up:[0,28],down:[0,-28],left:[28,0],right:[-28,0]}[direction]||[0,28];
 if(layer.entrance&&layer.entrance!=="none"&&localTime<entranceDuration){
  const p=Math.max(0,Math.min(1,localTime/entranceDuration)),eased=1-Math.pow(1-p,3);
  if(layer.entrance==="fade")opacity*=eased;
  if(layer.entrance==="slide"){x=vector[0]*(1-eased);y=vector[1]*(1-eased);}
  if(layer.entrance==="zoom")scale=.72+.28*eased;
  if(layer.entrance==="typewriter")clip="inset(0 "+(100-eased*100)+"% 0 0)";
 }
 const exitStart=activeDuration-exitDuration;
 if(layer.exit&&layer.exit!=="none"&&localTime>exitStart){
  const p=Math.max(0,Math.min(1,(localTime-exitStart)/exitDuration)),eased=p*p*(3-2*p);
  if(layer.exit==="fade")opacity*=1-eased;
  if(layer.exit==="slide"){x+=vector[0]*eased;y+=vector[1]*eased;}
  if(layer.exit==="zoom")scale*=1-.28*eased;
 }
 if(localTime<0)opacity=0;
 if(localTime>=0&&localTime<=duration){
  if(layer.loop==="float")y+=Math.sin(localTime*2.4)*5;
  if(layer.loop==="pulse")scale*=1+Math.sin(localTime*3.2)*.035;
  if(layer.loop==="gentle-zoom")scale*=1+Math.sin(localTime*.8)*.045;
 }
 node.style.opacity=String(Math.max(0,Math.min(1,opacity)));
 node.style.transform="translate(-50%,-50%) translate("+x+"px,"+y+"px) scale("+scale+")";
 node.style.clipPath=clip;
}
function applyTypographyToLayer(){
 const layer=selectedTimelineLayer();if(!layer)return;
 const el=id=>document.getElementById(id);
 layer.text=el("poemText").value;
 layer.fontFamily=({serif:'Georgia,"Times New Roman",serif',sans:"Arial,Helvetica,sans-serif",urdu:'"Noto Nastaliq Urdu","Noto Naskh Arabic","Jameel Noori Nastaleeq",serif',elegant:'"Palatino Linotype","Book Antiqua",serif'})[el("fontFamily").value];
 layer.fontKey=el("fontFamily").value;layer.fontSize=Number(el("fontSize").value);layer.color=el("textColor").value;layer.align=el("textAlign").value;
 layer.lineSpacing=Number(el("lineSpacing").value);layer.letterSpacing=Number(el("letterSpacing").value);
 layer.opacity=Number(el("textOpacity").value);layer.effect=el("textEffect").value;layer.panel=el("textPanel").checked;
 renderTimelinePreview();
}
function loadSelectedLayer(){
 const layer=selectedTimelineLayer();if(!layer)return;
 document.getElementById("poemText").value=layer.text;
 document.getElementById("activeLayerName").textContent=layer.name;
 document.getElementById("layerStart").value=layer.start.toFixed(1);
 document.getElementById("layerEnd").value=layer.end.toFixed(1);
 document.getElementById("layerDurationValue").textContent=formatTime(layer.end-layer.start);
 document.getElementById("deleteTextLayer").disabled=timelineLayers.length===1;
 const animationValues={entranceAnimation:layer.entrance||"none",exitAnimation:layer.exit||"none",loopAnimation:layer.loop||"none",animationDirection:layer.direction||"up",entranceDuration:layer.entranceDuration??.8,exitDuration:layer.exitDuration??.8,animationDelay:layer.delay??0,animationSpeed:layer.speed??1};
 Object.entries(animationValues).forEach(([id,value])=>{document.getElementById(id).value=String(value);});
 ["entranceDuration","exitDuration","animationDelay","animationSpeed"].forEach(id=>{const output=document.getElementById(id+"Value");if(output)output.textContent=Number(document.getElementById(id).value).toFixed(1);});
 document.getElementById("typeStatus").textContent="Editing "+layer.name+".";
 renderTimeline();
 applyTypographyToLayer();
}
function renderTimeline(){
 const lane=document.getElementById("textLane"),ruler=document.getElementById("timelineRuler");
 lane.replaceChildren();ruler.replaceChildren();
 for(let t=0;t<=projectDuration;t+=projectDuration<=30?5:10){
  const tick=document.createElement("span");tick.textContent=t+"s";tick.style.left=(t/projectDuration*100)+"%";ruler.append(tick);
 }
 timelineLayers.forEach(layer=>{
  const row=document.createElement("div");row.className="layer-row";
  const label=document.createElement("button");label.type="button";label.className="layer-name"+(layer.id===selectedLayerId?" selected":"");label.textContent=layer.name;label.addEventListener("click",()=>{selectedLayerId=layer.id;loadSelectedLayer();});row.append(label);
  const track=document.createElement("div");track.className="layer-track";
  const clip=document.createElement("button");clip.type="button";clip.className="layer-clip"+(layer.id===selectedLayerId?" selected":"");clip.textContent=layer.text.replace(/\s+/g," ").slice(0,28)||layer.name;const startEdge=document.createElement("span");startEdge.className="clip-edge start";const endEdge=document.createElement("span");endEdge.className="clip-edge end";clip.append(startEdge,endEdge);
  clip.style.left=(layer.start/projectDuration*100)+"%";clip.style.width=((layer.end-layer.start)/projectDuration*100)+"%";
  clip.setAttribute("aria-label",layer.name+" from "+formatTime(layer.start)+" to "+formatTime(layer.end));
  clip.addEventListener("click",()=>{selectedLayerId=layer.id;loadSelectedLayer();});
  clip.addEventListener("pointerdown",event=>{
   timelineDrag={id:layer.id,mode:event.target.classList.contains("start")?"start":event.target.classList.contains("end")?"end":"move",startX:event.clientX,originalStart:layer.start,originalEnd:layer.end,trackWidth:track.getBoundingClientRect().width};
   clip.setPointerCapture(event.pointerId);event.preventDefault();
  });
  clip.addEventListener("pointermove",event=>{
   if(!timelineDrag||timelineDrag.id!==layer.id)return;
   const delta=(event.clientX-timelineDrag.startX)/Math.max(1,timelineDrag.trackWidth)*projectDuration;
   const length=timelineDrag.originalEnd-timelineDrag.originalStart;
   if(timelineDrag.mode==="start"){layer.start=Math.max(0,Math.min(timelineDrag.originalEnd-.1,timelineDrag.originalStart+delta));}
   else if(timelineDrag.mode==="end"){layer.end=Math.max(timelineDrag.originalStart+.1,Math.min(projectDuration,timelineDrag.originalEnd+delta));}
   else{layer.start=Math.max(0,Math.min(projectDuration-length,timelineDrag.originalStart+delta));layer.end=layer.start+length;}
   clip.style.left=(layer.start/projectDuration*100)+"%";clip.style.width=((layer.end-layer.start)/projectDuration*100)+"%";
   if(layer.id===selectedLayerId){document.getElementById("layerStart").value=layer.start.toFixed(1);document.getElementById("layerEnd").value=layer.end.toFixed(1);document.getElementById("layerDurationValue").textContent=formatTime(layer.end-layer.start);}
   renderTimelinePreview();
  });
  const stop=()=>{if(timelineDrag?.id===layer.id){timelineDrag=null;renderTimeline();}};
  clip.addEventListener("pointerup",stop);clip.addEventListener("pointercancel",stop);
  track.append(clip);row.append(track);lane.append(row);
 });
 document.getElementById("playheadLine").style.left=(Number(document.getElementById("playhead").value)/projectDuration*100)+"%";
 document.getElementById("playhead").max=String(projectDuration);
 document.getElementById("projectDuration").value=String(projectDuration);
 document.getElementById("timelineStatus").textContent="Ready · "+timelineLayers.length+" text layer"+(timelineLayers.length===1?"":"s");
 renderTimelinePreview();
}
function setPlayhead(value){
 const time=Math.max(0,Math.min(projectDuration,Number(value)||0));
 document.getElementById("playhead").value=String(time);
 document.getElementById("playheadValue").textContent=formatTime(time);
 document.getElementById("playheadLine").style.left=(time/projectDuration*100)+"%";
 renderTimelinePreview();
}
function stopTimeline(){timelinePlaying=false;cancelAnimationFrame(timelineFrameHandle);document.getElementById("timelinePlay").textContent="▶ Play";document.getElementById("timelineStatus").textContent="Paused at "+formatTime(timelineFrame);renderTimelinePreview();}
let timelineFrameHandle=0;
function setupTimeline(){
 const el=id=>document.getElementById(id);
 // The timeline owns the live preview; keep the earlier single-text preview hidden to avoid duplicate text.
 timelineLayers[0].text=el("poemText").value;
 el("addTextLayer").addEventListener("click",()=>{
  if(timelineLayers.length>=12){el("timelineStatus").textContent="Maximum 12 text layers reached.";return;}
  const id=Math.max(...timelineLayers.map(item=>item.id))+1;
  const layer={id,name:"Text layer "+id,text:"Write your next line…",start:Math.min(projectDuration-1,selectedTimelineLayer().end),end:projectDuration,x:50,y:50,fontSize:24,color:"#ffffff",align:"center",lineSpacing:1.3,letterSpacing:0,opacity:100,effect:"shadow",panel:false,entrance:"fade",exit:"fade",loop:"none",direction:"up",entranceDuration:.8,exitDuration:.8,delay:0,speed:1};
  if(layer.end<=layer.start)layer.start=0;
  timelineLayers.push(layer);selectedLayerId=id;loadSelectedLayer();setPlayhead(layer.start);
 });
 el("deleteTextLayer").addEventListener("click",()=>{
  if(timelineLayers.length===1)return;
  timelineLayers=timelineLayers.filter(layer=>layer.id!==selectedLayerId);selectedLayerId=timelineLayers[0].id;loadSelectedLayer();
 });
 const animationControls={entranceAnimation:["entrance","change"],exitAnimation:["exit","change"],loopAnimation:["loop","change"],animationDirection:["direction","change"],entranceDuration:["entranceDuration","input"],exitDuration:["exitDuration","input"],animationDelay:["delay","input"],animationSpeed:["speed","input"]};
 Object.entries(animationControls).forEach(([id,[property,eventName]])=>{
  el(id).addEventListener(eventName,()=>{
   const layer=selectedTimelineLayer();layer[property]=el(id).type==="range"?Number(el(id).value):el(id).value;
   const output=el(id+"Value");if(output)output.textContent=Number(el(id).value).toFixed(1);
   renderTimelinePreview();
  });
 });
 const updateTiming=()=>{
  const layer=selectedTimelineLayer();layer.start=Number(el("layerStart").value);layer.end=Number(el("layerEnd").value);updateLayerTiming(layer);
  el("layerStart").value=layer.start.toFixed(1);el("layerEnd").value=layer.end.toFixed(1);el("layerDurationValue").textContent=formatTime(layer.end-layer.start);renderTimeline();
 };
 el("layerStart").addEventListener("change",updateTiming);el("layerEnd").addEventListener("change",updateTiming);
 el("projectDuration").addEventListener("change",()=>{
  projectDuration=Number(el("projectDuration").value)||30;
  timelineLayers.forEach(layer=>{layer.start=Math.min(layer.start,projectDuration-.1);layer.end=Math.min(Math.max(layer.end,layer.start+.1),projectDuration);});
  el("playhead").max=String(projectDuration);setPlayhead(Math.min(Number(el("playhead").value),projectDuration));loadSelectedLayer();
 });
 el("playhead").addEventListener("input",event=>{if(timelinePlaying)stopTimeline();setPlayhead(event.target.value);});
 el("timelinePlay").addEventListener("click",()=>{
  if(timelinePlaying){stopTimeline();return;}
  if(Number(el("playhead").value)>=projectDuration)setPlayhead(0);
  timelinePlaying=true;timelineLastTime=0;el("timelinePlay").textContent="Ⅱ Pause";
  const step=now=>{
   if(!timelinePlaying)return;
   if(!timelineLastTime)timelineLastTime=now;
   timelineFrame=Number(el("playhead").value)+(now-timelineLastTime)/1000;timelineLastTime=now;
   if(timelineFrame>=projectDuration){setPlayhead(projectDuration);stopTimeline();return;}
   setPlayhead(timelineFrame);timelineFrameHandle=requestAnimationFrame(step);
  };
  timelineFrame=Number(el("playhead").value);timelineFrameHandle=requestAnimationFrame(step);
 });
 el("timelineStop").addEventListener("click",()=>{stopTimeline();setPlayhead(0);});
 el("previewCopy").hidden=true;
 loadSelectedLayer();
 el("animationNav").addEventListener("click",()=>{document.getElementById("animationHeading").scrollIntoView({behavior:"smooth",block:"center"});});
}

function setupLibrary(){
 document.getElementById("templateSearch").addEventListener("input",renderTemplates);
 document.getElementById("categoryFilters").addEventListener("click",event=>{
  const button=event.target.closest("button[data-category]");if(!button)return;
  activeCategory=button.dataset.category;
  document.querySelectorAll(".filter-chip").forEach(chip=>{const active=chip===button;chip.classList.toggle("active",active);chip.setAttribute("aria-pressed",String(active));});
  renderTemplates();
 });
 document.getElementById("curatedTab").addEventListener("click",()=>setSourceTab("curated"));
 document.getElementById("uploadsTab").addEventListener("click",()=>setSourceTab("uploads"));
 document.getElementById("backgroundVideoInput").addEventListener("change",event=>handleVideoUpload(event.target.files?.[0]));
 document.getElementById("removeUploadButton").addEventListener("click",()=>{clearUploadedVideo();selectTemplate(activeTemplate);});
 window.addEventListener("beforeunload",()=>{if(uploadUrl)URL.revokeObjectURL(uploadUrl);});
 renderTemplates();
}


function setupWizard(){
 const workspace=document.getElementById("workspace");
 workspace.classList.add("wizard-workspace");
 const main=workspace.querySelector(".main-area");
 const grid=main.querySelector(".studio-grid");
 const template=grid.querySelector(".template-column");
 const preview=grid.querySelector(".preview-column");
 const typography=document.getElementById("typographyEditor");
 const timeline=document.getElementById("timelineEditor");
 const side=workspace.querySelector(".side-panel");
 const inspector=workspace.querySelector(".inspector-panel");
 const welcome=main.querySelector(".welcome-row");
 side.hidden=true;inspector.hidden=true;welcome.hidden=true;
 const shell=document.createElement("section");shell.className="wizard-shell";
 const heading=document.createElement("div");heading.className="wizard-heading";
 heading.innerHTML='<div><span class="eyebrow">POET VIDEO WORKFLOW</span><h1>Create your poetry video</h1><p>Complete each step. Your preview stays beside you and updates as you edit.</p></div><span class="wizard-save-state" id="wizardSaveState">LOCAL PROJECT</span>';
 const progress=document.createElement("div");progress.className="wizard-progress";
 const steps=[["Template","Choose a background"],["Typography","Write and style"],["Audio","Add music (optional)"],["Timeline","Set timing"],["Save & Download","Export your video"]];
 const progressItems=document.createElement("div");progressItems.className="wizard-progress-items";
 steps.forEach((item,index)=>{const button=document.createElement("button");button.type="button";button.className="wizard-step";button.dataset.step=String(index);button.innerHTML='<span class="wizard-step-number">'+(index+1)+'</span><span><b>'+item[0]+'</b><small>'+item[1]+'</small></span>';button.disabled=true;progressItems.append(button);});
 progress.append(progressItems);
 const layout=document.createElement("div");layout.className="wizard-layout";
 const editor=document.createElement("div");editor.className="wizard-editor";
 const previewPane=document.createElement("div");previewPane.className="wizard-preview";
 previewPane.append(preview);
 const audio=document.createElement("section");audio.className="wizard-panel audio-step";audio.hidden=true;
 audio.innerHTML='<div class="section-head"><div><span class="eyebrow">STEP 3 · OPTIONAL AUDIO</span><h2>Add background audio</h2><p>Upload a music or audio file from your device. You can also skip this step.</p></div><span class="count-pill">OPTIONAL</span></div><div class="audio-upload-card"><label class="control-label" for="poetAudioInput">Choose audio file<input id="poetAudioInput" type="file" accept="audio/*"></label><audio id="poetAudioPreview" controls hidden></audio><label class="control-label" for="poetAudioVolume">Audio volume <output id="poetAudioVolumeValue">80%</output><input id="poetAudioVolume" type="range" min="0" max="100" value="80"></label><p id="poetAudioStatus" role="status">No audio selected. This step is optional.</p><button class="secondary-button" id="removePoetAudio" type="button" hidden>Remove audio</button></div>';
 const finish=document.createElement("section");finish.className="wizard-panel export-step";finish.hidden=true;
 finish.innerHTML='<div class="section-head"><div><span class="eyebrow">STEP 5 · FINAL OUTPUT</span><h2>Save & download</h2><p>Review your project and choose export settings.</p></div><span class="count-pill">FINAL STEP</span></div><div class="export-settings"><label class="control-label" for="exportFormat">Format<select id="exportFormat"><option value="auto">Best supported format</option><option value="video/mp4">MP4 (if supported by this browser)</option><option value="video/webm">WebM</option></select></label><label class="control-label" for="exportResolution">Resolution<select id="exportResolution"><option value="1080">1080 × 1920 (Full HD)</option><option value="720">720 × 1280 (HD)</option><option value="480">480 × 854 (SD)</option></select></label><label class="control-label" for="exportFps">Frame rate<select id="exportFps"><option value="30">30 FPS</option><option value="24">24 FPS</option><option value="60">60 FPS</option></select></label></div><div class="export-notice" id="exportNotice" role="status"><b>Video export engine is not connected yet.</b><p>These settings are collected here, but the final video download will be enabled after the rendering engine is implemented and tested.</p></div><button class="primary-button" id="saveProjectSettings" type="button">Save project settings</button><p id="projectSaveStatus" role="status">Project settings can be saved as a local project file. Uploaded media remains on this device.</p>';
 const footer=document.createElement("div");footer.className="wizard-footer";
 const back=document.createElement("button");back.type="button";back.className="secondary-button";back.id="wizardBack";back.textContent="← Back";
 const stepLabel=document.createElement("span");stepLabel.id="wizardStepLabel";stepLabel.textContent="Step 1 of 5";
 const next=document.createElement("button");next.type="button";next.className="primary-button";next.id="wizardNext";next.textContent="Continue →";
 footer.append(back,stepLabel,next);
 const top=document.createElement("div");top.className="wizard-top";top.append(heading,progress);
 editor.append(template,typography,audio,timeline,finish,footer);
 layout.append(editor,previewPane);
 shell.append(top,layout);
 main.append(shell);
 grid.remove();
 let current=0,audioUrl=null;
 const panels=[template,typography,audio,timeline,finish];
 const setStep=index=>{
  current=Math.max(0,Math.min(4,index));
  panels.forEach((panel,i)=>panel.hidden=i!==current);
  progressItems.querySelectorAll("button").forEach((button,i)=>{button.disabled=i>current;button.classList.toggle("current",i===current);button.classList.toggle("complete",i<current);button.setAttribute("aria-current",i===current?"step":"false");});
  back.disabled=current===0;
  next.hidden=current===4;
  next.textContent=current===3?"Review & Save →":"Continue →";
  stepLabel.textContent="Step "+(current+1)+" of 5";
  preview.querySelector(".preview-disclaimer").textContent=current<4?"Live preview · Changes update as you edit":"Final preview · Review before export";
  if(current===1)typography.scrollIntoView({block:"nearest"});
  if(current===3)renderTimelinePreview();
  shell.dataset.activeStep=String(current+1);
 };
 back.addEventListener("click",()=>setStep(current-1));
 next.addEventListener("click",()=>setStep(current+1));
 progressItems.addEventListener("click",event=>{const button=event.target.closest("button[data-step]");if(button&&!button.disabled)setStep(Number(button.dataset.step));});
 const audioInput=audio.querySelector("#poetAudioInput"),audioPreview=audio.querySelector("#poetAudioPreview");
 audioPreview.volume=.8;
 audioInput.addEventListener("change",()=>{
  const file=audioInput.files?.[0];if(!file)return;
  if(!file.type.startsWith("audio/")){audio.querySelector("#poetAudioStatus").textContent="Please choose a supported audio file.";audioInput.value="";return;}
  if(file.size>100*1024*1024){audio.querySelector("#poetAudioStatus").textContent="Audio file is larger than 100 MB.";audioInput.value="";return;}
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  audioUrl=URL.createObjectURL(file);audioPreview.src=audioUrl;audioPreview.hidden=false;
  audio.querySelector("#poetAudioStatus").textContent=file.name+" · "+(file.size/1024/1024).toFixed(1)+" MB · local only";
  audio.querySelector("#removePoetAudio").hidden=false;
 });
 audio.querySelector("#poetAudioVolume").addEventListener("input",event=>{audioPreview.volume=Number(event.target.value)/100;audio.querySelector("#poetAudioVolumeValue").textContent=event.target.value+"%";});
 audio.querySelector("#removePoetAudio").addEventListener("click",()=>{audioPreview.pause();audioPreview.removeAttribute("src");audioPreview.load();audioPreview.hidden=true;if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;audioInput.value="";audio.querySelector("#poetAudioStatus").textContent="No audio selected. This step is optional.";audio.querySelector("#removePoetAudio").hidden=true;});
 document.getElementById("saveProjectSettings").addEventListener("click",()=>{
  const project={formatVersion:1,product:"TrivexaAI Poet Video Maker",savedAt:new Date().toISOString(),template:activeTemplate,typography:{text:document.getElementById("poemText").value,font:document.getElementById("fontFamily").value,fontSize:document.getElementById("fontSize").value,color:document.getElementById("textColor").value,alignment:document.getElementById("textAlign").value},timeline:{duration:projectDuration,layers:timelineLayers},audio:{filename:audioInput.files?.[0]?.name||null,volume:audioPreview.volume}};
  const blob=new Blob([JSON.stringify(project,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="poet-video-project.json";a.click();URL.revokeObjectURL(url);
  document.getElementById("projectSaveStatus").textContent="Project settings file saved. Re-select local media when reopening; media files are not embedded.";
 });
 window.addEventListener("beforeunload",()=>{if(audioUrl)URL.revokeObjectURL(audioUrl);});
 setStep(0);
}

async function boot(){
 if(!authConfigured){showError("Sign-in unavailable","TrivexaAI authentication is not configured in this browser.");return;}
 try{
  await authReady;
  const profile=await Promise.race([getAccountProfile(),new Promise((_,reject)=>window.setTimeout(()=>reject(new Error("Access verification timed out. Check your connection and reload the studio.")),15000))]);
  if(profile?.access?.videoStudio!==true){
   showError("Premium Projects access required","This studio is available to approved Premium Projects accounts. Please contact the TrivexaAI administrator if you believe this is a mistake.");
   return;
  }
  setupLibrary();
  setupTypography();
  setupTimeline();
  setupWizard();
  screen.hidden=true;
  workspace.hidden=false;
  shell.setAttribute("aria-busy","false");
 }catch(error){
  showError("Unable to verify access",error?.message||"Please sign in and try again.");
 }
}
boot();