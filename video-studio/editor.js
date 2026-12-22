import {authReady,auth,getAccountProfile,workerRequest} from "../auth/auth-client.js";
import {mountCloudProjectSync} from "../shared/cloud-project-sync.js";
import {finalizeVideoExport} from "../shared/video-export-finalizer.js";
import {createLocalVideoTools,renderPersonCutoutFrame} from "./local-video-tools.js";
const $=id=>document.getElementById(id);
const projectKey="trivexaai_video_studio_projects_v1",dbName="trivexaai-video-studio",dbVersion=2,scaleDefault=64;
let db=null,project=null,clips=[],assets=[],urls=new Map(),selectedId=null,scale=scaleDefault,playhead=0,isPlaying=false,raf=0,lastFrame=0,activeVideoId=null,activeOverlayVideoId=null,activeBaseImageId=null,activeImageId=null,previewStickerElements=new Map(),audioNodes=new Map(),audioGraphs=new Map(),previewAudioContext=null,audioWaveforms=new Map(),audioWaveformPending=new Map(),audioWaveformUnavailable=new Set(),audioWaveformQueue=Promise.resolve(),saveTimer=0,saveQueue=Promise.resolve(),saveRevision=0,savedRevision=0,undoStack=[],redoStack=[],dragState=null,playheadDrag=null,previewDraft=null,exportBusy=false,exportController=null,lastExportBlob=null,lastExportFileName="",snapEnabled=true,proxyBusy=false,captionsBusy=false,voiceoverBusy=false,copiedKeyframe=null,activeKeyframeTime=null,exportQueue=[],exportQueueRunning=false,queuedExportClipsSnapshot=null;
const chromaCanvasCache=new WeakMap();
let localVideoTools=null,backgroundPreviewWarningShown=false;
let aiAssistantOpen=false,aiPlanBusy=false,aiPreviewActive=false,aiPreviewOriginal=null,aiPreviewAssetIds=null,aiCurrentPlan=null,aiPreviewCloudConsent=false,aiPendingProjectAction=null;
let aiPromptWriterBusy=false;
const horizontalMaskCanvasCache=new WeakMap();
const params=new URLSearchParams(location.search),projectId=params.get("id"),WORKER_URL="https://creatorkit-ai.abubakar647648.workers.dev";
function notify(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");clearTimeout(window.__editorToast);window.__editorToast=setTimeout(()=>el.classList.remove("show"),3600);}
function uid(){return crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2);}
function clone(x){return JSON.parse(JSON.stringify(x));}
function fmt(t){t=Math.max(0,Number(t)||0);const m=Math.floor(t/60),s=t%60;return String(m).padStart(2,"0")+":"+s.toFixed(1).padStart(4,"0");}
function duration(){return Math.max(10,...clips.map(c=>c.start+c.duration),0);}
function safeName(n){return String(n||"Untitled").replace(/[<>]/g,"").slice(0,60);}
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(dbName,dbVersion);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains("projects"))d.createObjectStore("projects",{keyPath:"id"});if(!d.objectStoreNames.contains("assets"))d.createObjectStore("assets",{keyPath:"id"});if(!d.objectStoreNames.contains("recovery"))d.createObjectStore("recovery",{keyPath:"id"});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error("Close older Video Studio tabs to finish the storage upgrade."));});}
function dbRequest(store,mode,fn){return new Promise((resolve,reject)=>{const tx=db.transaction(store,mode),s=tx.objectStore(store);let req,result;try{req=fn(s);}catch(e){reject(e);return;}if(req){req.onsuccess=()=>{result=req.result;};req.onerror=()=>reject(req.error||new Error("Database request failed"));}tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||new Error("Database transaction failed"));tx.onabort=()=>reject(tx.error||new Error("Database transaction was aborted"));});}
function projectFromLocal(){try{return (JSON.parse(localStorage.getItem(projectKey)||"[]")).find(p=>p.id===projectId&&p.ownerUid===auth?.currentUser?.uid)||null;}catch{return null;}}
function status(t){$("saveStatus").textContent=t;}
function snapshot(){if(aiPreviewActive)return;undoStack.push(clone(clips));if(undoStack.length>40)undoStack.shift();redoStack=[];updateHistoryButtons();}
function updateHistoryButtons(){$("undoBtn").disabled=!undoStack.length;$("redoBtn").disabled=!redoStack.length;}
function recoveryKey(){return "trivexaai_video_studio_recovery_"+projectId;}
function writeRecoveryDraft(){if(aiPreviewActive||!project||!db)return;const draft={id:projectId,projectId:project.id,name:safeName($("projectTitle").value||project.name),clips:clone(clips),updatedAt:new Date().toISOString()};try{localStorage.setItem(recoveryKey(),JSON.stringify(draft));}catch(error){status("Writing recovery backup to device storage…");}dbRequest("recovery","readwrite",store=>store.put(draft)).catch(error=>status("Recovery backup could not be written. Main auto-save is still active."));}
async function readRecoveryDraft(){let local=null,durable=null;try{const raw=localStorage.getItem(recoveryKey());if(raw){const draft=JSON.parse(raw);if(draft&&draft.projectId===projectId&&Array.isArray(draft.clips)&&Number.isFinite(Date.parse(draft.updatedAt)))local=draft;}}catch(error){}try{durable=await dbRequest("recovery","readonly",store=>store.get(projectId));if(!durable||durable.projectId!==projectId||!Array.isArray(durable.clips)||!Number.isFinite(Date.parse(durable.updatedAt)))durable=null;}catch(error){}if(!local)return durable;if(!durable)return local;return Date.parse(durable.updatedAt)>Date.parse(local.updatedAt)?durable:local;}
function scheduleSave(){if(aiPreviewActive)return;saveRevision++;writeRecoveryDraft();status("Saving…");clearTimeout(saveTimer);saveTimer=setTimeout(()=>{saveProject();},450);}
function saveProject(){if(aiPreviewActive||!project||!db)return Promise.resolve();clearTimeout(saveTimer);if(savedRevision>=saveRevision)saveRevision++;saveQueue=saveQueue.catch(()=>{}).then(async()=>{while(savedRevision<saveRevision){const revision=saveRevision,snapshot={...project,name:safeName($("projectTitle").value||project.name),clips:clone(clips),updatedAt:new Date().toISOString()};await dbRequest("projects","readwrite",s=>s.put(snapshot));project.name=snapshot.name;project.clips=clone(snapshot.clips);project.updatedAt=snapshot.updatedAt;savedRevision=revision;let indexWarning=false;try{const raw=localStorage.getItem(projectKey),list=raw?JSON.parse(raw):[];if(!Array.isArray(list))throw new Error("Project index is invalid.");const i=list.findIndex(p=>p.id===project.id);if(i>=0){list[i].name=snapshot.name;list[i].updatedAt=snapshot.updatedAt;localStorage.setItem(projectKey,JSON.stringify(list));}}catch(error){indexWarning=true;}const draft=await readRecoveryDraft();if(draft&&Date.parse(draft.updatedAt)<=Date.parse(snapshot.updatedAt)){try{localStorage.removeItem(recoveryKey());}catch(error){}try{await dbRequest("recovery","readwrite",store=>store.delete(projectId));}catch(error){}}if(indexWarning){status("Saved on this device · project list needs repair");notify("Your project content was saved. The project list could not be updated because browser storage is unavailable.");}else status("Saved on this device");}}).catch(error=>{status("Save failed · recovery backup kept");notify("Project save failed. Your recovery backup is kept on this device. Check browser storage space.");throw error;});return saveQueue;}
function assetUrl(id){return urls.get(id)||"";}
function assetById(id){return assets.find(a=>a.id===id);}
function isImportedAsset(asset){
 if(!asset)return false;
 if(asset.origin==="imported")return true;
 if(asset.sourceVideoAssetId||asset.origin==="derived"||asset.origin==="generated")return false;
 return true;
}
function requestAudioWaveform(asset){
 if(!asset||asset.type!=="audio"||audioWaveforms.has(asset.id)||audioWaveformPending.has(asset.id)||audioWaveformUnavailable.has(asset.id))return;
 const size=Number(asset.size)||Number(asset.blob?.size)||0,duration=Number(asset.duration)||0;
 if(size>20*1024*1024||duration>600){audioWaveformUnavailable.add(asset.id);return;}
 const AudioContextClass=window.AudioContext||window.webkitAudioContext;
 if(!AudioContextClass||!asset.blob?.arrayBuffer){audioWaveformUnavailable.add(asset.id);return;}
 const job=audioWaveformQueue.then(async()=>{
  let context=null;
  try{
   context=new AudioContextClass();
   const data=await asset.blob.arrayBuffer();
   const decoded=await context.decodeAudioData(data);
   const count=96,length=decoded.length,channels=Math.min(2,decoded.numberOfChannels),channelData=[];
   for(let channel=0;channel<channels;channel++)channelData.push(decoded.getChannelData(channel));
   const peaks=[];
   for(let bucket=0;bucket<count;bucket++){
    const from=Math.floor(bucket*length/count),to=Math.max(from+1,Math.floor((bucket+1)*length/count));let peak=0;
    for(const samples of channelData)for(let i=from;i<Math.min(to,length);i++)peak=Math.max(peak,Math.abs(samples[i]||0));
    peaks.push(Math.max(.025,Math.min(1,peak)));
   }
   audioWaveforms.set(asset.id,peaks);
  }catch(error){audioWaveformUnavailable.add(asset.id);}
  finally{
   if(context){try{await context.close();}catch(error){}}
   audioWaveformPending.delete(asset.id);
   if(!$("editorApp").hidden)renderTimeline();
  }
 });
 audioWaveformPending.set(asset.id,job);
 audioWaveformQueue=job.catch(()=>{});
}
function assetType(file){if(file.type.startsWith("video/"))return"video";if(file.type.startsWith("audio/"))return"audio";if(file.type.startsWith("image/"))return"image";return null;}
function measureDuration(file,type){return new Promise(resolve=>{if(type==="image"){resolve(5);return;}const u=URL.createObjectURL(file),el=document.createElement(type==="video"?"video":"audio");el.preload="metadata";el.onloadedmetadata=()=>{const d=Number.isFinite(el.duration)&&el.duration>0?el.duration:5;URL.revokeObjectURL(u);resolve(d);};el.onerror=()=>{URL.revokeObjectURL(u);resolve(5);};el.src=u;});}
function endOfTrack(track){return clips.filter(c=>c.track===track).reduce((m,c)=>Math.max(m,c.start+c.duration),0);}
async function importFiles(files){for(const file of files){const type=assetType(file);if(!type){notify("This file type is not supported.");continue;}if(file.size>750*1024*1024){notify("This file is over 750 MB. Try a smaller file on this device.");continue;}const d=await measureDuration(file,type),a={id:uid(),projectId:project.id,name:file.name,type,mime:file.type,size:file.size,duration:d,blob:file,origin:"imported",createdAt:new Date().toISOString()};try{await dbRequest("assets","readwrite",s=>s.put(a));assets.push(a);urls.set(a.id,URL.createObjectURL(file));const track=type==="audio"?"audio":type==="video"?"video":"overlay";snapshot();clips.push({id:uid(),assetId:a.id,name:file.name,type,track,start:playhead,sourceStart:0,duration:Math.max(.2,d),volume:1});}catch(e){notify("Could not store "+file.name+". Check browser storage space.");}}renderAll();scheduleSave();}
function renderAssets(){
 const list=$("assetList"),importedAssets=assets.filter(isImportedAsset);
 $("assetCount").textContent=importedAssets.length+" imported";list.replaceChildren();
 if(!importedAssets.length){const e=document.createElement("div");e.className="empty";e.textContent="No imported files yet. Import a video, audio file or image to get started.";list.append(e);return;}
 for(const a of importedAssets){
  const row=document.createElement("div");row.className="asset";row.dataset.assetId=a.id;
  const ico=document.createElement("div");ico.className="asset-icon";ico.textContent=a.type==="video"?"▶":a.type==="audio"?"♫":"▧";
  const info=document.createElement("div");info.className="asset-info";
  const name=document.createElement("strong");name.textContent=a.name;name.title=a.name;
  const meta=document.createElement("small");meta.textContent=a.type.toUpperCase()+" · "+(a.duration||5).toFixed(1)+"s";
  if(a.type==="video"&&a.proxyAssetId)meta.textContent+=" · Proxy ready";
  info.append(name,meta);
  const actions=document.createElement("div");actions.className="asset-actions";
  if(a.type==="video"){
   const proxy=document.createElement("button");proxy.className="asset-proxy";proxy.type="button";
   const proxyAsset=assetById(a.proxyAssetId);
   if(proxyAsset){proxy.textContent=a.useProxy===false?"Use proxy":"Use original";proxy.title=a.useProxy===false?"Switch preview to the lightweight proxy":"Switch preview back to the original video";proxy.addEventListener("click",()=>toggleProxyUse(a.id));}
   else{proxy.textContent="Create proxy";proxy.title="Create a lightweight preview copy (maximum 960px on the longest edge)";proxy.disabled=proxyBusy;proxy.addEventListener("click",()=>createVideoProxy(a.id,proxy));}
   actions.append(proxy);
  }
  const add=document.createElement("button");add.className="asset-add";add.textContent="Add";
  add.addEventListener("click",()=>{snapshot();const track=a.type==="audio"?"audio":a.type==="video"?"video":"overlay";clips.push({id:uid(),assetId:a.id,name:a.name,type:a.type,track,start:playhead,sourceStart:0,duration:Math.max(.2,a.duration||5),volume:1});selectedId=clips[clips.length-1].id;renderAll();scheduleSave();});
  actions.append(add);row.append(ico,info,actions);list.append(row);
 }
}
async function toggleProxyUse(assetId){
 const asset=assetById(assetId),proxy=assetById(asset?.proxyAssetId);if(!asset||!proxy)return;
 const previous=asset.useProxy;asset.useProxy=asset.useProxy===false;
 try{await dbRequest("assets","readwrite",store=>store.put(asset));renderAssets();renderPreview();notify(asset.useProxy?"Proxy preview enabled. Original video is still used for export.":"Original preview enabled.");}
 catch(error){asset.useProxy=previous;notify("Could not update the preview setting. Please try again.");}
}
async function createVideoProxy(assetId,button){
 const asset=assetById(assetId);if(!asset||asset.type!=="video"||proxyBusy)return;
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){notify("Proxy creation is not supported in this browser. Please use the latest Chrome or Edge.");return;}
 const sourceUrl=assetUrl(asset.id);if(!sourceUrl){notify("The original video is not available in this project.");return;}
 proxyBusy=true;button.disabled=true;button.textContent="Preparing…";
 let video=null,canvasStream=null,sourceStream=null,recordStream=null,recorder=null,frameId=0,endedHandler=null;
 try{
  video=document.createElement("video");video.preload="auto";video.playsInline=true;video.muted=true;video.src=sourceUrl;
  await new Promise((resolve,reject)=>{if(video.readyState>=1){resolve();return;}video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("The original video could not be decoded by this browser."));video.load();});
  const duration=Number(video.duration)||Number(asset.duration)||0;
  if(!Number.isFinite(duration)||duration<=0)throw new Error("The video duration could not be read.");
  const sourceWidth=video.videoWidth||1280,sourceHeight=video.videoHeight||720;
  const proxyScale=Math.min(1,960/Math.max(sourceWidth,sourceHeight)),width=Math.max(2,Math.round(sourceWidth*proxyScale/2)*2),height=Math.max(2,Math.round(sourceHeight*proxyScale/2)*2);
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw new Error("Could not prepare the proxy canvas.");
  canvasStream=canvas.captureStream(24);
  const capture=video.captureStream||video.mozCaptureStream;
  if(!capture)throw new Error("This browser cannot capture the original video's audio for a proxy. Please use the latest Chrome or Edge.");
  sourceStream=capture.call(video);
  recordStream=new MediaStream([...canvasStream.getVideoTracks(),...sourceStream.getAudioTracks()]);
  const types=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"];
  const mimeType=types.find(type=>MediaRecorder.isTypeSupported(type));
  if(!mimeType)throw new Error("This browser cannot create WebM proxy files.");
  const chunks=[];recorder=new MediaRecorder(recordStream,{mimeType,videoBitsPerSecond:1400000,audioBitsPerSecond:96000});
  const result=new Promise((resolve,reject)=>{
   recorder.ondataavailable=event=>{if(event.data?.size)chunks.push(event.data);};
   recorder.onerror=event=>reject(event.error||new Error("Proxy recording failed."));
   recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||mimeType}));
  });
  video.currentTime=0;
  recorder.start(1000);
  const draw=()=>{
   if(!video||recorder.state==="inactive")return;
   if(video.readyState>=2){try{ctx.drawImage(video,0,0,width,height);}catch(error){}}
   const percent=Math.min(99,Math.floor(video.currentTime/duration*100));
   button.textContent="Making "+percent+"%";
   if(!video.ended)frameId=requestAnimationFrame(draw);
  };
  endedHandler=()=>{cancelAnimationFrame(frameId);try{if(video.readyState>=2)ctx.drawImage(video,0,0,width,height);}catch(error){};setTimeout(()=>{if(recorder&&recorder.state!=="inactive")recorder.stop();},250);};
  video.addEventListener("ended",endedHandler,{once:true});
  await video.play();draw();
  const blob=await result;
  if(!blob||blob.size<1000)throw new Error("The proxy file is empty. Please try another video.");
  const proxy={id:uid(),projectId:project.id,name:asset.name+" (Proxy)",type:"video",mime:blob.type,size:blob.size,duration,blob,origin:"derived",sourceVideoAssetId:asset.id,createdAt:new Date().toISOString()};
  await dbRequest("assets","readwrite",store=>store.put(proxy));
  asset.proxyAssetId=proxy.id;asset.useProxy=true;
  try{await dbRequest("assets","readwrite",store=>store.put(asset));}
  catch(error){await dbRequest("assets","readwrite",store=>store.delete(proxy.id));throw error;}
  assets.push(proxy);urls.set(proxy.id,URL.createObjectURL(blob));
  renderAssets();renderPreview();notify("Proxy created. Preview now uses the lighter copy; export keeps the original video.");
 }catch(error){notify("Proxy could not be created: "+(error?.message||"Please try again."));button.disabled=false;button.textContent="Create proxy";}
 finally{
  proxyBusy=false;if(frameId)cancelAnimationFrame(frameId);
  if(video&&endedHandler)video.removeEventListener("ended",endedHandler);
  if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch(error){}}
  for(const stream of [recordStream,canvasStream,sourceStream])if(stream)stream.getTracks().forEach(track=>track.stop());
  if(video){video.pause();video.removeAttribute("src");video.load();}
  renderAssets();
 }
}
function renderRuler(width){const r=$("ruler");r.replaceChildren();r.style.width=width+"px";const step=scale>=100?1:scale>=48?2:5;for(let t=0;t<=width/scale;t+=step){const tick=document.createElement("div");tick.className="tick";tick.style.left=(116+t*scale)+"px";tick.textContent=t+"s";r.append(tick);}}
function fitTimeline(){
 const viewport=$("timelineScroll");
 if(!viewport)return;
 const totalSeconds=Math.max(18,duration()+5);
 const usableWidth=Math.max(240,viewport.clientWidth-116);
 scale=Math.max(24,Math.min(140,Math.floor(usableWidth/totalSeconds)));
 $("zoomSlider").value=String(scale);
 renderTimeline();
 viewport.scrollLeft=0;
}
function renderTimeline(){
 const max=Math.max(18,duration()+5),width=Math.max($("timelineScroll").clientWidth,116+max*scale);
 $("timelineInner").style.width=width+"px";document.documentElement.style.setProperty("--scale",scale+"px");renderRuler(width);
 document.querySelectorAll(".track-row").forEach(row=>{
  const track=row.dataset.track,content=row.querySelector(".track-content");
  content.style.width=(width-116)+"px";content.replaceChildren();
  clips.filter(c=>c.track===track).forEach(c=>{
   const el=document.createElement("div");
   el.className="clip "+(c.type==="audio"?"audio":c.type==="text"?"text":"")+(c.track==="captions"?" captions":"")+(c.id===selectedId?" selected":"");
   el.style.left=(c.start*scale)+"px";el.style.width=Math.max(34,c.duration*scale)+"px";
   el.dataset.id=c.id;el.dataset.track=track;el.title=c.name||"Clip";
   const left=document.createElement("span");left.className="trim";left.dataset.edge="left";
   if(c.type==="audio"){
    const asset=assetById(c.assetId),peaks=audioWaveforms.get(c.assetId);
    if(peaks&&asset){
     const wave=document.createElement("canvas");wave.className="clip-waveform";wave.setAttribute("aria-hidden","true");
     const sourceDuration=Math.max(.01,Number(asset.duration)||Number(c.duration)||1);
     const startIndex=Math.max(0,Math.min(peaks.length-1,Math.floor((Number(c.sourceStart)||0)/sourceDuration*peaks.length)));
     const endIndex=Math.max(startIndex+1,Math.min(peaks.length,Math.ceil(((Number(c.sourceStart)||0)+c.duration)/sourceDuration*peaks.length)));
     const visible=peaks.slice(startIndex,endIndex),clipWidth=Number.parseFloat(el.style.width)||120;
     wave.width=Math.max(1,Math.floor(clipWidth-18));wave.height=26;
     const waveContext=wave.getContext("2d");
     if(waveContext){
      const barCount=Math.min(visible.length,Math.max(10,Math.floor(wave.width/3)));
      waveContext.strokeStyle="rgba(166,255,229,.9)";waveContext.lineWidth=Math.max(1,Math.min(2,wave.width/Math.max(1,barCount*2)));waveContext.lineCap="round";
      for(let i=0;i<barCount;i++){
       const from=Math.floor(i*visible.length/barCount),to=Math.max(from+1,Math.floor((i+1)*visible.length/barCount));
       let peak=0;for(let j=from;j<Math.min(to,visible.length);j++)peak=Math.max(peak,visible[j]||0);
       const x=(i+.5)*wave.width/barCount,height=Math.max(2,24*peak);
       waveContext.beginPath();waveContext.moveTo(x,13-height/2);waveContext.lineTo(x,13+height/2);waveContext.stroke();
      }
     }
     el.append(left,wave);
    }else{
     el.append(left);
     if(asset&&!audioWaveforms.has(c.assetId)&&!audioWaveformUnavailable.has(c.assetId))requestAudioWaveform(asset);
    }
   }else el.append(left);
   const label=document.createElement("span");label.className="clip-name";
   label.textContent=c.type==="text"?"T "+(c.text||c.name):c.name;
   const right=document.createElement("span");right.className="trim";right.dataset.edge="right";
   el.append(label,right);
   el.addEventListener("pointerdown",clipPointerDown);
   el.addEventListener("click",e=>{e.stopPropagation();selectClip(c.id);});
   content.append(el);
  });
 });
 $("playhead").style.left=(116+playhead*scale)+"px";$("playhead").style.height="200px";
 $("timelineDuration").textContent=duration().toFixed(1)+" sec";$("currentTime").textContent=fmt(playhead);$("totalTime").textContent=fmt(duration());
 $("splitBtn").disabled=!selectedId;$("deleteTimelineBtn").disabled=!selectedId;
}
function renderAll(){renderAssets();renderTimeline();renderInspector();renderPreview();}
function selectClip(id){selectedId=id;renderTimeline();renderInspector();renderPreview();}
function selectedClip(){return clips.find(c=>c.id===selectedId)||null;}
function openBrandKit(){const w=window.open("../brand-kit/?target=video-studio","trivexaBrandKit");if(!w)notify("Allow pop-ups to open your Brand Kit.");}
document.getElementById("brandKitLink")?.addEventListener("click",event=>{event.preventDefault();openBrandKit();});
window.addEventListener("message",event=>{if(event.origin!==location.origin||event.source===window||event.data?.type!=="trivexaai:apply-brand-kit")return;const raw=event.data.brand||{},allowedFonts=["Arial, sans-serif","Georgia, serif","Verdana, sans-serif","Trebuchet MS, sans-serif","Impact, sans-serif"],safeColor=value=>/^#[0-9a-f]{6}$/i.test(String(value||""))?String(value):"#9b6cff",b={name:String(raw.name||"Brand Kit").slice(0,70),primary:safeColor(raw.primary),secondary:safeColor(raw.secondary),accent:safeColor(raw.accent),font:allowedFonts.includes(raw.font)?raw.font:"Arial, sans-serif"};if(!project){notify("Open a Video Studio project before applying a brand kit.");return;}const selected=selectedClip(),targets=selected&&selected.type==="text"?[selected]:clips.filter(c=>c.type==="text");if(!targets.length){notify("Add a text clip to the timeline before applying brand styles.");return;}if(!confirm("Apply “"+String(b.name||"Brand Kit")+"”?\n\n"+targets.length+" text clip(s) will receive the selected brand colors and font. Text, timing and layout will remain unchanged."))return;snapshot();targets.forEach((clip,index)=>{clip.color=[b.primary,b.secondary,b.accent][index%3];clip.font=String(b.font||"Arial, sans-serif");});renderAll();scheduleSave();notify("Brand styles applied to "+targets.length+" text clip(s).");});

function animationBase(c){return{x:Number(c.x??0),y:Number(c.y??0),scale:Number(c.scale??1),rotation:Number(c.rotation??0),opacity:Number(c.opacity??1)};}
function animatedValues(c,local){
 const base=animationBase(c),frames=Array.isArray(c.keyframes)?c.keyframes.slice().sort((a,b)=>a.time-b.time):[];
 if(!frames.length)return base;
 const readFrame=k=>({...base,...(k.values||{})});
 const ease=(value,mode)=>{const p=Math.max(0,Math.min(1,value));if(mode==="ease-in")return p*p;if(mode==="ease-out")return 1-(1-p)*(1-p);if(mode==="ease-in-out")return p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2;return p;};
 if(local<=frames[0].time){
  if(frames[0].time<=0.0001)return readFrame(frames[0]);
  const first=readFrame(frames[0]),p=ease(local/frames[0].time,frames[0].easing||"linear");
  return{x:base.x+(first.x-base.x)*p,y:base.y+(first.y-base.y)*p,scale:base.scale+(first.scale-base.scale)*p,rotation:base.rotation+(first.rotation-base.rotation)*p,opacity:base.opacity+(first.opacity-base.opacity)*p};
 }
 if(local>=frames[frames.length-1].time)return readFrame(frames[frames.length-1]);
 let a=frames[0],b=frames[frames.length-1];
 for(let i=0;i<frames.length-1;i++){if(local>=frames[i].time&&local<=frames[i+1].time){a=frames[i];b=frames[i+1];break;}}
 const av=readFrame(a),bv=readFrame(b),span=Math.max(.0001,b.time-a.time),p=ease((local-a.time)/span,a.easing||"linear");
 return{x:av.x+(bv.x-av.x)*p,y:av.y+(bv.y-av.y)*p,scale:av.scale+(bv.scale-av.scale)*p,rotation:av.rotation+(bv.rotation-av.rotation)*p,opacity:av.opacity+(bv.opacity-av.opacity)*p};
}
function updateRangeFill(el){
 const min=Number(el.min||0),max=Number(el.max||100),value=Number(el.value||0),pct=max>min?Math.max(0,Math.min(100,(value-min)/(max-min)*100)):0;
 el.style.setProperty("--range-progress",pct+"%");
 el.style.setProperty("--range-thumb-border",pct<=0.01?"#6b607c":"#a75cff");
 el.classList.toggle("range-off",pct<=0.01);
}
function refreshRangeFills(){document.querySelectorAll('input[type="range"]').forEach(updateRangeFill);}
function renderInspector(){
 const c=selectedClip();
 if(previewDraft&&previewDraft.id!==c?.id)previewDraft=null;
 $("inspectorHint").classList.toggle("hidden",!!c);
 $("clipInspector").classList.toggle("hidden",!c);
 if(!c)return;
 const shown=previewDraft&&previewDraft.id===c.id?previewDraft:c;
 $("removeVideoBgBtn").textContent=c.type==="video"&&shown.bgRemoveEnabled?"✓ Person BG On":"✂ Remove Person BG";
 const linkedAudio=c.type==="video"&&clips.some(item=>item.type==="audio"&&item.detachedFromVideoId===c.id);
 if(c.type==="video"&&linkedAudio&&!c.audioDetached){c.audioDetached=true;c.volume=0;scheduleSave();}
 const isDetachedVideo=c.type==="video"&&!!(c.audioDetached||linkedAudio||shown.audioDetached);
 $("detachAudioBtn").hidden=c.type!=="video"||isDetachedVideo;
 $("detachedAudioHint").hidden=!isDetachedVideo;
 const media=c.type==="video"||c.type==="image",isText=c.type==="text",visual=media||isText;
 $("propName").value=shown.name||"";
 $("propStart").value=Number(shown.start.toFixed(2));
 $("propDuration").value=Number(shown.duration.toFixed(2));
 $("volumeProp").classList.toggle("hidden",!(c.type==="video"||c.type==="audio")||(c.type==="video"&&isDetachedVideo));
 $("propVolume").value=isDetachedVideo?0:(shown.volume??1);
 $("fadeProps").classList.toggle("hidden",c.type!=="audio");
 $("propFadeIn").value=shown.fadeIn??0;
 $("propFadeOut").value=shown.fadeOut??0;
 $("audioEffectProps").classList.toggle("hidden",c.type!=="audio");
 $("propAudioBass").value=shown.audioBass??0;
 $("propAudioMid").value=shown.audioMid??0;
 $("propAudioTreble").value=shown.audioTreble??0;
 $("propAudioPan").value=shown.audioPan??0;
 $("transformProps").classList.toggle("hidden",!media);
 $("effectProps").classList.toggle("hidden",!media);
 $("transitionProps").classList.toggle("hidden",!media);
 $("nameGroup").classList.remove("hidden");$("transformGroup").classList.toggle("hidden",!media);$("effectsGroup").classList.toggle("hidden",!media);$("advancedVideoGroup").classList.toggle("hidden",!media);$("speedRampProps").classList.toggle("hidden",c.type!=="video");$("chromaProps").classList.toggle("hidden",c.type!=="video");$("textGroup").classList.toggle("hidden",!isText);$("keyframeGroup").classList.toggle("hidden",!visual);$("audioGroup").classList.toggle("hidden",!(c.type==="audio"||(c.type==="video"&&!isDetachedVideo)));
 $("propFilterPreset").value=shown.filterPreset||"none";
 $("propBrightness").value=shown.brightness??1;
 $("propContrast").value=shown.contrast??1;
 $("propSaturation").value=shown.saturation??1;
 $("propBlur").value=shown.blur??0;
 $("propHue").value=shown.hue??0;
 $("propTransition").value=shown.transition||"none";
 $("propTransitionDuration").value=shown.transitionDuration??0.6;
 $("propSpeedStart").value=String(shown.speedStart??1);$("propSpeedEnd").value=String(shown.speedEnd??1);
 $("propChromaEnabled").checked=!!shown.chromaEnabled;$("propChromaColor").value=shown.chromaColor||"#00ff00";$("propChromaTolerance").value=shown.chromaTolerance??85;$("propChromaSoftness").value=shown.chromaSoftness??55;$("propMaskShape").value=shown.maskShape||"none";$("propMaskTop").value=shown.maskTop??25;$("propMaskBottom").value=shown.maskBottom??75;$("propMaskFeather").value=shown.maskFeather??3;$("propMaskAngle").value=shown.maskAngle??0;$("propMaskAngleValue").textContent=String(shown.maskAngle??0);$("horizontalMaskControls").classList.toggle("hidden",shown.maskShape!=="horizontal");
 $("propScale").value=shown.scale??1;
 $("propRotation").value=shown.rotation??0;
 $("propX").value=shown.x??0;
 $("propY").value=shown.y??0;
 $("propOpacity").value=shown.opacity??1;
 $("propFlipX").checked=!!shown.flipX;$("propFlipY").checked=!!shown.flipY;$("propFramingMode").value=shown.framingMode||"project";
 $("textProp").classList.toggle("hidden",!isText);
 $("textStyleProps").classList.toggle("hidden",!isText);
 $("keyframeProps").classList.toggle("hidden",!visual);
 if(isText){
  $("propText").value=shown.text||"";
  $("propTextColor").value=shown.color||"#ffffff";
  $("propFontSize").value=shown.fontSize??42;
  $("propFont").value=shown.font||"Arial, sans-serif";
  $("propWeight").value=String(shown.weight??800);
  $("propTextAlign").value=shown.align||"center";
  $("propBgColor").value=shown.bgColor||"#000000";
  $("propBgOpacity").value=shown.bgOpacity??0;
  $("propItalic").checked=!!shown.italic;
  $("propTextRotation").value=shown.rotation??0;
  $("propTextOpacity").value=shown.opacity??1;
  $("propTextEffect").value=shown.textEffect||"shadow";
  $("propTextTransition").value=shown.textTransition||"none";
  $("propTextTransitionDuration").value=shown.textTransitionDuration??.4;
 }
 refreshRangeFills();
 renderKeyframes();
}
function effectiveClip(c){return previewDraft&&previewDraft.id===c.id?previewDraft:c;}
function activeAt(t,track){return clips.map(effectiveClip).filter(c=>c.track===track&&t>=c.start&&t<c.start+c.duration).sort((a,b)=>b.start-a.start)[0]||null;}
function hexRgba(hex,alpha){const h=String(hex||"#000000").replace("#","");const n=parseInt(h.length===3?h.split("").map(x=>x+x).join(""):h,16);if(!Number.isFinite(n))return "rgba(0,0,0,"+alpha+")";return "rgba("+((n>>16)&255)+","+((n>>8)&255)+","+(n&255)+","+Math.max(0,Math.min(1,alpha))+")";}
function clipEnvelope(c,local){let g=1;const fi=Math.max(0,Number(c.fadeIn)||0),fo=Math.max(0,Number(c.fadeOut)||0);if(fi>0)g=Math.min(g,Math.max(0,Math.min(1,local/fi)));if(fo>0)g=Math.min(g,Math.max(0,Math.min(1,(c.duration-local)/fo)));return g;}
function visualFilter(c,extraBlur=0){const b=c.brightness??1,co=c.contrast??1,s=c.saturation??1,bl=Math.max(0,(c.blur||0)+extraBlur),h=c.hue||0;return "brightness("+b+") contrast("+co+") saturate("+s+") blur("+bl+"px) hue-rotate("+h+"deg)";}
function maskBoundaryQuad(c,width,height){
 const w=Math.max(1,Number(width)||1),h=Math.max(1,Number(height)||1),angle=Math.max(-90,Math.min(90,Number(c&&c.maskAngle)||0))*Math.PI/180;
 const sin=Math.sin(angle),cos=Math.cos(angle),reach=Math.hypot(w,h)*2;
 const line=value=>{
  const offset=(Number(value)-50)*h/100,cx=-offset*sin,cy=offset*cos;
  return [{x:cx-cos*reach,y:cy-sin*reach},{x:cx+cos*reach,y:cy+sin*reach}];
 };
 const topValue=Math.max(0,Math.min(95,Number((c&&c.maskTop)??25)));
 const bottomValue=Math.max(topValue+5,Math.min(100,Number((c&&c.maskBottom)??75)));
 const top=line(topValue),bottom=line(bottomValue);
 return [top[0],top[1],bottom[1],bottom[0]];
}
function clipMaskClipPath(c,el){
 const shape=typeof c==="string"?c:(c&&c.maskShape)||"none";
 if(shape==="circle")return "circle(50% at 50% 50%)";
 if(shape==="ellipse")return "ellipse(50% 50% at 50% 50%)";
 if(shape==="rounded")return "inset(0 round 12%)";
 if(shape==="left-half")return "inset(0 50% 0 0)";
 if(shape==="right-half")return "inset(0 0 0 50%)";
 if(shape==="horizontal"){
  if(Number(c&&c.maskFeather)>0)return "none";
  const width=Math.max(1,el&&el.clientWidth||1000),height=Math.max(1,el&&el.clientHeight||560);
  const points=maskBoundaryQuad(c,width,height);
  return "polygon("+points.map(p=>((p.x+width/2)/width*100)+"% "+((p.y+height/2)/height*100)+"%").join(", ")+")";
 }
 return "none";
}
function clipMaskGradient(c,el){
 if(!c||c.maskShape!=="horizontal"||Number(c.maskFeather)<=0)return "";
 const top=Math.max(0,Math.min(95,Number(c.maskTop??25))),bottom=Math.max(top+5,Math.min(100,Number(c.maskBottom??75))),feather=Math.max(0,Math.min(20,Number(c.maskFeather)||0));
 const angle=Math.max(-90,Math.min(90,Number(c.maskAngle)||0))*Math.PI/180,sin=Math.sin(angle),cos=Math.cos(angle);
 const width=Math.max(1,el&&el.clientWidth||1000),height=Math.max(1,el&&el.clientHeight||560),extent=(Math.abs(sin)*width+Math.abs(cos)*height)/2;
 const stop=p=>Math.max(0,Math.min(100,(extent+p)/(2*extent)*100));
 const topP=(top/100-.5)*height,bottomP=(bottom/100-.5)*height,soft=feather/100*height;
 return "linear-gradient("+(180+angle*180/Math.PI)+"deg, transparent "+stop(topP-soft)+"%, #fff "+stop(topP)+"%, #fff "+stop(bottomP)+"%, transparent "+stop(bottomP+soft)+"%)";
}
function applyVisualStyle(el,c,local,stageRelative=false){
 const motion=animatedValues(c,local),type=c.transition||"none",dur=Math.max(.1,Math.min(Number(c.transitionDuration)||.6,c.duration||.6)),p=type==="none"?1:Math.max(0,Math.min(1,local/dur));
 let x=motion.x,scale=Math.max(.1,Math.min(4,motion.scale)),opacity=motion.opacity,extraBlur=0;
 if(type==="fade")opacity*=p;
 else if(type==="zoom"){opacity*=p;scale*=.82+.18*p;}
 else if(type==="slide-left"){x+=(1-p)*18;opacity*=Math.min(1,p*1.4);}
 else if(type==="blur-reveal"){extraBlur=(1-p)*14;opacity*=Math.min(1,p*1.5);}
 const flipScaleX=scale*(c.flipX?-1:1),flipScaleY=scale*(c.flipY?-1:1);
 const selectedFraming=c.framingMode||"project",effectiveFraming=selectedFraming==="project"?($("previewFit")?$("previewFit").value:"contain"):selectedFraming;el.style.objectFit=effectiveFraming==="cover"||effectiveFraming==="fill"?"cover":effectiveFraming==="stretch"?"fill":"contain";el.style.objectPosition="center center";
 if(stageRelative){el.style.inset="auto";el.style.left="calc(50% + "+x+"%)";el.style.top="calc(50% + "+motion.y+"%)";el.style.transform="translate(-50%, -50%) rotate("+motion.rotation+"deg) scale("+flipScaleX+","+flipScaleY+")";}
 else{el.style.transform="translate("+x+"%, "+motion.y+"%) rotate("+motion.rotation+"deg) scale("+flipScaleX+","+flipScaleY+")";}
 el.style.opacity=String(Math.max(0,Math.min(1,opacity)));
 el.style.clipPath=clipMaskClipPath(c,el);
 const masks=[];if(type==="wipe-left")masks.push("linear-gradient(to right, #fff 0%, #fff "+(p*100)+"%, transparent "+(p*100)+"%, transparent 100%)");const horizontalGradient=clipMaskGradient(c,el);if(horizontalGradient)masks.push(horizontalGradient);
 el.style.maskImage=masks.length?masks.join(", "):"none";el.style.webkitMaskImage=el.style.maskImage;el.style.maskComposite=masks.length>1?"intersect":"add";el.style.webkitMaskComposite=masks.length>1?"source-in":"source-over";el.style.maskSize="100% 100%";el.style.maskRepeat="no-repeat";
 el.style.filter=visualFilter(c,extraBlur);el.style.transformOrigin="center center";
}
function clipSpeedStart(c){return Math.max(.25,Math.min(4,Number(c&&c.speedStart)||1));}
function clipSpeedEnd(c){return Math.max(.25,Math.min(4,Number(c&&c.speedEnd)||1));}
function clipSpeedAt(c,local){
 const duration=Math.max(.001,Number(c&&c.duration)||.001),u=Math.max(0,Math.min(1,local/duration));
 return clipSpeedStart(c)+(clipSpeedEnd(c)-clipSpeedStart(c))*u;
}
function clipSourceElapsed(c,local){
 const duration=Math.max(.001,Number(c&&c.duration)||.001),u=Math.max(0,Math.min(1,local/duration));
 const start=clipSpeedStart(c),end=clipSpeedEnd(c),average=(start+end)/2;
 const sourceDuration=Number(c&&c.speedSourceDuration)>0?Number(c.speedSourceDuration):duration;
 return sourceDuration*((start*u+.5*(end-start)*u*u)/average);
}
function clipSourceTime(c,local){return Math.max(0,(Number(c&&c.sourceStart)||0)+clipSourceElapsed(c,local));}
function clipPlaybackRate(c,local){return clipSpeedAt(c,local);}
function parseHexColor(value){
 const hex=String(value||"#00ff00").replace("#",""),full=hex.length===3?hex.split("").map(v=>v+v).join(""):hex;
 const n=parseInt(full,16);return Number.isFinite(n)?[(n>>16)&255,(n>>8)&255,n&255]:[0,255,0];
}
function processChromaSource(source,c,maxDimension=1280){
 const sw=source.videoWidth||source.naturalWidth||source.width,sh=source.videoHeight||source.naturalHeight||source.height;
 if(!sw||!sh) return source;
 let canvas=chromaCanvasCache.get(c);
 if(!canvas){canvas=document.createElement("canvas");chromaCanvasCache.set(c,canvas);}
 const factor=Math.min(1,maxDimension/Math.max(sw,sh)),width=Math.max(1,Math.round(sw*factor)),height=Math.max(1,Math.round(sh*factor));
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 const ctx=canvas.getContext("2d",{willReadFrequently:true});
 ctx.clearRect(0,0,width,height);ctx.drawImage(source,0,0,width,height);
 const frame=ctx.getImageData(0,0,width,height),pixels=frame.data,key=parseHexColor(c.chromaColor);
 const tolerance=Math.max(0,Number(c.chromaTolerance??85)),softness=Math.max(0,Number(c.chromaSoftness??55)),innerSq=tolerance*tolerance,outerSq=(tolerance+softness)*(tolerance+softness);
 const greenKey=key[1]>key[0]*1.25&&key[1]>key[2]*1.25;
 for(let i=0;i<pixels.length;i+=4){
  const dr=pixels[i]-key[0],dg=pixels[i+1]-key[1],db=pixels[i+2]-key[2],distanceSq=dr*dr+dg*dg+db*db;
  if(distanceSq<=innerSq){pixels[i+3]=0;continue;}
  if(softness>0&&distanceSq<outerSq){
   const alpha=Math.max(0,Math.min(1,(Math.sqrt(distanceSq)-tolerance)/softness));
   pixels[i+3]=Math.round(pixels[i+3]*alpha);
   if(greenKey){const dominant=Math.max(pixels[i],pixels[i+2]);pixels[i+1]=Math.round(Math.min(pixels[i+1],dominant+(pixels[i+1]-dominant)*alpha));}
  }
 }
 ctx.putImageData(frame,0,0);return canvas;
}
function drawPreviewFit(ctx,source,width,height,fit){
 const sw=source.videoWidth||source.naturalWidth||source.width,sh=source.videoHeight||source.naturalHeight||source.height;
 if(!sw||!sh)return;
 const factor=fit==="cover"?Math.max(width/sw,height/sh):Math.min(width/sw,height/sh);
 const dw=sw*factor,dh=sh*factor;ctx.drawImage(source,(width-dw)/2,(height-dh)/2,dw,dh);
}
function renderChromaPreview(video,c,local,canvasId="chromaPreview"){
 const canvas=$(canvasId);
 if(!c.chromaEnabled||video.readyState<2){canvas.style.display="none";canvas.removeAttribute("data-clip-id");video.style.visibility="visible";return;}
 try{
  const keyed=processChromaSource(video,c,720),stage=$("previewStage"),width=Math.max(1,Math.min(850,Math.round(stage.clientWidth||640))),height=Math.max(1,Math.round(width*(stage.clientHeight/Math.max(1,stage.clientWidth))));
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  const ctx=canvas.getContext("2d");ctx.clearRect(0,0,width,height);drawPreviewFit(ctx,keyed,width,height,$("previewFit").value);
  canvas.dataset.clipId=c.id;canvas.style.display="block";applyVisualStyle(canvas,c,local);video.style.visibility="hidden";
 }catch(error){canvas.style.display="none";video.style.visibility="visible";}
}
function renderBackgroundRemovalPreview(video,c,local,canvasId){
 const canvas=$(canvasId);
 if(!c.bgRemoveEnabled||video.readyState<2){canvas.style.display="none";canvas.removeAttribute("data-clip-id");video.style.visibility="visible";return;}
 try{
  const cutout=renderPersonCutoutFrame(video,c.id);
  if(!cutout){canvas.style.display="none";video.style.visibility="visible";return;}
  const stage=$("previewStage"),width=Math.max(1,Math.min(850,Math.round(stage.clientWidth||640))),height=Math.max(1,Math.round(width*(stage.clientHeight/Math.max(1,stage.clientWidth))));
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Could not prepare the person cutout preview.");
  ctx.clearRect(0,0,width,height);
  const mode=c.framingMode||"project",fit=mode==="fill"?"cover":mode==="stretch"?"stretch":mode==="fit"?"contain":$("previewFit").value;
  const previewSource=c.chromaEnabled?processChromaSource(cutout,c,720):cutout;
  if(fit==="stretch")ctx.drawImage(previewSource,0,0,width,height);
  else drawPreviewFit(ctx,previewSource,width,height,fit==="cover"?"cover":"contain");
  canvas.dataset.clipId=c.id;canvas.style.display="block";applyVisualStyle(canvas,c,local);video.style.visibility="hidden";
 }catch(error){
  canvas.style.display="none";canvas.removeAttribute("data-clip-id");video.style.visibility="visible";
  if(!backgroundPreviewWarningShown){backgroundPreviewWarningShown=true;notify("Person background preview could not refresh. Try turning the effect off and on again.");}
 }
}
function hideChromaPreview(canvasId="chromaPreview",videoId="videoPreview"){
 const canvas=$(canvasId);if(canvas){canvas.style.display="none";canvas.removeAttribute("data-clip-id");}
 const video=$(videoId);if(video)video.style.visibility="visible";
}
function stopPreviewVideoLayer(video,canvasId,activeKey){
 video.pause();video.removeAttribute("src");video.style.display="none";video.style.visibility="visible";
 hideChromaPreview(canvasId,video.id);return null;
}
function renderPreviewVideoLayer(c,video,canvasId,activeKey){
 if(!c)return stopPreviewVideoLayer(video,canvasId,activeKey);
 const local=playhead-c.start;video.style.display="block";video.style.visibility="visible";
 applyVisualStyle(video,c,local);video.dataset.clipId=c.id;
 video.volume=c.audioDetached?0:Math.max(0,Math.min(1,(c.volume??1)*clipEnvelope(c,local)));
 const originalAsset=assetById(c.assetId),proxyAsset=originalAsset&&originalAsset.useProxy!==false?assetById(originalAsset.proxyAssetId):null;
 const previewAssetId=proxyAsset?proxyAsset.id:c.assetId,previewKey=c.id+"|"+previewAssetId;
 if(activeKey!==previewKey){video.pause();video.src=assetUrl(previewAssetId);video.load();activeKey=previewKey;}
 const ct=clipSourceTime(c,local);
 try{video.playbackRate=clipPlaybackRate(c,local);if(video.readyState>=1&&Math.abs(video.currentTime-ct)>.65)video.currentTime=Math.min(ct,Math.max(0,(Number.isFinite(video.duration)?video.duration:ct)-.03));}catch(error){}
 if(isPlaying){if(video.paused)video.play().catch(()=>{});}else video.pause();
 if(c.bgRemoveEnabled)renderBackgroundRemovalPreview(video,c,local,canvasId);else renderChromaPreview(video,c,local,canvasId);
 return activeKey;
}
function ensureStickerStagePosition(c,hasVideo){
 if(!c||c.imagePositionMode==="stage")return;
 const real=clips.find(item=>item.id===c.id);if(!real)return;
 const oldX=Number(real.x)||0,oldY=Number(real.y)||0,factor=hasVideo?.48:1,offset=hasVideo?22:0;
 real.x=Number((offset+oldX*factor).toFixed(3));real.y=Number((offset+oldY*factor).toFixed(3));
 if(Array.isArray(real.keyframes))real.keyframes=real.keyframes.map(frame=>{
  if(!frame.values)return frame;
  const values={...frame.values};
  if(values.x!==undefined)values.x=Number((offset+Number(values.x||0)*factor).toFixed(3));
  if(values.y!==undefined)values.y=Number((offset+Number(values.y||0)*factor).toFixed(3));
  return {...frame,values};
 });
 real.imagePositionMode="stage";
 if(previewDraft&&previewDraft.id===c.id){previewDraft.x=real.x;previewDraft.y=real.y;previewDraft.keyframes=clone(real.keyframes||[]);previewDraft.imagePositionMode="stage";}
 scheduleSave();
}
let previewResizeObserver=null;
function fitPreviewStage(){
 const area=$("previewArea"),stage=$("previewStage");
 if(!project||!area||!stage)return;
 const output=exportCanvasSize();
 const areaWidth=area.clientWidth,areaHeight=area.clientHeight;
 if(areaWidth<=0||areaHeight<=0)return;
 const areaStyle=getComputedStyle(area);
 const padX=parseFloat(areaStyle.paddingLeft||0)+parseFloat(areaStyle.paddingRight||0);
 const padY=parseFloat(areaStyle.paddingTop||0)+parseFloat(areaStyle.paddingBottom||0);
 const availableWidth=Math.max(0,areaWidth-padX);
 const availableHeight=Math.max(0,areaHeight-padY);
 if(availableWidth<=0||availableHeight<=0)return;
 const fitKey=[output.width,output.height,areaWidth,areaHeight,padX,padY].join(":");
 if(stage.dataset.fitKey===fitKey)return;
 const ratio=output.width/output.height;
 const width=Math.min(850,availableWidth,availableHeight*ratio);
 const height=width/ratio;
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return;
 stage.style.width=width.toFixed(2)+"px";
 stage.style.height=height.toFixed(2)+"px";
 stage.dataset.fitKey=fitKey;
}
function renderPreview(){
 const base=activeAt(playhead,"video");
 const baseVideo=base&&base.type==="video"?base:null,baseImage=base&&base.type==="image"?base:null;
 const overlayVideo=clips.map(effectiveClip).filter(c=>c.track==="overlay"&&c.type==="video"&&playhead>=c.start&&playhead<c.start+c.duration).sort((a,b)=>a.start-b.start).at(-1)||null;
 const overlayImages=clips.map(effectiveClip).filter(c=>c.track==="overlay"&&c.type==="image"&&playhead>=c.start&&playhead<c.start+c.duration).sort((a,b)=>a.start-b.start);
 const video=$("videoPreview"),overlayVideoEl=$("overlayVideoPreview"),baseImg=$("baseImagePreview"),legacyImg=$("imagePreview"),stickerLayer=$("overlayStickerLayer");
 const hasVisual=!!(baseVideo||baseImage||overlayVideo||overlayImages.length);
 $("previewPlaceholder").style.display=hasVisual?"none":"block";
 activeVideoId=renderPreviewVideoLayer(baseVideo,video,"chromaPreview",activeVideoId);
 activeOverlayVideoId=renderPreviewVideoLayer(overlayVideo,overlayVideoEl,"overlayChromaPreview",activeOverlayVideoId);
 activeBaseImageId=renderPreviewImageLayer(baseImage,baseImg,activeBaseImageId,false,false);
 activeImageId=renderPreviewImageLayer(null,legacyImg,activeImageId);
 const activeStickerIds=new Set(overlayImages.map(c=>c.id));
 for(const [id,element] of previewStickerElements){
  if(!activeStickerIds.has(id)){element.remove();previewStickerElements.delete(id);}
 }
 for(const clip of overlayImages){
  let element=previewStickerElements.get(clip.id);
  if(!element){
   element=document.createElement("img");element.className="overlay-sticker-item";element.alt=clip.name||"Sticker";element.draggable=false;
   previewStickerElements.set(clip.id,element);
  }
  element.alt=clip.name||"Sticker";
  stickerLayer.append(element);
  const nextKey=renderPreviewImageLayer(clip,element,element.dataset.activeKey||null,true,!!(baseVideo||baseImage||overlayVideo));
  element.dataset.activeKey=nextKey||"";
 }
 const texts=clips.map(effectiveClip).filter(c=>(c.track==="text"||c.track==="captions")&&playhead>=c.start&&playhead<c.start+c.duration);
 $("textPreview").replaceChildren();
 texts.forEach(c=>{
  const span=document.createElement("div");span.textContent=c.text||"Text";span.dataset.clipId=c.id;
  span.style.position="absolute";span.style.pointerEvents="auto";span.style.touchAction="none";span.style.cursor="move";
  const local=playhead-c.start,motion=animatedValues(c,local),entrance=textEntranceValues(c,local);
  span.style.left=(50+motion.x)+"%";span.style.top="calc("+(50+motion.y)+"% + "+entrance.y+"%)";
  span.style.transform="translate(-50%,-50%) scale("+(motion.scale*entrance.scale)+") rotate("+motion.rotation+"deg)";
  span.style.opacity=String(Math.max(0,Math.min(1,motion.opacity*entrance.opacity)));span.style.maxWidth="88%";span.style.boxSizing="border-box";
  span.style.color=c.color||"#ffffff";span.style.fontFamily=c.font||"Arial, sans-serif";
  span.style.fontSize=Math.max(10,Math.min(120,Number(c.fontSize)||42))+"px";span.style.fontWeight=String(c.weight||800);
  span.style.fontStyle=c.italic?"italic":"normal";span.style.textAlign=c.align||"center";span.style.lineHeight="1.12";
  span.style.whiteSpace="pre-wrap";span.style.overflowWrap="anywhere";
  span.style.padding=(Number(c.bgOpacity||0)>0?"8px 13px":"2px 4px");span.style.borderRadius="7px";if(c.track==="captions"){span.style.maxWidth="92%";span.style.fontSize=Math.max(10,Math.min(120,Number(c.fontSize)||40))+"px";span.style.padding="6px 12px";}
  span.style.backgroundColor=hexRgba(c.bgColor||"#000000",Number(c.bgOpacity)||0);
  const textEffect=c.textEffect||"shadow";
  span.style.textShadow=textEffect==="glow"?"0 0 12px "+(c.color||"#fff")+", 0 0 26px "+(c.color||"#fff"):textEffect==="neon"?"0 0 8px "+(c.color||"#fff")+", 0 0 20px "+(c.color||"#fff"):textEffect==="none"?"none":"0 3px 10px #000";
  span.style.webkitTextStroke=textEffect==="outline"?"1.5px #171020":textEffect==="neon"?"0.7px "+(c.color||"#fff"):"";
  $("textPreview").append(span);
 });
 $("textPreview").style.display=texts.length?"block":"none";
 const outputSize=exportCanvasSize(),frame=outputSize.width+" / "+outputSize.height,stage=$("previewStage");
 if(stage.dataset.previewFrame!==frame){stage.dataset.previewFrame=frame;stage.style.aspectRatio=frame;}
 video.style.objectFit=$("previewFit").value;overlayVideoEl.style.objectFit=$("previewFit").value;baseImg.style.objectFit=$("previewFit").value;
 fitPreviewStage();
 const activeSticker=overlayImages.find(item=>item.id===selectedId)||(baseImage&&baseImage.id===selectedId?baseImage:null);
 const stickerElement=activeSticker?(activeSticker.track==="overlay"?previewStickerElements.get(activeSticker.id):baseImg):null;
 updateStickerResizeHandle(activeSticker,stickerElement);
 updateTextResizeHandle(texts);updateMaskGuides();
}
function updateTextResizeHandle(texts){
 const handle=$("textResizeHandle"),stage=$("previewStage");
 const clip=(texts||[]).find(item=>item.id===selectedId&&item.type==="text");
 if(!clip){handle.hidden=true;return;}
 const span=[...$("textPreview").children].find(item=>item.dataset.clipId===clip.id);
 if(!span){handle.hidden=true;return;}
 const rect=span.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();
 handle.style.left=Math.max(12,Math.min(stageRect.width-12,rect.right-stageRect.left))+"px";
 handle.style.top=Math.max(12,Math.min(stageRect.height-12,rect.bottom-stageRect.top))+"px";
 handle.dataset.clipId=clip.id;handle.hidden=false;
}
function updateStickerResizeHandle(c,img){
 const handle=$("stickerResizeHandle"),stage=$("previewStage");
 if(!c||c.type!=="image"||c.id!==selectedId||!img||img.style.display==="none"){handle.hidden=true;return;}
 const rect=img.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();
 handle.style.left=Math.max(12,Math.min(stageRect.width-12,rect.right-stageRect.left))+"px";
 handle.style.top=Math.max(12,Math.min(stageRect.height-12,rect.bottom-stageRect.top))+"px";
 handle.dataset.clipId=c.id;handle.hidden=false;
}
function updateMaskGuides(){
 const layer=$("maskGuideLayer"),c=selectedClip(),stage=$("previewStage");
 if(!layer)return;
 const shown=previewDraft&&previewDraft.id===c?.id?previewDraft:c;
 const isShownActive=shown&&shown.track==="overlay"?clips.some(item=>item.id===shown.id&&playhead>=item.start&&playhead<item.start+item.duration):activeAt(playhead,shown?.track)?.id===shown?.id;
 if(!shown||!(shown.type==="video"||shown.type==="image")||shown.maskShape!=="horizontal"||playhead<shown.start||playhead>=shown.start+shown.duration||!isShownActive){layer.hidden=true;return;}
 const top=Math.max(0,Math.min(95,Number(shown.maskTop??25))),bottom=Math.max(top+5,Math.min(100,Number(shown.maskBottom??75)));
 const angle=Math.max(-90,Math.min(90,Number(shown.maskAngle)||0)),rad=angle*Math.PI/180,sin=Math.sin(rad),cos=Math.cos(rad);
 const width=Math.max(1,stage.clientWidth),height=Math.max(1,stage.clientHeight);
 const point=value=>{const offset=(value-50)*height/100;return{x:50-(offset*sin)/width*100,y:50+(offset*cos)/height*100};};
 const place=(id,value)=>{const p=point(value),el=$(id);el.style.left=p.x+"%";el.style.top=p.y+"%";el.style.transform="translate(-50%,-50%) rotate("+angle+"deg)";};
 place("maskTopGuide",top);place("maskBottomGuide",bottom);place("maskCenterGuide",(top+bottom)/2);
 const middle=point((top+bottom)/2);$("maskRotateHandle").style.top=middle.y+"%";
 layer.hidden=false;
}
function renderPreviewImageLayer(c,img,activeId,stageRelative=false,hasVideo=false){
 if(!c){img.style.display="none";img.removeAttribute("src");img.removeAttribute("data-clip-id");return null;}
 ensureStickerStagePosition(c,stageRelative&&hasVideo);
 img.style.display="block";img.style.visibility="visible";
 if(stageRelative){img.style.width="44%";img.style.height="auto";img.style.maxHeight="44%";img.style.maxWidth="80%";}
 else{img.style.width="100%";img.style.height="100%";img.style.maxHeight="none";img.style.maxWidth="none";}
 applyVisualStyle(img,c,playhead-c.start,stageRelative);img.dataset.clipId=c.id;
 if(activeId!==c.id){img.src=assetUrl(c.assetId);activeId=c.id;img.onload=()=>{if(img.dataset.clipId===c.id)updateStickerResizeHandle(c,img);};}
 return activeId;
}
function ensurePreviewAudioGraph(clipId,node){
 let graph=audioGraphs.get(clipId);
 if(graph)return graph;
 const AudioContextClass=window.AudioContext||window.webkitAudioContext;
 if(!AudioContextClass)return null;
 try{
  if(!previewAudioContext)previewAudioContext=new AudioContextClass();
  const source=previewAudioContext.createMediaElementSource(node);
  const bass=previewAudioContext.createBiquadFilter();bass.type="lowshelf";bass.frequency.value=180;
  const mid=previewAudioContext.createBiquadFilter();mid.type="peaking";mid.frequency.value=1000;mid.Q.value=.8;
  const treble=previewAudioContext.createBiquadFilter();treble.type="highshelf";treble.frequency.value=4200;
  const panner=previewAudioContext.createStereoPanner();
  const gain=previewAudioContext.createGain();
  source.connect(bass);bass.connect(mid);mid.connect(treble);treble.connect(panner);panner.connect(gain);gain.connect(previewAudioContext.destination);
  graph={source,bass,mid,treble,panner,gain};audioGraphs.set(clipId,graph);
  return graph;
 }catch(error){return null;}
}
function applyAudioClipGraph(graph,clip,local){
 if(!graph)return;
 graph.bass.gain.value=Math.max(-12,Math.min(12,Number(clip.audioBass)||0));
 graph.mid.gain.value=Math.max(-12,Math.min(12,Number(clip.audioMid)||0));
 graph.treble.gain.value=Math.max(-12,Math.min(12,Number(clip.audioTreble)||0));
 graph.panner.pan.value=Math.max(-1,Math.min(1,(Number(clip.audioPan)||0)/100));
 graph.gain.gain.value=Math.max(0,Math.min(1,(clip.volume??1)*clipEnvelope(clip,local)));
}
function syncAudio(){
 const active=clips.map(effectiveClip).filter(c=>c.type==="audio"&&playhead>=c.start&&playhead<c.start+c.duration);
 const keep=new Set(active.map(c=>c.id));
 for(const [id,node] of audioNodes){
  if(!keep.has(id)){
   node.pause();node.removeAttribute("src");
   const graph=audioGraphs.get(id);
   if(graph){try{graph.source.disconnect();graph.bass.disconnect();graph.mid.disconnect();graph.treble.disconnect();graph.panner.disconnect();graph.gain.disconnect();}catch(error){}audioGraphs.delete(id);}
   audioNodes.delete(id);
  }
 }
 for(const c of active){
  let node=audioNodes.get(c.id);
  if(!node){node=new Audio(assetUrl(c.assetId));node.preload="auto";audioNodes.set(c.id,node);}
  const local=playhead-c.start;
  let graph=audioGraphs.get(c.id);
  if(isPlaying){
   graph=ensurePreviewAudioGraph(c.id,node);
   if(graph){applyAudioClipGraph(graph,c,local);node.volume=1;previewAudioContext.resume().catch(()=>{});}
   else node.volume=Math.max(0,Math.min(1,(c.volume??1)*clipEnvelope(c,local)));
  }else if(graph)applyAudioClipGraph(graph,c,local);
  else node.volume=Math.max(0,Math.min(1,(c.volume??1)*clipEnvelope(c,local)));
  try{node.playbackRate=clipPlaybackRate(c,local);}catch(e){}
  const ct=clipSourceTime(c,local);
  if(Math.abs(node.currentTime-ct)>.5){try{node.currentTime=ct;}catch(e){}}
  if(isPlaying)node.play().catch(()=>{});else node.pause();
 }
}
function setPlayhead(t){playhead=Math.max(0,Math.min(duration(),t));$("playhead").style.left=(116+playhead*scale)+"px";$("currentTime").textContent=fmt(playhead);$("totalTime").textContent=fmt(duration());renderPreview();syncAudio();}
function frame(now){if(!isPlaying)return;if(!lastFrame)lastFrame=now;playhead+=(now-lastFrame)/1000;lastFrame=now;if(playhead>=duration()){playhead=duration();pause();}setPlayhead(playhead);raf=requestAnimationFrame(frame);}
function updatePlaybackButton(){const button=$("playBtn");if(!button)return;button.textContent=isPlaying?"Ⅱ":"▶";button.title=isPlaying?"Pause":"Play";button.setAttribute("aria-label",isPlaying?"Pause playback":"Start playback");button.setAttribute("aria-pressed",String(isPlaying));}
function play(){if(isPlaying)return;if(playhead>=duration())playhead=0;isPlaying=true;updatePlaybackButton();lastFrame=0;renderPreview();syncAudio();raf=requestAnimationFrame(frame);}
function pause(){isPlaying=false;cancelAnimationFrame(raf);updatePlaybackButton();$("videoPreview").pause();for(const a of audioNodes.values())a.pause();}
function rulerSeek(e){const rect=$("ruler").getBoundingClientRect(),x=e.clientX-rect.left+$("timelineScroll").scrollLeft-116;pause();setPlayhead(Math.max(0,x/scale));}

function timelineTimeFromPointer(clientX){
 const ruler=$("ruler"),scroll=$("timelineScroll"),rect=ruler.getBoundingClientRect();
 const x=clientX-rect.left+scroll.scrollLeft-116;
 return Math.max(0,x/scale);
}
function playheadPointerDown(e){
 if(e.button!==0)return;
 e.preventDefault();e.stopPropagation();pause();
 playheadDrag={pointerId:e.pointerId};
 $("playhead").classList.add("dragging");
 setPlayhead(timelineTimeFromPointer(e.clientX));
 window.addEventListener("pointermove",playheadPointerMove);
 window.addEventListener("pointerup",playheadPointerUp,{once:true});
 window.addEventListener("pointercancel",playheadPointerUp,{once:true});
}
function playheadPointerMove(e){
 if(!playheadDrag||e.pointerId!==playheadDrag.pointerId)return;
 setPlayhead(timelineTimeFromPointer(e.clientX));
}
function playheadPointerUp(e){
 if(!playheadDrag||e.pointerId!==playheadDrag.pointerId)return;
 $("playhead").classList.remove("dragging");
 playheadDrag=null;renderTimeline();renderPreview();syncAudio();
 window.removeEventListener("pointermove",playheadPointerMove);
 window.removeEventListener("pointercancel",playheadPointerUp);
}

function clipPointerDown(e){const el=e.currentTarget,c=clips.find(x=>x.id===el.dataset.id);if(!c)return;e.preventDefault();e.stopPropagation();selectedId=c.id;document.querySelectorAll(".clip").forEach(node=>node.classList.toggle("selected",node.dataset.id===c.id));renderInspector();renderPreview();const edge=e.target.dataset.edge||"move";dragState={kind:"timeline",id:c.id,edge,startX:e.clientX,orig:clone(c),origLinkedAudio:c.type==="video"?clone(clips.find(item=>item.type==="audio"&&item.detachedFromVideoId===c.id)||null):null,changed:false,swapTargetId:null,swapOrig:null};try{el.setPointerCapture(e.pointerId);}catch{}el.addEventListener("pointermove",clipPointerMove);el.addEventListener("pointerup",clipPointerUp,{once:true});el.addEventListener("pointercancel",clipPointerUp,{once:true});}
function timelineDropInfo(e,source,d){
 if(!source||d.edge!=="move")return null;
 const hit=document.elementFromPoint(e.clientX,e.clientY),row=hit&&hit.closest(".track-row");
 if(!row)return null;
 const targetTrack=row.dataset.track,mediaClip=source.type==="video"||source.type==="image";
 const canChangeTrack=mediaClip&&(targetTrack==="video"||targetTrack==="overlay");
 if(targetTrack!==source.track&&!canChangeTrack)return null;
 let target=null;
 if(targetTrack===source.track){
  const direct=hit.closest(".clip");
  if(direct&&direct.dataset.id!==source.id){
   const found=clips.find(item=>item.id===direct.dataset.id);
   if(found&&found.track===source.track)target=found;
  }
  if(!target){
   const time=timelineTimeFromPointer(e.clientX);
   target=clips.filter(item=>item.id!==source.id&&item.track===source.track&&time>=item.start&&time<item.start+item.duration)
    .sort((a,b)=>b.start-a.start)[0]||null;
  }
 }
 return {track:targetTrack,target,row};
}
function timelineDropTarget(e,source,d){
 const info=timelineDropInfo(e,source,d);return info&&info.track===source.track?info.target:null;
}
function clearTimelineDropTarget(){
 document.querySelectorAll(".track-row.drop-target").forEach(row=>row.classList.remove("drop-target"));
}
function clearSwapTarget(){
 document.querySelectorAll(".clip.swap-target").forEach(node=>node.classList.remove("swap-target"));
}
function nearestTimelineSnap(time,excludeId){
 if(!snapEnabled)return null;
 const candidates=[{time:0,label:"START"},{time:playhead,label:"PLAYHEAD"}];
 for(const item of clips){
  if(item.id===excludeId)continue;
  candidates.push({time:item.start,label:"CLIP START"},{time:item.start+item.duration,label:"CLIP END"});
 }
 const gridStep=scale<40?1:.5;
 candidates.push({time:Math.round(time/gridStep)*gridStep,label:"GRID"});
 let best=null,bestDistance=Infinity;
 for(const candidate of candidates){
  if(!Number.isFinite(candidate.time))continue;
  const distance=Math.abs(candidate.time-time)*scale;
  if(distance<bestDistance){best=candidate;bestDistance=distance;}
 }
 const tolerance=Math.max(6,Math.min(10,scale*.17));
 return best&&bestDistance<=tolerance?{...best,distance:bestDistance}:null;
}
function snapClipStart(rawStart,clip,excludeId){
 const choices=[];
 const startSnap=nearestTimelineSnap(rawStart,excludeId);
 if(startSnap)choices.push({start:startSnap.time,target:startSnap});
 const endSnap=nearestTimelineSnap(rawStart+clip.duration,excludeId);
 if(endSnap)choices.push({start:endSnap.time-clip.duration,target:endSnap});
 const valid=choices.filter(choice=>choice.start>=0);
 valid.sort((a,b)=>{
  const distance=Math.abs(a.start-rawStart)-Math.abs(b.start-rawStart);
  if(Math.abs(distance)>.0001)return distance;
  const aGrid=a.target.label==="GRID"?1:0,bGrid=b.target.label==="GRID"?1:0;
  return aGrid-bGrid;
 });
 return valid.length&&Math.abs(valid[0].start-rawStart)*scale<=10?valid[0]:null;
}
function setTimelineSnapGuide(time,label){
 const guide=$("timelineSnapGuide");
 if(!guide)return;
 if(!snapEnabled||!Number.isFinite(time)){guide.hidden=true;return;}
 guide.style.left=(116+time*scale)+"px";
 const tag=guide.querySelector("span");if(tag)tag.textContent=label||"SNAP";
 guide.hidden=false;
}
function clearTimelineSnapGuide(){const guide=$("timelineSnapGuide");if(guide)guide.hidden=true;}
function toggleTimelineSnap(){
 snapEnabled=!snapEnabled;
 const button=$("snapToggleBtn");
 button.setAttribute("aria-pressed",String(snapEnabled));
 button.textContent=snapEnabled?"⌁ Snap On":"⌁ Snap Off";
 button.title=snapEnabled?"Magnetic snapping is on":"Magnetic snapping is off";
 if(!snapEnabled)clearTimelineSnapGuide();
}
function clipPointerMove(e){
 if(!dragState||dragState.kind!=="timeline")return;
 const d=dragState,c=clips.find(x=>x.id===d.id);if(!c)return;
 const delta=(e.clientX-d.startX)/scale;
 d.snapTime=null;
 if(d.edge==="left"){
  const sourceLimited=c.type==="video"||c.type==="audio",hasSpeedRamp=c.type==="video"&&Number(d.orig.speedSourceDuration)>0;
  let maxShift=Number(d.orig.sourceStart)||0;
  if(hasSpeedRamp&&maxShift>0){
   let low=0,high=d.orig.duration;
   for(let step=0;step<24;step++){const mid=(low+high)/2;if(clipSourceElapsed(d.orig,mid)<=maxShift)low=mid;else high=mid;}
   maxShift=low;
  }
  const minStart=sourceLimited?Math.max(0,d.orig.start-(hasSpeedRamp?0:maxShift)):0;
  const maxStart=d.orig.start+d.orig.duration-.2;
  const allowedShift=sourceLimited?Math.max(hasSpeedRamp?0:-maxShift,delta):delta;
  let newStart=Math.max(minStart,Math.min(maxStart,d.orig.start+allowedShift));
  const snap=nearestTimelineSnap(newStart,c.id);
  if(snap&&snap.time>=minStart&&snap.time<=maxStart){newStart=snap.time;d.snapTime=snap.time;setTimelineSnapGuide(snap.time,snap.label);}
  else clearTimelineSnapGuide();
  const shift=newStart-d.orig.start;
  c.start=newStart;c.duration=Math.max(.2,d.orig.duration-shift);
  if(hasSpeedRamp){
   const consumed=clipSourceElapsed(d.orig,Math.max(0,shift));
   c.sourceStart=Math.max(0,(d.orig.sourceStart||0)+consumed);
   c.speedSourceDuration=Math.max(.2,Number(d.orig.speedSourceDuration)-consumed);
   c.speedStart=clipSpeedAt(d.orig,Math.max(0,shift));c.speedEnd=clipSpeedEnd(d.orig);
  }else c.sourceStart=sourceLimited?Math.max(0,(d.orig.sourceStart||0)+shift):0;
 }else if(d.edge==="right"){
  const asset=assetById(c.assetId),hasSpeedRamp=c.type==="video"&&Number(d.orig.speedSourceDuration)>0;
  const normalSourceMaxEnd=asset&&(c.type==="video"||c.type==="audio")?d.orig.start+Math.max(.2,asset.duration-(d.orig.sourceStart||0)):Infinity;
  const sourceMaxEnd=hasSpeedRamp?d.orig.start+d.orig.duration:normalSourceMaxEnd;
  let newEnd=Math.min(sourceMaxEnd,Math.max(c.start+.2,d.orig.start+d.orig.duration+delta));
  const snap=nearestTimelineSnap(newEnd,c.id);
  if(snap&&snap.time>c.start+.2&&snap.time<=sourceMaxEnd){newEnd=snap.time;d.snapTime=snap.time;setTimelineSnapGuide(snap.time,snap.label);}
  else clearTimelineSnapGuide();
  const newDuration=Math.max(.2,newEnd-c.start);
  if(hasSpeedRamp){
   c.duration=newDuration;c.speedSourceDuration=Math.max(.2,clipSourceElapsed(d.orig,newDuration));
   c.speedStart=clipSpeedStart(d.orig);c.speedEnd=clipSpeedAt(d.orig,newDuration);
  }else c.duration=newDuration;
 }else{
  const rawStart=Math.max(0,d.orig.start+delta),snapped=snapClipStart(rawStart,d.orig,c.id);
  if(snapped){c.start=snapped.start;d.snapTime=snapped.target.time;setTimelineSnapGuide(snapped.target.time,snapped.target.label);}
  else{c.start=rawStart;clearTimelineSnapGuide();}
 }
 d.changed=true;
 const el=e.currentTarget;
 el.style.left=(c.start*scale)+"px";el.style.width=Math.max(34,c.duration*scale)+"px";
 $("timelineDuration").textContent=duration().toFixed(1)+" sec";
 clearSwapTarget();clearTimelineDropTarget();d.swapTargetId=null;d.targetTrack=null;
 if(d.edge==="move"){
  const info=timelineDropInfo(e,c,d);
  if(info){
   d.targetTrack=info.track;info.row.classList.add("drop-target");
   if(info.track===c.track&&info.target){
    d.swapTargetId=info.target.id;
    const targetEl=[...document.querySelectorAll(".clip")].find(node=>node.dataset.id===info.target.id);
    if(targetEl)targetEl.classList.add("swap-target");
   }
  }
 }
}
function clipPointerUp(e){
 if(!dragState||dragState.kind!=="timeline")return;
 const d=dragState,el=e.currentTarget;el.removeEventListener("pointermove",clipPointerMove);
 const c=clips.find(item=>item.id===d.id);
 let swapped=false;
 let movedTrack=false;
 if(d.changed&&c&&d.edge==="move"){
  const info=timelineDropInfo(e,c,d);
  if(info&&info.track!==d.orig.track&&(c.type==="video"||c.type==="image")){
   c.track=info.track;movedTrack=true;
  }else if(info&&info.track===d.orig.track&&info.target){
   d.swapTargetId=info.target.id;d.swapOrig=clone(info.target);
   const targetStart=info.target.start;
   info.target.start=d.orig.start;c.start=targetStart;swapped=true;
  }
 }
 clearSwapTarget();clearTimelineDropTarget();clearTimelineSnapGuide();
 if(d.changed&&c){
  if(c.type==="video"&&(d.edge==="left"||d.edge==="right")){
   const linkedAudio=clips.find(item=>item.type==="audio"&&item.detachedFromVideoId===c.id);
   if(linkedAudio){if(d.edge==="left")linkedAudio.sourceStart=Math.max(0,(linkedAudio.sourceStart||0)+(Number(c.sourceStart||0)-Number(d.orig.sourceStart||0)));linkedAudio.start=c.start;linkedAudio.duration=c.duration;linkedAudio.speedStart=c.speedStart??1;linkedAudio.speedEnd=c.speedEnd??1;if(Number(c.speedSourceDuration)>0)linkedAudio.speedSourceDuration=c.speedSourceDuration;else delete linkedAudio.speedSourceDuration;}
  }
  undoStack.push(clips.map(item=>item.id===d.id?clone(d.orig):d.origLinkedAudio&&item.id===d.origLinkedAudio.id?clone(d.origLinkedAudio):swapped&&item.id===d.swapTargetId?clone(d.swapOrig):clone(item)));
  redoStack=[];updateHistoryButtons();renderTimeline();renderPreview();scheduleSave();
  notify(movedTrack?"Moved to "+(c.track==="overlay"?"Overlay":"Main Video")+" track.":swapped?"Clips swapped places.":d.edge==="move"?"Clip position saved.":"Clip trim saved.");
 }
 dragState=null;
}
function renderKeyframes(){
 const list=$("keyframeList"),c=selectedClip();
 if(!list)return;
 list.replaceChildren();
 const frames=(c&&Array.isArray(c.keyframes)?c.keyframes:[]).slice().sort((a,b)=>a.time-b.time);
 $("pasteKeyframeBtn").disabled=!copiedKeyframe;
 if(!frames.length){const empty=document.createElement("div");empty.className="keyframe-note";empty.textContent="No keyframes yet. Add one at the current playhead position.";list.append(empty);return;}
 frames.forEach(k=>{
  const row=document.createElement("div");row.className="keyframe-row";
  const jump=document.createElement("button");jump.type="button";jump.textContent="◆  "+fmt(k.time);jump.title="Move playhead to this keyframe";
  jump.addEventListener("click",()=>{pause();activeKeyframeTime=k.time;setPlayhead(c.start+k.time);renderTimeline();renderKeyframes();});
  const easing=document.createElement("select");easing.setAttribute("aria-label","Motion easing for keyframe at "+fmt(k.time));easing.title="Motion easing from this keyframe to the next";
  [["linear","Linear"],["ease-in","Ease in"],["ease-out","Ease out"],["ease-in-out","Ease in & out"]].forEach(([value,label])=>{const option=document.createElement("option");option.value=value;option.textContent=label;easing.append(option);});
  easing.value=k.easing||"linear";
  easing.addEventListener("change",()=>{snapshot();k.easing=easing.value;renderPreview();scheduleSave();notify("Keyframe easing saved.");});
  const copy=document.createElement("button");copy.type="button";copy.className="copy-keyframe";copy.textContent="Copy";copy.title="Copy this keyframe";
  copy.addEventListener("click",()=>{copiedKeyframe=clone(k);activeKeyframeTime=k.time;renderKeyframes();notify("Keyframe copied. Move the playhead and press Paste.");});
  const remove=document.createElement("button");remove.type="button";remove.className="remove-keyframe";remove.textContent="×";remove.title="Delete this keyframe";remove.setAttribute("aria-label","Delete keyframe at "+fmt(k.time));
  remove.addEventListener("click",()=>{snapshot();const current=selectedClip();if(!current)return;current.keyframes=(current.keyframes||[]).filter(frame=>frame!==k);if(activeKeyframeTime===k.time)activeKeyframeTime=null;renderKeyframes();renderPreview();scheduleSave();});
  row.append(jump,easing,copy,remove);list.append(row);
 });
}
function jumpKeyframe(direction){
 const c=selectedClip();if(!c||!Array.isArray(c.keyframes)||!c.keyframes.length)return;
 const frames=c.keyframes.slice().sort((a,b)=>a.time-b.time);
 const local=playhead-c.start;
 const target=direction<0?frames.filter(k=>k.time<local-.03).pop():frames.find(k=>k.time>local+.03);
 if(!target){notify(direction<0?"Already at the first keyframe.":"Already at the last keyframe.");return;}
 pause();activeKeyframeTime=target.time;setPlayhead(c.start+target.time);renderTimeline();renderKeyframes();
}
function pasteKeyframe(){
 const c=selectedClip();if(!c||!copiedKeyframe)return;
 const time=Number(Math.max(0,Math.min(c.duration,playhead-c.start)).toFixed(3));
 snapshot();c.keyframes=Array.isArray(c.keyframes)?c.keyframes:[];
 const existing=c.keyframes.find(k=>Math.abs(k.time-time)<.04);
 const pasted={...clone(copiedKeyframe),time};
 if(existing){existing.values=pasted.values;existing.easing=pasted.easing;}else c.keyframes.push(pasted);
 c.keyframes.sort((a,b)=>a.time-b.time);activeKeyframeTime=time;
 renderKeyframes();renderPreview();scheduleSave();notify("Keyframe pasted at "+fmt(time)+".");
}
function addKeyframe(){
 const c=selectedClip();if(!c||!(c.type==="video"||c.type==="image"||c.type==="text"))return;
 const isText=c.type==="text";
 const motion=animatedValues(c,Math.max(0,Math.min(c.duration,playhead-c.start)));
 const values=isText?{
  x:motion.x,y:motion.y,
  scale:motion.scale,rotation:Number($("propTextRotation").value)||0,
  opacity:Number($("propTextOpacity").value)
 }:{
  x:Number($("propX").value)||0,y:Number($("propY").value)||0,
  scale:Number($("propScale").value)||1,rotation:Number($("propRotation").value)||0,
  opacity:Number($("propOpacity").value)
 };
 snapshot();
 c.keyframes=Array.isArray(c.keyframes)?c.keyframes:[];
 const time=Number(Math.max(0,Math.min(c.duration,playhead-c.start)).toFixed(3));
 const existing=c.keyframes.find(k=>Math.abs(k.time-time)<0.04);
 if(existing)existing.values=values;else c.keyframes.push({time,values});
 c.keyframes.sort((a,b)=>a.time-b.time);
 c.autoNextKeyframe=true;
 renderKeyframes();renderPreview();scheduleSave();
 notify("Keyframe added. Move the playhead and move the object once to create the next keyframe automatically.");
}

function previewPointerDown(e){
 const stickerHandle=e.target.closest("#stickerResizeHandle");
 const textHandle=e.target.closest("#textResizeHandle");
 const resizeHandle=stickerHandle||textHandle;
 const target=stickerHandle?document.querySelector('#previewStage img[data-clip-id="'+stickerHandle.dataset.clipId+'"]'):textHandle?[...$("textPreview").children].find(item=>item.dataset.clipId===textHandle.dataset.clipId):e.target.closest("[data-clip-id]");
 if(!target||isPlaying)return;
 const c=clips.find(item=>item.id===(resizeHandle?resizeHandle.dataset.clipId:target.dataset.clipId));
 if(!c||!(c.type==="video"||c.type==="image"||c.type==="text")||(stickerHandle&&c.type!=="image")||(textHandle&&c.type!=="text"))return;
 e.preventDefault();
 const stage=$("previewStage"),targetRect=target.getBoundingClientRect(),stageRect=stage.getBoundingClientRect();
 try{stage.setPointerCapture(e.pointerId);}catch{}
 pause();
 if(selectedId!==c.id){selectedId=c.id;renderTimeline();renderInspector();}
 snapshot();
 const local=Math.max(0,Math.min(c.duration,playhead-c.start)),motion=animatedValues(c,local);
 dragState={kind:stickerHandle?"preview-resize":textHandle?"preview-resize-text":"preview",id:c.id,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,anchorX:textHandle?targetRect.left+targetRect.width/2:targetRect.left,anchorY:textHandle?targetRect.top+targetRect.height/2:targetRect.top,rect:targetRect,stageRect,local,base:motion,orig:clone(c),moved:false};
 stage.classList.add("is-dragging");
}
function setPreviewPosition(c,local,x,y){
 c.keyframes=Array.isArray(c.keyframes)?c.keyframes:[];
 const frames=c.keyframes;
 const time=Number(Math.max(0,Math.min(c.duration,local)).toFixed(3));
 const exact=frames.find(k=>Math.abs(k.time-time)<.04);
 if(c.autoNextKeyframe){
  if(exact){exact.values={...(exact.values||{}),x,y};c.autoNextKeyframe=false;return "updated";}
  const frame={time,values:{...animatedValues(c,local),x,y}};
  frames.push(frame);frames.sort((a,b)=>a.time-b.time);c.autoNextKeyframe=false;return "created";
 }
 if(exact){exact.values={...(exact.values||{}),x,y};return "updated";}
 c.x=x;c.y=y;return "position";
}
function setPreviewScale(c,local,scale){
 c.keyframes=Array.isArray(c.keyframes)?c.keyframes:[];
 const frames=c.keyframes,time=Number(Math.max(0,Math.min(c.duration,local)).toFixed(3));
 const exact=frames.find(k=>Math.abs(k.time-time)<.04);
 if(c.autoNextKeyframe){
  if(exact){exact.values={...(exact.values||{}),scale};c.autoNextKeyframe=false;return "updated";}
  frames.push({time,values:{...animatedValues(c,local),scale}});frames.sort((a,b)=>a.time-b.time);c.autoNextKeyframe=false;return "created";
 }
 if(exact){exact.values={...(exact.values||{}),scale};return "updated";}
 c.scale=scale;return "size";
}
function maskGuidePointerDown(e){
 const handle=e.currentTarget,c=selectedClip(),shown=previewDraft&&previewDraft.id===c?.id?previewDraft:c,edge=handle&&handle.dataset.maskEdge,stage=$("previewStage");
 if(!c||!(shown.type==="video"||shown.type==="image")||shown.maskShape!=="horizontal"||!["top","bottom","center","rotate"].includes(edge))return;
 const active=activeAt(playhead,c.track);
 if(playhead<c.start||playhead>=c.start+c.duration||!active||active.id!==c.id)return;
 e.preventDefault();e.stopPropagation();pause();snapshot();
 const stageRect=stage.getBoundingClientRect(),angle=Math.max(-90,Math.min(90,Number(shown.maskAngle)||0))*Math.PI/180,mid=(Number(shown.maskTop??25)+Number(shown.maskBottom??75))/2,offset=(mid-50)*stageRect.height/100;
 const pivotX=stageRect.left+stageRect.width/2-offset*Math.sin(angle),pivotY=stageRect.top+stageRect.height/2+offset*Math.cos(angle);
 dragState={kind:"mask-guide",id:c.id,pointerId:e.pointerId,edge,startX:e.clientX,startY:e.clientY,stageRect,orig:clone(shown),pivotX,pivotY,startPointerAngle:Math.atan2(e.clientY-pivotY,e.clientX-pivotX),moved:false};
 stage.classList.add("is-dragging");
}
function previewPointerMove(e){
 const d=dragState;if(!d||e.pointerId!==d.pointerId)return;
 if(d.kind==="mask-guide"){
  const c=clips.find(item=>item.id===d.id);if(!c)return;
  const height=Math.max(1,d.stageRect.height),angle=Math.max(-90,Math.min(90,Number(d.orig.maskAngle)||0))*Math.PI/180;
  const originalTop=Number(d.orig.maskTop??25),originalBottom=Number(d.orig.maskBottom??75),bandHeight=Math.max(5,originalBottom-originalTop);
  if(d.edge==="rotate"){
   const current=Math.atan2(e.clientY-d.pivotY,e.clientX-d.pivotX);
   let delta=current-d.startPointerAngle;while(delta>Math.PI)delta-=Math.PI*2;while(delta< -Math.PI)delta+=Math.PI*2;
   c.maskAngle=Math.max(-90,Math.min(90,(Number(d.orig.maskAngle)||0)+delta*180/Math.PI));
  }else{
   const dx=e.clientX-d.startX,dy=e.clientY-d.startY,normalDelta=(-dx*Math.sin(angle)+dy*Math.cos(angle))/height*100;
   if(d.edge==="top"){c.maskTop=Math.max(0,Math.min(originalBottom-5,originalTop+normalDelta));c.maskBottom=originalBottom;}
   else if(d.edge==="bottom"){c.maskTop=originalTop;c.maskBottom=Math.max(originalTop+5,Math.min(100,originalBottom+normalDelta));}
   else{const top=Math.max(0,Math.min(100-bandHeight,originalTop+normalDelta));c.maskTop=top;c.maskBottom=top+bandHeight;}
  }
  c.maskShape="horizontal";
  if(!Number.isFinite(Number(c.maskTop)))c.maskTop=originalTop;
  if(!Number.isFinite(Number(c.maskBottom)))c.maskBottom=originalBottom;
  if(previewDraft&&previewDraft.id===c.id){previewDraft.maskShape="horizontal";previewDraft.maskTop=c.maskTop;previewDraft.maskBottom=c.maskBottom;previewDraft.maskAngle=c.maskAngle??d.orig.maskAngle??0;}
  $("propMaskTop").value=String(Number(c.maskTop.toFixed(1)));$("propMaskBottom").value=String(Number(c.maskBottom.toFixed(1)));
  $("propMaskAngle").value=String(Math.round(Number(c.maskAngle)||0));$("propMaskAngleValue").textContent=$("propMaskAngle").value;updateRangeFill($("propMaskAngle"));
  d.moved=d.edge==="rotate"?Math.abs(Number(c.maskAngle||0)-Number(d.orig.maskAngle||0))>.05:
   Math.abs(Number(c.maskTop)-originalTop)>.05||Math.abs(Number(c.maskBottom)-originalBottom)>.05;
  renderPreview();return;
 }
 if(d.kind!=="preview"&&d.kind!=="preview-resize"&&d.kind!=="preview-resize-text")return;
 const c=clips.find(item=>item.id===d.id);if(!c)return;
 if(d.kind==="preview-resize"||d.kind==="preview-resize-text"){
  const anchorX=d.anchorX??d.rect.left,anchorY=d.anchorY??d.rect.top;
  const startDistance=Math.max(1,Math.hypot(d.startX-anchorX,d.startY-anchorY));
  const currentDistance=Math.max(1,Math.hypot(e.clientX-anchorX,e.clientY-anchorY));
  const ratio=currentDistance/startDistance;
  const nextScale=Math.max(.1,Math.min(4,Number((d.base.scale*ratio).toFixed(3))));
  const result=setPreviewScale(c,d.local,nextScale);
  if(result==="created")d.keyframeCreated=true;
  if(result==="updated")d.keyframeUpdated=true;
  if(previewDraft&&previewDraft.id===c.id){previewDraft.scale=c.scale??previewDraft.scale;previewDraft.keyframes=clone(c.keyframes||[]);}
  d.moved=true;renderPreview();renderKeyframes();return;
 }
 const width=Math.max(1,d.rect.width),height=Math.max(1,d.rect.height);
 let dx=e.clientX-d.startX,dy=e.clientY-d.startY;
 let x=d.base.x+dx/width*100,y=d.base.y+dy/height*100;
 if(c.type==="text"||c.type==="image"){x=d.base.x+dx/Math.max(1,d.stageRect.width)*100;y=d.base.y+dy/Math.max(1,d.stageRect.height)*100;}
 const limit=c.type==="text"?50:100;x=Math.max(-limit,Math.min(limit,x));y=Math.max(-limit,Math.min(limit,y));
 const positionResult=setPreviewPosition(c,d.local,Number(x.toFixed(2)),Number(y.toFixed(2)));
  if(positionResult==="created")d.keyframeCreated=true;
  if(positionResult==="updated")d.keyframeUpdated=true;
 if(previewDraft&&previewDraft.id===c.id){
  previewDraft.x=c.x??previewDraft.x;previewDraft.y=c.y??previewDraft.y;
  previewDraft.keyframes=clone(c.keyframes||[]);
 }
 d.moved=true;
 renderPreview();renderKeyframes();
}
function previewPointerUp(e){
 const d=dragState;if(!d||e.pointerId!==d.pointerId)return;
 if(d.kind!=="mask-guide"&&d.kind!=="preview"&&d.kind!=="preview-resize"&&d.kind!=="preview-resize-text")return;
 $("previewStage").classList.remove("is-dragging");
 if(d.kind==="mask-guide"){
  if(d.moved){renderInspector();scheduleSave();notify(d.edge==="rotate"?"Horizontal mask rotated and saved.":d.edge==="center"?"Both mask lines moved together and saved.":(d.edge==="top"?"Top mask line":"Bottom mask line")+" adjusted and saved.");}
  else{undoStack.pop();updateHistoryButtons();}
  dragState=null;return;
 }
 if(d.moved){
  renderInspector();renderTimeline();scheduleSave();
  const action=d.kind==="preview-resize"?"Sticker size":d.kind==="preview-resize-text"?"Text size":"Position";
  notify(d.keyframeCreated?action+" saved and a new keyframe created.":d.keyframeUpdated?action+" saved and existing keyframe updated.":action+" saved.");
 }else{undoStack.pop();updateHistoryButtons();}
 dragState=null;
}

function openVoiceoverModal(){
 if(!auth?.currentUser){notify("Please sign in with Google before creating a voice-over.");return;}
 $("voiceoverModal").hidden=false;
 $("voiceoverStatus").textContent="Ready. Your generated MP3 will be added to the Audio track at the current playhead.";
 $("voiceoverText").focus();
}
function closeVoiceoverModal(){
 if(voiceoverBusy)return;
 $("voiceoverModal").hidden=true;
 $("openVoiceoverModalBtn").focus();
}
async function generateVoiceover(){
 if(voiceoverBusy)return;
 const textValue=$("voiceoverText").value.trim(),voiceId=$("voiceoverVoice").value;
 if(!textValue){$("voiceoverStatus").textContent="Enter the words you want the voice to speak.";return;}
 if(textValue.length>2000){$("voiceoverStatus").textContent="Please keep the text under 2,000 characters.";return;}
 if(!$("voiceoverConsent").checked){$("voiceoverStatus").textContent="Please confirm that you want to generate this voice-over.";return;}
 if(!auth?.currentUser){$("voiceoverStatus").textContent="Your sign-in session has expired. Please sign in again.";return;}
 const button=$("voiceoverGenerateBtn"),close=$("voiceoverCloseBtn");
 voiceoverBusy=true;button.disabled=true;close.disabled=true;button.textContent="Generating voice…";
 $("voiceoverStatus").textContent="Creating your voice-over…";
 try{
  const token=await auth.currentUser.getIdToken();
  const response=await fetch(WORKER_URL,{
   method:"POST",
   headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},
   body:JSON.stringify({action:"generate_voice",toolId:"video-studio-voiceover",text:textValue,voiceId})
  });
  const contentType=(response.headers.get("Content-Type")||"").toLowerCase();
  if(!response.ok||contentType.includes("application/json")||(!contentType.includes("audio/")&&!contentType.includes("application/octet-stream"))){
   let message="Voice-over generation is temporarily unavailable. Please try again.";
   if(response.status===403)message="Your account does not currently have access to AI Voice-over.";
   else if(response.status===400)message="Please check your text and selected voice, then try again.";
   else if(response.status===429)message="Voice generation is busy. Please try again shortly.";
   throw new Error(message);
  }
  const blob=await response.blob();
  if(!blob||blob.size<1000)throw new Error("The voice service returned an empty MP3. Please try again.");
  const audioBlob=blob.type.includes("audio/")?blob:new Blob([blob],{type:"audio/mpeg"});
  $("voiceoverStatus").textContent="Voice created. Preparing your Audio track clip…";
  const audioDuration=Math.max(.2,await measureDuration(audioBlob,"audio"));
  const assetId=uid(),voiceName=$("voiceoverVoice").selectedOptions[0]?.textContent||voiceId;
  const asset={id:assetId,projectId:project.id,name:"AI Voice-over — "+voiceName+".mp3",type:"audio",mime:"audio/mpeg",size:audioBlob.size,duration:audioDuration,blob:audioBlob,origin:"generated",generatedBy:"TrivexaAI Voice-over",voiceId,createdAt:new Date().toISOString()};
  await dbRequest("assets","readwrite",store=>store.put(asset));
  assets.push(asset);urls.set(asset.id,URL.createObjectURL(audioBlob));snapshot();
  const clip={id:uid(),assetId:asset.id,name:"AI Voice-over — "+voiceName,type:"audio",track:"audio",start:playhead,sourceStart:0,duration:audioDuration,volume:1,fadeIn:0,fadeOut:0};
  clips.push(clip);selectedId=clip.id;previewDraft=null;renderAll();scheduleSave();
  $("voiceoverStatus").textContent="Voice-over added to the Audio track.";
  notify("AI Voice-over added to the Audio track at the playhead.");
  $("voiceoverText").value="";$("voiceoverCounter").textContent="0 / 2,000";$("voiceoverConsent").checked=false;
  $("voiceoverModal").hidden=true;
  $("openVoiceoverModalBtn").focus();
 }catch(error){
  const rawMessage=error?.message||"";
  const message=error?.name==="AbortError"?"Voice generation was cancelled.":rawMessage==="Failed to fetch"?"Could not connect to the voice service. Check your internet connection and try again.":(rawMessage||"Voice generation failed. Please try again.");
  $("voiceoverStatus").textContent=message;
 }finally{
  voiceoverBusy=false;button.disabled=!$("voiceoverConsent").checked;close.disabled=false;button.textContent="Generate & add to timeline";
 }
}
function openStickerModal(){$("stickerModal").hidden=false;$("stickerPreset").focus();}
function closeStickerModal(){$("stickerModal").hidden=true;$("openStickerModalBtn").focus();}
function makeStickerSvg(preset,color){
 const safeColor=/^#[0-9a-f]{6}$/i.test(String(color||""))?color:"#b56cff";
 const paths={
  star:'<path d="M128 12 157 91 242 94 176 148 198 235 128 185 58 235 80 148 14 94 99 91Z"/>',
  heart:'<path d="M128 224 34 132C-8 87 24 24 79 30c22 2 39 15 49 33 10-18 27-31 49-33 55-6 87 57 45 102Z"/>',
  circle:'<circle cx="128" cy="128" r="104"/>',
  rectangle:'<rect x="20" y="48" width="216" height="160" rx="26"/>',
  arrow:'<path d="M18 91h130V35l90 93-90 93v-56H18Z"/>',
  speech:'<path d="M30 34h196a16 16 0 0 1 16 16v116a16 16 0 0 1-16 16h-88l-58 42v-42H30a16 16 0 0 1-16-16V50a16 16 0 0 1 16-16Z"/>',
  lightning:'<path d="M145 8 38 145h71l-7 103 116-151h-76Z"/>',
  check:'<path d="m22 132 31-31 49 49L204 48l31 31-133 135Z"/>'
 };
 const emojis={"emoji-star":"⭐","emoji-fire":"🔥","emoji-heart":"❤️","emoji-clap":"👏","emoji-target":"🎯"};
 const content=emojis[preset]
  ?'<text x="128" y="190" text-anchor="middle" font-size="184" font-family="Arial, Segoe UI Emoji, sans-serif">'+emojis[preset]+'</text>'
  :'<g fill="'+safeColor+'" stroke="#ffffff" stroke-width="7" stroke-linejoin="round">'+(paths[preset]||paths.star)+'</g>';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 256 256">'+content+'</svg>';
}
async function addStickerToTimeline(){
 const button=$("stickerAddBtn");if(button.disabled)return;
 const preset=$("stickerPreset").value,color=$("stickerColor").value;
 const labels={star:"Star",heart:"Heart",circle:"Circle",rectangle:"Rounded rectangle",arrow:"Arrow",speech:"Speech bubble",lightning:"Lightning bolt",check:"Check mark","emoji-star":"Star emoji","emoji-fire":"Fire emoji","emoji-heart":"Heart emoji","emoji-clap":"Clapping emoji","emoji-target":"Target emoji"};
 const name=labels[preset]||"Sticker";
 button.disabled=true;button.textContent="Adding…";
 try{
  const blob=new Blob([makeStickerSvg(preset,color)],{type:"image/svg+xml"});
  const asset={id:uid(),projectId:project.id,name:"TrivexaAI "+name+".svg",type:"image",mime:"image/svg+xml",size:blob.size,duration:5,blob,origin:"generated",createdAt:new Date().toISOString()};
  await dbRequest("assets","readwrite",store=>store.put(asset));
  assets.push(asset);urls.set(asset.id,URL.createObjectURL(blob));snapshot();
  const clip={id:uid(),assetId:asset.id,name,type:"image",track:"overlay",start:playhead,sourceStart:0,duration:5,volume:1,scale:.55,x:0,y:0,opacity:1,rotation:0,imagePositionMode:"stage",framingMode:"contain"};
  clips.push(clip);selectedId=clip.id;previewDraft=null;renderAll();scheduleSave();closeStickerModal();
  notify(name+" added to the Overlay track. Drag it in Preview to position it.");
 }catch(error){notify("Could not add this sticker: "+(error?.message||"Please try again."));}
 finally{button.disabled=false;button.textContent="Add to timeline";}
}
function addText(){const text=prompt("Enter the text for your video:","Your title here");if(!text||!text.trim())return;snapshot();clips.push({id:uid(),name:"Text overlay",type:"text",track:"text",text:text.trim().slice(0,180),color:"#ffffff",fontSize:42,font:"Arial, sans-serif",weight:800,align:"center",bgColor:"#000000",bgOpacity:0,x:0,y:0,start:playhead,duration:5,sourceStart:0});selectClip(clips[clips.length-1].id);renderAll();scheduleSave();}

function openCaptionsModal(){
 const clip=selectedClip();
 if(!clip||!["video","audio"].includes(clip.type)){notify("Select a video or audio clip on the timeline before generating captions.");return;}
 const asset=assetById(clip.assetId);
 if(!asset||!assetUrl(asset.id)){notify("The selected clip's original media is unavailable.");return;}
 $("captionsSource").textContent=(clip.name||asset.name||"Selected clip")+" · "+fmt(clip.duration)+" · "+(clip.type==="video"?"Video audio":"Audio clip");
 $("captionsStatus").textContent="Ready to generate captions.";
 $("captionsProgressFill").style.width="0%";
 $("captionsDownloadBtn").hidden=true;
 $("captionsGenerateBtn").disabled=false;
 $("captionsGenerateBtn").textContent="Generate captions";
 $("captionsModal").hidden=false;
 $("captionsGenerateBtn").focus();
}
function closeCaptionsModal(){
 if(captionsBusy)return;
 $("captionsModal").hidden=true;
 $("autoCaptionsBtn").focus();
}
function setCaptionsProgress(percent,message){
 $("captionsProgressFill").style.width=Math.max(0,Math.min(100,percent))+"%";
 $("captionsStatus").textContent=message;
}
function blobToBase64(blob){
 return blob.arrayBuffer().then(buffer=>{
  const bytes=new Uint8Array(buffer);let binary="";
  for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(bytes.length,i+0x8000)));
  return btoa(binary);
 });
}
function waitForMediaMetadata(media){
 return new Promise((resolve,reject)=>{
  if(media.readyState>=1){resolve();return;}
  const timer=setTimeout(()=>finish(new Error("Loading the selected media timed out.")),30000);
  const finish=error=>{clearTimeout(timer);media.removeEventListener("loadedmetadata",ready);media.removeEventListener("error",failed);error?reject(error):resolve();};
  const ready=()=>finish(),failed=()=>finish(new Error("The selected media could not be opened."));
  media.addEventListener("loadedmetadata",ready,{once:true});media.addEventListener("error",failed,{once:true});media.load();
 });
}
async function seekCaptionMedia(media,time){
 if(Math.abs(media.currentTime-time)<.08)return;
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>finish(new Error("Could not seek to the next audio section.")),15000);
  const finish=error=>{clearTimeout(timer);media.removeEventListener("seeked",ready);media.removeEventListener("error",failed);error?reject(error):resolve();};
  const ready=()=>finish(),failed=()=>finish(new Error("The media could not seek to the requested position."));
  media.addEventListener("seeked",ready,{once:true});media.addEventListener("error",failed,{once:true});
  try{media.currentTime=time;}catch(error){finish(error);}
 });
}
async function recordCaptionChunk(media,stream,start,end,mimeType){
 await seekCaptionMedia(media,start);
 const recorder=new MediaRecorder(stream,{mimeType}),parts=[];
 const recorded=new Promise((resolve,reject)=>{
  recorder.ondataavailable=event=>{if(event.data&&event.data.size)parts.push(event.data);};
  recorder.onerror=event=>reject(event.error||new Error("Audio recording failed."));
  recorder.onstop=()=>resolve(new Blob(parts,{type:recorder.mimeType||mimeType}));
 });
 recorder.start(500);
 let playbackError=null,cleanup=()=>{};
 try{
  await media.play();
  await new Promise((resolve,reject)=>{
   let settled=false;
   const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);media.removeEventListener("timeupdate",check);media.removeEventListener("ended",check);error?reject(error):resolve();};
   const check=()=>{if(media.currentTime>=end-.06||media.ended)finish();};
   const timer=setTimeout(()=>finish(new Error("Audio playback stalled. Please retry this clip.")),Math.max(25000,(end-start)*2200+15000));
   cleanup=()=>{clearTimeout(timer);media.removeEventListener("timeupdate",check);media.removeEventListener("ended",check);};
   media.addEventListener("timeupdate",check);media.addEventListener("ended",check);check();
  });
 }catch(error){playbackError=error;}
 finally{
  cleanup();media.pause();
  if(recorder.state!=="inactive"){try{recorder.stop();}catch(error){}}
 }
 const blob=await recorded;
 if(playbackError)throw playbackError;
 return blob;
}
async function transcribeCaptionChunk(blob,mimeType,language,token){
 const audioBase64=await blobToBase64(blob);
 if(audioBase64.length>3900000)throw new Error("This audio section is too large. Please use a shorter clip.");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),180000);
 try{
  const response=await fetch(WORKER_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({action:"transcribe_audio",audioBase64,mimeType,language}),signal:controller.signal});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   if(response.status===403)throw new Error("AI captions are not available for this account.");
   if(response.status===429)throw new Error("AI captions are busy. Please try again shortly.");
   throw new Error("AI captions are temporarily unavailable. Please try again.");
  }
  return data;
 }catch(error){
  if(error.name==="AbortError")throw new Error("AI transcription took too long. Please try again.");
  throw error;
 }finally{clearTimeout(timer);}
}
function srtTime(seconds){
 const ms=Math.max(0,Math.round((Number(seconds)||0)*1000)),h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),sec=Math.floor(ms%60000/1000),millis=ms%1000;
 return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0")+","+String(millis).padStart(3,"0");
}
function downloadCaptionsSrt(){
 const items=clips.filter(c=>c.track==="captions").sort((a,b)=>a.start-b.start);
 if(!items.length){notify("There are no captions to download yet.");return;}
 const content=items.map((c,i)=>(i+1)+"\n"+srtTime(c.start)+" --> "+srtTime(c.start+c.duration)+"\n"+String(c.text||"").trim()).join("\n\n")+"\n";
 const url=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"})),link=document.createElement("a");
 link.href=url;link.download=(safeName(project?.name||"TrivexaAI").replace(/\s+/g,"-")||"TrivexaAI")+"-captions.srt";
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function generateCaptions(){
 if(captionsBusy)return;
 const selected=selectedClip();
 if(!selected||!["video","audio"].includes(selected.type)){notify("Select a video or audio clip first.");return;}
 const sourceClip=clone(selected),asset=assetById(sourceClip.assetId),sourceUrl=assetUrl(sourceClip.assetId);
 if(!asset||!sourceUrl){notify("The selected clip's original media is unavailable.");return;}
 const AudioContextClass=window.AudioContext||window.webkitAudioContext;
 if(!AudioContextClass||!window.MediaRecorder||typeof MediaRecorder.isTypeSupported!=="function"){setCaptionsProgress(0,"Audio transcription is not supported in this browser. Please use the latest Chrome or Edge.");return;}
 const mimeType=["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/webm","audio/ogg"].find(type=>MediaRecorder.isTypeSupported(type));
 if(!mimeType){setCaptionsProgress(0,"This browser cannot record audio for transcription. Please use Chrome or Edge.");return;}
 if(!auth?.currentUser){setCaptionsProgress(0,"Please sign in again before generating captions.");return;}
 captionsBusy=true;$("captionsGenerateBtn").disabled=true;$("captionsCloseBtn").disabled=true;$("captionsGenerateBtn").textContent="Generating…";$("captionsDownloadBtn").hidden=true;
 pause();
 let media=null,audioContext=null,sourceNode=null,destination=null;
 try{
  const token=await auth.currentUser.getIdToken();
  media=document.createElement(sourceClip.type==="video"?"video":"audio");
  media.preload="auto";media.playsInline=true;media.src=sourceUrl;
  await waitForMediaMetadata(media);
  const sourceDuration=Number(media.duration)||Number(asset.duration)||0;
  const startAt=Math.max(0,Number(sourceClip.sourceStart)||0),durationToRead=Math.min(Math.max(.1,Number(sourceClip.duration)||0),Math.max(0,sourceDuration-startAt));
  if(durationToRead<.2)throw new Error("The selected clip has no readable audio duration.");
  audioContext=new AudioContextClass();
  sourceNode=audioContext.createMediaElementSource(media);
  destination=audioContext.createMediaStreamDestination();
  sourceNode.connect(destination);
  await audioContext.resume();
  const chunksTotal=Math.ceil(durationToRead/30),allSegments=[];
  const chosenLanguage=$("captionsLanguage").value;
  for(let index=0;index<chunksTotal;index++){
   const offset=index*30,chunkLength=Math.min(30,durationToRead-offset),chunkStart=startAt+offset,chunkEnd=chunkStart+chunkLength;
   setCaptionsProgress((index/chunksTotal)*88,"Preparing audio section "+(index+1)+" of "+chunksTotal+"…");
   const blob=await recordCaptionChunk(media,destination.stream,chunkStart,chunkEnd,mimeType);
   if(blob.size<700){continue;}
   setCaptionsProgress(((index+.35)/chunksTotal)*88,"Transcribing section "+(index+1)+" of "+chunksTotal+"…");
   const result=await transcribeCaptionChunk(blob,blob.type||mimeType,chosenLanguage,token);
   if(Array.isArray(result.segments)){
    result.segments.forEach(segment=>{
     const localStart=Math.max(0,Math.min(durationToRead,offset+(Number(segment.start)||0)));
     const localEnd=Math.max(localStart,Math.min(durationToRead,offset+(Number(segment.end)||0)));
     const text=String(segment.text||"").replace(/\s+/g," ").trim();
     if(text&&localEnd-localStart>=.08)allSegments.push({start:localStart,end:localEnd,text});
    });
   }
   setCaptionsProgress(((index+1)/chunksTotal)*88,"Transcribed section "+(index+1)+" of "+chunksTotal+".");
  }
  if(!allSegments.length)throw new Error("No speech segments were detected. Check that the selected clip contains clear speech.");
  allSegments.sort((a,b)=>a.start-b.start);
  snapshot();
  clips=clips.filter(c=>!(c.track==="captions"&&c.captionSourceClipId===sourceClip.id));
  const created=[];
  allSegments.forEach((segment,index)=>{
   const start=sourceClip.start+segment.start,end=sourceClip.start+segment.end;
   const caption={id:uid(),name:"Caption "+(index+1),type:"text",track:"captions",captionSourceClipId:sourceClip.id,text:segment.text,color:"#ffffff",fontSize:40,font:"Arial, sans-serif",weight:800,align:"center",bgColor:"#000000",bgOpacity:.76,x:0,y:35,scale:1,rotation:0,opacity:1,textEffect:"shadow",textTransition:"pop",textTransitionDuration:.35,start,duration:Math.max(.12,end-start),sourceStart:0};
   clips.push(caption);created.push(caption);
  });
  selectedId=created[0]?.id||null;
  renderAll();scheduleSave();
  setCaptionsProgress(100,"Done! Added "+created.length+" editable captions to the Captions track.");
  $("captionsDownloadBtn").hidden=false;
  $("captionsGenerateBtn").textContent="Generate again";
  notify("AI captions added to your timeline.");
 }catch(error){
  const message=error?.message||"AI captions could not be generated.";
  setCaptionsProgress(0,message);notify(message);
 }finally{
  if(media){media.pause();media.removeAttribute("src");media.load();}
  if(audioContext){try{await audioContext.close();}catch(error){}}
  captionsBusy=false;$("captionsGenerateBtn").disabled=false;$("captionsCloseBtn").disabled=false;
  if($("captionsGenerateBtn").textContent==="Generating…")$("captionsGenerateBtn").textContent="Try again";
 }
}

function splitSelected(){
 const c=selectedClip();if(!c||playhead<=c.start+.15||playhead>=c.start+c.duration-.15){notify("Move the playhead inside the selected clip before splitting.");return;}
 snapshot();
 const original=clone(c),first=playhead-c.start,hadSpeedRamp=c.type==="video"&&Number(original.speedSourceDuration)>0;
 const usedSource=c.type==="video"?clipSourceElapsed(original,first):first;
 const splitSpeed=c.type==="video"?clipSpeedAt(original,first):1;
 const second={...clone(c),id:uid(),name:c.name+" (split)",start:playhead,duration:c.duration-first};
 if(hadSpeedRamp){
  c.speedSourceDuration=Math.max(.2,usedSource);c.speedStart=clipSpeedStart(original);c.speedEnd=splitSpeed;c.duration=first;
  second.sourceStart=(original.sourceStart||0)+usedSource;
  second.speedSourceDuration=Math.max(.2,Number(original.speedSourceDuration)-usedSource);
  second.speedStart=splitSpeed;second.speedEnd=clipSpeedEnd(original);
 }else{
  second.sourceStart=(c.sourceStart||0)+first;c.duration=first;
 }
 if(Array.isArray(c.keyframes)){
  second.keyframes=c.keyframes.filter(k=>k.time>=first).map(k=>({...k,time:Number((k.time-first).toFixed(3))}));
  c.keyframes=c.keyframes.filter(k=>k.time<first);
 }
 const linkedAudio=clips.find(item=>item.type==="audio"&&item.detachedFromVideoId===c.id);
 if(linkedAudio){
  const audioSecond={...clone(linkedAudio),id:uid(),name:linkedAudio.name+" (split)",start:playhead,sourceStart:(linkedAudio.sourceStart||0)+usedSource,duration:second.duration,detachedFromVideoId:second.id};
  linkedAudio.duration=first;linkedAudio.speedStart=original.speedStart??1;linkedAudio.speedEnd=splitSpeed;
  if(hadSpeedRamp)linkedAudio.speedSourceDuration=Math.max(.2,usedSource);else delete linkedAudio.speedSourceDuration;
  if(hadSpeedRamp){audioSecond.speedStart=splitSpeed;audioSecond.speedEnd=original.speedEnd??1;audioSecond.speedSourceDuration=Math.max(.2,Number(original.speedSourceDuration)-usedSource);}
  else{delete audioSecond.speedSourceDuration;audioSecond.speedStart=1;audioSecond.speedEnd=1;}
  clips.push(audioSecond);
 }
 clips.push(second);selectClip(second.id);renderAll();scheduleSave();
}
function deleteSelected(){const c=selectedClip();if(!c)return;snapshot();clips=clips.filter(x=>x.id!==c.id);if(c.type==="audio"&&c.detachedFromVideoId){const source=clips.find(x=>x.id===c.detachedFromVideoId);if(source){source.audioDetached=true;source.volume=0;}}selectedId=null;renderAll();scheduleSave();}
function duplicateSelected(){const c=selectedClip();if(!c)return;snapshot();const copy={...clone(c),id:uid(),name:c.name+" copy",start:c.start+c.duration};clips.push(copy);selectClip(copy.id);renderAll();scheduleSave();}
async function detachAudioFromVideo(){
 const sourceClip=selectedClip();
 if(!sourceClip||sourceClip.type!=="video")return;
 const existing=clips.find(c=>c.type==="audio"&&c.detachedFromVideoId===sourceClip.id);
 if(existing){selectedId=existing.id;renderAll();notify("Audio is already detached. Select the Audio track clip to edit it.");return;}
 const sourceSnapshot={id:sourceClip.id,assetId:sourceClip.assetId,start:sourceClip.start,sourceStart:Number(sourceClip.sourceStart)||0,duration:sourceClip.duration};
 const sourceAsset=assetById(sourceSnapshot.assetId);
 if(!sourceAsset?.blob){notify("The original video file could not be found.");return;}
 if(sourceClip.duration>600||Number(sourceAsset.size||sourceAsset.blob.size)>300*1024*1024){
  notify("For safe audio extraction on this device, use a video clip under 10 minutes and 300 MB.");return;
 }
 const AudioContextClass=window.AudioContext||window.webkitAudioContext;
 if(!AudioContextClass||typeof MediaRecorder==="undefined"){
  notify("Audio extraction needs an updated Chrome or Edge browser with audio recording support.");return;
 }
 const button=$("detachAudioBtn"),originalLabel=button.textContent;
 button.disabled=true;button.textContent="Extracting…";status("Extracting audio from video…");
 let video=null,audioContext=null,recorder=null,sampleTimer=0,watchdog=0;
 try{
  video=document.createElement("video");video.preload="auto";video.playsInline=true;
  audioContext=new AudioContextClass();
  const resumePromise=audioContext.resume();
  const source=audioContext.createMediaElementSource(video);
  const analyser=audioContext.createAnalyser();analyser.fftSize=2048;
  const destination=audioContext.createMediaStreamDestination();
  source.connect(analyser);analyser.connect(destination);
  video.src=assetUrl(sourceSnapshot.assetId);video.load();
  const playbackStart=video.play().catch(error=>{throw new Error("The browser could not start this video for audio extraction: "+error.message);});
  await waitForExportMedia(video,"loadeddata",sourceClip.name||"video");
  await Promise.all([resumePromise,playbackStart]);
  const sourceStart=sourceSnapshot.sourceStart;
  const available=Math.max(0,(Number(video.duration)||0)-sourceStart);
  const captureDuration=Math.min(sourceSnapshot.duration,available);
  if(captureDuration<.2)throw new Error("The selected video segment has no playable duration.");
  if(Math.abs(video.currentTime-sourceStart)>.04){
   await new Promise((resolve,reject)=>{
    let settled=false;const finish=error=>{if(settled)return;settled=true;clearTimeout(seekTimer);video.removeEventListener("seeked",onSeeked);video.removeEventListener("error",onError);error?reject(error):resolve();};
    const onSeeked=()=>finish();const onError=()=>finish(new Error("Could not seek to this video clip's start."));
    const seekTimer=setTimeout(()=>finish(new Error("Seeking the source video timed out.")),15000);
    video.addEventListener("seeked",onSeeked,{once:true});video.addEventListener("error",onError,{once:true});
    try{video.currentTime=sourceStart;}catch(error){finish(error);}
   });
  }
  const mimeType=["audio/webm;codecs=opus","audio/webm"].find(type=>MediaRecorder.isTypeSupported(type));
  if(!mimeType)throw new Error("This browser cannot create an audio-only WebM clip. Update Chrome or Edge and try again.");
  recorder=new MediaRecorder(destination.stream,{mimeType,audioBitsPerSecond:128000});
  const chunks=[];
  const recordingPromise=new Promise((resolve,reject)=>{
   recorder.ondataavailable=event=>{if(event.data&&event.data.size)chunks.push(event.data);};
   recorder.onerror=event=>reject(event.error||new Error("The browser could not record the video's audio."));
   recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||mimeType}));
  });
  let peakRms=0;const samples=new Float32Array(analyser.fftSize);
  sampleTimer=setInterval(()=>{
   analyser.getFloatTimeDomainData(samples);let sum=0;
   for(let i=0;i<samples.length;i++)sum+=samples[i]*samples[i];
   peakRms=Math.max(peakRms,Math.sqrt(sum/samples.length));
  },180);
  recorder.start(250);
  const endAt=sourceStart+captureDuration;
  await new Promise((resolve,reject)=>{
   let settled=false;
   const finish=error=>{
    if(settled)return;settled=true;clearTimeout(watchdog);
    video.removeEventListener("timeupdate",checkTime);video.removeEventListener("ended",checkTime);video.removeEventListener("error",onError);
    error?reject(error):resolve();
   };
   const checkTime=()=>{if(video.currentTime>=endAt-.06||video.ended)finish();};
   const onError=()=>finish(new Error("The source video stopped while extracting its audio."));
   watchdog=setTimeout(()=>finish(new Error("Audio extraction took too long. Try a shorter video clip.")),Math.max(45000,captureDuration*2500+20000));
   video.addEventListener("timeupdate",checkTime);video.addEventListener("ended",checkTime);
   video.addEventListener("error",onError,{once:true});
   checkTime();
  });
  video.pause();
  if(recorder.state!=="inactive")recorder.stop();
  const audioBlob=await recordingPromise;
  if(peakRms<.00008)throw new Error("No audible audio was detected in this video segment.");
  if(!audioBlob||audioBlob.size<1000)throw new Error("The extracted audio file is empty. Please try another video segment.");
  const currentSourceClip=clips.find(item=>item.id===sourceSnapshot.id);
  if(!currentSourceClip||currentSourceClip.assetId!==sourceSnapshot.assetId||currentSourceClip.start!==sourceSnapshot.start||(Number(currentSourceClip.sourceStart)||0)!==sourceSnapshot.sourceStart||currentSourceClip.duration!==sourceSnapshot.duration){
   throw new Error("The video clip changed during extraction. Please select it again and retry.");
  }
  const audioId=uid(),audioDuration=Number(captureDuration.toFixed(3));
  const audioAsset={id:audioId,projectId:project.id,name:(sourceClip.name||"Video")+" — extracted audio.webm",type:"audio",mime:audioBlob.type,size:audioBlob.size,duration:audioDuration,blob:audioBlob,origin:"derived",createdAt:new Date().toISOString(),sourceVideoAssetId:sourceClip.assetId};
  await dbRequest("assets","readwrite",store=>store.put(audioAsset));
  assets.push(audioAsset);urls.set(audioId,URL.createObjectURL(audioBlob));
  snapshot();
  const originalVolume=currentSourceClip.volume??1;
  currentSourceClip.audioDetached=true;currentSourceClip.volume=0;
  const audioClip={id:uid(),assetId:audioId,name:(currentSourceClip.name||"Video")+" — Audio",type:"audio",track:"audio",start:sourceSnapshot.start,sourceStart:0,duration:audioDuration,volume:originalVolume,fadeIn:0,fadeOut:0,detachedFromVideoId:sourceSnapshot.id,detachedOriginalVideoVolume:originalVolume};
  clips.push(audioClip);selectedId=audioClip.id;previewDraft=null;
  renderAll();scheduleSave();status("Audio detached · Auto-save on");
  notify("Audio separated into the Audio track. The original video sound is muted. Select the new audio clip to edit its volume, fades, timing or trim.");
 }catch(error){
  notify(error?.message||"Could not extract audio from this video.");
  status("Ready · Auto-save on");
 }finally{
  clearInterval(sampleTimer);clearTimeout(watchdog);
  if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch(error){}}
  if(video){try{video.pause();video.removeAttribute("src");video.load();}catch(error){}}
  if(audioContext){try{await audioContext.close();}catch(error){}}
  button.disabled=false;button.textContent=originalLabel;
 }
}
function readPropertiesDraft(c){
 const start=Math.max(0,Number($("propStart").value)||0);
 let dur=Math.max(.2,Number($("propDuration").value)||.2);
 const asset=assetById(c.assetId);
 const requestedSpeedStart=c.type==="video"?Math.max(.25,Math.min(4,Number($("propSpeedStart").value)||1)):1;
 const requestedSpeedEnd=c.type==="video"?Math.max(.25,Math.min(4,Number($("propSpeedEnd").value)||1)):1;
 const requestedAverageSpeed=(requestedSpeedStart+requestedSpeedEnd)/2;
 if(asset&&c.type!=="text"){const sourceAvailable=Math.max(.2,asset.duration-(c.sourceStart||0));dur=Math.min(dur,c.type==="video"?sourceAvailable/requestedAverageSpeed:sourceAvailable);}
 const d={...c,name:$("propName").value.trim()||c.name,start,duration:dur};
 if(c.type==="video"||c.type==="audio")d.volume=(c.type==="video"&&c.audioDetached)?0:Math.max(0,Math.min(1,Number($("propVolume").value)||0));
 if(c.type==="audio"){
  d.fadeIn=Math.max(0,Math.min(dur,Number($("propFadeIn").value)||0));d.fadeOut=Math.max(0,Math.min(dur,Number($("propFadeOut").value)||0));
  d.audioBass=Math.max(-12,Math.min(12,Number($("propAudioBass").value)||0));
  d.audioMid=Math.max(-12,Math.min(12,Number($("propAudioMid").value)||0));
  d.audioTreble=Math.max(-12,Math.min(12,Number($("propAudioTreble").value)||0));
  d.audioPan=Math.max(-100,Math.min(100,Number($("propAudioPan").value)||0));
 }
 if(c.type==="video"||c.type==="image"){
  d.scale=Math.max(.1,Math.min(4,Number($("propScale").value)||1));d.rotation=Math.max(-180,Math.min(180,Number($("propRotation").value)||0));
  d.x=Math.max(-100,Math.min(100,Number($("propX").value)||0));d.y=Math.max(-100,Math.min(100,Number($("propY").value)||0));d.opacity=Math.max(0,Math.min(1,Number($("propOpacity").value)||0));d.flipX=$("propFlipX").checked;d.flipY=$("propFlipY").checked;d.framingMode=$("propFramingMode").value;
  d.filterPreset=$("propFilterPreset").value;d.brightness=Math.max(.5,Math.min(1.8,Number($("propBrightness").value)||1));d.contrast=Math.max(.5,Math.min(1.8,Number($("propContrast").value)||1));
  d.saturation=Math.max(0,Math.min(2,Number($("propSaturation").value)||0));d.blur=Math.max(0,Math.min(12,Number($("propBlur").value)||0));d.hue=Math.max(-45,Math.min(45,Number($("propHue").value)||0));
  d.transition=$("propTransition").value;d.transitionDuration=Math.max(.1,Math.min(2.5,dur,Number($("propTransitionDuration").value)||.6));
  if(c.type==="video"){
   const durationWasEdited=Math.abs(dur-Number(c.duration||0))>.025;
   const storedSourceDuration=Number(c.speedSourceDuration)>0?Number(c.speedSourceDuration):Number(c.duration||dur);
   const sourceDuration=durationWasEdited?dur*requestedAverageSpeed:storedSourceDuration;
   d.speedStart=requestedSpeedStart;d.speedEnd=requestedSpeedEnd;
   if(Math.abs(requestedSpeedStart-1)<.001&&Math.abs(requestedSpeedEnd-1)<.001){d.duration=sourceDuration;delete d.speedSourceDuration;}
   else{d.speedSourceDuration=Math.max(.2,sourceDuration);d.duration=Math.max(.2,d.speedSourceDuration/requestedAverageSpeed);}
   d.chromaEnabled=$("propChromaEnabled").checked;d.chromaColor=$("propChromaColor").value||"#00ff00";
   d.chromaTolerance=Math.max(20,Math.min(220,Number($("propChromaTolerance").value)||85));d.chromaSoftness=Math.max(0,Math.min(160,Number($("propChromaSoftness").value)||0));
   
  }
 }
 if(c.type==="video"||c.type==="image"){
  d.maskShape=$("propMaskShape").value||"none";
  d.maskTop=Math.max(0,Math.min(95,Number($("propMaskTop").value)||0));d.maskBottom=Math.max(d.maskTop+5,Math.min(100,Number($("propMaskBottom").value)||100));d.maskFeather=Math.max(0,Math.min(20,Number($("propMaskFeather").value)||0));d.maskAngle=Math.max(-90,Math.min(90,Number($("propMaskAngle").value)||0));
 }
 if(c.type==="text"){
  d.text=$("propText").value.slice(0,180);d.color=$("propTextColor").value;d.fontSize=Math.max(10,Math.min(120,Number($("propFontSize").value)||42));d.font=$("propFont").value;
  d.weight=Number($("propWeight").value)||700;d.align=$("propTextAlign").value;d.bgColor=$("propBgColor").value;d.bgOpacity=Math.max(0,Math.min(1,Number($("propBgOpacity").value)||0));
  d.italic=$("propItalic").checked;
  d.rotation=Math.max(-180,Math.min(180,Number($("propTextRotation").value)||0));d.opacity=Math.max(0,Math.min(1,Number($("propTextOpacity").value)||0));
  d.textEffect=$("propTextEffect").value;
  d.textTransition=$("propTextTransition").value;
  d.textTransitionDuration=Math.max(.1,Math.min(2,dur,Number($("propTextTransitionDuration").value)||.4));
 }
 return d;
}
function previewProperties(){
 const c=selectedClip();if(!c)return;
 previewDraft=readPropertiesDraft(c);$("horizontalMaskControls").classList.toggle("hidden",previewDraft.maskShape!=="horizontal");if(c.type==="video"||c.type==="image"){$("propMaskTop").value=String(previewDraft.maskTop);$("propMaskBottom").value=String(previewDraft.maskBottom);$("propMaskFeather").value=String(previewDraft.maskFeather);$("propMaskAngle").value=String(previewDraft.maskAngle??0);$("propMaskAngleValue").textContent=String(previewDraft.maskAngle??0);}renderPreview();syncAudio();
}
function applyProperties(){
 const c=selectedClip();if(!c)return;
 const draft=readPropertiesDraft(c),oldDuration=Number(c.duration)||draft.duration;snapshot();Object.assign(c,draft);
 if(c.type==="video"&&Array.isArray(c.keyframes)&&Math.abs(c.duration-oldDuration)>.001){const factor=c.duration/Math.max(.001,oldDuration);c.keyframes=c.keyframes.map(frame=>({...frame,time:Number((frame.time*factor).toFixed(3))}));}
 if(c.type==="video"){
  const linkedAudio=clips.find(item=>item.type==="audio"&&item.detachedFromVideoId===c.id);
  if(linkedAudio){linkedAudio.start=c.start;linkedAudio.duration=c.duration;linkedAudio.speedStart=c.speedStart??1;linkedAudio.speedEnd=c.speedEnd??1;if(Number(c.speedSourceDuration)>0)linkedAudio.speedSourceDuration=c.speedSourceDuration;else delete linkedAudio.speedSourceDuration;}
 }
 previewDraft=null;renderAll();scheduleSave();notify("Changes applied to this clip.");
}
function undo(){if(!undoStack.length)return;redoStack.push(clone(clips));clips=undoStack.pop();selectedId=null;updateHistoryButtons();renderAll();scheduleSave();}
function redo(){if(!redoStack.length)return;undoStack.push(clone(clips));clips=redoStack.pop();selectedId=null;updateHistoryButtons();renderAll();scheduleSave();}

