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
\nfunction setupLibrary(){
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

async function boot(){
 if(!authConfigured){showError("Sign-in unavailable","TrivexaAI authentication is not configured in this browser.");return;}
 try{
  await authReady;
  const profile=await getAccountProfile();
  if(profile?.access?.videoStudio!==true){
   showError("Premium Projects access required","This studio is available to approved Premium Projects accounts. Please contact the TrivexaAI administrator if you believe this is a mistake.");
   return;
  }
  setupLibrary();\n  setupTypography();
  screen.hidden=true;
  workspace.hidden=false;
  shell.setAttribute("aria-busy","false");
 }catch(error){
  showError("Unable to verify access",error?.message||"Please sign in and try again.");
 }
}
boot();