function exportCanvasSize(){
 const match=String(project.resolution||"").match(/^(\d+)\s*x\s*(\d+)$/i);
 let width=match?Number(match[1]):1920,height=match?Number(match[2]):1080;
 if(!match){
  if(project.ratio==="9:16"){width=1080;height=1920;}
  else if(project.ratio==="1:1"){width=1080;height=1080;}
  else if(project.ratio==="4:5"){width=1080;height=1350;}
 }
 width=Math.max(240,Math.min(3840,Math.round(width)));
 height=Math.max(240,Math.min(3840,Math.round(height)));
 if(width%2)width--;if(height%2)height--;
 return {width,height};
}
function createExportRenderPlan(list){
 const indexed=list.map((clip,index)=>({clip,index}));
 const pick=(items,compare)=>items.sort(compare).map(entry=>entry.clip);
 return {
  base:pick(indexed.filter(entry=>entry.clip.track==="video"),(a,b)=>b.clip.start-a.clip.start||a.index-b.index),
  // The previous ascending sort + .at(-1) selected the last source item on ties.
  overlayVideos:pick(indexed.filter(entry=>entry.clip.track==="overlay"&&entry.clip.type==="video"),(a,b)=>b.clip.start-a.clip.start||b.index-a.index),
  overlayImages:pick(indexed.filter(entry=>entry.clip.track==="overlay"&&entry.clip.type==="image"),(a,b)=>a.clip.start-b.clip.start||a.index-b.index),
  text:indexed.filter(entry=>entry.clip.track==="text"||entry.clip.track==="captions").map(entry=>entry.clip)
 };
}
function exportActiveAt(sortedList,time){
 return sortedList.find(c=>time>=c.start&&time<c.start+c.duration)||null;
}
function drawExportFit(ctx,source,boxWidth,boxHeight,fit){
 const sw=source.videoWidth||source.naturalWidth||source.width;
 const sh=source.videoHeight||source.naturalHeight||source.height;
 if(!sw||!sh)return;
 const factor=fit==="stretch"?1:fit==="cover"?Math.max(boxWidth/sw,boxHeight/sh):Math.min(boxWidth/sw,boxHeight/sh);
 const drawWidth=fit==="stretch"?boxWidth:sw*factor,drawHeight=fit==="stretch"?boxHeight:sh*factor;
 ctx.drawImage(source,-drawWidth/2,-drawHeight/2,drawWidth,drawHeight);
}
function drawExportHorizontalMasked(ctx,source,c,box,fit){
 let canvas=horizontalMaskCanvasCache.get(c);
 if(!canvas){canvas=document.createElement("canvas");horizontalMaskCanvasCache.set(c,canvas);}
 const factor=Math.min(1,1600/Math.max(1,box.width,box.height)),width=Math.max(1,Math.round(box.width*factor)),height=Math.max(1,Math.round(box.height*factor));
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 const maskContext=canvas.getContext("2d");if(!maskContext)return;
 maskContext.clearRect(0,0,width,height);drawExportFit(maskContext,source,width,height,fit);
 maskContext.globalCompositeOperation="destination-in";
 const top=Math.max(0,Math.min(95,Number(c.maskTop??25)))/100,bottom=Math.max(top+.05,Math.min(1,Number(c.maskBottom??75)/100)),feather=Math.max(.001,Math.min(.2,(Number(c.maskFeather)||0)/100));
 const angle=Math.max(-90,Math.min(90,Number(c.maskAngle)||0))*Math.PI/180,sin=Math.sin(angle),cos=Math.cos(angle),extent=(Math.abs(sin)*width+Math.abs(cos)*height)/2;
 const gradient=maskContext.createLinearGradient(width/2+sin*extent,height/2-cos*extent,width/2-sin*extent,height/2+cos*extent);
 const stop=p=>Math.max(0,Math.min(1,(extent+p)/(2*extent))),topP=(top-.5)*height,bottomP=(bottom-.5)*height,soft=feather*height;
 gradient.addColorStop(0,"rgba(255,255,255,0)");
 gradient.addColorStop(stop(topP-soft),"rgba(255,255,255,0)");
 gradient.addColorStop(stop(topP),"rgba(255,255,255,1)");
 gradient.addColorStop(stop(bottomP),"rgba(255,255,255,1)");
 gradient.addColorStop(stop(bottomP+soft),"rgba(255,255,255,0)");
 gradient.addColorStop(1,"rgba(255,255,255,0)");
 maskContext.fillStyle=gradient;maskContext.fillRect(0,0,width,height);maskContext.globalCompositeOperation="source-over";
 ctx.drawImage(canvas,-box.width/2,-box.height/2,box.width,box.height);
}
function drawExportMedia(ctx,source,c,local,width,height,fit,box){
 if(!source)return;
 if(c.bgRemoveEnabled){const cutout=renderPersonCutoutFrame(source,c.id);if(!cutout)throw new Error("Person background removal is not ready. Turn the effect off and on again, then retry export.");source=cutout;}
 const sw=source.videoWidth||source.naturalWidth||source.width;
 const sh=source.videoHeight||source.naturalHeight||source.height;
 if(!sw||!sh)return;
 const motion=animatedValues(c,local),transition=c.transition||"none";
 const transitionDuration=Math.max(.1,Math.min(Number(c.transitionDuration)||.6,c.duration||.6));
 const progress=transition==="none"?1:Math.max(0,Math.min(1,local/transitionDuration));
 let x=motion.x,scale=Math.max(.1,Math.min(4,motion.scale));
 let opacity=motion.opacity,extraBlur=0;
 if(transition==="fade")opacity*=progress;
 else if(transition==="zoom"){opacity*=progress;scale*=.82+.18*progress;}
 else if(transition==="slide-left"){x+=(1-progress)*18;opacity*=Math.min(1,progress*1.4);}
 else if(transition==="blur-reveal"){extraBlur=(1-progress)*14;opacity*=Math.min(1,progress*1.5);}
 ctx.save();
 ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
 ctx.translate(box.x+box.width/2+x*box.width/100,box.y+box.height/2+motion.y*box.height/100);
 ctx.rotate((motion.rotation||0)*Math.PI/180);
 ctx.scale(scale*(c.flipX?-1:1),scale*(c.flipY?-1:1));
 ctx.globalAlpha=Math.max(0,Math.min(1,opacity));
 ctx.filter=visualFilter(c,extraBlur);
 if(transition==="wipe-left"){
  ctx.beginPath();ctx.rect(-box.width/2,-box.height/2,box.width*progress,box.height);ctx.clip();
 }
 if(c.maskShape==="circle"||c.maskShape==="ellipse"||c.maskShape==="rounded"||c.maskShape==="left-half"||c.maskShape==="right-half"||(c.maskShape==="horizontal"&&!(Number(c.maskFeather)>0))){
  ctx.beginPath();
  if(c.maskShape==="circle"){const radius=Math.min(box.width,box.height)/2;ctx.arc(0,0,radius,0,Math.PI*2);}
  else if(c.maskShape==="ellipse")ctx.ellipse(0,0,box.width/2,box.height/2,0,0,Math.PI*2);
  else if(c.maskShape==="rounded"){const x=-box.width/2,y=-box.height/2,w=box.width,h=box.height,r=Math.min(w,h)*.12;if(typeof ctx.roundRect==="function")ctx.roundRect(x,y,w,h,r);else{ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);}}
  else if(c.maskShape==="left-half")ctx.rect(-box.width/2,-box.height/2,box.width/2,box.height);
  else if(c.maskShape==="right-half")ctx.rect(0,-box.height/2,box.width/2,box.height);
  else if(c.maskShape==="horizontal"){const points=maskBoundaryQuad(c,box.width,box.height);ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);ctx.closePath();}
  ctx.clip();
 }
 if(c.transition==="wipe-left"){
  const wipeProgress=Math.max(0,Math.min(1,local/Math.max(.1,Math.min(Number(c.transitionDuration)||.6,c.duration||.6))));
  ctx.beginPath();ctx.rect(-box.width/2,-box.height/2,box.width*wipeProgress,box.height);ctx.clip();
 }
 const renderSource=c.chromaEnabled?processChromaSource(source,c,1280):source;
 const renderFit=c.framingMode==="fill"?"cover":c.framingMode==="stretch"?"stretch":c.framingMode==="fit"?"contain":fit;
 if(c.maskShape==="horizontal"&&Number(c.maskFeather)>0)drawExportHorizontalMasked(ctx,renderSource,c,box,renderFit);
 else drawExportFit(ctx,renderSource,box.width,box.height,renderFit);
 ctx.restore();
}
function wrapExportText(ctx,text,maxWidth){
 const output=[];
 String(text||"Text").split("\n").forEach(paragraph=>{
  const words=paragraph.split(/\s+/).filter(Boolean);
  if(!words.length){output.push("");return;}
  let line="";
  words.forEach(word=>{
   const next=line?line+" "+word:word;
   if(line&&ctx.measureText(next).width>maxWidth){output.push(line);line=word;}
   else line=next;
  });
  output.push(line);
 });
 return output.length?output:[""];
}
function textEntranceValues(c,local){
 const type=c.textTransition||"none",duration=Math.max(.1,Math.min(Number(c.textTransitionDuration)||.4,c.duration||.4));
 const p=type==="none"?1:Math.max(0,Math.min(1,local/duration)),ease=1-Math.pow(1-p,3);
 let opacity=1,scale=1,y=0;
 if(type==="fade")opacity=p;
 else if(type==="pop"){opacity=p;scale=.72+.28*ease;}
 else if(type==="slide-up"){opacity=Math.min(1,p*1.5);y=(1-ease)*9;}
 else if(type==="bounce"){opacity=Math.min(1,p*1.5);scale=.72+.28*ease+Math.sin(p*Math.PI)*.12;}
 return {opacity,scale,y};
}
function drawExportText(ctx,c,time,width,height,fontScale){
 const local=time-c.start,motion=animatedValues(c,local),entrance=textEntranceValues(c,local);
 const fontSize=Math.max(10,Math.min(120,Number(c.fontSize)||42))*fontScale;
 const maxWidth=width*.88,padX=13*fontScale,padY=8*fontScale,lineHeight=fontSize*1.12;
 const style=(c.italic?"italic ":"")+(Number(c.weight)||800)+" "+fontSize+"px "+(c.font||"Arial, sans-serif");
 ctx.save();
 ctx.translate(width*(.5+motion.x/100),height*(.5+(motion.y+entrance.y)/100));
 ctx.rotate((motion.rotation||0)*Math.PI/180);
 const finalScale=Math.max(.1,Math.min(4,motion.scale||1))*entrance.scale;
 ctx.scale(finalScale,finalScale);
 ctx.globalAlpha=Math.max(0,Math.min(1,motion.opacity*entrance.opacity));
 ctx.font=style;
 const lines=wrapExportText(ctx,c.text||"Text",maxWidth-padX*2);
 const widest=Math.max(1,...lines.map(line=>ctx.measureText(line).width));
 const boxWidth=Math.min(maxWidth,widest+padX*2),boxHeight=lines.length*lineHeight+padY*2;
 const left=-boxWidth/2,top=-boxHeight/2;
 if(Number(c.bgOpacity)>0){
  ctx.fillStyle=hexRgba(c.bgColor||"#000000",Number(c.bgOpacity)||0);
  ctx.beginPath();
  if(typeof ctx.roundRect==="function")ctx.roundRect(left,top,boxWidth,boxHeight,7*fontScale);
  else ctx.rect(left,top,boxWidth,boxHeight);
  ctx.fill();
 }
 ctx.fillStyle=c.color||"#ffffff";
 ctx.textAlign=c.align||"center";
 ctx.textBaseline="middle";
 const effect=c.textEffect||"shadow";
 ctx.shadowColor=(effect==="glow"||effect==="neon")?(c.color||"#ffffff"):"rgba(0,0,0,.9)";
 ctx.shadowBlur=(effect==="glow"?20:effect==="neon"?26:effect==="none"?0:10)*fontScale;
 ctx.shadowOffsetY=effect==="none"?0:3*fontScale;
 const textX=c.align==="left"?left+padX:c.align==="right"?left+boxWidth-padX:0;
 lines.forEach((line,index)=>{
  const y=top+padY+lineHeight*(index+.5);
  if(effect==="outline"||effect==="neon"){
   ctx.save();ctx.shadowBlur=0;ctx.strokeStyle=effect==="neon"?(c.color||"#ffffff"):"#171020";ctx.lineWidth=(effect==="neon"?2.5:3.5)*fontScale;ctx.lineJoin="round";
   ctx.strokeText(line,textX,y,maxWidth-padX*2);ctx.restore();
  }
  ctx.fillText(line,textX,y,maxWidth-padX*2);
 });
 ctx.restore();
}
function drawExportFrame(ctx,plan,mediaById,time,width,height,fontScale,fit){
 ctx.fillStyle="#05040a";ctx.fillRect(0,0,width,height);
 const base=exportActiveAt(plan.base,time);
 const baseVideo=base&&base.type==="video"?base:null,baseImage=base&&base.type==="image"?base:null;
 const overlayVideo=exportActiveAt(plan.overlayVideos,time);
 const overlayImages=plan.overlayImages.filter(c=>time>=c.start&&time<c.start+c.duration);
 if(baseVideo){
  const item=mediaById.get(baseVideo.id),source=item&&item.media;
  if(source&&source.readyState>=2)drawExportMedia(ctx,source,baseVideo,time-baseVideo.start,width,height,fit,{x:0,y:0,width,height});
 }else if(baseImage){
  const item=mediaById.get(baseImage.id),image=item&&item.media;
  if(image&&image.complete)drawExportMedia(ctx,image,baseImage,time-baseImage.start,width,height,"contain",{x:0,y:0,width,height});
 }
 if(overlayVideo){
  const item=mediaById.get(overlayVideo.id),source=item&&item.media;
  if(source&&source.readyState>=2)drawExportMedia(ctx,source,overlayVideo,time-overlayVideo.start,width,height,fit,{x:0,y:0,width,height});
 }
 overlayImages.forEach(sticker=>{
  const item=mediaById.get(sticker.id),image=item&&item.media;
  if(image&&image.complete){
   // Preview stickers occupy 44% of the stage; scale the full-frame export
   // context by the same amount so position and size stay consistent.
   const exportSticker={...sticker,scale:(Number(sticker.scale)||1)*.44};
   drawExportMedia(ctx,image,exportSticker,time-sticker.start,width,height,"contain",{x:0,y:0,width,height});
  }
 });
 plan.text.filter(c=>time>=c.start&&time<c.start+c.duration).forEach(c=>drawExportText(ctx,c,time,width,height,fontScale));
}
function waitForExportMedia(element,eventName,label){
 return new Promise((resolve,reject)=>{
  let finished=false;
  const done=(error)=>{
   if(finished)return;finished=true;clearTimeout(timer);
   element.removeEventListener(eventName,onReady);element.removeEventListener("error",onError);
   if(error)reject(error);else resolve();
  };
  const onReady=()=>done();
  const onError=()=>done(new Error("Could not load "+label+"."));
  const timer=setTimeout(()=>done(new Error("Loading timed out for "+label+".")),30000);
  element.addEventListener(eventName,onReady,{once:true});
  element.addEventListener("error",onError,{once:true});
  if((eventName==="loadeddata"&&element.readyState>=2)||(eventName==="loadedmetadata"&&element.readyState>=1))done();
 });
}
function setExportModalProgress(percent,title,detail){
 const value=Math.max(0,Math.min(100,Number(percent)||0));
 $("exportProgressFill").style.width=value+"%";
 $("exportPercent").textContent=Math.round(value)+"%";
 $("exportModalStatus").textContent=title||"Working…";
 $("exportModalDetail").textContent=detail||"";
}
function supportedExportMime(format){
 if(typeof MediaRecorder==="undefined"||typeof MediaRecorder.isTypeSupported!=="function")return "";
 const candidates=format==="mp4"
  ?["video/mp4;codecs=avc1.424028,mp4a.40.2","video/mp4;codecs=avc1,mp4a.40.2","video/mp4"]
  :["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"];
 return candidates.find(type=>MediaRecorder.isTypeSupported(type))||"";
}
function configureExportOptions(){
 const mp4Option=$("exportFormat").querySelector('option[value="mp4"]');
 const nativeMp4=!!supportedExportMime("mp4");
 const webmAvailable=!!supportedExportMime("webm");
 const localFallback=!!(webmAvailable&&localVideoTools&&typeof localVideoTools.convertWebMToMp4==="function");
 mp4Option.disabled=!(nativeMp4||localFallback);
 $("exportFormatNote").textContent=nativeMp4
  ?"MP4 is supported by this browser/device. If recording fails, choose WebM."
  :localFallback
   ?"This browser uses a local MP4 fallback. It supports up to 720p and 2 minutes; temporary files are limited to 100 MB."
   :"This browser cannot create MP4 or WebM video with its current recorder. Use an updated Chrome or Edge browser.";
 if(!nativeMp4&&!localFallback&&$("exportFormat").value==="mp4")$("exportFormat").value="webm";
 if((nativeMp4||localFallback)&&$("exportFormat").dataset.userChosen!=="1")$("exportFormat").value="mp4";
 updateExportSummary();
}
function getSelectedExportFps(){
 const value=$("exportFps").value;
 return value==="project"?Math.max(15,Math.min(60,Number(project?.fps)||30)):Number(value);
}
function updateExportSummary(){
 const size=getSelectedExportSize();
 $("exportSizeInfo").textContent=size.width+" × "+size.height;
 $("exportFpsInfo").textContent=getSelectedExportFps()+" FPS";
 $("exportFormatInfo").textContent=$("exportFormat").value.toUpperCase();
}
function showExportModal(){
 $("exportModal").hidden=false;
 $("exportDialogTitle").textContent="Export your video";
 $("exportQualityRow").hidden=false;
 $("exportCancelBtn").hidden=false;$("exportCancelBtn").disabled=false;
 $("exportCancelBtn").textContent="Close";
 $("exportStartBtn").hidden=false;$("exportStartBtn").disabled=false;
 $("exportRetryBtn").hidden=true;$("exportDownloadBtn").hidden=true;
 $("exportCloseBtn").hidden=true;$("exportCloseBtn").disabled=true;
 configureExportOptions();
 setExportModalProgress(0,"Choose your export settings","Your video will not start exporting until you press Start export.");
 $("exportFormat").focus();
}
function hideExportModal(){
 if(exportBusy||exportQueueRunning)return;
 $("exportModal").hidden=true;
 $("exportBtn").focus();
}
function downloadLastExport(){
 if(!lastExportBlob)return;
 const url=URL.createObjectURL(lastExportBlob),link=document.createElement("a");
 link.href=url;link.download=lastExportFileName||"trivexaai-video.webm";
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function waitForExportCancel(promise,controller){
 return new Promise((resolve,reject)=>{
  let settled=false;
  const finish=(fn,value)=>{if(settled)return;settled=true;controller.cancelWaiters.delete(cancel);fn(value);};
  const cancel=()=>{const error=new Error("Export cancelled by you.");error.name="AbortError";finish(reject,error);};
  controller.cancelWaiters.add(cancel);
  Promise.resolve(promise).then(value=>finish(resolve,value),error=>finish(reject,error));
 });
}
function requestExportCancel(){
 if(!exportBusy||!exportController)return;
 $("exportCancelBtn").disabled=true;$("exportCancelBtn").textContent="Cancelling…";
 exportController.cancelled=true;
 [...exportController.cancelWaiters].forEach(fn=>fn());
 if(exportController.stopRecording)exportController.stopRecording();
}
function getSelectedExportSize(){
 const size=exportCanvasSize(),choice=$("exportResolution").value;
 const target=choice==="480p"?854:choice==="720p"?1280:choice==="1080p"?1920:Math.max(size.width,size.height);
 const factor=Math.min(1,target/Math.max(size.width,size.height));
 let width=Math.max(240,Math.floor(size.width*factor)),height=Math.max(240,Math.floor(size.height*factor));
 if(width%2)width--;if(height%2)height--;
 return {width,height};
}
async function exportVideo(){
 if(exportBusy)return;
 lastExportBlob=null;lastExportFileName="";
 if(!(queuedExportClipsSnapshot||clips).length){notify("Add at least one clip before exporting.");return;}
 if(typeof MediaRecorder==="undefined"||!HTMLCanvasElement.prototype.captureStream){
  notify("This browser does not support video export. Please use an updated Chrome or Edge browser.");return;
 }
 const button=$("exportBtn"),originalPlayhead=playhead,exportClips=clone(queuedExportClipsSnapshot||clips);
 const total=Math.max(0,...exportClips.map(c=>c.start+c.duration));
 if(total<=0){notify("There is nothing to export yet.");return;}
 exportBusy=true;exportController={cancelled:false,cancelWaiters:new Set(),stopRecording:null};lastExportBlob=null;lastExportFileName="";
 button.disabled=true;button.textContent="Preparing…";
 $("exportDialogTitle").textContent="Exporting your video";
 $("exportQualityRow").hidden=true;
 $("exportStartBtn").hidden=true;
 $("exportCancelBtn").hidden=false;$("exportCancelBtn").disabled=false;$("exportCancelBtn").textContent="Cancel export";
 $("exportCloseBtn").hidden=false;$("exportCloseBtn").disabled=true;
 setExportModalProgress(5,"Preparing export…","Your selected settings are being applied.");
 let audioContext=null,canvasStream=null,videoCaptureTrack=null,manualFrameCapture=false,recordingStream=null,recordingFrame=0,recorder=null,watchdog=0,stopTimer=0;
 const mediaItems=[],chunks=[];
 const oldStatus=$("saveStatus").textContent;
 let timelineFinished=false,recordingFailure=null;
 try{
  const size=getSelectedExportSize(),format=$("exportFormat").value,fps=getSelectedExportFps();
  const nativeMp4Mime=supportedExportMime("mp4");
  const needsMp4Fallback=format==="mp4"&&!nativeMp4Mime;
  if(needsMp4Fallback){
   if(!supportedExportMime("webm"))throw new Error("This browser cannot record the temporary WebM file needed for MP4 conversion. Please use updated Chrome or Edge.");
   if(!localVideoTools||typeof localVideoTools.convertWebMToMp4!=="function")throw new Error("The local MP4 converter is not ready. Refresh Video Studio and try again.");
   if(total>120)throw new Error("The local MP4 fallback supports projects up to 2 minutes. Choose WebM or shorten the timeline.");
   if(Math.max(size.width,size.height)>1280)throw new Error("The local MP4 fallback supports up to 720p. Choose 720p and try again.");
  }
  updateExportSummary();
  const hasSoundSources=exportClips.some(c=>c.type==="video"||c.type==="audio");
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(hasSoundSources&&AudioContextClass){
   audioContext=new AudioContextClass();
   await waitForExportCancel(audioContext.resume(),exportController);
  }
  pause();await saveProject();
  const canvas=document.createElement("canvas");
  canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext("2d",{alpha:false});
  if(!ctx)throw new Error("Could not create the export canvas.");
  const stageWidth=Math.max(1,$("previewStage").getBoundingClientRect().width||850);
  const fontScale=size.width/stageWidth;
  const assetMap=new Map(assets.map(a=>[a.id,a]));
  const mediaClips=exportClips.filter(c=>c.type==="video"||c.type==="audio"||c.type==="image");
  if(mediaClips.some(c=>c.type==="video"&&c.bgRemoveEnabled)){
   setExportModalProgress(4,"Loading person-removal model","Preparing the free on-device model. Your media stays in this browser.");
   await waitForExportCancel(localVideoTools.prepareBackgroundRemoval(),exportController);
  }
  for(let index=0;index<mediaClips.length;index++){
   if(exportController.cancelled)throw new Error("Export cancelled by you.");
   const c=mediaClips[index],asset=assetMap.get(c.assetId);
   if(!asset)throw new Error("A media file is missing: "+(c.name||"unknown file"));
   setExportModalProgress(3+(index/Math.max(1,mediaClips.length))*18,"Preparing your media","Loading "+(index+1)+" of "+mediaClips.length+": "+(c.name||c.type));
   let media;
   if(c.type==="image"){
    media=new Image();media.src=assetUrl(c.assetId);
    if(typeof media.decode==="function")await waitForExportCancel(media.decode(),exportController);
    else await waitForExportCancel(new Promise((resolve,reject)=>{media.onload=resolve;media.onerror=()=>reject(new Error("Could not load "+c.name));}),exportController);
   }else{
    media=document.createElement(c.type==="video"?"video":"audio");
    media.preload="auto";media.playsInline=true;media.volume=1;
    const ready=waitForExportMedia(media,c.type==="video"?"loadeddata":"loadedmetadata",c.name||c.type);
    media.src=assetUrl(c.assetId);media.load();
    await waitForExportCancel(ready,exportController);
   }
   mediaItems.push({clip:c,media,gain:null,wasActive:false});
   setExportModalProgress(3+((index+1)/Math.max(1,mediaClips.length))*18,"Preparing your media",(index+1)+" of "+mediaClips.length+" media items ready");
  }
  if(exportController.cancelled)throw new Error("Export cancelled by you.");
  const audioItems=mediaItems.filter(item=>item.clip.type==="video"||item.clip.type==="audio");
  let audioDestination=null;
  if(audioItems.length){
   if(!audioContext)throw new Error("This browser cannot mix the video's audio for export. Please use an updated Chrome or Edge browser.");
   audioDestination=audioContext.createMediaStreamDestination();
   audioItems.forEach(item=>{
    const source=audioContext.createMediaElementSource(item.media);
    const bass=audioContext.createBiquadFilter();bass.type="lowshelf";bass.frequency.value=180;
    const mid=audioContext.createBiquadFilter();mid.type="peaking";mid.frequency.value=1000;mid.Q.value=.8;
    const treble=audioContext.createBiquadFilter();treble.type="highshelf";treble.frequency.value=4200;
    const panner=audioContext.createStereoPanner();
    const gain=audioContext.createGain();
    const c=item.clip;
    bass.gain.value=c.type==="audio"?Math.max(-12,Math.min(12,Number(c.audioBass)||0)):0;
    mid.gain.value=c.type==="audio"?Math.max(-12,Math.min(12,Number(c.audioMid)||0)):0;
    treble.gain.value=c.type==="audio"?Math.max(-12,Math.min(12,Number(c.audioTreble)||0)):0;
    panner.pan.value=c.type==="audio"?Math.max(-1,Math.min(1,(Number(c.audioPan)||0)/100)):0;
    source.connect(bass);bass.connect(mid);mid.connect(treble);treble.connect(panner);panner.connect(gain);gain.connect(audioDestination);
    item.gain=gain;
   });
  }
  // Prefer explicit frame capture so the editor only renders/records at the chosen export FPS.
  // Modern Chrome/Edge support requestFrame(); older browsers fall back to timed capture.
  try{
   canvasStream=canvas.captureStream(0);
   videoCaptureTrack=canvasStream.getVideoTracks()[0]||null;
   manualFrameCapture=!!videoCaptureTrack&&typeof videoCaptureTrack.requestFrame==="function";
  }catch(captureError){canvasStream=null;videoCaptureTrack=null;manualFrameCapture=false;}
  if(!manualFrameCapture){
   if(canvasStream)canvasStream.getTracks().forEach(track=>track.stop());
   canvasStream=canvas.captureStream(fps);
   videoCaptureTrack=canvasStream.getVideoTracks()[0]||null;
  }
  const tracks=[...canvasStream.getVideoTracks()];
  if(audioDestination)tracks.push(...audioDestination.stream.getAudioTracks());
  recordingStream=new MediaStream(tracks);
  const recorderFormat=needsMp4Fallback?"webm":format;
  const mimeType=supportedExportMime(recorderFormat);
  if(!mimeType)throw new Error(recorderFormat.toUpperCase()+" recording is not supported by this browser/device. Choose another format.");
  const bitrates={small:1500000,standard:3500000,high:7000000};
  const videoBitrate=bitrates[$("exportBitrate").value]||bitrates.standard;
  recorder=new MediaRecorder(recordingStream,{mimeType,videoBitsPerSecond:videoBitrate,audioBitsPerSecond:128000});
  const recordingPromise=new Promise((resolve,reject)=>{
   recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
   recorder.onerror=e=>{recordingFailure=e.error||new Error("The browser stopped the export unexpectedly.");reject(recordingFailure);};
   recorder.onstop=()=>{
    const blob=new Blob(chunks,{type:recorder.mimeType||mimeType});
    if(exportController.cancelled){const error=new Error("Export cancelled by you.");error.name="AbortError";reject(error);}
    else if(recordingFailure)reject(recordingFailure);
    else if(!timelineFinished)reject(new Error("The recorder stopped before the whole timeline finished. Please retry using 720p quality."));
    else resolve(blob);
   };
  });
  const mediaById=new Map(mediaItems.map(item=>[item.clip.id,item]));
  // Sort immutable clip groups once, not repeatedly for every encoded frame.
  const renderPlan=createExportRenderPlan(exportClips);
  const fit=$("previewFit").value,startedAt=performance.now(),frameInterval=1000/fps;
  let lastProgress=-1,lastRenderedFrameIndex=-1,missedFrameSlots=0;
  const scheduleNextFrame=()=>{
   const nextFrameAt=startedAt+((lastRenderedFrameIndex+1)*frameInterval);
   recordingFrame=setTimeout(()=>renderTick(performance.now()),Math.max(1,nextFrameAt-performance.now()));
  };
  status("Preparing video export…");
  setExportModalProgress(22,"Rendering your video","Recording at "+fps+" FPS with timed frame pacing. Keep this tab open and in front.");
  recorder.start(1000);
  const stopRecording=error=>{
   if(error&&!recordingFailure)recordingFailure=error;
   clearTimeout(recordingFrame);
   if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch(e){if(!recordingFailure)recordingFailure=e;}}
  };
  exportController.stopRecording=()=>stopRecording();
  watchdog=setTimeout(()=>stopRecording(new Error("Export took too long and was stopped by the browser. Retry with 720p quality and keep this tab in front.")),Math.max(120000,total*2500+60000));
  const renderTick=now=>{
   try{
    if(exportController.cancelled){stopRecording();return;}
    const elapsed=Math.max(0,(now-startedAt)/1000);
    const frameIndex=Math.floor(elapsed*fps+1e-6);
    if(frameIndex<=lastRenderedFrameIndex){scheduleNextFrame();return;}
    if(lastRenderedFrameIndex>=0&&frameIndex>lastRenderedFrameIndex+1)missedFrameSlots+=frameIndex-lastRenderedFrameIndex-1;
    const atEnd=elapsed>=total;
    const time=atEnd?Math.max(0,total-.001):Math.min(total,frameIndex/fps);
    const frameWorkStartedAt=performance.now();
    mediaItems.forEach(item=>{
     const c=item.clip,media=item.media,active=time>=c.start&&time<c.start+c.duration;
     if(active){
      const local=time-c.start;
      if(!item.wasActive){
       const expected=clipSourceTime(c,local);
       try{if(c.type==="video"||c.type==="audio")media.playbackRate=clipPlaybackRate(c,local);if(Number.isFinite(media.duration))media.currentTime=Math.min(expected,Math.max(0,media.duration-.03));}catch(e){}
       item.wasActive=true;
       if(c.type==="video"||c.type==="audio")media.play().catch(()=>{});
      }else if((c.type==="video"||c.type==="audio")&&media.readyState>=1){
       const expected=clipSourceTime(c,local);
       try{media.playbackRate=clipPlaybackRate(c,local);}catch(e){}
       if(Number.isFinite(media.duration)&&Math.abs(media.currentTime-expected)>.8){try{media.currentTime=Math.min(expected,Math.max(0,media.duration-.03));}catch(e){}}
      }
      if(item.gain)item.gain.gain.value=Math.max(0,Math.min(1,(c.audioDetached?0:(c.volume??1))*clipEnvelope(c,local)));
     }else{
      if(item.wasActive&&(c.type==="video"||c.type==="audio"))media.pause();
      item.wasActive=false;
      if(item.gain)item.gain.gain.value=0;
     }
    });
    try{
     drawExportFrame(ctx,renderPlan,mediaById,time,size.width,size.height,fontScale,fit);
    }catch(frameError){
     throw new Error("Could not render the video at "+time.toFixed(2)+" seconds. Export stopped instead of saving a video with frozen frames. "+String(frameError?.message||""));
    }
    // requestFrame() records only after the current frame has finished drawing.
    if(manualFrameCapture&&videoCaptureTrack)videoCaptureTrack.requestFrame();
    const frameWorkMs=performance.now()-frameWorkStartedAt;
    if(frameWorkMs>frameInterval*1.05)missedFrameSlots++;
    lastRenderedFrameIndex=frameIndex;
    const progress=Math.min(95,22+Math.floor(Math.min(1,elapsed/total)*73));
    if(progress!==lastProgress){
     setExportModalProgress(progress,"Rendering your video","Rendered "+Math.min(100,Math.floor(elapsed/total*100))+"% of the timeline");
     status("Exporting video… "+Math.min(100,Math.floor(elapsed/total*100))+"%");
     lastProgress=progress;
    }
    if(atEnd){
     timelineFinished=true;
     setExportModalProgress(97,"Finishing your video",needsMp4Fallback?"Finalizing the temporary WebM file before local MP4 conversion.":"Finalizing the "+format.toUpperCase()+" file. Please keep this tab open.");
     stopTimer=setTimeout(()=>{if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch(e){recordingFailure=e;}}},250);
     return;
    }
    scheduleNextFrame();
   }catch(error){stopRecording(error);}
  };
  renderTick(startedAt);
  const blob=await recordingPromise;
  if(!blob||blob.size<1000)throw new Error("The exported video is empty. Please try again with another media file.");
  setExportModalProgress(96,"Finalizing and verifying video","Normalizing timestamps, checking duration and decoding locally. Your media stays on this device.");
  const finalized=await finalizeVideoExport(blob,{
   duration:total,width:size.width,height:size.height,fps,format,
   hasAudio:mediaItems.some(item=>item.clip.type==="audio"||item.clip.type==="video"),
   isCancelled:()=>!!exportController?.cancelled,
   onReady:terminate=>{if(exportController?.cancelled)terminate();else if(exportController)exportController.stopRecording=terminate;},
   onProgress:value=>{if(!exportController?.cancelled)setExportModalProgress(96+Math.round(Math.max(0,Math.min(1,Number(value)||0))*3),"Finalizing video","Local timestamp normalization · "+Math.round(Math.max(0,Math.min(1,Number(value)||0))*100)+"%");}
  });
  if(exportController?.cancelled){const cancelled=new Error("Export cancelled by you.");cancelled.name="AbortError";throw cancelled;}
  const finalBlob=finalized.blob;
  if(!finalBlob||finalBlob.size<1000)throw new Error("The final exported video is empty. Please try again.");
  lastExportBlob=finalBlob;
  const extension=format==="mp4"?"mp4":"webm";
  lastExportFileName=(safeName(project.name).replace(/\s+/g,"-")||"trivexaai-video")+"."+extension;
  const expectedFrameSlots=Math.max(1,Math.ceil(total*fps)),missedPercent=Math.round(missedFrameSlots/expectedFrameSlots*100);
  const frameTimingNote=missedFrameSlots>Math.max(2,Math.ceil(expectedFrameSlots*.02))
   ?"The export finished, but this device missed "+missedFrameSlots+" scheduled frames ("+missedPercent+"%). The result may look choppy. Try closing other apps and exporting at 24 FPS."
   :"Frame capture completed within the selected FPS schedule.";
  setExportModalProgress(100,"Your video is ready!", "The "+format.toUpperCase()+" export is complete. "+frameTimingNote+" Download it now.");
  $("exportDialogTitle").textContent="Export complete";
  $("exportQualityRow").hidden=true;
  $("exportStartBtn").hidden=true;
  $("exportCancelBtn").hidden=true;
  $("exportDownloadBtn").hidden=false;
  $("exportCloseBtn").hidden=false;$("exportCloseBtn").disabled=false;
  const url=URL.createObjectURL(finalBlob),link=document.createElement("a");
  link.href=url;link.download=lastExportFileName;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  status("Export complete · "+format.toUpperCase());
  notify("Export complete! Your "+format.toUpperCase()+" video was downloaded.");
 }catch(error){
  const cancelled=exportController?.cancelled||error?.name==="AbortError";
  status(cancelled?"Export cancelled":"Export failed");
  setExportModalProgress(0,cancelled?"Export cancelled":"Export could not finish",cancelled?"You cancelled this export. Your project is safe.":(error&&error.message?error.message:"Please try again. Choose 720p if your project is large."));
  $("exportDialogTitle").textContent=cancelled?"Export cancelled":"Export needs another try";
  $("exportQualityRow").hidden=false;
  $("exportStartBtn").hidden=true;
  $("exportCancelBtn").hidden=true;
  $("exportRetryBtn").hidden=false;
  $("exportDownloadBtn").hidden=!(lastExportBlob instanceof Blob);
  $("exportCloseBtn").hidden=false;$("exportCloseBtn").disabled=false;
  notify(cancelled?"Export cancelled. Your project is safe.":"Export failed: "+(error&&error.message?error.message:"Please try again."));
 }finally{
  clearTimeout(recordingFrame);
  clearTimeout(watchdog);clearTimeout(stopTimer);
  mediaItems.forEach(item=>{try{item.media.pause();}catch(e){}});
  if(recorder&&recorder.state!=="inactive"){try{recorder.stop();}catch(e){}}
  if(recordingStream)recordingStream.getTracks().forEach(track=>track.stop());
  if(canvasStream)canvasStream.getTracks().forEach(track=>track.stop());
  if(audioContext){try{await audioContext.close();}catch(e){}}
  button.disabled=false;button.textContent="Export";
  if($("saveStatus").textContent==="Export failed")status(oldStatus);
  if(playhead!==originalPlayhead)setPlayhead(originalPlayhead);
  exportBusy=false;exportController=null;
 }
}



function clampStudioNumber(value,min,max){return Math.max(min,Math.min(max,Number(value)||0));}
function seekStudioMedia(media,time){
 const target=Math.max(0,Math.min(Number(media.duration)||time,Number(time)||0));
 if(!Number.isFinite(target)||Math.abs((Number(media.currentTime)||0)-target)<.025)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  let settled=false;
  const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);media.removeEventListener("seeked",onSeeked);media.removeEventListener("error",onError);error?reject(error):resolve();};
  const onSeeked=()=>finish(),onError=()=>finish(new Error("The media could not seek to the requested frame."));
  const timer=setTimeout(()=>finish(new Error("Media seeking timed out. Try a shorter clip.")),6000);
  media.addEventListener("seeked",onSeeked,{once:true});media.addEventListener("error",onError,{once:true});
  try{media.currentTime=target;}catch(error){finish(error);}
 });
}
async function decodeStudioAudio(asset){
 const AudioContextClass=window.AudioContext||window.webkitAudioContext;
 if(!AudioContextClass)throw new Error("Audio analysis needs an updated Chrome or Edge browser.");
 if(!asset||!asset.blob)throw new Error("The original media file is not available.");
 const context=new AudioContextClass();
 try{return await context.decodeAudioData(await asset.blob.arrayBuffer());}
 finally{try{await context.close();}catch(error){}}
}
function studioLocalForSourceElapsed(clip,sourceElapsed){
 let low=0,high=Math.max(.001,Number(clip.duration)||.001);
 for(let i=0;i<26;i++){const middle=(low+high)/2;if(clipSourceElapsed(clip,middle)<sourceElapsed)low=middle;else high=middle;}
 return (low+high)/2;
}
async function detectScenes(){
 const clip=selectedClip();
 if(!clip||clip.type!=="video"){notify("Select a video clip on the timeline first.");return;}
 const asset=assetById(clip.assetId);
 if(!asset||!assetUrl(clip.assetId)){notify("The selected video's original file is unavailable.");return;}
 if(clip.duration<2){notify("This clip is too short for scene detection.");return;}
 const button=$("sceneDetectBtn"),oldLabel=button.textContent,originalPlayhead=playhead,originalId=clip.id;
 button.disabled=true;button.textContent="Scanning…";status("Analysing scene changes…");pause();
 let video=null;
 try{
  video=document.createElement("video");video.muted=true;video.playsInline=true;video.preload="auto";
  const ready=waitForExportMedia(video,"loadeddata",clip.name||"video");video.src=assetUrl(asset.id);video.load();await ready;
  const sourceStart=Math.max(0,Number(clip.sourceStart)||0),sourceDuration=clipSourceElapsed(clip,clip.duration);
  const sampleCount=Math.min(180,Math.max(12,Math.ceil(clip.duration/.8)));
  const canvas=document.createElement("canvas");canvas.width=80;canvas.height=45;
  const context=canvas.getContext("2d",{willReadFrequently:true});if(!context)throw new Error("Could not prepare the scene analysis canvas.");
  let previous=null,lastCut=-10;const cutTimes=[];
  for(let i=0;i<sampleCount;i++){
   const sourceElapsed=sourceDuration*i/(sampleCount-1);
   await seekStudioMedia(video,sourceStart+sourceElapsed);context.drawImage(video,0,0,80,45);
   const pixels=context.getImageData(0,0,80,45).data;
   if(previous){
    let diff=0,count=0;
    for(let p=0;p<pixels.length;p+=16){diff+=Math.abs(pixels[p]-previous[p])+Math.abs(pixels[p+1]-previous[p+1])+Math.abs(pixels[p+2]-previous[p+2]);count+=3;}
    const local=studioLocalForSourceElapsed(clip,sourceElapsed),score=diff/Math.max(1,count);
    if(score>27&&local-lastCut>=.95&&local>.25&&local<clip.duration-.25){cutTimes.push(clip.start+local);lastCut=local;}
   }
   previous=new Uint8ClampedArray(pixels);
  }
  if(!cutTimes.length){notify("No clear scene cuts were detected in this clip.");status("Ready · Auto-save on");return;}
  let created=0;
  for(const cutTime of cutTimes.sort((a,b)=>b-a)){
   const current=clips.find(item=>item.id===originalId);
   if(!current||cutTime<=current.start+.15||cutTime>=current.start+current.duration-.15)continue;
   selectedId=originalId;playhead=cutTime;splitSelected();created++;
  }
  selectedId=originalId;playhead=Math.min(originalPlayhead,duration());renderAll();scheduleSave();
  notify(created+" scene cut"+(created===1?"":"s")+" detected and split.");
 }catch(error){notify(error&&error.message?error.message:"Scene detection could not finish.");status("Ready · Auto-save on");}
 finally{if(video){video.pause();video.removeAttribute("src");video.load();}button.disabled=false;button.textContent=oldLabel;}
}
async function syncClipsToBeats(){
 const audioClip=selectedClip();
 if(!audioClip||!["audio","video"].includes(audioClip.type)){notify("Select an audio or video clip that contains music first.");return;}
 if(Math.abs(clipSpeedStart(audioClip)-1)>.01||Math.abs(clipSpeedEnd(audioClip)-1)>.01){notify("For accurate beat detection, use a normal-speed audio clip.");return;}
 const asset=assetById(audioClip.assetId),button=$("beatSyncBtn"),oldLabel=button.textContent;
 if(!asset){notify("The selected audio file is unavailable.");return;}
 button.disabled=true;button.textContent="Listening…";status("Detecting music beats…");
 try{
  const buffer=await decodeStudioAudio(asset),sampleRate=buffer.sampleRate,channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  const hop=Math.max(256,Math.floor(sampleRate*.02)),count=Math.ceil(buffer.length/hop),energy=new Float32Array(count);let total=0;
  for(let frame=0;frame<count;frame++){
   const start=frame*hop,end=Math.min(buffer.length,start+hop);let sum=0,n=0;
   for(const channel of channels)for(let p=start;p<end;p+=2){const value=channel[p]||0;sum+=value*value;n++;}
   const rms=Math.sqrt(sum/Math.max(1,n));energy[frame]=rms;total+=rms;
  }
  const mean=total/Math.max(1,count),threshold=Math.max(.018,mean*1.45),beatSeconds=[],sourceOffset=Number(audioClip.sourceStart)||0;let last=-1;
  for(let i=2;i<count-2;i++){
   if(energy[i]>=threshold&&energy[i]>=energy[i-1]&&energy[i]>energy[i+1]&&energy[i]>energy[i-2]&&energy[i]>=energy[i+2]){
    const time=i*hop/sampleRate;
    if(time>=sourceOffset&&time<=sourceOffset+audioClip.duration&&time-last>=.24){beatSeconds.push(time-sourceOffset);last=time;}
   }
  }
  if(beatSeconds.length<2){notify("Not enough clear beats were detected. Try a music track with a stronger rhythm.");return;}
  const beats=beatSeconds.map(time=>audioClip.start+time);
  const visual=clips.filter(item=>item.id!==audioClip.id&&(item.type==="video"||item.type==="image")&&(item.track==="video"||item.track==="overlay")).sort((a,b)=>a.start-b.start);
  const moved=[];
  for(const item of visual){
   const nearest=beats.reduce((best,time)=>Math.abs(time-item.start)<Math.abs(best-item.start)?time:best,beats[0]);
   if(Math.abs(nearest-item.start)>.34)continue;
   const collides=clips.some(other=>other.id!==item.id&&other.track===item.track&&nearest<other.start+other.duration-.03&&nearest+item.duration>other.start+.03);
   const plannedCollision=moved.some(planned=>planned.clip.track===item.track&&nearest<planned.start+planned.clip.duration-.03&&nearest+item.duration>planned.start+.03);
   if(!collides&&!plannedCollision)moved.push({clip:item,start:nearest});
  }
  if(!moved.length){notify("No visual clip could be aligned to a nearby beat without overlapping another clip.");return;}
  snapshot();moved.forEach(item=>{item.clip.start=Number(item.start.toFixed(3));});renderAll();scheduleSave();
  notify(moved.length+" video/image clip"+(moved.length===1?"":"s")+" aligned to nearby beats.");
 }catch(error){notify(error&&error.message?error.message:"Beat detection could not finish.");}
 finally{button.disabled=false;button.textContent=oldLabel;status("Ready · Auto-save on");}
}
async function applyAiColourCorrection(){
 const clip=selectedClip();
 if(!clip||!["video","image"].includes(clip.type)){notify("Select a video or image clip first.");return;}
 const asset=assetById(clip.assetId),button=$("autoColourBtn"),oldLabel=button.textContent;
 if(!asset){notify("The selected media file is unavailable.");return;}
 button.disabled=true;button.textContent="Analysing…";status("Measuring colour and exposure…");
 let video=null,image=null;
 try{
  let source;
  if(clip.type==="video"){
   video=document.createElement("video");video.muted=true;video.playsInline=true;video.preload="auto";
   const ready=waitForExportMedia(video,"loadeddata",clip.name||"video");video.src=assetUrl(asset.id);video.load();await ready;
   const local=clampStudioNumber(playhead-clip.start,0,Math.max(.01,clip.duration-.03));
   await seekStudioMedia(video,clipSourceTime(clip,local));source=video;
  }else{
   image=new Image();image.src=assetUrl(asset.id);
   if(typeof image.decode==="function")await image.decode();
   else await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("Could not load the selected image."));});
   source=image;
  }
  const canvas=document.createElement("canvas");canvas.width=96;canvas.height=54;
  const context=canvas.getContext("2d",{willReadFrequently:true});if(!context)throw new Error("Could not prepare the colour analysis canvas.");
  context.drawImage(source,0,0,96,54);
  const data=context.getImageData(0,0,96,54).data;let sum=0,sumSq=0,sat=0,pixels=0;
  for(let i=0;i<data.length;i+=16){
   const r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255,l=.2126*r+.7152*g+.0722*b;
   sum+=l;sumSq+=l*l;const hi=Math.max(r,g,b),lo=Math.min(r,g,b);sat+=hi>0?(hi-lo)/hi:0;pixels++;
  }
  const mean=sum/Math.max(1,pixels),contrast=Math.sqrt(Math.max(0,sumSq/Math.max(1,pixels)-mean*mean)),saturation=sat/Math.max(1,pixels);
  const prompt="You are a careful video colour-grading assistant. A sampled frame from a user's clip has these measured statistics: average luminance "+mean.toFixed(3)+", luminance standard deviation "+contrast.toFixed(3)+", average saturation "+saturation.toFixed(3)+". Recommend subtle corrective filter multipliers only. Return one JSON object with numeric keys brightness, contrast, saturation, hue. Ranges: brightness 0.75-1.30, contrast 0.80-1.30, saturation 0.70-1.35, hue -12 to 12. Avoid a stylized look; correct exposure and weak contrast/saturation, not over-processing. Do not include markdown.";
  const answer=await callVideoStudioAi(prompt),match=answer.match(/\{[\s\S]*\}/);
  if(!match)throw new Error("The AI colour recommendation was not valid JSON. Please try again.");
  const values=JSON.parse(match[0]),brightness=clampStudioNumber(values.brightness,.75,1.3),contrastValue=clampStudioNumber(values.contrast,.8,1.3),satValue=clampStudioNumber(values.saturation,.7,1.35),hue=clampStudioNumber(values.hue,-12,12);
  snapshot();clip.filterPreset="none";clip.brightness=Number(brightness.toFixed(2));clip.contrast=Number(contrastValue.toFixed(2));clip.saturation=Number(satValue.toFixed(2));clip.hue=Number(hue.toFixed(1));
  renderAll();scheduleSave();notify("AI colour correction applied. You can fine-tune it in Effects & Transitions.");
 }catch(error){notify(error&&error.message?error.message:"AI colour correction could not finish.");}
 finally{if(video){video.pause();video.removeAttribute("src");video.load();}if(image)image.src="";button.disabled=false;button.textContent=oldLabel;status("Ready · Auto-save on");}
}
async function callVideoStudioAi(prompt){
 if(!auth||!auth.currentUser)throw new Error("Please sign in again to use the Video Studio AI tools.");
 const token=await auth.currentUser.getIdToken();
 const response=await fetch(WORKER_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({action:"video_studio",prompt})});
 let data={};try{data=await response.json();}catch(error){}
 if(!response.ok){
  if(response.status===403)throw new Error("Your account does not currently have access to this AI feature.");
  if(response.status===429)throw new Error("This AI feature is busy. Please try again shortly.");
  throw new Error("AI assistance is temporarily unavailable. Please try again.");
 }
 if(typeof data.text!=="string"||!data.text.trim())throw new Error("No AI suggestion was returned. Please try again.");
 return data.text.trim();
}

const AI_VIDEO_TOOLS = new Set([
 "scene_detection","beat_sync","remove_silence","ai_colour_correction",
 "caption_translation","auto_captions","reverse_video","motion_tracking",
 "enhance_audio","remove_person_background","auto_reframe","detach_audio","ai_voice_over","add_sticker"
]);
const AI_VOICE_IDS = new Set(["angus","asteria","arcas","orion","orpheus","athena","luna","zeus","perseus","helios","hera","stella"]);
const AI_LANGUAGES = new Set(["English","Urdu","Hindi","Arabic","Spanish","French","German","Portuguese","Turkish","Bengali","Chinese (Simplified)","Japanese"]);
const AI_PROPERTY_FIELDS = {
 video:new Set(["name","start","duration","scale","rotation","x","y","opacity","flipX","flipY","framingMode","filterPreset","brightness","contrast","saturation","blur","hue","transition","transitionDuration","volume","speedStart","speedEnd","chromaEnabled","chromaColor","chromaTolerance","chromaSoftness","maskShape","maskTop","maskBottom","maskFeather","maskAngle"]),
 image:new Set(["name","start","duration","scale","rotation","x","y","opacity","flipX","flipY","framingMode","filterPreset","brightness","contrast","saturation","blur","hue","transition","transitionDuration","maskShape","maskTop","maskBottom","maskFeather","maskAngle"]),
 audio:new Set(["name","start","duration","volume","fadeIn","fadeOut","audioBass","audioMid","audioTreble","audioPan"]),
 text:new Set(["name","start","duration","text","color","fontSize","font","weight","align","bgColor","bgOpacity","italic","rotation","opacity","textEffect","textTransition","textTransitionDuration","x","y","scale"])
};
const AI_FIELD_CONTROLS = {
 name:"propName",start:"propStart",duration:"propDuration",scale:"propScale",rotation:"propRotation",x:"propX",y:"propY",opacity:"propOpacity",
 flipX:"propFlipX",flipY:"propFlipY",framingMode:"propFramingMode",filterPreset:"propFilterPreset",brightness:"propBrightness",contrast:"propContrast",
 saturation:"propSaturation",blur:"propBlur",hue:"propHue",transition:"propTransition",transitionDuration:"propTransitionDuration",volume:"propVolume",
 speedStart:"propSpeedStart",speedEnd:"propSpeedEnd",chromaEnabled:"propChromaEnabled",chromaColor:"propChromaColor",chromaTolerance:"propChromaTolerance",
 chromaSoftness:"propChromaSoftness",maskShape:"propMaskShape",maskTop:"propMaskTop",maskBottom:"propMaskBottom",maskFeather:"propMaskFeather",maskAngle:"propMaskAngle",
 fadeIn:"propFadeIn",fadeOut:"propFadeOut",audioBass:"propAudioBass",audioMid:"propAudioMid",audioTreble:"propAudioTreble",audioPan:"propAudioPan",
 text:"propText",color:"propTextColor",fontSize:"propFontSize",font:"propFont",weight:"propWeight",align:"propTextAlign",bgColor:"propBgColor",
 bgOpacity:"propBgOpacity",italic:"propItalic",textEffect:"propTextEffect",textTransition:"propTextTransition",textTransitionDuration:"propTextTransitionDuration"
};
function aiSetStatus(message,state=""){
 const value=String(message||""),element=$("aiAssistantStatus");
 element.textContent=value;
 if(state)element.dataset.state=state;else delete element.dataset.state;
 const previewFeedback=$("aiPreviewFeedback");
 if(previewFeedback&&aiPreviewActive){
  previewFeedback.textContent=value;
  previewFeedback.hidden=!value;
  if(state)previewFeedback.dataset.state=state;else delete previewFeedback.dataset.state;
 }
}
function aiSetPreviewFeedback(message,state=""){
 const element=$("aiPreviewFeedback");
 if(!element)return;
 element.textContent=String(message||"");
 element.hidden=!message;
 if(state)element.dataset.state=state;else delete element.dataset.state;
}
function aiFriendlyConnectionError(error,feature){
 const message=String(error?.message||error||"").trim();
 if(error?.name==="TypeError"||/failed to fetch|networkerror|load failed/i.test(message)){
  return feature+": Could not connect to the Cloudflare Worker. Check the Worker deployment and allow https://abubakar902.github.io as a website origin in ALLOWED_ORIGINS (do not include /Creator-Kit).";
 }
 return message||feature+": The request could not be completed. Please try again.";
}
function aiReturnToPromptWriter(){
 const overlay=$("aiAssistantOverlay"),body=$("aiAssistantBody");
 if(!overlay||overlay.hidden||!body)return;
 overlay.classList.remove("is-preview-mode");
 document.body.classList.remove("ai-preview-active");
 $("aiPromptWriterPanel").hidden=false;
 body.scrollTo({top:0,behavior:"smooth"});
}
function aiSetBusy(busy){
 aiPlanBusy=!!busy;
 $("aiGeneratePlanBtn").disabled=aiPlanBusy||aiPreviewActive;
 $("aiPromptWriterGenerateBtn").disabled=aiPlanBusy||aiPreviewActive||aiPromptWriterBusy;
 $("aiPreviewPlanBtn").disabled=aiPlanBusy||aiPreviewActive||!aiCurrentPlan||aiCurrentPlan.needsClarification;
 $("aiApplyPlanBtn").disabled=aiPlanBusy||!aiPreviewActive;
 $("aiCancelPreviewBtn").disabled=aiPlanBusy;
}
function aiCloudConsentIsReady(){
 return !$("aiCloudConsentRow").hidden && aiCurrentPlan && aiCurrentPlan.requiresCloudConsent
  ? $("aiCloudConsent").checked
  : true;
}
function aiUpdateContextLabel(){
 const count=clips.length,selected=selectedClip(),imported=assets.filter(isImportedAsset).length,proxyCount=assets.filter(a=>a.sourceVideoAssetId).length;
 const selectedLabel=selected?(selected.name||selected.type):"No clip selected";
 $("aiAssistantContext").replaceChildren();
 const spark=document.createElement("span");spark.className="ai-assistant-spark";spark.textContent="✦";
 const label=document.createElement("span");label.textContent=(project?.name||"Current project")+" · "+count+" timeline clips · "+imported+" media assets · "+proxyCount+" proxies · "+selectedLabel;
 $("aiAssistantContext").append(spark,label);
}
function setAiTimelineInert(value){
 const timeline=document.querySelector(".timeline");
 if(timeline)timeline.inert=Boolean(value);
}
function openAiEditorAssistant(){
 if(!auth?.currentUser){notify("Please sign in with Google to use the AI Editor.");return;}
 if(!project||!Array.isArray(clips)){notify("Open a Video Studio project before using the AI Editor.");return;}
 if(aiPreviewActive){$("aiAssistantOverlay").hidden=false;return;}
 aiAssistantOpen=true;
 $("aiAssistantOverlay").hidden=false;
 document.body.classList.add("ai-assistant-open");
 [".topbar",".media-panel",".inspector"].forEach(selector=>{const element=document.querySelector(selector);if(element)element.inert=true;});
 setAiTimelineInert(false);
 aiUpdateContextLabel();
 $("aiAssistantStatus").textContent="Ready. Describe one edit or a set of related edits for this project.";
 $("aiPromptWriterPanel").open=true;
 $("aiPromptWriterInput").focus();
}
async function closeAiEditorAssistant(){
 if(aiPlanBusy||aiPromptWriterBusy)return;
 if(aiPreviewActive)await cancelAiEditorPreview(true);
 aiAssistantOpen=false;
 $("aiAssistantOverlay").hidden=true;
 [".topbar",".media-panel",".inspector",".timeline"].forEach(selector=>{const element=document.querySelector(selector);if(element)element.inert=false;});
 document.body.classList.remove("ai-assistant-open","ai-preview-active");
}
function aiEditorContext(){
 const allowed=["name","start","duration","scale","rotation","x","y","opacity","volume","flipX","flipY","framingMode","filterPreset","brightness","contrast","saturation","blur","hue","transition","transitionDuration","speedStart","speedEnd","chromaEnabled","chromaColor","chromaTolerance","chromaSoftness","maskShape","maskTop","maskBottom","maskFeather","maskAngle","fadeIn","fadeOut","audioBass","audioMid","audioTreble","audioPan","fontSize","font","weight","align","bgColor","bgOpacity","italic","textEffect","textTransition","textTransitionDuration","bgRemoveEnabled"];
 const contextClips=clips.slice(0,40).map(clip=>{
  const properties={};allowed.forEach(key=>{if(clip[key]!==undefined){const value=clip[key];if(typeof value==="string")properties[key]=value.slice(0,180);else if(typeof value==="boolean"||Number.isFinite(value))properties[key]=value;}});
  return {id:String(clip.id),name:String(clip.name||clip.type||"Clip").slice(0,100),type:clip.type,track:clip.track,start:Number(clip.start)||0,duration:Number(clip.duration)||0,assetId:String(clip.assetId||""),sourceTiming:{sourceStart:Number(clip.sourceStart)||0,speedSourceDuration:Number(clip.speedSourceDuration)||0},properties};
 });
 if(selectedId&&!contextClips.some(item=>item.id===selectedId)){
  const selected=clips.find(item=>item.id===selectedId);
  if(selected&&contextClips.length>=40)contextClips.pop();
  if(selected)contextClips.push({id:String(selected.id),name:String(selected.name||selected.type||"Clip").slice(0,100),type:selected.type,track:selected.track,start:Number(selected.start)||0,duration:Number(selected.duration)||0,assetId:String(selected.assetId||""),sourceTiming:{sourceStart:Number(selected.sourceStart)||0,speedSourceDuration:Number(selected.speedSourceDuration)||0},properties:Object.fromEntries(allowed.filter(key=>selected[key]!==undefined).map(key=>[key,typeof selected[key]==="string"?selected[key].slice(0,180):selected[key]]))});
 }
 const allImported=assets.filter(isImportedAsset);
 const library=allImported.slice(0,80).map(asset=>({id:String(asset.id),name:String(asset.name||"Media").slice(0,100),type:asset.type,duration:Number(asset.duration)||0,size:Number(asset.size)||0,proxyAssetId:String(asset.proxyAssetId||""),proxyAvailable:!!(asset.proxyAssetId&&assetById(asset.proxyAssetId)),usingProxy:asset.useProxy!==false&&!!asset.proxyAssetId}));
 const projectList=aiProjectList();
 return {
  scope:"Video Studio only. Never operate homepage standalone tools. Export and export queue are not AI-controllable.",
  project:{id:String(project.id),name:String(project.name||"Untitled project"),ratio:String(project.ratio||""),resolution:String(project.resolution||""),fps:Number(project.fps)||30,duration:Number(duration())||0},
  clipCount:clips.length,clipsTruncated:clips.length>contextClips.length,selectedClipId:selectedId||"",playhead:Number(playhead)||0,clips:contextClips,
  mediaLibrary:{assetCount:allImported.length,assetsTruncated:allImported.length>library.length,assets:library},
  projects:{count:projectList.length,projects:projectList},
  preview:{playback:isPlaying?"playing":"paused",playhead:Number(playhead)||0,fit:$("previewFit").value,guides:!$("previewGuides").hidden},
  timeline:{zoom:Number(scale)||64,snapEnabled:!!snapEnabled,tracks:["video","overlay","text","audio","captions"]},
  capabilities:AI_EDITOR_CAPABILITIES
 };
}
function aiParsePlan(source){
 let value=String(source||"").trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,"").trim();
 const first=value.indexOf("{"),last=value.lastIndexOf("}");
 if(first<0||last<=first)throw new Error("The AI response was not valid edit-plan JSON. Please try again.");
 return JSON.parse(value.slice(first,last+1));
}
function aiFinite(value,label){
 if(typeof value!=="number"||!Number.isFinite(value))throw new Error(label+" must be a valid number.");
 return value;
}
function aiClamp(value,min,max,label){
 const number=aiFinite(value,label);
 if(number<min||number>max)throw new Error(label+" must be between "+min+" and "+max+".");
 return number;
}
function aiValidateChanges(clipType,changes){
 if(!changes||typeof changes!=="object"||Array.isArray(changes))throw new Error("Clip settings are missing from the AI edit.");
 const allowed=AI_PROPERTY_FIELDS[clipType];
 if(!allowed)throw new Error("AI editing is not supported for this clip type.");
 const keys=Object.keys(changes);
 if(!keys.length||keys.length>22)throw new Error("The number of settings in this AI edit is invalid.");
 const result={};
 const numericRanges={
  start:[0,7200],duration:[.2,7200],scale:[.1,4],rotation:[-180,180],x:[-100,100],y:[-100,100],opacity:[0,1],volume:[0,1],
  brightness:[.5,1.8],contrast:[.5,1.8],saturation:[0,2],blur:[0,12],hue:[-45,45],transitionDuration:[.1,2.5],
  speedStart:[.25,4],speedEnd:[.25,4],chromaTolerance:[20,220],chromaSoftness:[0,160],
  maskTop:[0,95],maskBottom:[5,100],maskFeather:[0,20],maskAngle:[-90,90],
  fadeIn:[0,7200],fadeOut:[0,7200],audioBass:[-12,12],audioMid:[-12,12],audioTreble:[-12,12],audioPan:[-100,100],
  fontSize:[10,120],bgOpacity:[0,1],textTransitionDuration:[.1,2]
 };
 const allowedSpeedSteps=new Set([.25,.5,.75,1,1.5,2,3,4]);
 const propertySteps={
  start:.1,duration:.1,scale:.1,rotation:1,x:1,y:1,opacity:.05,volume:.05,
  brightness:.05,contrast:.05,saturation:.05,blur:.5,hue:1,transitionDuration:.1,
  chromaTolerance:5,chromaSoftness:5,maskTop:1,maskBottom:1,maskFeather:1,maskAngle:1,
  fadeIn:.1,fadeOut:.1,audioBass:1,audioMid:1,audioTreble:1,audioPan:5,
  fontSize:2,bgOpacity:.05,textTransitionDuration:.1
 };
 const enums={
  framingMode:new Set(["project","fit","fill","stretch"]),
  filterPreset:new Set(["none","cinematic","vivid","warm","cool","noir","vintage"]),
  transition:new Set(["none","fade","zoom","slide-left","wipe-left","blur-reveal"]),
  maskShape:new Set(["none","circle","ellipse","rounded","left-half","right-half","horizontal"]),
  align:new Set(["left","center","right"]),
  textEffect:new Set(["none","shadow","glow","neon","outline"]),
  textTransition:new Set(["none","fade","pop","slide-up","bounce"]),
  font:new Set(["Arial, sans-serif","Inter, sans-serif","Georgia, serif","Impact, sans-serif","system-ui, sans-serif"]),
  weight:new Set([500,700,900])
 };
 const booleans=new Set(["flipX","flipY","chromaEnabled","italic"]);
 const strings=new Set(["name","text","color","bgColor","chromaColor"]);
 for(const key of keys){
  if(!allowed.has(key))throw new Error("AI ne unsupported setting '"+key+"' as an unsupported setting. This edit was stopped.");
  const value=changes[key];
  if(Object.prototype.hasOwnProperty.call(numericRanges,key)){
   const [min,max]=numericRanges[key];let number=aiClamp(value,min,max,key);
   if(key==="speedStart"||key==="speedEnd"){
    if(!allowedSpeedSteps.has(number))throw new Error(key+" must use one of the editor's supported speed steps.");
   }else if(propertySteps[key]){
    const step=propertySteps[key];number=Number((Math.round(number/step)*step).toFixed(3));
    number=Math.max(min,Math.min(max,number));
   }
   result[key]=number;
  }else if(booleans.has(key)){
   if(typeof value!=="boolean")throw new Error(key+" must be true or false.");
   result[key]=value;
  }else if(enums[key]){
   if(!enums[key].has(value))throw new Error(key+" is not available in the editor.");
   result[key]=value;
  }else if(strings.has(key)){
   if(typeof value!=="string")throw new Error(key+" must be text.");
   const max=key==="text"?180:key==="name"?80:16;
   const textValue=value.trim().slice(0,max);
   if(key==="color"||key==="bgColor"||key==="chromaColor"){
    if(!/^#[0-9a-f]{6}$/i.test(textValue))throw new Error(key+" must use a valid HEX colour.");
   }
   if((key==="text"||key==="name")&&!textValue)throw new Error(key+" cannot be empty.");
   result[key]=textValue;
  }else{
   throw new Error("The AI edit contains an unsupported setting.");
  }
 }
 if(result.maskTop!==undefined||result.maskBottom!==undefined){
  const top=result.maskTop??0,bottom=result.maskBottom??100;
  if(bottom<top+5)throw new Error("The mask must have at least 5% space between its top and bottom lines.");
 }
 return result;
}
function aiProjectList(){
 try{
  const saved=JSON.parse(localStorage.getItem(projectKey)||"[]");
  const list=Array.isArray(saved)?saved.filter(item=>item&&typeof item.id==="string"&&typeof item.name==="string"):[];
  if(project&&project.id&&!list.some(item=>item.id===project.id))list.unshift({id:project.id,name:project.name||"Untitled project",ratio:project.ratio||"",resolution:project.resolution||"",fps:project.fps||30});
  return list.slice(0,60).map(item=>({id:String(item.id),name:String(item.name||"Untitled project").slice(0,80),ratio:String(item.ratio||item.ratioLabel||""),resolution:String(item.resolution||item.resolutionLabel||""),fps:Number(item.fps)||30}));
 }catch(error){return project?[{id:String(project.id),name:String(project.name||"Untitled project"),ratio:String(project.ratio||""),resolution:String(project.resolution||""),fps:Number(project.fps)||30}]:[];}
}
function aiResolveProjectTarget(item){
 const list=aiProjectList();
 if(item.projectId){
  const found=list.find(entry=>entry.id===String(item.projectId));
  if(!found)throw new Error("The project referenced by AI was not found on this device. Refresh the project list.");
  return found;
 }
 const wanted=String(item.projectName||item.name||"").trim().toLocaleLowerCase();
 if(!wanted)throw new Error("Enter the exact project name or project ID.");
 const matches=list.filter(entry=>entry.name.trim().toLocaleLowerCase()===wanted);
 if(matches.length>1)throw new Error("Multiple projects have the same name. Specify the exact project name or ID.");
 if(!matches.length)throw new Error("Project '"+wanted+"' was not found on this device. Check the project list first.");
 return matches[0];
}
function aiCanUseTrack(clip,track){
 if(clip.type==="video"||clip.type==="image")return track==="video"||track==="overlay";
 if(clip.type==="audio")return track==="audio";
 if(clip.type==="text")return track==="text"||track==="captions";
 return false;
}
const AI_EDITOR_CAPABILITIES=[
 "set_clip_properties","split_clip","move_clip","duplicate_clip","delete_clip","add_text_overlay","set_keyframes","run_tool",
 "trim_clip","set_preview_controls","set_timeline_controls","add_asset_to_timeline","rename_asset","remove_asset",
 "create_video_proxy","set_proxy_usage","rename_project","create_project","open_project","delete_project"
];
function aiValidatePlan(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("The AI edit plan format is invalid.");
 const plan={
  understoodRequest:String(raw.understoodRequest||"").trim().slice(0,500),
  message:String(raw.message||"").trim().slice(0,700),
  needsClarification:raw.needsClarification===true,
  operations:[],
  requiresCloudConsent:false
 };
 if(plan.needsClarification)return plan;
 if(!plan.understoodRequest)throw new Error("AI did not clearly restate your request.");
 if(!Array.isArray(raw.operations)||raw.operations.length<1||raw.operations.length>8)throw new Error("The AI plan must contain between 1 and 8 relevant actions.");
 const ids=new Set(clips.map(clip=>clip.id));
 const normalizeClipTargetName=value=>String(value||"").trim().replace(/\s+/g," ").toLowerCase();
 const requireClip=(id,typeList,clipName,clipStart,clipTrack,allowImplicit=true)=>{
  const accepted=clip=>!!clip&&(!typeList||typeList.includes(clip.type));
  const targetName=typeof clipName==="string"?clipName.trim():"";
  const idProvided=typeof id==="string"&&!!id;
  let clip=idProvided&&ids.has(id)?clips.find(item=>item.id===id):null;
  let resolvedFromSelection=false;
  if(!clip&&idProvided&&!targetName)throw new Error("AI supplied a clip ID that is not in the current project. Identify the target clip again.");
  if(!clip&&targetName){
   let matches=clips.filter(item=>accepted(item)&&normalizeClipTargetName(item.name)===normalizeClipTargetName(targetName));
   if(typeof clipTrack==="string"&&clipTrack)matches=matches.filter(item=>item.track===clipTrack);
   if(typeof clipStart==="number"&&Number.isFinite(clipStart))matches=matches.filter(item=>Math.abs(Number(item.start)-clipStart)<=.25);
   if(matches.length>1)throw new Error("Multiple clips share this name. Specify the correct clip's track or timeline start time.");
   if(matches.length===1)clip=matches[0];
   else throw new Error("No clip with this name was found on the current timeline. Check the exact clip name shown on the timeline.");
  }
  if(clip&&targetName&&normalizeClipTargetName(clip.name)!==normalizeClipTargetName(targetName))throw new Error("AI could not match the clip ID and clip name. Confirm the clip name.");
  if(!clip&&allowImplicit&&!idProvided&&!targetName&&selectedId){
   const selected=clips.find(item=>item.id===selectedId);
   if(accepted(selected)){clip=selected;resolvedFromSelection=true;}
  }
  if(!clip&&allowImplicit&&!idProvided&&!targetName){
   const candidates=clips.filter(accepted);
   if(candidates.length===1)clip=candidates[0];
   else if(candidates.length>1)throw new Error("Multiple compatible clips are available. Specify the exact clip name, track, or start time in your request.");
  }
  if(!clip)throw new Error("No suitable timeline clip was found for this edit. Specify the exact clip name or select the clip.");
  if(!accepted(clip))throw new Error("This tool does not support the selected clip. Choose a clip with a supported media type.");
  const collisionMatches=clips.filter(item=>accepted(item)&&normalizeClipTargetName(item.name)===normalizeClipTargetName(clip.name));
  let narrowed=collisionMatches;
  if(typeof clipTrack==="string"&&clipTrack)narrowed=narrowed.filter(item=>item.track===clipTrack);
  if(typeof clipStart==="number"&&Number.isFinite(clipStart))narrowed=narrowed.filter(item=>Math.abs(Number(item.start)-clipStart)<=.25);
  if(narrowed.length>1&&!(resolvedFromSelection||(!targetName&&idProvided&&id===selectedId))){
   throw new Error("Multiple clips share this name, and AI could not identify one safely. Specify the correct clip's track or timeline start time.");
  }
  if(narrowed.length===1&&narrowed[0].id!==clip.id)throw new Error("The AI clip ID does not match the track or start-time details. Please confirm the target clip.");
  return clip;
 };
 for(const item of raw.operations){
  if(!item||typeof item!=="object"||Array.isArray(item)||typeof item.type!=="string")throw new Error("An action in the AI plan has an invalid format.");
  const reason=String(item.reason||item.type.replace(/_/g," ")).slice(0,220);
  let operation;
  switch(item.type){
   case "set_clip_properties":{
    const clip=requireClip(item.clipId,undefined,item.clipName,item.clipStart,item.clipTrack);
    operation={type:item.type,clipId:clip.id,changes:aiValidateChanges(clip.type,item.changes),reason};
    break;
   }
   case "split_clip":{
    const clip=requireClip(item.clipId,["video","audio","image","text"],item.clipName,item.clipStart,item.clipTrack);
    const atSeconds=aiClamp(item.atSeconds,clip.start+.151,clip.start+clip.duration-.151,"Split position");
    operation={type:item.type,clipId:clip.id,atSeconds,reason};
    break;
   }
   case "move_clip":{
    const clip=requireClip(item.clipId,undefined,item.clipName,item.clipStart,item.clipTrack);
    const start=aiClamp(item.start,0,7200,"New clip start");
    let track;
    if(item.track!==undefined){track=String(item.track);if(!aiCanUseTrack(clip,track))throw new Error("The selected clip cannot be moved to this track.");}
    operation={type:item.type,clipId:clip.id,start,track,reason};
    break;
   }
   case "duplicate_clip":{
    const clip=requireClip(item.clipId,undefined,item.clipName,item.clipStart,item.clipTrack);
    operation={type:item.type,clipId:clip.id,start:aiClamp(item.start,0,7200,"Duplicate start"),reason};
    break;
   }
   case "delete_clip":{
    const clip=requireClip(item.clipId,undefined,item.clipName,item.clipStart,item.clipTrack);
    operation={type:item.type,clipId:clip.id,reason};
    break;
   }
   case "add_text_overlay":{
    if(typeof item.text!=="string"||!item.text.trim()||item.text.length>180)throw new Error("Text overlays must contain between 1 and 180 characters.");
    const start=aiClamp(item.start,0,7200,"Text start"),durationValue=aiClamp(item.duration??5,.2,600,"Text duration");
    const changes=aiValidateChanges("text",{...(item.changes||{}),text:item.text.trim().slice(0,180),start,duration:durationValue});
    operation={type:item.type,text:item.text.trim().slice(0,180),start,duration:durationValue,changes,reason};
    break;
   }
   case "set_keyframes":{
    const clip=requireClip(item.clipId,["video","image","text"],item.clipName,item.clipStart,item.clipTrack);
    if(!Array.isArray(item.keyframes)||item.keyframes.length<2||item.keyframes.length>20)throw new Error("Keyframe edits require between 2 and 20 keyframes.");
    const frames=item.keyframes.map(frame=>{
     if(!frame||typeof frame!=="object"||!frame.values||typeof frame.values!=="object"||Array.isArray(frame.values))throw new Error("The AI keyframe format is invalid.");
     const values={};
     for(const [key,value] of Object.entries(frame.values)){
      if(key==="x"||key==="y")values[key]=aiClamp(value,-100,100,key);
      else if(key==="scale")values[key]=aiClamp(value,.1,4,key);
      else if(key==="rotation")values[key]=aiClamp(value,-180,180,key);
      else if(key==="opacity")values[key]=aiClamp(value,0,1,key);
      else throw new Error("The keyframe contains an unsupported property.");
     }
     if(!Object.keys(values).length)throw new Error("The keyframe does not contain a valid transform.");
     return {time:aiClamp(frame.time,0,clip.duration,"Keyframe time"),values};
    }).sort((a,b)=>a.time-b.time);
    if(frames[0].time!==0||frames[frames.length-1].time>clip.duration)throw new Error("Keyframes must stay within the clip's start and duration.");
    operation={type:item.type,clipId:clip.id,keyframes:frames,reason};
    break;
   }
   case "trim_clip":{
    const clip=requireClip(item.clipId,["video","audio","image","text"],item.clipName,item.clipStart,item.clipTrack);
    if(clip.type==="video"&&Number(clip.speedSourceDuration)>0)throw new Error("AI will not trim a speed-ramped clip because doing so could alter source timing. Normalize the speed ramp first.");
    let start=aiClamp(item.start??clip.start,0,7200,"Trim start");
    const durationValue=aiClamp(item.duration??clip.duration,.2,7200,"Trim duration");
    // The Worker normalizes duration-only requests to the current clip start.
    // Treat a same-in-point reduction as a safe subset of the existing clip;
    // checking the full imported asset duration again can reject valid trims
    // when the asset metadata is incomplete or stale.
    const safeInPlaceShortening=
     Math.abs(start-(Number(clip.start)||0))<=.001 &&
     durationValue<=Number(clip.duration)+.05;
    if((clip.type==="video"||clip.type==="audio")&&!safeInPlaceShortening){
     const asset=assetById(clip.assetId);
     if(!asset||!Number.isFinite(Number(asset.duration)))throw new Error("The original media duration for this clip is unavailable.");
     const sourceStart=(Number(clip.sourceStart)||0)+(start-(Number(clip.start)||0));
     if(sourceStart<-.001)throw new Error("The clip cannot be trimmed earlier because the original media does not contain earlier footage or audio.");
     if(sourceStart+durationValue>Number(asset.duration)+.05)throw new Error("The trim range exceeds the available duration of the original media.");
    }
    operation={type:item.type,clipId:clip.id,start,duration:durationValue,reason};break;
   }
   case "set_preview_controls":{
    const playback=item.playback===undefined?undefined:String(item.playback);
    if(playback!==undefined&&!["play","pause","stop"].includes(playback))throw new Error("Use play, pause, or stop for preview playback.");
    const playheadValue=item.playhead===undefined?undefined:aiClamp(item.playhead,0,duration(),"Preview playhead");
    const fit=item.fit===undefined?undefined:String(item.fit);
    if(fit!==undefined&&!["contain","cover"].includes(fit))throw new Error("Select Fit or Fill for the preview.");
    if(item.guides!==undefined&&typeof item.guides!=="boolean")throw new Error("Preview guides must be true or false.");
    if(playback===undefined&&playheadValue===undefined&&fit===undefined&&item.guides===undefined)throw new Error("No preview control setting was provided.");
    operation={type:item.type,playback,playhead:playheadValue,fit,guides:item.guides,reason};break;
   }
   case "set_timeline_controls":{
    const fitAll=item.fitAll===undefined?undefined:item.fitAll;
    if(fitAll!==undefined&&typeof fitAll!=="boolean")throw new Error("Fit All must be true or false.");
    const zoom=item.zoom===undefined?undefined:aiClamp(item.zoom,24,140,"Timeline zoom");
    if(zoom!==undefined&&Math.abs(zoom/4-Math.round(zoom/4))>.001)throw new Error("Set timeline zoom in supported increments of 4.");
    if(item.snap!==undefined&&typeof item.snap!=="boolean")throw new Error("Timeline snapping must be true or false.");
    let scrollToClipId;if(item.scrollToClipId!==undefined)scrollToClipId=requireClip(item.scrollToClipId).id;
    if(fitAll===undefined&&zoom===undefined&&item.snap===undefined&&scrollToClipId===undefined)throw new Error("No timeline control setting was provided.");
    if(fitAll===true&&zoom!==undefined)throw new Error("Do not combine Fit All and custom zoom in the same request.");
    operation={type:item.type,fitAll,zoom,snap:item.snap,scrollToClipId,reason};break;
   }
   case "add_asset_to_timeline":{
    const asset=assets.find(entry=>entry.id===item.assetId);
    if(!asset||asset.projectId!==project.id||!isImportedAsset(asset))throw new Error("This imported asset was not found in the Media Library. Derived proxies cannot be added directly to the timeline instead of the original media.");
    if(!["video","audio","image"].includes(asset.type))throw new Error("This media type cannot be added to the timeline.");
    const start=aiClamp(item.start??playhead,0,7200,"New clip start");
    const track=item.track===undefined?(asset.type==="audio"?"audio":asset.type==="video"?"video":"overlay"):String(item.track);
    if(!aiCanUseTrack({type:asset.type},track))throw new Error("The selected timeline track is not allowed for this media type.");
    const durationValue=aiClamp(item.duration??Math.max(.2,Number(asset.duration)||5),.2,7200,"New clip duration");
    if((asset.type==="video"||asset.type==="audio")&&durationValue>Number(asset.duration||0)+.05)throw new Error("A new clip cannot be longer than its original media.");
    operation={type:item.type,assetId:asset.id,start,track,duration:durationValue,reason};break;
   }
   case "rename_asset":{
    const asset=assets.find(entry=>entry.id===item.assetId);
    if(!asset||asset.projectId!==project.id||!isImportedAsset(asset))throw new Error("Select an imported media asset to rename.");
    if(typeof item.name!=="string"||!item.name.trim()||item.name.trim().length>100)throw new Error("A media file name must contain between 1 and 100 characters.");
    operation={type:item.type,assetId:asset.id,name:item.name.trim(),reason};break;
   }
   case "remove_asset":{
    const asset=assets.find(entry=>entry.id===item.assetId);
    if(!asset||asset.projectId!==project.id||!isImportedAsset(asset))throw new Error("Select an imported original media asset to remove.");
    const linkedProxy=asset.proxyAssetId?assets.find(entry=>entry.id===asset.proxyAssetId):null;
    if(clips.some(clip=>clip.assetId===asset.id||linkedProxy&&clip.assetId===linkedProxy.id))throw new Error("This media is being used on the timeline. Remove its timeline clip first, then remove the asset from the Media Library.");
    operation={type:item.type,assetId:asset.id,reason};break;
   }
   case "create_video_proxy":{
    const asset=assets.find(entry=>entry.id===item.assetId);
    if(!asset||asset.projectId!==project.id||asset.type!=="video"||!isImportedAsset(asset))throw new Error("A proxy can only be created for an original video imported into the Media Library.");
    if(asset.proxyAssetId&&assets.some(entry=>entry.id===asset.proxyAssetId))throw new Error("A proxy already exists for this video. Select Use Proxy.");
    if(proxyBusy)throw new Error("A proxy task is already running. Wait for it to finish first.");
    operation={type:item.type,assetId:asset.id,reason};break;
   }
   case "set_proxy_usage":{
    const asset=assets.find(entry=>entry.id===item.assetId);
    if(!asset||asset.projectId!==project.id||asset.type!=="video"||!asset.proxyAssetId||!assets.some(entry=>entry.id===asset.proxyAssetId))throw new Error("No ready proxy is available for this video. Run Create Video Proxy first.");
    if(typeof item.useProxy!=="boolean")throw new Error("useProxy must be true or false.");
    operation={type:item.type,assetId:asset.id,useProxy:item.useProxy,reason};break;
   }
   case "rename_project":{
    if(item.projectId&&String(item.projectId)!==String(projectId))throw new Error("AI can only rename the currently open project. Open the other project first.");
    if(typeof item.name!=="string"||!item.name.trim()||item.name.trim().length>60)throw new Error("A new project name must contain between 1 and 60 characters.");
    operation={type:item.type,projectId:String(projectId),name:safeName(item.name.trim()),reason};break;
   }
   case "create_project":{
    const name=String(item.name||item.projectName||"").trim();
    if(!name||name.length>60)throw new Error("A new project name must contain between 1 and 60 characters.");
    const ratio=String(item.ratio||"16:9");
    if(!["16:9","9:16","1:1","4:5","custom"].includes(ratio))throw new Error("Select an available project aspect-ratio preset.");
    const defaults={"16:9":"1920x1080","9:16":"1080x1920","1:1":"1080x1080","4:5":"1080x1350"};
    const resolution=String(item.resolution||defaults[ratio]||"");
    const allowedByRatio={
     "16:9":new Set(["1280x720","1920x1080","2560x1440","3840x2160"]),
     "9:16":new Set(["1080x1920"]),
     "1:1":new Set(["1080x1080"]),
     "4:5":new Set(["1080x1350"])
    };
    const dimensions=/^(\d{3,4})x(\d{3,4})$/.exec(resolution);
    if(!dimensions)throw new Error("Project resolution must use the widthxheight format, for example 1920x1080.");
    const width=Number(dimensions[1]),height=Number(dimensions[2]);
    if(width<240||height<240||width>3840||height>3840)throw new Error("Project width and height must be between 240 and 3840 pixels.");
    if(ratio!=="custom"&&!allowedByRatio[ratio].has(resolution))throw new Error("The selected resolution does not match the aspect-ratio preset.");
    const fps=Number(item.fps??30);if(![24,30,60].includes(fps))throw new Error("Select a project frame rate of 24, 30, or 60 FPS.");
    operation={type:item.type,name:safeName(name),ratio,resolution,width,height,fps,ratioLabel:ratio==="custom"?"Custom ("+width+":"+height+")":ratio,resolutionLabel:width+" × "+height,reason};break;
   }
   case "open_project":{
    const target=aiResolveProjectTarget(item);
    operation={type:item.type,projectId:target.id,projectName:target.name,reason};break;
   }
   case "delete_project":{
    const target=aiResolveProjectTarget(item);
    operation={type:item.type,projectId:target.id,projectName:target.name,reason};break;
   }
   case "run_tool":{
    if(!AI_VIDEO_TOOLS.has(item.tool))throw new Error("AI selected a tool that is not allowed in the editor.");
    const needsClip=!["caption_translation","ai_voice_over","add_sticker"].includes(item.tool);
    let clip=null;
    if(needsClip){
     const types={
      scene_detection:["video"],beat_sync:["audio","video"],remove_silence:["audio","video"],ai_colour_correction:["video","image"],
      auto_captions:["video","audio"],reverse_video:["video"],motion_tracking:["video"],enhance_audio:["audio"],
      remove_person_background:["video"],auto_reframe:["video"],detach_audio:["video"]
     };
     clip=requireClip(item.clipId,types[item.tool],item.clipName,item.clipStart,item.clipTrack);
    }
    if(item.tool==="caption_translation"&&!clips.some(c=>c.track==="captions"&&c.type==="text"))throw new Error("The project must already contain captions to translate.");
    if(item.tool==="caption_translation"||item.tool==="auto_captions"){
     const language=item.language===undefined?"":String(item.language);
     if(item.tool==="caption_translation"&&!AI_LANGUAGES.has(language))throw new Error("Select a supported language for caption translation.");
     if(item.tool==="auto_captions"&&language&&!["en","ur","hi","ar","es","fr","pt","tr","de"].includes(language))throw new Error("The selected spoken language is not available for Auto Captions.");
     operation={type:item.type,tool:item.tool,clipId:clip?.id||"",language,reason};
     plan.requiresCloudConsent=true;
    }else if(item.tool==="ai_voice_over"){
     if(typeof item.text!=="string"||!item.text.trim()||item.text.length>2000)throw new Error("AI Voice-over requires a script between 1 and 2,000 characters.");
     const voiceId=item.voiceId||"angus";if(!AI_VOICE_IDS.has(voiceId))throw new Error("The selected AI Voice-over voice is unavailable.");
     operation={type:item.type,tool:item.tool,text:item.text.trim(),voiceId,reason};plan.requiresCloudConsent=true;
    }else if(item.tool==="add_sticker"){
     const preset=item.preset||"star",valid=new Set(["star","heart","circle","rectangle","arrow","speech","lightning","check","emoji-star","emoji-fire","emoji-heart","emoji-clap","emoji-target"]);
     if(!valid.has(preset))throw new Error("The selected sticker preset is unavailable.");
     const color=item.color||"#a86bf2";if(typeof color!=="string"||!/^#[0-9a-f]{6}$/i.test(color))throw new Error("Enter a valid HEX colour for the sticker.");
     operation={type:item.type,tool:item.tool,preset,color,reason};
    }else if(item.tool==="motion_tracking"){
     const target=item.target||"person";if(!["person","any"].includes(target))throw new Error("The selected motion-tracking target is not supported.");
     operation={type:item.type,tool:item.tool,clipId:clip.id,target,reason};
    }else if(item.tool==="reverse_video"){
     const alsoReverseAudio=item.alsoReverseAudio===true;
     operation={type:item.type,tool:item.tool,clipId:clip.id,alsoReverseAudio,reason};
    }else{
     operation={type:item.type,tool:item.tool,clipId:clip?.id||"",reason};
     if(item.tool==="ai_colour_correction")plan.requiresCloudConsent=true;
    }
    break;
   }
   default:throw new Error("AI proposed an unsupported action. The plan was not run.");
  }
  plan.operations.push(operation);
 }
 const navigationOperations=plan.operations.filter(operation=>["create_project","open_project","delete_project"].includes(operation.type));
 if(navigationOperations.length&&plan.operations.length!==1)throw new Error("Create, open, or delete a project in a separate request. Do not combine project actions with clip or media edits.");
 if(plan.operations.some(operation=>operation.type==="remove_asset")&&plan.operations.length!==1)throw new Error("Permanently removing a Media Library asset must be a separate request.");
 return plan;
}
function aiOperationLabel(operation){
 if(operation.type==="set_clip_properties")return "Update "+(clips.find(c=>c.id===operation.clipId)?.name||"selected clip")+" settings";
 if(operation.type==="split_clip")return "Split "+(clips.find(c=>c.id===operation.clipId)?.name||"clip")+" at "+operation.atSeconds.toFixed(1)+" seconds";
 if(operation.type==="move_clip")return "Move "+(clips.find(c=>c.id===operation.clipId)?.name||"clip")+" to "+operation.start.toFixed(1)+" seconds"+(operation.track?" on the "+operation.track+" track":"");
 if(operation.type==="trim_clip")return "Trim "+(clips.find(c=>c.id===operation.clipId)?.name||"clip")+" to "+operation.start.toFixed(1)+"s – "+(operation.start+operation.duration).toFixed(1)+"s";
 if(operation.type==="duplicate_clip")return "Duplicate "+(clips.find(c=>c.id===operation.clipId)?.name||"clip");
 if(operation.type==="delete_clip")return "Remove "+(clips.find(c=>c.id===operation.clipId)?.name||"clip");
 if(operation.type==="add_text_overlay")return "Add text overlay: "+operation.text;
 if(operation.type==="set_keyframes")return "Create "+operation.keyframes.length+" animation keyframes";
 if(operation.type==="set_preview_controls")return "Set preview playback, playhead, Fit/Fill or composition guides";
 if(operation.type==="set_timeline_controls")return "Adjust timeline zoom, Fit All, snapping or focus";
 if(operation.type==="add_asset_to_timeline")return "Add "+(assetById(operation.assetId)?.name||"Media Library asset")+" to the "+operation.track+" track";
 if(operation.type==="rename_asset")return "Rename Media Library asset to "+operation.name;
 if(operation.type==="remove_asset")return "Remove "+(assetById(operation.assetId)?.name||"media asset")+" and its proxy from this device";
 if(operation.type==="create_video_proxy")return "Create a lightweight local proxy for "+(assetById(operation.assetId)?.name||"video");
 if(operation.type==="set_proxy_usage")return (operation.useProxy?"Use proxy for preview: ":"Use original for preview: ")+(assetById(operation.assetId)?.name||"video");
 if(operation.type==="rename_project")return "Rename current project to "+operation.name;
 if(operation.type==="create_project")return "Create project '"+operation.name+"' · "+operation.ratio+" · "+operation.resolution+" · "+operation.fps+" FPS";
 if(operation.type==="open_project")return "Open project '"+operation.projectName+"'";
 if(operation.type==="delete_project")return "Open the extra delete-confirmation screen for '"+operation.projectName+"'";
 const names={scene_detection:"Detect scenes and split the selected video",beat_sync:"Align selected clips to music beats",remove_silence:"Remove silent sections from the selected clip",ai_colour_correction:"Analyse and correct selected clip colours",caption_translation:"Translate existing captions into "+operation.language,auto_captions:"Generate AI captions from the selected clip",reverse_video:"Reverse the selected video clip",motion_tracking:"Track "+operation.target+" movement in the selected video",enhance_audio:"Enhance the selected audio",remove_person_background:"Remove the person background from the selected video",auto_reframe:"Reframe the selected video around the subject",detach_audio:"Extract the selected video's audio to a new Audio track",ai_voice_over:"Generate an AI voice-over clip",add_sticker:"Add a "+operation.preset+" sticker"};
 return names[operation.tool]||"Run "+operation.tool;
}
function aiRenderPlan(plan){
 $("aiPlanCard").hidden=!!plan.needsClarification;
 $("aiPlanUnderstood").textContent=plan.understoodRequest||"";
 $("aiPlanMessage").textContent=plan.message||"";
 $("aiPlanClarificationText").textContent=plan.message||"Please add the missing detail to the Step 2 prompt and try again.";
 $("aiPlanClarification").hidden=!plan.needsClarification;
 $("aiPlanMessage").hidden=plan.needsClarification;
 $("aiPlanSteps").replaceChildren();
 plan.operations.forEach(operation=>{
  const li=document.createElement("li");
  li.textContent=aiOperationLabel(operation)+(operation.reason&&operation.reason!==operation.type?": "+operation.reason:"");
  $("aiPlanSteps").append(li);
 });
 $("aiUseRefinedPrompt").hidden=!plan.understoodRequest||plan.needsClarification;
 $("aiCloudConsentRow").hidden=!plan.requiresCloudConsent;
 $("aiCloudConsent").checked=false;
 $("aiPreviewState").hidden=true;
 $("aiPreviewPlanBtn").hidden=plan.needsClarification||!plan.operations.length;
 $("aiApplyPlanBtn").hidden=true;
 $("aiCancelPreviewBtn").hidden=true;
 $("aiPreviewPlanBtn").textContent="▶ Preview changes";
 $("aiPreviewPlanBtn").disabled=plan.needsClarification||!plan.operations.length;
 aiSetBusy(false);
 if(plan.needsClarification){
  aiSetStatus("One clarification is needed. Answer the question above, then try again.");
  requestAnimationFrame(()=>{
   const field=$("aiEditPrompt");
   field.focus({preventScroll:true});
   const end=field.value.length;
   field.setSelectionRange(end,end);
  });
 }else{
  aiSetStatus("Plan ready. Preview the changes; your original project has not been changed.","success");
 }
}
async function generateAiEditPlan(){
 if(aiPlanBusy||aiPreviewActive||aiPromptWriterBusy)return;
 const request=$("aiEditPrompt").value.trim();
 if(!request){aiSetStatus("Describe the edit you want first.");$("aiEditPrompt").focus();return;}
 if(request.length>1400){aiSetStatus("Prompt 1,400 characters se chhota rakhein.");return;}
 if(previewDraft){aiSetStatus("Finish the Apply or Cancel action in Properties before using AI Editor.");notify("AI Editor will not modify your pending Properties preview.");return;}
 if(!auth?.currentUser){aiSetStatus("Your session has expired. Please sign in with Google again.");return;}
 aiCurrentPlan=null;$("aiPlanCard").hidden=true;$("aiPlanClarification").hidden=true;aiSetBusy(true);aiSetStatus("AI is reviewing your request and the current timeline…");
 try{
  const token=await auth.currentUser.getIdToken();
  const response=await fetch(WORKER_URL,{
   method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},
   body:JSON.stringify({action:"ai_editing_assistant",toolId:"video-studio-ai-editor",capabilityVersion:"video-studio-ai-v2",capabilities:AI_EDITOR_CAPABILITIES,toolIds:[...AI_VIDEO_TOOLS],request,editorContext:aiEditorContext()})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   if(response.status===401)throw new Error("Please sign in with Google again. Your AI request could not be authenticated.");
   if(response.status===403)throw new Error("AI Editor requires an invitation or admin approval for advanced access.");
   if(response.status===429)throw new Error(data.code==="TOOL_RATE_LIMITED"?"Your account has reached the short-term request limit for this tool. Please wait a moment and try again.":data.code==="AI_EDITOR_GEMINI_FAILED"?"This feature is temporarily busy. Please wait a moment and try again.":aiNeutralUserMessage(data.error,"Requests are temporarily limited. Please try again shortly."));
   throw new Error(aiNeutralUserMessage(data.error,"The edit plan could not be prepared. Please try again."));
  }
  const raw=aiParsePlan(data.text);
  const plan=aiValidatePlan(raw);
  aiCurrentPlan=plan;
  aiRenderPlan(plan);
 }catch(error){
  aiCurrentPlan=null;
  $("aiPlanCard").hidden=true;
  aiSetStatus(aiNeutralUserMessage(aiFriendlyConnectionError(error,"AI Editor"),"The edit plan could not be prepared. Please try again."),error?.name==="TypeError"?"error":"");
 }finally{
  aiSetBusy(false);
 }
}
function aiNeutralUserMessage(value,fallback="This feature is temporarily unavailable. Please try again."){const message=String(value||"").trim();return !message||/\b(?:gemini|openrouter|claude|openai|anthropic|gpt[-\s]?\d|flash[-\s]?lite|provider|model)\b/i.test(message)?fallback:message;}
function aiSetPromptWriterStatus(message){
 $("aiPromptWriterStatus").textContent=String(message||"");
}
async function generateAiPrompt(){
 if(aiPromptWriterBusy||aiPlanBusy||aiPreviewActive)return;
 const request=$("aiPromptWriterInput").value.trim();
 if(!request){aiSetPromptWriterStatus("Please describe what you would like to edit.");$("aiPromptWriterInput").focus();return;}
 if(request.length>2000){aiSetPromptWriterStatus("Keep your request under 2,000 characters.");return;}
 if(!auth?.currentUser){aiSetPromptWriterStatus("Your Google sign-in session has expired. Please sign in again.");return;}
 aiPromptWriterBusy=true;
 $("aiPromptWriterStatus").style.color="";
 $("aiPromptWriterGenerateBtn").textContent="Generating prompt…";

 $("aiPromptWriterQuestion").hidden=true;
 $("aiPromptWriterResultWrap").hidden=true;
 $("aiPromptWriterResult").value="";
 $("aiPromptWriterOutputPlaceholder").hidden=false;
 $("aiPromptWriterOutputPlaceholder").textContent="Preparing your result…";
 aiSetPromptWriterStatus("Preparing your editing prompt…");
 aiSetBusy(false);
 try{
  const token=await auth.currentUser.getIdToken();
  const response=await fetch(WORKER_URL,{
   method:"POST",
   headers:{"Content-Type":"application/json","Authorization":"Bearer "+token},
   body:JSON.stringify({
    action:"ai_prompt_writer",
    toolId:"video-studio-prompt-writer",
    request,
    editorContext:aiEditorContext()
   })
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   if(response.status===401)throw new Error("Please sign in with Google again. Your request could not be authenticated.");
   if(response.status===403)throw new Error("AI Prompt Writer requires an invitation or admin approval for advanced access.");
   if(response.status===429)throw new Error(data.code==="TOOL_RATE_LIMITED"?"Your account has reached the short-term request limit for this tool. Please wait a moment and try again.":data.code==="AI_PROMPT_WRITER_GEMINI_FAILED"?"This feature is temporarily busy. Please wait a moment and try again.":aiNeutralUserMessage(data.error,"Prompt generation is temporarily limited. Please try again shortly."));
   throw new Error(aiNeutralUserMessage(data.error,"The prompt could not be generated. Please try again."));
  }
  if(data.needsClarification===true){
   $("aiPromptWriterQuestionText").textContent=data.question||"One detail needs clarification. Please update your request.";
   $("aiPromptWriterQuestion").hidden=false;
   $("aiPromptWriterResultWrap").hidden=true;
   $("aiPromptWriterOutputPlaceholder").hidden=false;
   $("aiPromptWriterOutputPlaceholder").textContent="Your final prompt will appear here after you answer the clarification question.";
   aiSetPromptWriterStatus("One clarification is needed. Answer the question above, then generate the prompt again.");
   requestAnimationFrame(()=>{
    const field=$("aiPromptWriterInput");
    field.focus({preventScroll:true});
    const end=field.value.length;
    field.setSelectionRange(end,end);
   });
  }else{
   const prompt=typeof data.prompt==="string"?data.prompt.trim():"";
   if(!prompt||prompt.length>1400)throw new Error("The generated prompt exceeds the 1,400-character limit for the main AI Editor. Please try again.");
   $("aiPromptWriterResult").value=prompt;
   $("aiPromptWriterResultWrap").hidden=false;
   $("aiPromptWriterOutputPlaceholder").hidden=true;
   aiSetPromptWriterStatus("Your prompt is ready in the Output section. Review it, then click Use in AI Editor. No video changes have been made yet.");
  }
 }catch(error){
  $("aiPromptWriterOutputPlaceholder").hidden=false;
  $("aiPromptWriterOutputPlaceholder").textContent="No prompt has been generated yet. Review your request and try again.";
  aiSetPromptWriterStatus(aiNeutralUserMessage(aiFriendlyConnectionError(error,"Prompt Writer"),"The prompt could not be generated. Please try again."));
  if(error?.name==="TypeError")$("aiPromptWriterStatus").style.color="#ffd9dc";
 }finally{
  aiPromptWriterBusy=false;
  $("aiPromptWriterGenerateBtn").textContent="✦ Generate Prompt";
  aiSetBusy(false);
 }
}
async function copyAiGeneratedPrompt(){
 const value=$("aiPromptWriterResult").value.trim();
 if(!value)return;
 try{
  if(navigator.clipboard&&navigator.clipboard.writeText){
   await navigator.clipboard.writeText(value);
  }else{
   const field=$("aiPromptWriterResult");
   field.focus();field.select();
   if(!document.execCommand("copy"))throw new Error("Copy command unavailable");
  }
  aiSetPromptWriterStatus("Prompt copied. You can now paste it into Step 2.");
 }catch(error){
  $("aiPromptWriterResult").focus();$("aiPromptWriterResult").select();
  aiSetPromptWriterStatus("The prompt is selected. Press Ctrl+C to copy it.");
 }
}
function aiUseGeneratedPrompt(){
 const value=$("aiPromptWriterResult").value.trim();
 if(!value)return;
 $("aiEditPrompt").value=value;
 $("aiPromptCount").textContent=value.length+" / 1,400";
 aiSetStatus("The Step 1 prompt has been added to Step 2. Click Understand & create edit plan.");
}
function aiUseRefinedPrompt(){
 if(!aiCurrentPlan?.understoodRequest)return;
 $("aiEditPrompt").value=aiCurrentPlan.understoodRequest.slice(0,1400);
 $("aiPromptCount").textContent=$("aiEditPrompt").value.length+" / 1,400";
 $("aiEditPrompt").focus();
 aiSetStatus("The revised prompt has been added. Edit it if needed, then create a new plan.");
}
function aiWriteClipChanges(clip,changes){
 const oldDuration=Number(clip.duration)||0;
 selectedId=clip.id;previewDraft=null;renderInspector();
 for(const [key,value] of Object.entries(changes)){
  const directTextField=clip.type==="text"&&["x","y","scale"].includes(key);
  const id=clip.type==="text"&&key==="rotation"?"propTextRotation":clip.type==="text"&&key==="opacity"?"propTextOpacity":AI_FIELD_CONTROLS[key];
  if(directTextField)continue;
  const field=id?$(id):null;
  if(!field)throw new Error("Editor setting '"+key+"' is currently unavailable. No partial edit was applied.");
  if(field.type==="checkbox")field.checked=!!value;
  else field.value=String(value);
 }
 const draft=readPropertiesDraft(clip);
 Object.assign(clip,draft);
 if(clip.type==="text")for(const key of ["x","y","scale"])if(changes[key]!==undefined)clip[key]=changes[key];
 if(clip.type==="video"&&Array.isArray(clip.keyframes)&&Math.abs(clip.duration-oldDuration)>.001){
  const factor=clip.duration/Math.max(.001,oldDuration);
  clip.keyframes=clip.keyframes.map(frame=>({...frame,time:Number((frame.time*factor).toFixed(3))}));
 }
 if(clip.type==="video"){
  const linkedAudio=clips.find(item=>item.type==="audio"&&item.detachedFromVideoId===clip.id);
  if(linkedAudio){
   linkedAudio.start=clip.start;linkedAudio.duration=clip.duration;
   linkedAudio.speedStart=clip.speedStart??1;linkedAudio.speedEnd=clip.speedEnd??1;
   if(Number(clip.speedSourceDuration)>0)linkedAudio.speedSourceDuration=clip.speedSourceDuration;
   else delete linkedAudio.speedSourceDuration;
  }
 }
}
function aiSyncDerivedClip(clip){
 if(clip.type!=="video")return;
 const linked=clips.find(item=>item.type==="audio"&&item.detachedFromVideoId===clip.id);
 if(linked){
  linked.start=clip.start;linked.duration=clip.duration;linked.speedStart=clip.speedStart??1;linked.speedEnd=clip.speedEnd??1;
  if(Number(clip.speedSourceDuration)>0)linked.speedSourceDuration=clip.speedSourceDuration;
  else delete linked.speedSourceDuration;
 }
}
async function aiExecuteTool(operation){
 const tool=operation.tool,clipId=operation.clipId;
 if(tool==="caption_translation"){
  const previousLanguage=$("translateLanguage").value,before=JSON.stringify(clips);
  try{
   $("translateLanguage").value=operation.language;
   await translateCaptionTrack();
   if(JSON.stringify(clips)===before)throw new Error("Caption translation did not produce a confirmed change.");
  }finally{$("translateLanguage").value=previousLanguage;}
  return;
 }
 if(tool==="add_sticker"){
  const previousPreset=$("stickerPreset").value,previousColor=$("stickerColor").value,before=clips.length;
  try{
   $("stickerPreset").value=operation.preset;$("stickerColor").value=operation.color;
   await addStickerToTimeline();
   if(clips.length!==before+1)throw new Error("The sticker could not be added.");
  }finally{$("stickerPreset").value=previousPreset;$("stickerColor").value=previousColor;}
  return;
 }
 if(tool==="ai_voice_over"){
  const beforeClipCount=clips.length,beforeAssetCount=assets.length;
  const previous={
   text:$("voiceoverText").value,voice:$("voiceoverVoice").value,consent:$("voiceoverConsent").checked,
   counter:$("voiceoverCounter").textContent,status:$("voiceoverStatus").textContent,
   disabled:$("voiceoverGenerateBtn").disabled,modalHidden:$("voiceoverModal").hidden
  };
  try{
   $("voiceoverText").value=operation.text;$("voiceoverVoice").value=operation.voiceId;
   $("voiceoverCounter").textContent=operation.text.length+" / 2,000";
   $("voiceoverConsent").checked=true;$("voiceoverGenerateBtn").disabled=false;
   await generateVoiceover();
   if(clips.length!==beforeClipCount+1||assets.length!==beforeAssetCount+1)throw new Error("Voice-over generation failed. Check the AI service quota and your connection.");
  }finally{
   $("voiceoverText").value=previous.text;$("voiceoverVoice").value=previous.voice;$("voiceoverConsent").checked=previous.consent;
   $("voiceoverCounter").textContent=previous.counter;$("voiceoverStatus").textContent=previous.status;
   $("voiceoverGenerateBtn").disabled=previous.disabled;$("voiceoverModal").hidden=previous.modalHidden;
  }
  return;
 }
 selectedId=clipId;
 const before=JSON.stringify(clips),assetsBefore=assets.length;
 if(tool==="scene_detection")await detectScenes();
 else if(tool==="beat_sync")await syncClipsToBeats();
 else if(tool==="remove_silence")await removeSilenceFromSelected();
 else if(tool==="ai_colour_correction")await applyAiColourCorrection();
 else if(tool==="auto_captions"){
  const previousLanguage=$("captionsLanguage").value;
  const previous={
   hidden:$("captionsModal").hidden,title:$("captionsGenerateBtn").textContent,disabled:$("captionsGenerateBtn").disabled,
   status:$("captionsStatus").textContent,progress:$("captionsProgressFill").style.width,
   downloadHidden:$("captionsDownloadBtn").hidden
  };
  try{
   $("captionsLanguage").value=operation.language||"";
   openCaptionsModal();
   await generateCaptions();
   if(JSON.stringify(clips)===before)throw new Error("Auto Captions did not create any subtitle clips.");
  }finally{
   $("captionsLanguage").value=previousLanguage;
   $("captionsModal").hidden=previous.hidden;
   $("captionsGenerateBtn").textContent=previous.title;$("captionsGenerateBtn").disabled=previous.disabled;
   $("captionsStatus").textContent=previous.status;$("captionsProgressFill").style.width=previous.progress;
   $("captionsDownloadBtn").hidden=previous.downloadHidden;
  }
 }else if(tool==="reverse_video"){
  const previousReverseAudio=$("reverseAudioToo").checked;
  let success=false;
  try{$("reverseAudioToo").checked=operation.alsoReverseAudio===true;success=await localVideoTools.runTool("reverseClipBtn");}
  finally{$("reverseAudioToo").checked=previousReverseAudio;}
  if(!success)throw new Error("Reverse Video could not be completed.");
 }else if(tool==="motion_tracking"){
  const previousTarget=$("motionTrackTarget").value;
  let success=false;
  try{$("motionTrackTarget").value=operation.target;success=await localVideoTools.runTool("motionTrackBtn");}
  finally{$("motionTrackTarget").value=previousTarget;}
  if(!success)throw new Error("Motion Tracking could not be completed.");
 }else if(tool==="enhance_audio"){
  const success=await localVideoTools.runTool("enhanceAudioBtn");
  if(!success)throw new Error("Audio enhancement could not be completed.");
 }else if(tool==="remove_person_background"){
  if(selectedClip()?.bgRemoveEnabled)throw new Error("Person Background Removal is already enabled. No additional changes were applied.");
  const success=await localVideoTools.runTool("removeVideoBgBtn");
  if(!success)throw new Error("Person Background Removal could not be completed.");
 }else if(tool==="auto_reframe"){
  const success=await localVideoTools.runTool("autoReframeBtn");
  if(!success)throw new Error("Auto Reframe could not be completed.");
 }else if(tool==="detach_audio"){
  await detachAudioFromVideo();
  if(clips.length<1||!clips.some(c=>c.type==="audio"&&c.detachedFromVideoId===clipId))throw new Error("Audio extraction could not be completed.");
 }
 const changed=JSON.stringify(clips)!==before||assets.length!==assetsBefore;
 if(!changed)throw new Error("The selected tool did not change this clip. The original preview is being restored.");
}
async function aiExecuteOperation(operation,previewContext={}){
 const splitSegments=previewContext.splitSegments||new Map(),splitPoints=previewContext.splitPoints||new Map();
 if(operation.type==="set_clip_properties"){
  const clip=clips.find(c=>c.id===operation.clipId);if(!clip)throw new Error("The selected clip could not be found during preview.");
  aiWriteClipChanges(clip,operation.changes);return;
 }
 if(operation.type==="split_clip"){
  const lineage=splitSegments.get(operation.clipId)||[operation.clipId];
  const clip=lineage.map(id=>clips.find(c=>c.id===id)).find(c=>c&&operation.atSeconds>c.start+.151&&operation.atSeconds<c.start+c.duration-.151);
  if(!clip)throw new Error("Split position "+operation.atSeconds.toFixed(1)+"s does not match a segment of the original clip.");
  selectedId=clip.id;playhead=operation.atSeconds;
  const beforeIds=new Set(clips.map(item=>item.id)),before=clips.length,hasLinkedAudio=clips.some(item=>item.type==="audio"&&item.detachedFromVideoId===clip.id);
  splitSelected();
  const expectedIncrease=hasLinkedAudio?2:1;if(clips.length!==before+expectedIncrease)throw new Error("The clip could not be split. The original project will be restored.");
  const created=clips.filter(item=>!beforeIds.has(item.id));
  const videoSegment=created.find(item=>item.type===clip.type&&item.assetId===clip.assetId&&Math.abs(item.start-operation.atSeconds)<.02);
  if(!videoSegment)throw new Error("The new segment could not be identified after splitting.");
  if(!splitSegments.has(operation.clipId))splitSegments.set(operation.clipId,[operation.clipId]);
  splitSegments.get(operation.clipId).push(videoSegment.id);
  const points=splitPoints.get(operation.clipId)||[];points.push(operation.atSeconds);splitPoints.set(operation.clipId,points);
  return;
 }
 if(operation.type==="move_clip"){
  const clip=clips.find(c=>c.id===operation.clipId);if(!clip)throw new Error("The clip to move could not be found.");
  clip.start=operation.start;if(operation.track)clip.track=operation.track;
  if(clip.type==="video")aiSyncDerivedClip(clip);
  const linked=clips.find(c=>c.type==="audio"&&c.detachedFromVideoId===clip.id);if(linked)linked.start=operation.start;
  selectedId=clip.id;return;
 }
 if(operation.type==="trim_clip"){
  const clip=clips.find(c=>c.id===operation.clipId);if(!clip)throw new Error("The clip to trim could not be found.");
  const before=clone(clip),sourceLimited=clip.type==="video"||clip.type==="audio";
  if(sourceLimited){const delta=operation.start-(Number(clip.start)||0);clip.sourceStart=Math.max(0,(Number(clip.sourceStart)||0)+delta);}
  clip.start=operation.start;clip.duration=operation.duration;
  if(clip.type==="video"){
   const linked=clips.find(c=>c.type==="audio"&&c.detachedFromVideoId===clip.id);
   if(linked){linked.start=clip.start;linked.duration=clip.duration;linked.sourceStart=Math.max(0,(Number(linked.sourceStart)||0)+(Number(clip.sourceStart)||0)-(Number(before.sourceStart)||0));linked.speedStart=clip.speedStart??1;linked.speedEnd=clip.speedEnd??1;if(Number(clip.speedSourceDuration)>0)linked.speedSourceDuration=clip.speedSourceDuration;else delete linked.speedSourceDuration;}
  }
  selectedId=clip.id;return;
 }
 if(operation.type==="duplicate_clip"){
  const original=clips.find(c=>c.id===operation.clipId);if(!original)throw new Error("The clip to duplicate could not be found.");
  const copy={...clone(original),id:uid(),name:(original.name||"Clip")+" copy",start:operation.start};if(copy.type==="video")delete copy.audioDetached;clips.push(copy);selectedId=copy.id;return;
 }
 if(operation.type==="delete_clip"){
  const points=splitPoints.get(operation.clipId)||[];
  let targetId=operation.clipId;
  if(points.length>=2){
   const lower=Math.min(points[points.length-2],points[points.length-1]),upper=Math.max(points[points.length-2],points[points.length-1]);
   const lineage=splitSegments.get(operation.clipId)||[operation.clipId];
   const middle=lineage.map(id=>clips.find(c=>c.id===id)).find(c=>c&&Math.abs(c.start-lower)<.03&&Math.abs(c.start+c.duration-upper)<.03);
   if(middle)targetId=middle.id;
  }
  const index=clips.findIndex(c=>c.id===targetId);if(index<0)throw new Error("The clip segment to delete could not be found.");
  const removed=clips[index];clips.splice(index,1);
  if(removed.type==="video"){
   const linkedIndex=clips.findIndex(c=>c.type==="audio"&&c.detachedFromVideoId===removed.id);
   if(linkedIndex>=0)clips.splice(linkedIndex,1);
  }
  if(selectedId===targetId)selectedId=null;return;
 }
 if(operation.type==="add_text_overlay"){
  const clip={id:uid(),name:"AI Text Overlay",type:"text",track:"text",text:operation.text,color:"#ffffff",fontSize:42,font:"Arial, sans-serif",weight:800,align:"center",bgColor:"#000000",bgOpacity:0,x:0,y:0,start:operation.start,duration:operation.duration,sourceStart:0,scale:1,rotation:0,opacity:1};
  clips.push(clip);selectedId=clip.id;const changes={...operation.changes};delete changes.text;delete changes.start;delete changes.duration;if(Object.keys(changes).length)aiWriteClipChanges(clip,{...changes,text:operation.text,start:operation.start,duration:operation.duration});return;
 }
 if(operation.type==="set_keyframes"){
  const clip=clips.find(c=>c.id===operation.clipId);if(!clip)throw new Error("The animation clip could not be found.");
  clip.keyframes=operation.keyframes.map(frame=>({time:frame.time,values:{...frame.values}}));clip.autoNextKeyframe=false;selectedId=clip.id;return;
 }
 if(operation.type==="set_preview_controls"){
  if(operation.fit!==undefined){$("previewFit").value=operation.fit;$("previewFit").dispatchEvent(new Event("change",{bubbles:true}));}
  if(operation.guides!==undefined){const guideButton=$("previewGuidesBtn");if((guideButton.getAttribute("aria-pressed")==="true")!==operation.guides)guideButton.click();}
  if(operation.playhead!==undefined)setPlayhead(Math.min(operation.playhead,duration()));
  if(operation.playback==="play")play();else if(operation.playback==="pause")pause();else if(operation.playback==="stop"){pause();setPlayhead(0);}return;
 }
 if(operation.type==="set_timeline_controls"){
  if(operation.fitAll===true)fitTimeline();else if(operation.zoom!==undefined){scale=operation.zoom;$("zoomSlider").value=String(scale);renderTimeline();}
  if(operation.snap!==undefined&&operation.snap!==snapEnabled)$("snapToggleBtn").click();
  if(operation.scrollToClipId){const target=clips.find(c=>c.id===operation.scrollToClipId);if(target){renderTimeline();$("timelineScroll").scrollLeft=Math.max(0,116+target.start*scale-180);}}return;
 }
 if(operation.type==="add_asset_to_timeline"){
  const asset=assetById(operation.assetId);if(!asset)throw new Error("The Media Library asset could not be found during preview.");
  const clip={id:uid(),assetId:asset.id,name:asset.name,type:asset.type,track:operation.track,start:operation.start,sourceStart:0,duration:operation.duration,volume:1};
  clips.push(clip);selectedId=clip.id;return;
 }
 if(operation.type==="rename_asset"){
  const asset=assetById(operation.assetId);if(!asset)throw new Error("The Media Library asset could not be found.");
  asset.name=operation.name;clips.filter(c=>c.assetId===asset.id).forEach(c=>{c.name=operation.name;});renderAssets();return;
 }
 if(operation.type==="remove_asset"){
  const asset=assetById(operation.assetId);if(!asset)throw new Error("The Media Library asset could not be found.");
  const ids=new Set([asset.id]);if(asset.proxyAssetId)ids.add(asset.proxyAssetId);
  assets=assets.filter(entry=>!ids.has(entry.id));renderAssets();renderPreview();return;
 }
 if(operation.type==="create_video_proxy"){
  const asset=assetById(operation.assetId);if(!asset)throw new Error("The original video asset could not be found.");
  const row=[...document.querySelectorAll(".asset")].find(node=>node.dataset.assetId===asset.id),proxyButton=row?.querySelector(".asset-proxy");
  await createVideoProxy(asset.id,proxyButton||{disabled:false,textContent:"Create proxy"});
  if(!asset.proxyAssetId||!assetById(asset.proxyAssetId))throw new Error("The video proxy could not be created. The original video is unchanged.");return;
 }
 if(operation.type==="set_proxy_usage"){
  const asset=assetById(operation.assetId);if(!asset)throw new Error("The original video asset could not be found.");
  asset.useProxy=operation.useProxy;renderAssets();renderPreview();return;
 }
 if(operation.type==="rename_project"){project.name=operation.name;$("projectTitle").value=operation.name;return;}
 if(operation.type==="create_project"){aiPendingProjectAction={...operation,type:"create",id:uid()};return;}
 if(operation.type==="open_project"){aiPendingProjectAction={...operation,type:"open"};return;}
 if(operation.type==="delete_project"){aiPendingProjectAction={...operation,type:"delete"};return;}
 if(operation.type==="run_tool"){
  if(operation.clipId)selectedId=operation.clipId;
  if(operation.tool==="beat_sync"&&selectedClip()?.type==="video"&&!clips.some(c=>c.type==="audio"&&c.track==="audio"))throw new Error("Beat Sync also requires an audio or music clip.");
  if(operation.tool==="ai_voice_over"||operation.tool==="add_sticker")setPlayhead(playhead);
  else if(operation.clipId){const target=clips.find(c=>c.id===operation.clipId);if(target)setPlayhead(Math.min(Math.max(playhead,target.start),target.start+target.duration-.01));}
  await aiExecuteTool(operation);return;
 }
 throw new Error("The AI plan contains an unknown action. The preview was cancelled.");
}
async function cleanupAiPreviewAssets(){
 if(!aiPreviewAssetIds)return;
 const originalIds=aiPreviewAssetIds,failedIds=new Set();
 const newAssets=assets.filter(asset=>!originalIds.has(asset.id));
 for(const asset of newAssets){
  try{
   await dbRequest("assets","readwrite",store=>store.delete(asset.id));
   const url=urls.get(asset.id);if(url){URL.revokeObjectURL(url);urls.delete(asset.id);}
  }catch(error){
   failedIds.add(asset.id);
   console.warn("AI preview asset cleanup failed:",error);
  }
 }
 assets=assets.filter(asset=>originalIds.has(asset.id)||failedIds.has(asset.id));
 aiPreviewAssetIds=null;
 if(failedIds.size)notify("Some temporary preview media could not be removed from this device. Check the Project Assets panel.");
}
async function cancelAiEditorPreview(closing=false){
 if(!aiPreviewActive||!aiPreviewOriginal)return;
 pause();const original=aiPreviewOriginal;clearTimeout(saveTimer);
 const changedAssets=assets.filter(current=>{
  const old=original.assets.find(entry=>entry.id===current.id);
  return old&&(old.name!==current.name||old.proxyAssetId!==current.proxyAssetId||old.useProxy!==current.useProxy);
 });
 await cleanupAiPreviewAssets();
 project=clone(original.project);clips=clone(original.clips);selectedId=original.selectedId;playhead=original.playhead;
 assets=original.assets.map(asset=>({...asset}));
 try{
  if(changedAssets.length){const oldById=new Map(original.assets.map(asset=>[asset.id,asset]));await dbRequest("assets","readwrite",store=>changedAssets.forEach(asset=>{const old=oldById.get(asset.id);if(old)store.put(old);}));}
  await dbRequest("projects","readwrite",store=>store.put(original.project));
 }catch(error){console.warn("Could not fully restore original project/media metadata after AI preview cancellation:",error);}
 undoStack=clone(original.undoStack);redoStack=clone(original.redoStack);previewDraft=original.previewDraft?clone(original.previewDraft):null;
 scale=original.scale;$("zoomSlider").value=String(scale);
 snapEnabled=original.snapEnabled;$("snapToggleBtn").setAttribute("aria-pressed",String(snapEnabled));$("snapToggleBtn").textContent=snapEnabled?"⌁ Snap On":"⌁ Snap Off";$("snapToggleBtn").title=snapEnabled?"Magnetic snapping is on":"Magnetic snapping is off";
 $("previewFit").value=original.previewFit;$("previewFit").dispatchEvent(new Event("change",{bubbles:true}));
 const guideButton=$("previewGuidesBtn");if((guideButton.getAttribute("aria-pressed")==="true")!==original.previewGuides)guideButton.click();
 $("projectTitle").value=project.name||"Untitled project";
 try{
  const saved=JSON.parse(localStorage.getItem(projectKey)||"[]"),index=saved.findIndex(item=>item.id===project.id);
  if(index>=0){saved[index].name=project.name;saved[index].updatedAt=project.updatedAt;localStorage.setItem(projectKey,JSON.stringify(saved));}
  if(original.recoveryDraftRaw===null)localStorage.removeItem(recoveryKey());else localStorage.setItem(recoveryKey(),original.recoveryDraftRaw);
 }catch(error){}
 aiPendingProjectAction=null;aiPreviewActive=false;aiPreviewOriginal=null;aiPreviewAssetIds=null;
 document.body.classList.remove("ai-preview-active");$("aiAssistantOverlay").classList.remove("is-preview-mode");
 setAiTimelineInert(false);
 renderAll();setPlayhead(Math.min(playhead,duration()));$("timelineScroll").scrollLeft=original.timelineScrollLeft||0;
 $("aiPreviewState").hidden=true;$("aiApplyPlanBtn").hidden=true;$("aiCancelPreviewBtn").hidden=true;
 $("aiPreviewPlanBtn").hidden=!aiCurrentPlan||aiCurrentPlan.needsClarification;$("aiPreviewPlanBtn").textContent="▶ Preview changes";
 $("aiPreviewPlanBtn").disabled=!aiCurrentPlan||aiCurrentPlan.needsClarification;
 aiSetBusy(false);aiSetPreviewFeedback("");
 aiSetStatus(closing?"Preview cancelled. The original project and media have been restored.":"Preview cancelled. The original timeline and media have been restored.");
 if(closing)document.body.classList.remove("ai-assistant-open");
 else aiReturnToPromptWriter();
}
function aiPreviewHasChanges(){
 if(!aiPreviewOriginal)return false;const original=aiPreviewOriginal;
 const mediaState=list=>list.map(a=>({id:a.id,name:a.name,proxyAssetId:a.proxyAssetId||"",useProxy:a.useProxy!==false}));
 return JSON.stringify(clips)!==JSON.stringify(original.clips)
  ||JSON.stringify(mediaState(assets))!==JSON.stringify(mediaState(original.assets))
  ||String(project?.name||"")!==String(original.project?.name||"")
  ||Number(playhead)!==Number(original.playhead)||Number(scale)!==Number(original.scale)
  ||!!snapEnabled!==!!original.snapEnabled||$("previewFit").value!==original.previewFit
  ||(!$("previewGuides").hidden)!==original.previewGuides||!!isPlaying!==!!original.isPlaying
  ||!!aiPendingProjectAction;
}
async function aiPersistPreviewAssets(){
 if(!aiPreviewOriginal)return;
 const oldById=new Map(aiPreviewOriginal.assets.map(asset=>[asset.id,asset]));
 const currentIds=new Set(assets.map(asset=>asset.id));
 const removed=aiPreviewOriginal.assets.filter(asset=>!currentIds.has(asset.id));
 const changedOrNew=assets.filter(asset=>{
  const old=oldById.get(asset.id);
  return !old||old.name!==asset.name||old.proxyAssetId!==asset.proxyAssetId||old.useProxy!==asset.useProxy;
 });
 await dbRequest("assets","readwrite",store=>{
  changedOrNew.forEach(asset=>store.put(asset));
  removed.forEach(asset=>store.delete(asset.id));
 });
 for(const asset of removed){const url=urls.get(asset.id);if(url){URL.revokeObjectURL(url);urls.delete(asset.id);}}
}
function aiSetProjectWorkspaceRoute(action){
 if(action.type==="create"){
  const createdAt=new Date().toISOString();
  const entry={id:action.id,name:action.name,ratio:action.ratio,ratioLabel:action.ratioLabel,resolution:action.resolution,resolutionLabel:action.resolutionLabel,fps:action.fps,createdAt,updatedAt:createdAt};
  const saved=JSON.parse(localStorage.getItem(projectKey)||"[]");
  if(saved.some(item=>item.id===entry.id))throw new Error("A duplicate new project ID was detected. Please try again.");
  saved.push(entry);localStorage.setItem(projectKey,JSON.stringify(saved));
  location.assign("editor.html?id="+encodeURIComponent(entry.id)+"&v=20261121-ai-project");return;
 }
 if(action.type==="open"){location.assign("editor.html?id="+encodeURIComponent(action.projectId)+"&v=20261121-ai-project");return;}
 if(action.type==="delete"){location.assign("./?aiDeleteProject="+encodeURIComponent(action.projectId));return;}
}
async function previewAiEditorPlan(){
 if(aiPlanBusy||aiPreviewActive||!aiCurrentPlan||aiCurrentPlan.needsClarification)return;
 if(aiCurrentPlan.requiresCloudConsent&&!$("aiCloudConsent").checked){
  aiSetStatus("This AI tool requires your consent for cloud processing. Select the checkbox below; the Preview button will remain available.");
  requestAnimationFrame(()=>{
   const row=$("aiCloudConsentRow"),checkbox=$("aiCloudConsent");
   row.scrollIntoView({behavior:"smooth",block:"center"});
   checkbox.focus({preventScroll:true});
  });
  return;
 }
 if(previewDraft){aiSetStatus("Your Properties preview has pending changes. Apply or Cancel them before continuing.");return;}
 pause();
 aiPreviewOriginal={
  project:clone(project),clips:clone(clips),assets:assets.map(asset=>({...asset})),selectedId,playhead,scale,snapEnabled,
  previewFit:$("previewFit").value,previewGuides:!$("previewGuides").hidden,isPlaying:false,
  undoStack:clone(undoStack),redoStack:clone(redoStack),previewDraft:previewDraft?clone(previewDraft):null,
  recoveryDraftRaw:(()=>{try{return localStorage.getItem(recoveryKey());}catch(error){return null;}})(),timelineScrollLeft:$("timelineScroll").scrollLeft
 };
 aiPreviewAssetIds=new Set(assets.map(asset=>asset.id));aiPendingProjectAction=null;
 clips=clone(aiPreviewOriginal.clips);previewDraft=null;aiPreviewActive=true;
 setAiTimelineInert(false);
 document.body.classList.add("ai-preview-active","ai-assistant-open");$("aiAssistantOverlay").classList.add("is-preview-mode");
 const assistantBody=$("aiAssistantBody");
 if(assistantBody)assistantBody.scrollTo({top:0,behavior:"auto"});
 aiSetPreviewFeedback("Preparing preview…");
 $("aiPreviewPlanBtn").hidden=true;$("aiApplyPlanBtn").hidden=true;$("aiCancelPreviewBtn").hidden=false;$("aiPreviewState").hidden=false;
 aiSetBusy(true);aiSetStatus("Preparing a temporary preview. Your project and media will not be saved yet.");
 try{
  const splitSegments=new Map(),splitPoints=new Map();
  for(let index=0;index<aiCurrentPlan.operations.length;index++){
   const operation=aiCurrentPlan.operations[index];aiSetStatus("Step "+(index+1)+" / "+aiCurrentPlan.operations.length+": "+aiOperationLabel(operation));await aiExecuteOperation(operation,{splitSegments,splitPoints});
  }
  if(!aiPreviewHasChanges())throw new Error("This plan did not produce a visible change.");
  renderAll();setPlayhead(Math.min(playhead,duration()));
  $("aiApplyPlanBtn").hidden=false;$("aiCancelPreviewBtn").hidden=false;$("aiPreviewState").hidden=false;
  aiSetStatus(aiPendingProjectAction?.type==="delete"?"Review complete. After Apply, the project page will ask you to confirm Delete Project separately.":aiPendingProjectAction?"Review complete. The project action will finish after you click Apply.":"Preview is ready. Click ▶ Play to review the video. Changes will only be applied when you click Apply.");
  notify("AI preview is ready. You control whether to Apply or Cancel.");
 }catch(error){
  const message=error?.message||"The AI preview could not be created.";
  await cancelAiEditorPreview(false);
  const feedback="Preview failed: "+message+" Your original project is safe. Review your prompt and try again.";
  aiSetStatus(feedback,"error");
  aiSetPreviewFeedback(feedback,"error");
  requestAnimationFrame(()=>$("aiPreviewFeedback").scrollIntoView({behavior:"smooth",block:"nearest"}));
 }finally{
  aiSetBusy(false);if(aiPreviewActive){$("aiApplyPlanBtn").hidden=false;$("aiCancelPreviewBtn").hidden=false;$("aiPreviewPlanBtn").hidden=true;}
 }
}
async function commitAiEditorPreview(){
 if(!aiPreviewActive||!aiPreviewOriginal||aiPlanBusy)return;
 pause();const original=aiPreviewOriginal,navigation=aiPendingProjectAction;
 if(navigation){
  try{
   aiPreviewActive=false;document.body.classList.remove("ai-preview-active");$("aiAssistantOverlay").classList.remove("is-preview-mode");
   await saveProject();
   setAiTimelineInert(false);
   aiPreviewOriginal=null;aiPreviewAssetIds=null;aiPendingProjectAction=null;
   $("aiPreviewState").hidden=true;$("aiApplyPlanBtn").hidden=true;$("aiCancelPreviewBtn").hidden=true;aiSetBusy(false);
   aiSetStatus("Project action approved.");aiSetProjectWorkspaceRoute(navigation);
  }catch(error){
   aiPreviewActive=true;aiPreviewOriginal=original;aiPreviewAssetIds=new Set(original.assets.map(asset=>asset.id));aiPendingProjectAction=navigation;
   await cancelAiEditorPreview(false);aiSetStatus("The project action could not start. Your existing project has been restored: "+(error?.message||"Storage error."));
  }
  return;
 }
 const clipsChanged=JSON.stringify(clips)!==JSON.stringify(original.clips);
 try{
  await aiPersistPreviewAssets();aiPreviewActive=false;document.body.classList.remove("ai-preview-active");$("aiAssistantOverlay").classList.remove("is-preview-mode");
  if(clipsChanged){undoStack.push(clone(original.clips));if(undoStack.length>40)undoStack.shift();redoStack=[];updateHistoryButtons();}
  renderAll();scheduleSave();await saveProject();
  aiPreviewOriginal=null;aiPreviewAssetIds=null;aiPendingProjectAction=null;
  $("aiPreviewState").hidden=true;$("aiApplyPlanBtn").hidden=true;$("aiCancelPreviewBtn").hidden=true;$("aiPreviewPlanBtn").hidden=false;$("aiPreviewPlanBtn").textContent="Preview another version";
  setAiTimelineInert(false);
  aiSetBusy(false);aiSetPreviewFeedback("");aiSetStatus("AI changes have been applied. Timeline changes can be reversed with one Undo step.","success");
  aiReturnToPromptWriter();
  notify("AI changes have been applied. Timeline edits can be reversed with Undo.");
 }catch(error){
  aiPreviewActive=true;aiPreviewOriginal=original;aiPreviewAssetIds=new Set(original.assets.map(asset=>asset.id));
  await cancelAiEditorPreview(false);aiSetStatus("Save could not be completed, so the original project was restored. Check the recovery backup: "+(error?.message||"Storage error."));
 }
}
function wireAiEditorAssistant(){
 $("aiEditorOpenBtn").addEventListener("click",openAiEditorAssistant);
 $("aiAssistantCloseBtn").addEventListener("click",()=>closeAiEditorAssistant());
 $("aiAssistantBackdrop").addEventListener("click",()=>closeAiEditorAssistant());
 $("aiGeneratePlanBtn").addEventListener("click",generateAiEditPlan);
 $("aiPromptWriterGenerateBtn").addEventListener("click",generateAiPrompt);
 $("aiPromptWriterCopyBtn").addEventListener("click",copyAiGeneratedPrompt);
 $("aiPromptWriterUseBtn").addEventListener("click",aiUseGeneratedPrompt);
 $("aiPromptWriterInput").addEventListener("input",()=>{
  $("aiPromptWriterCount").textContent=$("aiPromptWriterInput").value.length+" / 2,000";
  $("aiPromptWriterStatus").style.color="";
  $("aiPromptWriterResultWrap").hidden=true;
  $("aiPromptWriterResult").value="";
  $("aiPromptWriterOutputPlaceholder").hidden=false;
  const hasQuestion=!$("aiPromptWriterQuestion").hidden;
  $("aiPromptWriterOutputPlaceholder").textContent=hasQuestion
   ?"Your final prompt will appear here after you answer the question."
   :"Your generated prompt will appear here.";
  aiSetPromptWriterStatus(hasQuestion
   ?"The question is visible above. Add your answer in this input box, then click Generate Prompt again."
   :"Request updated. Generate a new prompt.");
 });
 $("aiPromptWriterInput").addEventListener("keydown",event=>{
  if((event.ctrlKey||event.metaKey)&&event.key==="Enter"){event.preventDefault();generateAiPrompt();}
 });
 $("aiPreviewPlanBtn").addEventListener("click",()=>{
  previewAiEditorPlan().catch(error=>{
   const message=error?.message||"Preview could not be started.";
   aiSetStatus("Preview error: "+message+" No changes have been applied to the original project.","error");
   notify("Preview did not start: "+message);
  });
 });
 $("aiApplyPlanBtn").addEventListener("click",commitAiEditorPreview);
 $("aiCancelPreviewBtn").addEventListener("click",()=>cancelAiEditorPreview(false));
 $("aiUseRefinedPrompt").addEventListener("click",aiUseRefinedPrompt);
 $("aiEditPrompt").addEventListener("input",()=>{
  $("aiPromptCount").textContent=$("aiEditPrompt").value.length+" / 1,400";
  if(!aiPreviewActive&&aiCurrentPlan){aiCurrentPlan=null;$("aiPlanCard").hidden=true;aiSetStatus("Prompt updated. Create a new edit plan.");aiSetBusy(false);}
 });
 $("aiCloudConsent").addEventListener("change",()=>{
  if(!aiCurrentPlan?.requiresCloudConsent)return;
  aiSetStatus($("aiCloudConsent").checked
   ?"Consent saved. Click Preview changes to continue. The video remains under your control."
   :"Select the cloud-processing consent checkbox before previewing.");
 });
 document.querySelectorAll("[data-ai-suggestion]").forEach(button=>{
  button.addEventListener("click",()=>{
   $("aiEditPrompt").value=button.dataset.aiSuggestion||"";
   $("aiPromptCount").textContent=$("aiEditPrompt").value.length+" / 1,400";
   $("aiEditPrompt").focus();
  });
 });
 $("aiEditPrompt").addEventListener("keydown",event=>{
  if((event.ctrlKey||event.metaKey)&&event.key==="Enter"){event.preventDefault();generateAiEditPlan();}
 });
}

function parseStudioJsonArray(source){
 const value=String(source||"").replace(/\x60{3}(?:json)?/gi,"").trim(),start=value.indexOf("["),end=value.lastIndexOf("]");
 if(start<0||end<=start)throw new Error("The AI response did not contain the expected caption list.");
 return JSON.parse(value.slice(start,end+1));
}
async function translateCaptionTrack(){
 const captions=clips.filter(item=>item.track==="captions");
 if(!captions.length){notify("Generate or add captions before translating them.");return;}
 const language=$("translateLanguage").value,button=$("translateCaptionsBtn"),oldLabel=button.textContent;
 button.disabled=true;button.textContent="Translating…";status("Preparing caption translation…");
 try{
  const translations=new Map(),chunks=[];let chunk=[];
  for(const caption of captions){
   const item={id:caption.id,text:caption.text||""};
   if(chunk.length>=8||JSON.stringify([...chunk,item]).length>2500){chunks.push(chunk);chunk=[];}
   chunk.push(item);
  }
  if(chunk.length)chunks.push(chunk);
  for(let i=0;i<chunks.length;i++){
   status("Translating caption batch "+(i+1)+" of "+chunks.length+"…");
   const prompt="Translate each subtitle text into "+language+". Preserve each meaning, tone, names, numbers and punctuation. Keep every id unchanged. Return only a JSON array of objects with exactly id and text keys. Do not add, remove, merge or reorder captions. Source captions: "+JSON.stringify(chunks[i]);
   const result=parseStudioJsonArray(await callVideoStudioAi(prompt));
   if(!Array.isArray(result)||result.length!==chunks[i].length)throw new Error("The AI returned an incomplete subtitle batch. No captions were changed.");
   for(let j=0;j<result.length;j++){
    if(!result[j]||result[j].id!==chunks[i][j].id||typeof result[j].text!=="string"||!result[j].text.trim())throw new Error("The AI returned mismatched caption IDs. No captions were changed.");
    translations.set(result[j].id,result[j].text.trim().slice(0,500));
   }
  }
  if(translations.size!==captions.length)throw new Error("Some captions were not translated. No captions were changed.");
  snapshot();captions.forEach(caption=>{caption.text=translations.get(caption.id);});renderAll();scheduleSave();
  notify(captions.length+" captions translated into "+language+".");
 }catch(error){notify(error&&error.message?error.message:"Caption translation could not finish.");}
 finally{button.disabled=false;button.textContent=oldLabel;status("Ready · Auto-save on");}
}
async function removeSilenceFromSelected(){
 const clip=selectedClip();
 if(!clip||!["audio","video"].includes(clip.type)){notify("Select an audio or video clip with sound first.");return;}
 if(clip.keyframes&&clip.keyframes.length||Number(clip.speedSourceDuration)>0||Math.abs(clipSpeedStart(clip)-1)>.01||Math.abs(clipSpeedEnd(clip)-1)>.01){notify("For a safe silence cut, first apply the clip's speed ramp and keyframes or use a normal-speed clip.");return;}
 if(clips.some(item=>item.id!==clip.id&&item.start<clip.start+clip.duration-.04&&item.start+item.duration>clip.start+.04)){notify("This clip overlaps other timeline clips. Move those clips out of its time range before ripple-removing silence, so their timing is not damaged.");return;}
 if(clips.some(item=>item.type==="audio"&&item.detachedFromVideoId===clip.id)){notify("This video has detached audio. Select the detached audio clip instead.");return;}
 const asset=assetById(clip.assetId),button=$("removeSilenceBtn"),oldLabel=button.textContent;
 if(!asset||!asset.blob){notify("The original media file is unavailable.");return;}
 if(Number(asset.size||asset.blob.size)>180*1024*1024||clip.duration>720){notify("For stable local analysis, use a clip under 12 minutes and 180 MB.");return;}
 button.disabled=true;button.textContent="Listening…";status("Analysing speech and quiet sections…");
 try{
  const buffer=await decodeStudioAudio(asset),sampleRate=buffer.sampleRate,channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  const thresholdDb=Number($("silenceThreshold").value)||-42,threshold=Math.pow(10,thresholdDb/20),hop=Math.max(256,Math.floor(sampleRate*.02)),frameCount=Math.ceil(buffer.length/hop),padding=clampStudioNumber($("silencePadding").value,.02,.25);
  const from=Math.max(0,Number(clip.sourceStart)||0),to=Math.min(buffer.duration,from+clip.duration),analysedDuration=Math.min(clip.duration,to-from);
  if(analysedDuration<.2)throw new Error("The selected clip has no readable audio range.");
  if(analysedDuration<clip.duration-.15)throw new Error("The source audio is shorter than this clip range. Trim the clip to the available media before removing silence.");
  const active=[];let run=null,lastLoudEnd=0;
  for(let frame=0;frame<frameCount;frame++){
   const sourceTime=frame*hop/sampleRate;
   if(sourceTime<from||sourceTime>=to)continue;
   const start=frame*hop,end=Math.min(buffer.length,start+hop);let sum=0,n=0;
   for(const channel of channels)for(let p=start;p<end;p+=2){const value=channel[p]||0;sum+=value*value;n++;}
   const rms=Math.sqrt(sum/Math.max(1,n)),relativeTime=sourceTime-from;
   if(rms>=threshold){
    if(!run)run=[relativeTime,Math.min(analysedDuration,(end/sampleRate)-from)];
    else run[1]=Math.min(analysedDuration,(end/sampleRate)-from);
    lastLoudEnd=relativeTime;
   }else if(run&&relativeTime-lastLoudEnd>.14){active.push(run);run=null;}
  }
  if(run)active.push(run);
  const merged=[];
  for(const item of active){
   const start=Math.max(0,item[0]-padding),end=Math.min(analysedDuration,item[1]+padding);
   if(end-start<.16)continue;
   const last=merged[merged.length-1];if(last&&start-last[1]<.04)last[1]=end;else merged.push([start,end]);
  }
  if(!merged.length)throw new Error("No clear speech or sound was found above "+thresholdDb+" dB. Lower the silence threshold and try again.");
  if(merged.length===1&&merged[0][0]<.12&&analysedDuration-merged[0][1]<.12){notify("No meaningful silence was found. Your clip was left unchanged.");return;}
  const gaps=[];let cursor=0;
  for(const segment of merged){if(segment[0]>cursor)gaps.push([cursor,segment[0]]);cursor=segment[1];}
  if(cursor<analysedDuration)gaps.push([cursor,analysedDuration]);
  const removed=gaps.reduce((sum,gap)=>sum+gap[1]-gap[0],0);
  if(removed<.2){notify("There is not enough silence to remove safely.");return;}
  const removedBefore=local=>gaps.reduce((sum,gap)=>sum+Math.max(0,Math.min(local,gap[1])-gap[0]),0);
  const original=clone(clip),newSegments=merged.map((segment,index)=>{
   const item={...clone(original),id:index===0?original.id:uid(),name:original.name+" ("+(index+1)+")",
    start:Number((original.start+segment[0]-removedBefore(segment[0])).toFixed(3)),
    sourceStart:Number(((Number(original.sourceStart)||0)+segment[0]).toFixed(3)),
    duration:Number((segment[1]-segment[0]).toFixed(3))};
   if(item.type==="audio"){item.fadeIn=index===0?(original.fadeIn||0):.025;item.fadeOut=index===merged.length-1?(original.fadeOut||0):.025;}
   return item;
  });
  snapshot();clips=clips.filter(item=>item.id!==original.id);
  clips.forEach(item=>{if(item.start>=original.start+original.duration-.04)item.start=Number(Math.max(0,item.start-removed).toFixed(3));});
  clips.push(...newSegments);selectedId=newSegments[0].id;renderAll();scheduleSave();
  notify("Removed "+removed.toFixed(2)+" seconds of silence and kept "+newSegments.length+" sound section"+(newSegments.length===1?"":"s")+".");
 }catch(error){notify(error&&error.message?error.message:"Silence removal could not finish.");}
 finally{button.disabled=false;button.textContent=oldLabel;status("Ready · Auto-save on");}
}
function addCurrentExportToQueue(){
 if(exportQueueRunning||exportBusy){notify("Wait until the current export is finished.");return;}
 if(!clips.length){notify("Add clips before adding an export to the queue.");return;}
 if(exportQueue.length>=8){notify("The export queue can hold up to 8 jobs at a time.");return;}
 exportQueue.push({id:uid(),name:safeName(project&&project.name||"Video"),format:$("exportFormat").value,resolution:$("exportResolution").value,fps:$("exportFps").value,bitrate:$("exportBitrate").value,clips:clone(clips)});
 renderExportQueue();$("exportQueueStatus").textContent="Added job "+exportQueue.length+". Change settings to add another version, or start the queue.";
 notify("Export settings added to the queue.");
}
function renderExportQueue(){
 const list=$("exportQueueList");if(!list)return;
 list.replaceChildren();
 if(!exportQueue.length){const empty=document.createElement("li");empty.textContent="No queued exports yet.";list.append(empty);}
 exportQueue.forEach((job,index)=>{const item=document.createElement("li");item.textContent=(index+1)+". "+job.format.toUpperCase()+" · "+job.resolution+" · "+job.fps+" FPS · "+job.bitrate;list.append(item);});
 $("exportQueueCount").textContent=exportQueue.length+" job"+(exportQueue.length===1?"":"s");
 $("startExportQueueBtn").disabled=!exportQueue.length||exportQueueRunning||exportBusy;
 $("addExportQueueBtn").disabled=exportQueueRunning||exportBusy||exportQueue.length>=8;
}
async function startExportQueue(){
 if(exportQueueRunning||exportBusy||!exportQueue.length)return;
 exportQueueRunning=true;const total=exportQueue.length;let completed=0;renderExportQueue();
 $("exportQueueStatus").textContent="Preparing "+total+" export job"+(total===1?"":"s")+"…";
 try{
  while(exportQueue.length){
   const job=exportQueue[0];showExportModal();
   $("exportFormat").value=job.format;$("exportResolution").value=job.resolution;$("exportFps").value=job.fps;$("exportBitrate").value=job.bitrate;updateExportSummary();
   queuedExportClipsSnapshot=clone(job.clips);
   $("exportQueueStatus").textContent="Exporting job "+(completed+1)+" of "+total+". Keep this tab open.";
   await exportVideo();queuedExportClipsSnapshot=null;
   if(!(lastExportBlob instanceof Blob)){notify("Queue paused because an export could not finish. The unfinished job is still in the queue.");break;}
   exportQueue.shift();completed++;renderExportQueue();
  }
 }finally{queuedExportClipsSnapshot=null;exportQueueRunning=false;renderExportQueue();}
 if(completed===total){$("exportQueueStatus").textContent="All "+completed+" export job"+(completed===1?"":"s")+" completed successfully.";notify("Export queue completed. All videos were downloaded.");}
 else if(exportQueue.length){$("exportQueueStatus").textContent=completed+" of "+total+" jobs finished. The remaining jobs are still queued.";}
}

function openShortcutsGuide(){
 const modal=$("shortcutsModal");if(!modal||!modal.hidden)return;
 modal.hidden=false;$("shortcutsCloseBtn").focus();
}
function closeShortcutsGuide(){
 const modal=$("shortcutsModal");if(!modal||modal.hidden)return;
 modal.hidden=true;$("shortcutsBtn").focus();
}
function isTypingTarget(target){
 return !!(target&&(target.isContentEditable||(typeof target.closest==="function"&&target.closest("input,textarea,select,[contenteditable='true']"))));
}
function handleEditorShortcuts(event){
 if($("editorApp").hidden)return;
 if(aiAssistantOpen&&event.key==="Escape"){
  if(aiPlanBusy)return;
  event.preventDefault();
  if(aiPreviewActive)cancelAiEditorPreview(false);else closeAiEditorAssistant();
  return;
 }
 if(aiPreviewActive){
  if((event.ctrlKey||event.metaKey)&&["z","y"].includes(event.key.toLowerCase()))event.preventDefault();
  return;
 }
 const guide=$("shortcutsModal"),captionsModal=$("captionsModal"),stickerModal=$("stickerModal"),voiceoverModal=$("voiceoverModal"),exportModal=$("exportModal");
 if(event.key==="Escape"){
  if(guide&&!guide.hidden){event.preventDefault();closeShortcutsGuide();return;}
  if(captionsModal&&!captionsModal.hidden){event.preventDefault();if(!captionsBusy)closeCaptionsModal();return;}
  if(stickerModal&&!stickerModal.hidden){event.preventDefault();closeStickerModal();return;}
  if(voiceoverModal&&!voiceoverModal.hidden){event.preventDefault();if(!voiceoverBusy)closeVoiceoverModal();return;}
  if(exportModal&&!exportModal.hidden){event.preventDefault();if(!exportBusy&&!exportQueueRunning)hideExportModal();return;}
 }
 if((guide&&!guide.hidden)||(captionsModal&&!captionsModal.hidden)||(stickerModal&&!stickerModal.hidden)||(voiceoverModal&&!voiceoverModal.hidden)||exportBusy||(exportModal&&!exportModal.hidden)||isTypingTarget(event.target))return;
 if(event.altKey)return;
 const key=event.key.toLowerCase(),modifier=event.ctrlKey||event.metaKey;
 if(modifier){
  if(key==="z"){event.preventDefault();if(event.shiftKey)redo();else undo();return;}
  if(key==="y"){event.preventDefault();redo();return;}
  if(key==="s"){event.preventDefault();saveProject();return;}
  if(key==="d"){event.preventDefault();duplicateSelected();return;}
  return;
 }
 if(event.shiftKey||event.ctrlKey||event.metaKey)return;
 if(event.target&&typeof event.target.closest==="function"&&event.target.closest("button,a,[role='button']"))return;
 if(key===" "){event.preventDefault();if(isPlaying)pause();else play();}
 else if(key==="s"){event.preventDefault();splitSelected();}
 else if(key==="n"){event.preventDefault();toggleTimelineSnap();}
 else if(key==="delete"||key==="backspace"){if(!selectedId)return;event.preventDefault();deleteSelected();}
}

const editorLoadingStartedAt=Date.now();
function setEditorLoadingMessage(message){const target=$("editorLoadingMessage");if(target)target.textContent=message;}
async function finishEditorLoading(){
 const elapsed=Date.now()-editorLoadingStartedAt;
 const remaining=Math.max(0,2400-elapsed);
 if(remaining)await new Promise(resolve=>setTimeout(resolve,remaining));
 const overlay=$("editorLoading");
 if(!overlay)return;
 overlay.classList.add("is-exiting");
 setTimeout(()=>overlay.remove(),440);
}
async function restoreCloudProject(data){
 if(!db)db=await openDB();
 const existing=(()=>{try{const rows=JSON.parse(localStorage.getItem(projectKey)||"[]");return Array.isArray(rows)?rows:[];}catch{return[];}})();
 const names=new Set(existing.map(item=>String(item.name||"").toLowerCase()));
 const base=safeName(data.project?.name||"Untitled Video Project"),stem=base+" (Restored)";let name=stem,index=2;while(names.has(name.toLowerCase()))name=stem+" "+index++;
 const newId=uid(),now=new Date().toISOString(),sourceAssets=Array.isArray(data.assets)?data.assets:[];
 const assetIdMap=new Map();for(const asset of sourceAssets){const sourceId=String(asset?.id||"");if(sourceId&&!assetIdMap.has(sourceId))assetIdMap.set(sourceId,uid());}
 const remapRefs=value=>{if(Array.isArray(value))return value.map(remapRefs);if(!value||typeof value!=="object")return value;const out={};for(const [key,item] of Object.entries(value)){if((key==="assetId"||key.endsWith("AssetId"))&&typeof item==="string"&&assetIdMap.has(item))out[key]=assetIdMap.get(item);else out[key]=remapRefs(item);}return out;};
 const restoredClips=remapRefs(Array.isArray(data.clips)?data.clips:[]),sourceProject=data.project||{};
 const restoredProject={...sourceProject,id:newId,ownerUid:auth.currentUser.uid,name,createdAt:sourceProject.createdAt||now,updatedAt:now,clips:restoredClips,mediaMissing:sourceAssets.length>0,mediaNote:"Original imported video, audio and image files are not included in cloud backups. Reimport and relink them on this device."};
 const placeholders=sourceAssets.map(asset=>({id:assetIdMap.get(String(asset.id)),projectId:newId,name:String(asset.name||"Missing media").slice(0,140),type:String(asset.type||"video"),mime:String(asset.mime||""),size:Number(asset.size)||0,duration:Number(asset.duration)||0,origin:"missing",missingMedia:true,blob:null,createdAt:now,updatedAt:now}));
 await new Promise((resolve,reject)=>{let tx;try{tx=db.transaction(["projects","assets"],"readwrite");tx.objectStore("projects").add(restoredProject);const store=tx.objectStore("assets");for(const asset of placeholders)store.add(asset);}catch(error){reject(error);return;}tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Could not save the restored project."));tx.onabort=()=>reject(tx.error||new Error("The restore transaction was cancelled."));});
 const metadata={id:newId,ownerUid:auth.currentUser.uid,name,ratio:restoredProject.ratio||"16:9",ratioLabel:restoredProject.ratio||"16:9",resolution:restoredProject.resolution||"1920x1080",resolutionLabel:String(restoredProject.resolution||"1920x1080").replace("x"," × "),fps:Number(restoredProject.fps)||30,createdAt:restoredProject.createdAt,updatedAt:now};
 try{localStorage.setItem(projectKey,JSON.stringify([...existing,metadata]));}catch(error){await new Promise(resolve=>{try{const tx=db.transaction(["projects","assets"],"readwrite");tx.objectStore("projects").delete(newId);for(const asset of placeholders)tx.objectStore("assets").delete(asset.id);tx.oncomplete=tx.onerror=tx.onabort=resolve;}catch(e){resolve();}});throw new Error("The browser could not update the Video Studio project list. Free some browser storage and try again.");}
 return{id:newId,name,openUrl:"editor.html?id="+encodeURIComponent(newId)};
}
async function initialise(){
 try{
  setEditorLoadingMessage("Checking your account and permissions…");
  await authReady;
  if(!auth?.currentUser){location.replace("../auth/login.html?next="+encodeURIComponent(location.href));return;}
  setEditorLoadingMessage("Preparing your editing workspace…");
  let profileTimer;
  const p=await Promise.race([
   getAccountProfile(),
   new Promise((_,reject)=>{profileTimer=setTimeout(()=>reject(new Error("Account permission verification timed out. Check your connection and try again.")),45000);})
  ]).finally(()=>clearTimeout(profileTimer));
  if(!p?.access?.videoStudio){
   $("accessMessage").hidden=false;
   await finishEditorLoading();
   return;
  }
  setEditorLoadingMessage("Loading your project and imported media…");
  db=await openDB();
  let meta=projectFromLocal();
  project=await dbRequest("projects","readonly",s=>s.get(projectId));
  if(project&&project.ownerUid!==auth.currentUser.uid)throw new Error("This project is not linked to the signed-in account.");
  if(!project){
   if(!meta){
    setEditorLoadingMessage("Project not found. Returning to Video Studio…");
    await finishEditorLoading();
    notify("Project could not be found. Start a new project first.");
    setTimeout(()=>location.replace("./"),1400);
    return;
   }
   project={...meta,clips:[]};
   await dbRequest("projects","readwrite",s=>s.put(project));
  }
  project.name=project.name||meta?.name||"Untitled project";
  clips=Array.isArray(project.clips)?project.clips:[];
  const recoveryDraft=await readRecoveryDraft();
  $("projectTitle").value=project.name;
  $("previewResolution").textContent=" · "+(project.resolutionLabel||project.resolution||"1920 × 1080")+" · "+(project.fps||30)+" FPS";
  assets=await dbRequest("assets","readonly",s=>s.getAll());
  assets=assets.filter(a=>a.projectId===project.id);
  let restoredRecovery=false;
  if(recoveryDraft&&Date.parse(recoveryDraft.updatedAt)>Date.parse(project.updatedAt||0)){const availableAssets=new Set(assets.map(a=>a.id));const safeDraft=recoveryDraft.clips.every(c=>!c.assetId||availableAssets.has(c.assetId));if(safeDraft){clips=recoveryDraft.clips;project.name=safeName(recoveryDraft.name||project.name);$("projectTitle").value=project.name;project.clips=clone(clips);restoredRecovery=true;}}
  for(const a of assets)if(a.blob instanceof Blob)urls.set(a.id,URL.createObjectURL(a.blob));
  $("editorApp").hidden=false;
  renderAll();
  if(assets.some(a=>a.missingMedia))notify("Project structure restored. Reimport the original video, audio and image files to relink timeline clips.");
  if(restoredRecovery){scheduleSave();await saveProject();notify("Recovered your latest unsaved project changes.");}
  status("Ready · Auto-save on");
  setEditorLoadingMessage("Your editor is ready!");
  await finishEditorLoading();
 }catch(e){
  const startupMessage="Video Studio could not finish starting: "+(e?.message||"Please try again.");
  window.dispatchEvent(new CustomEvent("trivexaai-editor-startup-failed",{detail:{message:startupMessage}}));
  $("accessMessage").hidden=false;
  $("accessMessage").querySelector("h2").textContent="Unable to open Video Studio";
  $("accessMessage").querySelector("p").textContent="We could not open the editor: "+(e?.message||"Unknown startup error.");
  // Keep the startup overlay visible so the actual startup error stays readable.
 }
}
$("shortcutsBtn").addEventListener("click",openShortcutsGuide);
$("shortcutsCloseBtn").addEventListener("click",closeShortcutsGuide);
$("shortcutsModal").addEventListener("click",event=>{if(event.target===$("shortcutsModal"))closeShortcutsGuide();});
window.addEventListener("keydown",handleEditorShortcuts);
$("importBtn").addEventListener("click",()=>$("fileInput").click());
$("fileInput").addEventListener("change",async e=>{if(e.target.files?.length)await importFiles([...e.target.files]);e.target.value="";});
$("addTextBtn").addEventListener("click",addText);wireAiEditorAssistant();$("openVoiceoverModalBtn").addEventListener("click",openVoiceoverModal);$("voiceoverCloseBtn").addEventListener("click",closeVoiceoverModal);$("voiceoverGenerateBtn").addEventListener("click",generateVoiceover);$("voiceoverConsent").addEventListener("change",()=>{$("voiceoverGenerateBtn").disabled=!$("voiceoverConsent").checked||voiceoverBusy;});$("voiceoverText").addEventListener("input",()=>{$("voiceoverCounter").textContent=$("voiceoverText").value.length+" / 2,000";});$("voiceoverModal").addEventListener("click",event=>{if(event.target===$("voiceoverModal"))closeVoiceoverModal();});$("openStickerModalBtn").addEventListener("click",openStickerModal);$("stickerCloseBtn").addEventListener("click",closeStickerModal);$("stickerAddBtn").addEventListener("click",addStickerToTimeline);$("stickerModal").addEventListener("click",event=>{if(event.target===$("stickerModal"))closeStickerModal();});$("autoCaptionsBtn").addEventListener("click",openCaptionsModal);$("captionsCloseBtn").addEventListener("click",closeCaptionsModal);$("captionsGenerateBtn").addEventListener("click",generateCaptions);$("captionsDownloadBtn").addEventListener("click",downloadCaptionsSrt);$("captionsModal").addEventListener("click",event=>{if(event.target===$("captionsModal")&&!captionsBusy)closeCaptionsModal();});
$("playBtn").addEventListener("click",()=>isPlaying?pause():play());
$("stopBtn").addEventListener("click",()=>{pause();setPlayhead(0);});
$("splitBtn").addEventListener("click",splitSelected);
$("deleteTimelineBtn").addEventListener("click",deleteSelected);
$("deleteBtn").addEventListener("click",deleteSelected);
$("duplicateBtn").addEventListener("click",duplicateSelected);
$("detachAudioBtn").addEventListener("click",detachAudioFromVideo);
$("propFilterPreset").addEventListener("change",()=>{const presets={none:[1,1,1,0,0],cinematic:[.98,1.18,.82,0,0],vivid:[1.04,1.12,1.45,0,0],warm:[1.06,1.08,1.12,0,8],cool:[1,1.08,1.02,0,-8],noir:[.96,1.28,0,0,0],vintage:[1.04,.92,.78,.3,-5]};const v=presets[$("propFilterPreset").value]||presets.none;["propBrightness","propContrast","propSaturation","propBlur","propHue"].forEach((id,i)=>$(id).value=v[i]);refreshRangeFills();});
$("addKeyframeBtn").addEventListener("click",addKeyframe);$("prevKeyframeBtn").addEventListener("click",()=>jumpKeyframe(-1));$("nextKeyframeBtn").addEventListener("click",()=>jumpKeyframe(1));$("pasteKeyframeBtn").addEventListener("click",pasteKeyframe);
$("clipInspector").addEventListener("input",previewProperties);$("clipInspector").addEventListener("change",previewProperties);
$("applyProps").addEventListener("click",applyProperties);
$("undoBtn").addEventListener("click",undo);$("redoBtn").addEventListener("click",redo);
$("saveBtn").addEventListener("click",saveProject);
$("projectTitle").addEventListener("change",()=>{project.name=safeName($("projectTitle").value);$("projectTitle").value=project.name;scheduleSave();});
$("zoomSlider").addEventListener("input",e=>{scale=Number(e.target.value);renderTimeline();});
$("fitTimelineBtn").addEventListener("click",fitTimeline);
$("snapToggleBtn").addEventListener("click",toggleTimelineSnap);
$("previewGuidesBtn").addEventListener("click",()=>{const guides=$("previewGuides"),button=$("previewGuidesBtn"),show=guides.hidden;guides.hidden=!show;button.setAttribute("aria-pressed",String(show));button.textContent=show?"Hide guides":"Guides";});
document.querySelectorAll('input[type="range"]').forEach(el=>{updateRangeFill(el);el.addEventListener("input",()=>updateRangeFill(el));});
$("ruler").addEventListener("pointerdown",rulerSeek);
$("playhead").addEventListener("pointerdown",playheadPointerDown);
$("timelineScroll").addEventListener("click",e=>{if(e.target.classList.contains("track-content")||e.target.classList.contains("track-row")){const rect=e.currentTarget.getBoundingClientRect();const x=e.clientX-rect.left+e.currentTarget.scrollLeft-116;pause();setPlayhead(Math.max(0,x/scale));}});
$("previewFit").addEventListener("change",renderPreview);
if(typeof ResizeObserver==="function"){previewResizeObserver=new ResizeObserver(fitPreviewStage);previewResizeObserver.observe($("previewArea"));}
window.addEventListener("resize",fitPreviewStage,{passive:true});
$("videoPreview").addEventListener("loadeddata",renderPreview);$("overlayVideoPreview").addEventListener("loadeddata",renderPreview);["maskTopGuide","maskCenterGuide","maskBottomGuide","maskRotateHandle"].forEach(id=>$(id).addEventListener("pointerdown",maskGuidePointerDown));$("previewStage").addEventListener("pointerdown",previewPointerDown);
document.addEventListener("pointermove",previewPointerMove,true);
document.addEventListener("pointerup",previewPointerUp,true);
document.addEventListener("pointercancel",previewPointerUp,true);
$("exportBtn").addEventListener("click",showExportModal);
$("exportStartBtn").addEventListener("click",exportVideo);
$("sceneDetectBtn").addEventListener("click",detectScenes);
$("beatSyncBtn").addEventListener("click",syncClipsToBeats);
$("removeSilenceBtn").addEventListener("click",removeSilenceFromSelected);
$("autoColourBtn").addEventListener("click",applyAiColourCorrection);
$("translateCaptionsBtn").addEventListener("click",translateCaptionTrack);
$("silenceThreshold").addEventListener("input",()=>{$("silenceThresholdValue").textContent=Number($("silenceThreshold").value)+" dB";});
$("addExportQueueBtn").addEventListener("click",addCurrentExportToQueue);
$("startExportQueueBtn").addEventListener("click",startExportQueue);
localVideoTools=createLocalVideoTools({
 getSelectedClip:selectedClip,
 getAsset:assetById,
 getAssetUrl:assetUrl,
 getClipSourceTime:clipSourceTime,
 getClipSourceElapsed:clipSourceElapsed,
 getAnimatedValues:animatedValues,
 pause,
 setStatus:status,
 notify,
 async addDerivedAsset(blob,name,type,durationHint){
  const measured=Number(durationHint)>0?Number(durationHint):await measureDuration(blob,type);
  const asset={id:uid(),projectId:project.id,name:String(name||"Processed media").slice(0,120),type,mime:blob.type||"",size:blob.size,duration:Math.max(.2,measured),blob,origin:"derived",createdAt:new Date().toISOString()};
  await dbRequest("assets","readwrite",store=>store.put(asset));
  assets.push(asset);urls.set(asset.id,URL.createObjectURL(blob));renderAssets();
  return asset;
 },
 replaceClipAsset(clipId,assetId,sourceDuration,label){
  const clip=clips.find(item=>item.id===clipId);if(!clip)throw new Error("The selected clip is no longer on the timeline.");
  snapshot();clip.assetId=assetId;clip.sourceStart=0;clip.speedSourceDuration=Math.max(.001,Number(sourceDuration)||clip.duration);
  clip.name=(clip.name||"Video")+" ("+String(label||"Processed")+")";
  renderAll();scheduleSave();
 },
 replaceAudioWithEnhanced(clipId,assetId,sourceDuration,label){
  const clip=clips.find(item=>item.id===clipId);if(!clip||clip.type!=="audio")throw new Error("The selected audio clip is no longer on the timeline.");
  snapshot();clip.assetId=assetId;clip.sourceStart=0;clip.speedSourceDuration=Math.max(.001,Number(sourceDuration)||clip.duration);
  clip.name=(clip.name||"Audio")+" ("+String(label||"Enhanced")+")";
  renderAll();scheduleSave();
 },
 applyClipKeyframes(clipId,frames,options){
  const clip=clips.find(item=>item.id===clipId);if(!clip)throw new Error("The selected clip is no longer on the timeline.");
  if(!Array.isArray(frames)||frames.length<2)throw new Error("The tracking model did not return enough keyframes.");
  snapshot();clip.keyframes=frames.map(frame=>({time:Number(frame.time)||0,values:{...(frame.values||{})}})).sort((a,b)=>a.time-b.time);
  clip.autoNextKeyframe=false;clip.trackingApplied=true;
  if(options&&options.framingMode)clip.framingMode=options.framingMode;
  renderAll();scheduleSave();
 },
 setClipBackgroundRemoval(clipId,enabled){
  const clip=clips.find(item=>item.id===clipId);if(!clip)throw new Error("The selected clip is no longer on the timeline.");
  snapshot();clip.bgRemoveEnabled=!!enabled;renderAll();scheduleSave();
  const button=$("removeVideoBgBtn");if(button&&clipId===selectedId)button.textContent=enabled?"✓ Person BG On":"✂ Remove Person BG";
 }
});
localVideoTools.bind();
renderExportQueue();
$("exportCancelBtn").addEventListener("click",()=>{if(exportBusy)requestExportCancel();else hideExportModal();});
$("exportCloseBtn").addEventListener("click",hideExportModal);
$("exportDownloadBtn").addEventListener("click",downloadLastExport);
$("exportRetryBtn").addEventListener("click",exportVideo);
$("exportResolution").addEventListener("change",updateExportSummary);
$("exportFps").addEventListener("change",updateExportSummary);
$("exportBitrate").addEventListener("change",updateExportSummary);
$("exportFormat").addEventListener("change",()=>{$("exportFormat").dataset.userChosen="1";updateExportSummary();});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&project&&db){writeRecoveryDraft();saveProject().catch(()=>{});}});
window.addEventListener("pagehide",()=>{if(project&&db){writeRecoveryDraft();saveProject().catch(()=>{});}});
window.addEventListener("beforeunload",()=>{if(project&&db){writeRecoveryDraft();saveProject().catch(()=>{});}for(const u of urls.values())URL.revokeObjectURL(u);for(const a of audioNodes.values())a.pause();});
mountCloudProjectSync({tool:"video-studio",workerRequest,getCurrent:async()=>project?({id:project.id,name:$("projectTitle").value||project.name,projectData:{project:{id:project.id,name:$("projectTitle").value||project.name,ratio:project.ratio,resolution:project.resolution,fps:project.fps,createdAt:project.createdAt,updatedAt:project.updatedAt},clips:clone(clips),assets:assets.map(a=>({id:a.id,name:a.name,type:a.type,mime:a.mime,size:a.size,duration:a.duration,origin:a.origin})),mediaNote:"Original imported video, audio and image files remain on this device. Reimport them on another device and relink the timeline."}}):null,restoreProject:restoreCloudProject});
initialise();
