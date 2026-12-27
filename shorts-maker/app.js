import {auth,authReady,workerRequest} from "../auth/auth-client.js";
import {finalizeVideoExport} from "../shared/video-export-finalizer.js";
(() => {
window.__shortsAccessBooted=true;
const DB='trivexaai-shorts-maker', STORE='projects', CHECKPOINT_STORE='transcription_checkpoints', WORKER_URL='https://creatorkit-ai.abubakar647648.workers.dev';
let cloudSyncMountPromise=null;
let selected=null, previewUrl=null, currentProject=null, transcriptBusy=false, exportBusy=false, cancelCurrentExport=null, selectionReady=false, previewReady=false, selectionToken=0;const downloadUrls=new Set();
const $=id=>document.getElementById(id), file=$('file'), drop=$('drop'), player=$('player');
function dbOpen(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,2);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'});if(!db.objectStoreNames.contains(CHECKPOINT_STORE))db.createObjectStore(CHECKPOINT_STORE,{keyPath:'projectId'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Close older TrivexaAI Shorts Maker tabs, then refresh this page to enable safe transcription checkpoints.'));});}
async function dbPut(value){const uid=auth?.currentUser?.uid;if(!uid)throw new Error("Please sign in again before saving.");if(!window.indexedDB)throw new Error("This browser does not support local project storage. Please use the latest Chrome or Edge.");const db=await dbOpen();return new Promise((resolve,reject)=>{let settled=false;const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);const finish=(error)=>{if(settled)return;settled=true;db.close();error?reject(error):resolve();};const check=store.get(value.id);check.onsuccess=()=>{const existing=check.result;if(existing?.ownerUid&&existing.ownerUid!==uid){tx.abort();finish(new Error("This project belongs to another TrivexaAI account."));return;}store.put({...value,ownerUid:uid});};check.onerror=()=>{tx.abort();finish(check.error||new Error("Could not verify project ownership."));};tx.oncomplete=()=>finish();tx.onerror=()=>finish(tx.error||new Error("Browser storage rejected the project."));tx.onabort=()=>finish(tx.error||new Error("Project saving was cancelled by browser storage. Check free disk space and site storage permissions."));});}
async function dbAdd(value){if(!window.indexedDB)throw new Error("This browser does not support local project storage. Please use the latest Chrome or Edge.");const db=await dbOpen();return new Promise((resolve,reject)=>{let settled=false;const finish=error=>{if(settled)return;settled=true;db.close();error?reject(error):resolve();};let tx;try{tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).add(value);}catch(error){finish(error);return;}tx.oncomplete=()=>finish();tx.onerror=()=>finish(tx.error||new Error("A project with this ID already exists. No local project was overwritten."));tx.onabort=()=>finish(tx.error||new Error("The restored Shorts project could not be inserted."));});}
async function dbCheckpointGet(projectId){const db=await dbOpen();return new Promise((resolve,reject)=>{const tx=db.transaction(CHECKPOINT_STORE,'readonly'),req=tx.objectStore(CHECKPOINT_STORE).get(projectId);req.onsuccess=()=>{db.close();resolve(req.result||null);};req.onerror=()=>{db.close();reject(req.error||new Error('Could not load the saved transcription progress.'));};});}
async function dbCheckpointPut(value){const db=await dbOpen();return new Promise((resolve,reject)=>{const tx=db.transaction(CHECKPOINT_STORE,'readwrite');tx.objectStore(CHECKPOINT_STORE).put(value);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error||new Error('Could not save transcription progress on this device.'));};tx.onabort=()=>{db.close();reject(tx.error||new Error('Transcription progress save was cancelled.'));};});}
async function dbCheckpointDelete(projectId){const db=await dbOpen();return new Promise((resolve,reject)=>{const tx=db.transaction(CHECKPOINT_STORE,'readwrite');tx.objectStore(CHECKPOINT_STORE).delete(projectId);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};});}
async function dbAll(){const db=await dbOpen(),uid=auth?.currentUser?.uid;if(!uid){db.close();throw new Error("Please sign in again to view saved projects.");}return new Promise((resolve,reject)=>{const req=db.transaction(STORE).objectStore(STORE).getAll();req.onsuccess=()=>{db.close();resolve(req.result.filter(p=>p&&p.ownerUid===uid).sort((a,b)=>b.updated-a.updated));};req.onerror=()=>{db.close();reject(req.error);};});}
async function dbDelete(id){const db=await dbOpen(),uid=auth?.currentUser?.uid;return new Promise((resolve,reject)=>{const tx=db.transaction([STORE,CHECKPOINT_STORE],'readwrite'),store=tx.objectStore(STORE),check=store.get(id);check.onsuccess=()=>{if(!check.result||check.result.ownerUid!==uid){tx.abort();return;}store.delete(id);tx.objectStore(CHECKPOINT_STORE).delete(id);};check.onerror=()=>tx.abort();tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error||new Error("Project deletion failed."));};tx.onabort=()=>{db.close();reject(tx.error||new Error("Project deletion was cancelled or ownership could not be verified."));};});}
function fmt(s){if(!Number.isFinite(s))return 'Duration unavailable';const m=Math.floor(s/60),sec=Math.floor(s%60);return m+'m '+sec+'s';}
function showStatus(message,error=false){const el=$('status');el.textContent=message;el.style.display='block';el.style.background=error?'#351b29':'#163126';el.style.borderColor=error?'#754054':'#285e46';el.style.color=error?'#ffc2cf':'#b5f5d1';}
function setAnalysis(message,percent=0,error=false){$('analysisStatus').textContent=message;$('progressFill').style.width=Math.max(0,Math.min(100,percent))+'%';$('analysisStatus').style.color=error?'#ffc2cf':'#e9d8ff';}
function formatBytes(bytes){if(!Number.isFinite(bytes)||bytes<0)return 'Unknown size';if(bytes<1024)return bytes+' B';const units=['KB','MB','GB','TB'];let value=bytes/1024,index=0;while(value>=1024&&index<units.length-1){value/=1024;index++;}return value.toFixed(value>=100?0:1)+' '+units[index];}
function setUploadProgress(percent,state,detail,mode='working'){const value=Math.max(0,Math.min(100,Math.round(percent)));$('uploadState').textContent=state;$('uploadPercent').textContent=value+'%';$('uploadProgressFill').style.width=value+'%';$('uploadProgress').setAttribute('aria-valuenow',String(value));$('uploadDetail').textContent=detail;$('uploadSpinner').hidden=mode!=='working';const box=$('uploadProgressWrap');box.classList.toggle('failed',mode==='failed');box.classList.toggle('ready',mode==='ready');$('uploadProgressFill').style.background=mode==='failed'?'linear-gradient(90deg,#9d405c,#e8799f)':'';}
async function readLocalFileWithProgress(f,onProgress){if(!f||!f.size)throw new Error('The selected file is empty (0 bytes). Please choose another video.');await new Promise(resolve=>requestAnimationFrame(resolve));onProgress(85,f.size,f.size);}
async function choose(f){
 if(!f)return;
 const token=++selectionToken;
 const ext=(f.name.split('.').pop()||'').toLowerCase();
 const knownVideo=['mp4','mov','m4v','webm','mkv','avi','mpeg','mpg','3gp','ogv'].includes(ext);
 if(!(f.type&&f.type.startsWith('video/'))&&!knownVideo){showStatus('This file does not look like a supported video. Please choose an MP4, MOV or WebM video.',true);return;}
 if(!f.size){showStatus('This selected file is empty. Please choose a valid video.',true);return;}
 const restoring=currentProject?.mediaMissing?currentProject:null;selected=f;currentProject=restoring?{...restoring,video:f,size:f.size,mediaMissing:false}:null;selectionReady=true;previewReady=false;
 $('save').disabled=false;$('save').textContent='Save project';$('saveNotice').textContent='Video selected. You can save it now while the preview loads.';
 $('transcribe').disabled=true;$('findHighlights').disabled=true;
 if(previewUrl)URL.revokeObjectURL(previewUrl);
 previewUrl=URL.createObjectURL(f);player.pause();player.removeAttribute('src');player.src=previewUrl;
 $('filename').textContent=f.name+' • '+formatBytes(f.size);$('duration').textContent='Loading preview…';
 $('preview').style.display='block';drop.style.display='block';drop.classList.add('has-file');$('status').style.display='none';
 $('transcriptList').replaceChildren();$('highlightList').replaceChildren();if(restoring){renderTranscript(restoring.transcript||[]);renderHighlights(restoring.highlights||[]);}
 setUploadProgress(0,'Video selected — loading started',f.name+' • '+formatBytes(f.size)+' • Validating the selected file locally. No extra copy is created.','working');
 setAnalysis('Video selected. You can save the project immediately; preview and playback are loading separately.');
 await new Promise(resolve=>requestAnimationFrame(resolve));
 let lastPercent=0;
 const fileTask=readLocalFileWithProgress(f,(percent,loaded,total)=>{
  if(token!==selectionToken)return;
  lastPercent=percent;
  setUploadProgress(percent,'Checking selected video',formatBytes(loaded)+' of '+formatBytes(total)+' checked locally.','working');
 });
 const previewTask=new Promise(resolve=>{
  let timer;
  const cleanup=()=>{clearTimeout(timer);player.removeEventListener('loadedmetadata',ready);player.removeEventListener('error',failed);};
  const ready=()=>{cleanup();resolve({ok:true});};
  const failed=()=>{cleanup();resolve({ok:false,error:new Error('The file is selected and can still be saved, but this browser could not decode its preview. Try MP4 (H.264).')});};
  player.addEventListener('loadedmetadata',ready,{once:true});
  player.addEventListener('error',failed,{once:true});
  timer=setTimeout(()=>{cleanup();resolve({ok:false,error:new Error('The file is selected and can still be saved, but its preview is taking too long. Try MP4 (H.264) or a smaller video.')});},45000);
  player.load();
  if(player.readyState>=1)ready();
 });
 let readFailed=null;
 try{await fileTask;}catch(error){readFailed=error;}
 if(token!==selectionToken)return;
 if(readFailed){
  setUploadProgress(lastPercent,'Video selected — local read warning',readFailed.message||'File read reported a problem. You can still save the selected file.','failed');
 }else{
  setUploadProgress(85,'Local file check complete — checking preview','The selected file is ready locally. Checking whether your browser can play it.','working');
 }
 const previewResult=await previewTask;
 if(token!==selectionToken)return;
 if(previewResult.ok){
  previewReady=true;$('duration').textContent=fmt(player.duration);$('transcribe').disabled=false;
  setUploadProgress(100,'Video ready ✓',f.name+' • '+formatBytes(f.size)+' • '+fmt(player.duration)+' • Ready to save and transcribe.','ready');
  $('saveNotice').textContent='Video ready. Save this project to keep it on this device.';
  setAnalysis('Video preview is ready. Save the project, then generate its transcript.',100);
  showStatus('✓ Video ready: '+f.name+'. It is loaded on this device; it is not uploaded to a server.');
 }else{
  previewReady=false;$('duration').textContent='Preview unavailable';$('transcribe').disabled=true;
  setUploadProgress(readFailed?lastPercent:85,'File selected — preview not ready',previewResult.error.message+' The Save Project button is available; AI transcription needs a playable preview.','failed');
  $('saveNotice').textContent='File selected. You can save it; preview format needs attention.';
  setAnalysis('The file is selected and can be saved, but its video preview is not ready.',0,true);
  showStatus(previewResult.error.message,true);
 }
}
file.addEventListener("click",()=>{if(file.files&&file.files.length)file.value="";});file.addEventListener("change",()=>{const chosenFile=file.files&&file.files.length?file.files[0]:null;if(chosenFile){$("uploadProgressWrap").style.display="block";$("uploadState").textContent="File selected — starting…";$("uploadPercent").textContent="0%";$("uploadDetail").textContent=chosenFile.name+" • "+formatBytes(chosenFile.size);$("preview").style.display="block";drop.style.display="block";setUploadProgress(0,"Video selected — starting loading",chosenFile.name+" • "+formatBytes(chosenFile.size),"working");choose(chosenFile).catch(error=>{setUploadProgress(0,"Selection failed",error.message||"Could not read this file.","failed");showStatus(error.message||"Could not read the selected file.",true);});}else showStatus("No video was selected. Please choose a file again.",true);});$('remove').onclick=()=>{selectionToken++;selected=null;selectionReady=false;previewReady=false;currentProject=null;$('save').disabled=true;$('save').textContent='Save project';file.value='';player.pause();player.removeAttribute('src');player.load();if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('preview').style.display='none';drop.style.display='block';drop.classList.remove('has-file');$('status').style.display='none';$('transcribe').disabled=true;$('findHighlights').disabled=true;$('transcriptList').replaceChildren();$('highlightList').replaceChildren();setAnalysis('Upload a video and save your project first.');};
['dragenter','dragover'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.add('drag');}));['dragleave','drop'].forEach(e=>drop.addEventListener(e,ev=>{ev.preventDefault();drop.classList.remove('drag');}));drop.addEventListener('drop',ev=>choose(ev.dataTransfer.files[0]));
async function restoreProject(p){
 if(!p)throw new Error('The saved project could not be found.');
 if(!auth?.currentUser?.uid||p.ownerUid!==auth.currentUser.uid)throw new Error('This project is not linked to the signed-in account.');
 if(!p.video){
  selectionToken++;currentProject=p;selected=null;selectionReady=false;previewReady=false;
  $('save').disabled=true;$('save').textContent='Save project';file.value='';player.pause();player.removeAttribute('src');player.load();
  if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('preview').style.display='none';drop.style.display='block';drop.classList.remove('has-file');
  $('filename').textContent='Original source video required';$('duration').textContent=fmt(p.duration);$('count').value=String(p.count||3);$('length').value=p.length||'auto';$('videoLayout').value=p.videoLayout||'standard';setFacecamCropSettings(p.facecamCrop||{});if(p.sourceBoxes)sourceBoxes=p.sourceBoxes;drawSourceSelection();$('language').value=p.language||'English';$('subtitles').checked=!!p.subtitles;$('captionStyle').value=p.captionStyle||'classic';$('captionPosition').value=p.captionPosition||'bottom';$('captionSize').value=p.captionSize||'medium';updateCaptionStyleSample();
  $('transcribe').disabled=true;$('findHighlights').disabled=!(p.transcript&&p.transcript.length);renderTranscript(p.transcript||[]);renderHighlights(p.highlights||[]);
  setUploadProgress(100,'Project restored — source video needed',p.mediaNote||'Choose the original source video to preview or continue editing.','failed');
  setAnalysis('Your project settings, transcript, highlights and captions were restored. Select the original source video on this device to continue.',100);
  showStatus('Restored project structure. Reselect the original video to preview or continue editing.');window.scrollTo({top:0,behavior:'smooth'});return;
 }
 selectionToken++;selectionReady=true;previewReady=false;$('save').disabled=false;$('save').textContent='Save project';setUploadProgress(0,'Restoring saved video…',p.name+' • '+formatBytes(p.size||p.video.size)+' • Opening saved preview.','working');if(previewUrl)URL.revokeObjectURL(previewUrl);currentProject=p;selected=p.video;previewUrl=URL.createObjectURL(p.video);file.value='';player.src=previewUrl;$('filename').textContent=p.name;$('duration').textContent=fmt(p.duration);$('preview').style.display='block';drop.style.display='block';drop.classList.add('has-file');$('count').value=String(p.count||3);$('length').value=p.length||'auto';$('videoLayout').value=p.videoLayout||'standard';setFacecamCropSettings(p.facecamCrop||{});if(p.sourceBoxes)sourceBoxes=p.sourceBoxes;drawSourceSelection();$('language').value=p.language||'English';$('subtitles').checked=!!p.subtitles;$('captionStyle').value=p.captionStyle||'classic';$('captionPosition').value=p.captionPosition||'bottom';$('captionSize').value=p.captionSize||'medium';updateCaptionStyleSample();try{await waitForMetadata(player);previewReady=true;setUploadProgress(100,'Saved video ready ✓',p.name+' • '+fmt(player.duration)+' • Restored from this browser.','ready');}catch(error){previewReady=false;setUploadProgress(85,'Saved file restored — preview unavailable',error.message||'Browser could not preview this file.','failed');}$('transcribe').disabled=!previewReady;renderTranscript(p.transcript||[]);renderHighlights(p.highlights||[]);$('findHighlights').disabled=!(p.transcript&&p.transcript.length);setAnalysis('Project restored from this device. Your transcript, highlights, captions and settings are ready.',100);showStatus('Resumed: '+p.name+' • Last saved '+new Date(p.updated).toLocaleString());window.scrollTo({top:0,behavior:'smooth'});
}
function makeProject(){const uid=auth?.currentUser?.uid;if(!uid)throw new Error('Please sign in again before saving.');const n=Number($('count').value);if(!selected||!selectionReady)throw new Error('Please choose a video first.');if(!Number.isInteger(n)||n<1||n>10)throw new Error('Choose between 1 and 10 Shorts.');return {id:currentProject?.id||(crypto.randomUUID?crypto.randomUUID():String(Date.now())),ownerUid:uid,name:currentProject?.name||selected.name,size:selected.size,duration:previewReady&&Number.isFinite(player.duration)?player.duration:(currentProject?.duration||0),created:currentProject?.created||Date.now(),updated:Date.now(),count:n,length:$('length').value,videoLayout:$('videoLayout').value||'standard',facecamCrop:getFacecamCropSettings(),sourceBoxes:JSON.parse(JSON.stringify(sourceBoxes)),language:$('language').value,subtitles:$('subtitles').checked,captionStyle:$('captionStyle').value||'classic',captionPosition:$('captionPosition').value||'bottom',captionSize:$('captionSize').value||'medium',video:selected,transcript:currentProject?.transcript||[],transcriptLanguage:currentProject?.transcriptLanguage||'',highlights:currentProject?.highlights||[],highlightNote:currentProject?.highlightNote||'',captions:currentProject?.captions||[]};}
async function dbGet(id){const db=await dbOpen(),uid=auth?.currentUser?.uid;return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).get(id);req.onsuccess=()=>{db.close();const item=req.result;resolve(item&&item.ownerUid===uid?item:null);};req.onerror=()=>{db.close();reject(req.error||new Error('Could not verify the saved project.'));};});}
$('save').disabled=true;$('save').onclick=async()=>{const button=$('save');if(button.disabled)return;button.disabled=true;const oldText=button.textContent;button.textContent='Saving to this device…';$('saveNotice').textContent='Writing the project and original video to browser storage…';try{const project=makeProject();if(navigator.storage?.persist)try{await navigator.storage.persist();}catch(e){}await dbPut(project);const verified=await dbGet(project.id);if(!verified?.video||Number(verified.video.size)!==Number(project.video.size))throw new Error('The browser did not confirm the original video in saved storage. Please check available storage and try again.');currentProject=verified;showStatus('✓ Project saved and verified on this device. You can now generate its timestamped transcript.');$('saveNotice').textContent='✓ Saved and verified on this device';await renderRecent();$('transcribe').disabled=false;setAnalysis(currentProject.transcript?.length?'A transcript is already saved. You can generate it again.':'Project saved and verified. Ready to transcribe.');}catch(e){$('saveNotice').textContent='Save failed — see the message above';showStatus('Save failed: '+(e.message||'Browser storage is unavailable. Check free space and site permissions.'),true);setAnalysis('Project was not saved. Your selected video is still available; retry Save Project after checking browser storage.',0,true);}finally{button.disabled=!selectionReady;button.textContent=oldText;}};
function blobToBase64(blob){return blob.arrayBuffer().then(buffer=>{const bytes=new Uint8Array(buffer);let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));return btoa(binary);});}
function waitForMetadata(media){return new Promise((resolve,reject)=>{if(media.readyState>=1){resolve();return;}const timer=setTimeout(()=>finish(new Error('Loading video metadata timed out.')),30000);const finish=error=>{clearTimeout(timer);media.removeEventListener('loadedmetadata',ready);media.removeEventListener('error',failed);error?reject(error):resolve();};const ready=()=>finish(),failed=()=>finish(new Error('The selected video could not be opened.'));media.addEventListener('loadedmetadata',ready,{once:true});media.addEventListener('error',failed,{once:true});media.load();});}
function waitForCurrentFrame(media){return new Promise((resolve,reject)=>{if(media.readyState>=2){resolve();return;}let settled=false;const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);media.removeEventListener('loadeddata',ready);media.removeEventListener('error',failed);error?reject(error):resolve();};const timer=setTimeout(()=>finish(new Error('The video frame took too long to decode. Please try a shorter clip or a browser-supported MP4.')),15000);const ready=()=>finish(),failed=()=>finish(new Error('The selected video frame could not be decoded.'));media.addEventListener('loadeddata',ready,{once:true});media.addEventListener('error',failed,{once:true});if(media.readyState>=2)ready();});}
function seekMedia(media,time){if(Math.abs(media.currentTime-time)<.08)return Promise.resolve();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>finish(new Error('Could not seek to the next audio section.')),15000);const finish=error=>{clearTimeout(timer);media.removeEventListener('seeked',ready);media.removeEventListener('error',failed);error?reject(error):resolve();};const ready=()=>finish(),failed=()=>finish(new Error('The video could not seek to the requested position.'));media.addEventListener('seeked',ready,{once:true});media.addEventListener('error',failed,{once:true});try{media.currentTime=time;}catch(e){finish(e);}});}
async function recordChunk(media,stream,start,end,mimeType){await seekMedia(media,start);const recorder=new MediaRecorder(stream,{mimeType}),parts=[];const recorded=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data&&e.data.size)parts.push(e.data);};recorder.onerror=e=>reject(e.error||new Error('Audio recording failed.'));recorder.onstop=()=>resolve(new Blob(parts,{type:recorder.mimeType||mimeType}));});recorder.start(500);let playbackError=null,cleanup=()=>{};try{await media.play();await new Promise((resolve,reject)=>{let settled=false;const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);media.removeEventListener('timeupdate',check);media.removeEventListener('ended',check);error?reject(error):resolve();};const check=()=>{if(media.currentTime>=end-.06||media.ended)finish();};const timer=setTimeout(()=>finish(new Error('Video playback stalled during audio extraction. Please retry.')),Math.max(25000,(end-start)*2200+15000));cleanup=()=>{clearTimeout(timer);media.removeEventListener('timeupdate',check);media.removeEventListener('ended',check);};media.addEventListener('timeupdate',check);media.addEventListener('ended',check);check();});}catch(e){playbackError=e;}finally{cleanup();media.pause();if(recorder.state!=='inactive'){try{recorder.stop();}catch(e){}}}const blob=await recorded;if(playbackError)throw playbackError;return blob;}
async function sendTranscription(blob,mimeType,language,token,onRetry=()=>{}){const audioBase64=await blobToBase64(blob);if(audioBase64.length>3900000)throw new Error('An audio section is too large. Please try a shorter video or smaller section.');const payload=JSON.stringify({action:'transcribe_audio',audioBase64,mimeType,language});let lastError=null;for(let attempt=1;attempt<=4;attempt++){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),150000);try{const response=await fetch(WORKER_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:payload,signal:controller.signal,cache:'no-store'});const data=await response.json().catch(()=>({}));if(!response.ok){if(response.status===401)throw new Error('Your sign-in session expired. Please sign in again.');if(response.status===403)throw new Error('This account does not have permission to use AI transcription yet. Ask the TrivexaAI admin to approve Advanced Access.');const error=new Error([data.error||'AI transcription request failed.',data.details].filter(Boolean).join(' '));error.status=response.status;error.retryable=response.status===408||response.status===425||response.status===429||response.status>=500;throw error;}return data;}catch(error){lastError=error;if(error.name==='AbortError')lastError=Object.assign(new Error('The transcription service took too long to respond.'),{retryable:true});else if(error instanceof TypeError)lastError=Object.assign(new Error('The network connection was interrupted while contacting TrivexaAI.'),{retryable:true});if(!lastError.retryable||attempt===4)break;const waitMs=1500*Math.pow(2,attempt-1);onRetry(attempt+1,4,waitMs);await new Promise(resolve=>setTimeout(resolve,waitMs));}finally{clearTimeout(timer);}}const reason=lastError?.message||'Unknown connection error.';throw new Error('Transcription could not complete after 4 attempts. '+reason+' Your finished sections are saved on this device; press Generate transcript again to resume from the next unfinished section.');}
function renderTranscript(items){const root=$('transcriptList');root.replaceChildren();if(!items?.length)return;items.forEach((item,index)=>{const row=document.createElement('div');row.className='transcript-item';const time=document.createElement('time');time.textContent=fmt(item.start);const p=document.createElement('p');p.textContent=item.text;row.append(time,p);root.append(row);});}
function languageCode(){const v=$('language').value;return ({English:'en',Urdu:'ur',Hindi:'hi',Arabic:'ar',Spanish:'es'})[v]||'';}

function timecode(value){const s=Math.max(0,Math.floor(Number(value)||0));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
function exportCompatibility(){const formats=[{mime:'video/mp4;codecs=avc1.42E01E,mp4a.40.2',ext:'MP4'},{mime:'video/mp4',ext:'MP4'},{mime:'video/webm;codecs=vp8,opus',ext:'WebM'},{mime:'video/webm;codecs=vp9,opus',ext:'WebM'},{mime:'video/webm',ext:'WebM'}];const supported=window.MediaRecorder&&typeof MediaRecorder.isTypeSupported==='function'?formats.find(f=>MediaRecorder.isTypeSupported(f.mime)):null;const canvasOK=!!HTMLCanvasElement.prototype.captureStream;const memory=Number(navigator.deviceMemory)||0;const notes=[];if(!supported)notes.push('MP4/WebM recording support was not detected.');if(!canvasOK)notes.push('Canvas video capture is unavailable.');if(memory>0&&memory<4)notes.push('This device reports limited memory. Export one Short at a time and close other tabs.');if(!/Chrome|Edg\//.test(navigator.userAgent))notes.push('For best compatibility, use the latest desktop Chrome or Edge.');return {supported,canvasOK,notes};}
function renderHighlights(items){const root=$('highlightList');downloadUrls.forEach(url=>URL.revokeObjectURL(url));downloadUrls.clear();root.replaceChildren();if(!Array.isArray(items)||!items.length)return;const compatibility=exportCompatibility();const advice=document.createElement('div');advice.className='clip-status';advice.style.cssText='margin:0 0 12px;padding:10px;border:1px solid #49345f;border-radius:10px;background:#171020;line-height:1.6';advice.textContent='Export check: '+(compatibility.supported?'Detected '+compatibility.supported.ext+' recording support.':'Recording format not detected.')+' '+(compatibility.canvasOK?'Vertical canvas capture available.':'Vertical canvas capture unavailable.')+(compatibility.notes.length?' '+compatibility.notes.join(' '):' No compatibility warnings detected.');root.append(advice);const batch=document.createElement('button');batch.type='button';batch.className='clip-create';batch.style.cssText='display:block;width:100%;margin:0 0 12px;padding:12px';batch.textContent='⇩ Export all '+items.length+' Shorts (one at a time)';batch.addEventListener('click',async()=>{if(exportBusy){setAnalysis('A Short is already exporting. Please wait for it to finish.',0,true);return;}batch.disabled=true;let completed=0,failed=0;batch.textContent='Preparing export queue…';const cards=Array.from(root.querySelectorAll('article[data-short-index]'));for(let n=0;n<items.length;n++){const card=cards.find(node=>Number(node.dataset.shortIndex)===n);if(!card){failed++;continue;}const existingLink=card.querySelector('a.clip-download');if(existingLink){batch.textContent='Downloading Short '+(n+1)+' of '+items.length+'…';existingLink.click();completed++;await new Promise(resolve=>setTimeout(resolve,450));continue;}const clipButton=card.querySelector('button[data-export-button="true"]');if(!clipButton){failed++;continue;}batch.textContent='Creating and downloading Short '+(n+1)+' of '+items.length+'…';let ok=false;try{ok=await createShortClip(items[n],n,card,clipButton);if(ok){const link=card.querySelector('a.clip-download');if(link){link.click();await new Promise(resolve=>setTimeout(resolve,450));}else ok=false;}}catch(error){const status=card.querySelector('.clip-status');if(status)status.textContent=error?.message||'This Short could not be exported. Retry it below.';ok=false;}if(ok)completed++;else failed++;}batch.disabled=false;batch.textContent='Queue finished • '+completed+' successful • '+failed+' failed';if(failed)setAnalysis(completed+' of '+items.length+' Shorts exported. Use Retry creating Short on each failed item; successful downloads are ready above.',0,true);else setAnalysis('All '+completed+' Shorts exported successfully. Download each finished clip from its link.',100);});root.append(batch);items.forEach((item,index)=>{const card=document.createElement('article');card.className='transcript-item';card.dataset.shortIndex=String(index);card.style.gridTemplateColumns='72px minmax(0,1fr)';const time=document.createElement('time');time.textContent=timecode(item.start)+' – '+timecode(item.end);const body=document.createElement('div');const title=document.createElement('strong');title.textContent=(index+1)+'. '+item.title;title.style.cssText='display:block;font-size:13px;color:#f3eaff;margin-bottom:4px';const hook=document.createElement('p');hook.textContent=item.hook||'';hook.style.cssText='color:#d9c4ff;margin:0 0 4px;font-size:12px';const reason=document.createElement('p');reason.textContent=item.reason||'';reason.style.cssText='color:#b8accd;margin:0;font-size:11px';const create=document.createElement('button');create.type='button';create.className='clip-create';create.textContent='↓ Download Short '+(index+1);create.dataset.exportButton='true';create.addEventListener('click',()=>createShortClip(item,index,card,create));const captionBox=document.createElement('div');captionBox.className='short-caption-box';captionBox.style.cssText='display:none;margin-top:10px;padding:10px;border:1px solid #49345f;border-radius:10px;background:#171020';const savedCaption=(currentProject?.captions||[]).find(x=>x.index===index);if(savedCaption)renderShortCaption(captionBox,savedCaption);{const captionButton=document.createElement('button');captionButton.type='button';captionButton.className='clip-create';captionButton.textContent=savedCaption?'✦ Regenerate social caption':'✦ Generate caption + hashtags';captionButton.addEventListener('click',()=>generateShortCaption(item,index,captionBox,captionButton));body.append(captionButton);}body.append(captionBox,create);card.append(time,body);root.append(card);});}
async function findHighlights(){if(transcriptBusy)return;if(!currentProject?.transcript?.length){setAnalysis('Generate the timestamped transcript first.',0,true);return;}const button=$('findHighlights');transcriptBusy=true;button.disabled=true;button.textContent='Preparing your Shorts…';try{await authReady;if(!auth?.currentUser)throw new Error('Please sign in to your TrivexaAI account first.');const token=await auth.currentUser.getIdToken();const response=await fetch(WORKER_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({action:'shorts_analyze',toolId:'ai-shorts-maker',videoTitle:currentProject.name,duration:currentProject.duration,count:currentProject.count,preferredLength:currentProject.length,transcript:currentProject.transcript})});let data={};try{data=await response.json();}catch(e){}if(!response.ok){if(response.status===401)throw new Error('Please sign in again to TrivexaAI.');if(response.status===403)throw new Error(data.error||'AI Shorts Maker requires Advanced Access approval.');if(response.status===429)throw new Error('Please wait a minute before analyzing again.');throw new Error(data.error||'AI highlight analysis failed. Please try again.');}currentProject.highlights=data.highlights||[];currentProject.highlightNote=data.note||'';currentProject.updated=Date.now();await dbPut(currentProject);renderHighlights(currentProject.highlights);await renderRecent();setAnalysis('AI found '+data.returnedCount+' distinct highlight'+(data.returnedCount===1?'':'s')+'. Review their timestamps, titles and reasons below.',100);if(data.note)showStatus(data.note);}catch(e){setAnalysis(e.message||'AI highlight analysis failed.',0,true);}finally{transcriptBusy=false;button.disabled=!currentProject?.transcript?.length;button.textContent='✦ Create My Short';}}


function renderShortCaption(root,data){
 root.replaceChildren();root.style.display='block';
 const cap=document.createElement('p');cap.textContent=data.caption||'';cap.style.cssText='color:#f3eaff;font-size:12px;line-height:1.6;margin:0 0 7px;white-space:pre-wrap';
 const tags=document.createElement('p');tags.textContent=(data.hashtags||[]).join(' ');tags.style.cssText='color:#c9a8ff;font-size:12px;line-height:1.6;margin:0 0 7px';
 const cta=document.createElement('p');cta.textContent=data.callToAction||'';cta.style.cssText='color:#c4b4d5;font-size:11px;margin:0 0 8px';
 const copy=document.createElement('button');copy.type='button';copy.className='clip-create';copy.textContent='Copy caption + hashtags';
 copy.addEventListener('click',async()=>{const text=[data.caption,(data.hashtags||[]).join(' '),data.callToAction].filter(Boolean).join('\n\n');try{await navigator.clipboard.writeText(text);copy.textContent='✓ Copied';}catch(e){copy.textContent='Copy not available in this browser';}});
 root.append(cap,tags,cta,copy);
}
async function generateShortCaption(item,index,root,button){
 if(transcriptBusy)return;
 button.disabled=true;button.textContent='Generating caption…';
 try{
  await authReady;if(!auth?.currentUser)throw new Error('Please sign in to your TrivexaAI account first.');
  const token=await auth.currentUser.getIdToken();
  const transcript=(currentProject?.transcript||[]).filter(x=>Number(x.start)<Number(item.end)&&Number(x.end)>Number(item.start));
  const response=await fetch(WORKER_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({action:'shorts_caption',toolId:'ai-shorts-maker',title:item.title,hook:item.hook,start:item.start,end:item.end,platform:'General',transcript})});
  let data={};try{data=await response.json()}catch(e){}
  if(!response.ok){if(response.status===401)throw new Error('Please sign in again.');if(response.status===403)throw new Error(data.error||'AI Shorts Maker needs Advanced Access approval.');if(response.status===429)throw new Error('Please wait a minute and try again.');throw new Error(data.error||'Caption generation failed.');}
  const entry={index,caption:data.caption||'',hashtags:Array.isArray(data.hashtags)?data.hashtags:[],callToAction:data.callToAction||'',updated:Date.now()};
  currentProject.captions=(currentProject.captions||[]).filter(x=>x.index!==index);currentProject.captions.push(entry);currentProject.updated=Date.now();await dbPut(currentProject);
  renderShortCaption(root,entry);button.textContent='✦ Regenerate social caption';
 }catch(e){root.style.display='block';root.textContent=e.message||'Could not generate caption.';root.style.color='#ffc2cf';button.textContent='Retry caption generation';}
 finally{button.disabled=false;}
}

async function createShortClip(item,index,card,button){
 if(exportBusy){setAnalysis('One Short is already exporting. Please wait until it finishes before starting another.',0,true);return false;}
 if(!selected||!currentProject?.video){setAnalysis('Please upload and save the original video again.',0,true);return false;}
 const compatibility=exportCompatibility();if(!compatibility.supported||!compatibility.canvasOK){setAnalysis('This browser cannot safely start video export. '+compatibility.notes.join(' '),0,true);return false;}
 const start=Math.max(0,Number(item.start)||0),end=Math.min(Number(currentProject.duration)||0,Number(item.end)||0),clipSeconds=end-start;
 if(clipSeconds<3){setAnalysis('This highlight is too short to export. Please run AI analysis again.',0,true);return false;}
 if(clipSeconds>65){setAnalysis('This first export version is optimized for clips up to about 60 seconds. Please choose a shorter highlight.',0,true);return false;}
 exportBusy=true;button.disabled=true;button.textContent='Preparing lightweight export…';
 const status=document.createElement('div');status.className='clip-status';status.textContent='Preparing local export…';button.insertAdjacentElement('afterend',status);const cancelButton=document.createElement('button');cancelButton.type='button';cancelButton.className='clip-create';cancelButton.textContent='Cancel export';cancelButton.style.cssText='margin:6px 0 10px;padding:7px 12px;font-size:11px';status.insertAdjacentElement('afterend',cancelButton);cancelButton.addEventListener('click',()=>{if(cancelCurrentExport)cancelCurrentExport();});
 let media=null,audioContext=null,audioDestination=null,mediaSource=null,canvasStream=null,recorder=null,raf=0,mediaUrl=null,finished=false;
 try{
  media=document.createElement('video');media.preload='metadata';media.playsInline=true;media.muted=false;
  mediaUrl=URL.createObjectURL(currentProject.video);media.src=mediaUrl;
  await waitForMetadata(media);
  // A smaller 9:16 canvas and 24 fps reduce CPU/GPU pressure on ordinary computers.
  const width=540,height=960,fps=24,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});if(!ctx)throw new Error('Could not start the video renderer.');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(AudioContextClass){
   // Route source audio into the export stream only. Do not connect it to speakers,
   // so preparing/exporting a Short stays silent while the downloaded file keeps audio.
   audioContext=new AudioContextClass();audioDestination=audioContext.createMediaStreamDestination();
   mediaSource=audioContext.createMediaElementSource(media);mediaSource.connect(audioDestination);
  }
  canvasStream=canvas.captureStream(fps);
  const audioTracks=audioDestination?audioDestination.stream.getAudioTracks().filter(track=>track.readyState==='live'&&track.enabled):[];
  audioTracks.forEach(track=>canvasStream.addTrack(track));
  // Prefer MP4 when the browser truly supports it; otherwise use widely supported WebM.
  const chosen=compatibility.supported;
  if(!chosen)throw new Error('This browser does not support MP4 or WebM recording. Please update Chrome or Edge.');
  const chunks=[];
  recorder=new MediaRecorder(canvasStream,{mimeType:chosen.mime,videoBitsPerSecond:1700000,audioBitsPerSecond:96000});
  const recorded=new Promise((resolve,reject)=>{
   recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
   recorder.onerror=e=>reject(e.error||new Error('Video recording failed.'));
   recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||chosen.mime}));
  });
  let backdropCanvas=null;
  let lastDraw=0;
  const draw=now=>{
   if(!media||finished)return;
   if(media.readyState>=2&&now-lastDraw>=1000/fps){
    lastDraw=now;
    const vw=media.videoWidth||width,vh=media.videoHeight||height,coverScale=Math.max(width/vw,height/vh),coverW=width/coverScale,coverH=height/coverScale,coverX=(vw-coverW)/2,coverY=(vh-coverH)/2;
    ctx.drawImage(backdropCanvas,0,0,width,height);
    const fitScale=Math.min(width/vw,height/vh),fitW=vw*fitScale,fitH=vh*fitScale,fitX=(width-fitW)/2,fitY=(height-fitH)/2;
    if(currentProject.videoLayout==='facecam-gameplay'){
     // Keep the original gameplay video full-frame, then place a separate
     // adjustable facecam crop above it as a floating overlay (never split-screen).
     ctx.fillStyle='#090812';ctx.fillRect(0,0,width,height);
     ctx.save();ctx.filter='contrast(1.035) saturate(1.04)';
     const mb=(currentProject.sourceBoxes||sourceBoxes).main;let mx=mb.x/100*vw,my=mb.y/100*vh,mw=mb.w/100*vw,mh=mb.h/100*vh;const ar=width/height;if(mw/mh>ar)mw=mh*ar;else{const nh=mw/ar;my+=(mh-nh)/2;mh=nh;}ctx.drawImage(media,mx,my,mw,mh,0,0,width,height);ctx.restore();
     const crop=currentProject.facecamCrop||{},fb=(currentProject.sourceBoxes||sourceBoxes).facecam||crop,sx=Math.max(0,Math.min(99,Number(fb.x??2)))/100*vw,sy=Math.max(0,Math.min(99,Number(fb.y??7)))/100*vh;
     const sw=Math.max(1,Math.min(100-Number(fb.x??2),Number(fb.w??40)))/100*vw,sh=Math.max(1,Math.min(100-Number(fb.y??7),Number(fb.h??30)))/100*vh;
     const sourceX=Math.min(sx,Math.max(0,vw-sw)),sourceY=Math.min(sy,Math.max(0,vh-sh)),sourceW=Math.min(sw,vw-sourceX),sourceH=Math.min(sh,vh-sourceY);
     const overlayW=width*Math.max(.45,Math.min(1,Number(crop.outputWidth??90)/100));
     const overlayH=overlayW/(sourceW/sourceH),overlayX=(width-overlayW)/2,overlayY=height*Math.max(0,Math.min(.35,Number(crop.outputTop??5)/100));
     const radius=Math.min(22,overlayW*.035);
     ctx.save();ctx.shadowColor='rgba(0,0,0,.72)';ctx.shadowBlur=22;ctx.shadowOffsetY=7;
     ctx.fillStyle='#090812';ctx.beginPath();ctx.roundRect(overlayX-5,overlayY-5,overlayW+10,overlayH+10,radius+5);ctx.fill();ctx.restore();
     ctx.save();ctx.beginPath();ctx.roundRect(overlayX,overlayY,overlayW,overlayH,radius);ctx.clip();
     ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.filter='contrast(1.035) saturate(1.04)';
     ctx.drawImage(media,sourceX,sourceY,sourceW,sourceH,overlayX,overlayY,overlayW,overlayH);ctx.restore();
    }else{
     ctx.fillStyle='rgba(8,6,16,.28)';ctx.fillRect(fitX-2,fitY-2,fitW+4,fitH+4);ctx.save();ctx.filter='contrast(1.035) saturate(1.04)';ctx.drawImage(media,0,0,vw,vh,fitX,fitY,fitW,fitH);ctx.restore();
    }
    if(currentProject.subtitles){
     const seg=(currentProject.transcript||[]).find(x=>media.currentTime>=x.start&&media.currentTime<=x.end&&x.text);
     if(seg){
      if(currentProject.videoLayout==='facecam-gameplay'){
       const crop=currentProject.facecamCrop||{},sourceW=Math.max(1,Math.min(100,Number(crop.w??96)))/100*vw,sourceH=Math.max(1,Math.min(90,Number(crop.h??40)))/100*vh;
       let overlayW=width*Math.max(.45,Math.min(1,Number(crop.outputWidth??96)/100)),overlayH=overlayW/(sourceW/sourceH);const maxOverlayH=height*.43;if(overlayH>maxOverlayH){overlayW*=maxOverlayH/overlayH;overlayH=maxOverlayH;}const overlayY=height*Math.max(0,Math.min(.35,Number(crop.outputTop??7)/100));
       const captionTop=Math.min(height-120,overlayY+overlayH+22),captionHeight=Math.max(120,height-captionTop);
       ctx.save();ctx.beginPath();ctx.rect(0,captionTop,width,captionHeight);ctx.clip();ctx.translate(0,captionTop);
       drawStyledSubtitles(ctx,String(seg.text).trim().slice(0,150),width,captionHeight,currentProject.captionStyle||'classic',currentProject.captionPosition||'bottom',currentProject.captionSize||'medium');ctx.restore();
      }else drawStyledSubtitles(ctx,String(seg.text).trim().slice(0,150),width,height,currentProject.captionStyle||'classic',currentProject.captionPosition||'bottom',currentProject.captionSize||'medium');
     }
    }
   }
   // Keep canvas rendering on its own animation loop. Some Chrome decoders stop
   // delivering requestVideoFrameCallback events during local MediaRecorder exports;
   // that can leave the audio running while the recorded picture freezes.
   raf=requestAnimationFrame(draw);
  };
  await seekMedia(media,start);
  await waitForCurrentFrame(media);
  // Build the soft backdrop from the actual first frame of this selected clip.
  backdropCanvas=document.createElement('canvas');backdropCanvas.width=width;backdropCanvas.height=height;
  const backdropCtx=backdropCanvas.getContext('2d',{alpha:false,desynchronized:true});
  const sampleCanvas=document.createElement('canvas');sampleCanvas.width=72;sampleCanvas.height=128;
  const sampleCtx=sampleCanvas.getContext('2d');
  if(!backdropCtx||!sampleCtx)throw new Error('Could not prepare the lightweight background.');
  sampleCtx.imageSmoothingEnabled=true;sampleCtx.imageSmoothingQuality='high';
  const sourceWidth=media.videoWidth||width,sourceHeight=media.videoHeight||height;
  const sampleScale=Math.max(sampleCanvas.width/sourceWidth,sampleCanvas.height/sourceHeight);
  const sampleWidth=sampleCanvas.width/sampleScale,sampleHeight=sampleCanvas.height/sampleScale;
  sampleCtx.drawImage(media,(sourceWidth-sampleWidth)/2,(sourceHeight-sampleHeight)/2,sampleWidth,sampleHeight,0,0,sampleCanvas.width,sampleCanvas.height);
  backdropCtx.imageSmoothingEnabled=true;backdropCtx.imageSmoothingQuality='high';
  backdropCtx.fillStyle='#11101a';backdropCtx.fillRect(0,0,width,height);
  backdropCtx.save();backdropCtx.filter='blur(24px) saturate(1.18) brightness(.64)';backdropCtx.drawImage(sampleCanvas,0,0,width,height);backdropCtx.restore();
  const tone=backdropCtx.createLinearGradient(0,0,0,height);tone.addColorStop(0,'rgba(13,10,24,.13)');tone.addColorStop(.52,'rgba(10,8,18,.21)');tone.addColorStop(1,'rgba(8,7,15,.36)');backdropCtx.fillStyle=tone;backdropCtx.fillRect(0,0,width,height);
  // Follow presented video frames where supported to reduce visual/audio timing drift.
  draw(performance.now());
  // Emit data every second rather than holding one large recording chunk.
  recorder.start(1000);if(audioContext&&audioContext.state==='suspended')await audioContext.resume();await media.play();
  status.textContent='Exporting '+chosen.ext.toUpperCase()+' locally… 0%'+(audioTracks.length?'':' • source has no audio track');
  await new Promise((resolve,reject)=>{
   let done=false;const maxWait=Math.max(60000,clipSeconds*3500);
   const timer=setTimeout(()=>finish(new Error('Export took too long. Try again with a shorter clip or close other heavy tabs.')),maxWait);
   const finish=error=>{if(done)return;done=true;clearTimeout(timer);media.removeEventListener('timeupdate',check);media.removeEventListener('ended',check);cancelCurrentExport=null;error?reject(error):resolve();};
   cancelCurrentExport=()=>{media.pause();finish(new Error('Export cancelled. You can safely retry this Short.'));};
   const check=()=>{const progress=Math.min(100,Math.max(0,((media.currentTime-start)/clipSeconds)*100));status.textContent='Exporting '+chosen.ext.toUpperCase()+' locally… '+Math.round(progress)+'%';if(media.currentTime>=end-.05||media.ended)finish();};
   media.addEventListener('timeupdate',check);media.addEventListener('ended',check);check();
  });
  media.pause();finished=true;cancelAnimationFrame(raf);
  if(recorder.state!=='inactive')recorder.stop();
  const blob=await recorded;
  if(blob.size<10000)throw new Error('The exported video was empty. Please retry this highlight.');
  status.textContent='Finalizing and checking video timestamps locally…';
  const finalized=await finalizeVideoExport(blob,{duration:clipSeconds,fps:24,width:540,height:960,format:'mp4',hasAudio:audioTracks.length>0,filename:'TrivexaAI-Short-'+(index+1)+'.mp4'});
  const finalBlob=finalized.blob,downloadUrl=URL.createObjectURL(finalBlob);downloadUrls.add(downloadUrl);const link=document.createElement('a');
  link.className='clip-download';link.href=downloadUrl;link.download=finalized.filename;
  link.textContent='⬇ Download MP4 Short ('+(finalBlob.size/1024/1024).toFixed(1)+' MB)';
  status.replaceWith(link);
  const doneNote=document.createElement('div');doneNote.className='clip-status';
  doneNote.textContent='Ready • 9:16 vertical • MP4 • timestamps and duration verified'+(currentProject.subtitles?' • subtitles':'');
  link.insertAdjacentElement('afterend',doneNote);cancelButton.remove();button.textContent='Create again';
  return true;
 }catch(e){
  cancelButton.remove();status.textContent=e.message||'Could not export this Short.';status.style.color='#ffc2cf';button.textContent='Retry creating Short';
  return false;
 }finally{
  finished=true;cancelCurrentExport=null;cancelButton.remove();cancelAnimationFrame(raf);
  if(recorder&&recorder.state!=='inactive'){try{recorder.stop();}catch(e){}}
  if(canvasStream)canvasStream.getTracks().forEach(t=>t.stop());
  if(audioDestination)audioDestination.stream.getTracks().forEach(t=>t.stop());
  if(media){media.pause();media.removeAttribute('src');media.load();}
  if(audioContext){try{await audioContext.close();}catch(e){}}
  if(mediaUrl){try{URL.revokeObjectURL(mediaUrl);}catch(e){}}
  button.disabled=false;exportBusy=false;
 }
}

const FACECAM_DEFAULTS={x:2,y:7,w:96,h:40,outputWidth:96,outputTop:7};const SOURCE_BOX_DEFAULTS={main:{x:0,y:0,w:100,h:100},facecam:{x:2,y:7,w:96,h:40}};let sourceBoxes={main:{...SOURCE_BOX_DEFAULTS.main},facecam:{...SOURCE_BOX_DEFAULTS.facecam}},sourceBoxMode="main",sourceBoxDrawing=false,sourceBoxOrigin=null,sourceBoxStart=null;
function getFacecamCropSettings(){
 const keys={x:'facecamX',y:'facecamY',w:'facecamW',h:'facecamH',outputWidth:'facecamOutputWidth',outputTop:'facecamOutputTop'};
 const values={};
 Object.entries(keys).forEach(([key,id])=>{const el=$(id);values[key]=el?Number(el.value):FACECAM_DEFAULTS[key];});
 return values;
}
function setFacecamCropSettings(settings={}){
 const keys={x:'facecamX',y:'facecamY',w:'facecamW',h:'facecamH',outputWidth:'facecamOutputWidth',outputTop:'facecamOutputTop'};
 Object.entries(keys).forEach(([key,id])=>{const el=$(id);if(el)el.value=String(settings[key]??FACECAM_DEFAULTS[key]);});
 updateFacecamCropLabels();
}
let facecamPreviewRaf=0;
function drawSourceSelection(){const c=$('sourceSelectCanvas'),v=$('player');if(!c||!v.videoWidth)return;if($('videoLayout').value!=='facecam-gameplay'){c.width=1;c.height=1;return;}const d=window.devicePixelRatio||1,w=v.clientWidth,h=v.clientHeight,z=Math.min(w/v.videoWidth,h/v.videoHeight),dw=v.videoWidth*z,dh=v.videoHeight*z,ox=(w-dw)/2,oy=(h-dh)/2;c.style.left=v.offsetLeft+'px';c.style.top=v.offsetTop+'px';c.style.width=w+'px';c.style.height=h+'px';c.width=w*d;c.height=h*d;const x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);x.save();x.scale(d,d);[['main','#65e6a6','MAIN VIDEO'],['facecam','#e5a4ff','FACECAM']].forEach(([k,col,t])=>{const b=sourceBoxes[k],bx=ox+dw*b.x/100,by=oy+dh*b.y/100,bw=dw*b.w/100,bh=dh*b.h/100;x.fillStyle=col+'22';x.strokeStyle=col;x.lineWidth=2;x.setLineDash(k===sourceBoxMode?[6,4]:[]);x.fillRect(bx,by,bw,bh);x.strokeRect(bx,by,bw,bh);x.setLineDash([]);x.fillStyle=col;x.font='bold 12px Arial';x.fillText(t,bx+5,Math.max(14,by+16));});if(sourceBoxDrawing&&sourceBoxStart){x.strokeStyle='#fff';x.setLineDash([5,4]);x.strokeRect(...sourceBoxStart);}x.restore();}
function srcPoint(e){const v=$('player'),r=v.getBoundingClientRect(),z=Math.min(r.width/v.videoWidth,r.height/v.videoHeight),dw=v.videoWidth*z,dh=v.videoHeight*z;return{x:Math.max(0,Math.min(100,(e.clientX-r.left-(r.width-dw)/2)/dw*100)),y:Math.max(0,Math.min(100,(e.clientY-r.top-(r.height-dh)/2)/dh*100))};}
function setSourceBoxMode(m){sourceBoxMode=m;$('selectMainBox').classList.toggle('active',m==='main');$('selectFacecamBox').classList.toggle('active',m==='facecam');$('sourceEditorNote').textContent=m==='main'?'Draw around gameplay only; exclude the facecam.':'Draw around the facecam area to separate it.';$('sourceSelectStage').classList.add('selecting');}
function deselectSourceBox(){sourceBoxDrawing=false;sourceBoxOrigin=null;sourceBoxStart=null;$('sourceSelectStage').classList.remove('selecting');$('selectMainBox').classList.remove('active');$('selectFacecamBox').classList.remove('active');$('sourceEditorNote').textContent='Selection tools are off. Play the video or continue with the next settings.';drawSourceSelection();}
function updateSourcePlaybackButton(){const b=$('toggleSourcePlayback');if(b)b.textContent=player.paused?'▶ Play video':'❚❚ Pause video';}
function attachSourceBoxEditor(){const c=$('sourceSelectCanvas');$('toggleSourcePlayback').onclick=()=>{if(player.paused)player.play().catch(()=>{});else player.pause();updateSourcePlaybackButton();};player.addEventListener('play',updateSourcePlaybackButton);player.addEventListener('pause',updateSourcePlaybackButton);$('selectMainBox').onclick=()=>{if(sourceBoxMode==='main'&&$('sourceSelectStage').classList.contains('selecting'))deselectSourceBox();else setSourceBoxMode('main');};$('selectFacecamBox').onclick=()=>{if(sourceBoxMode==='facecam'&&$('sourceSelectStage').classList.contains('selecting'))deselectSourceBox();else setSourceBoxMode('facecam');};$('deselectSourceBox').onclick=deselectSourceBox;$('clearSourceBoxes').onclick=()=>{sourceBoxes={main:{x:0,y:0,w:100,h:100},facecam:{x:2,y:7,w:96,h:40}};setSourceBoxMode('main');drawSourceSelection();};c.addEventListener('pointerdown',e=>{if(!$('sourceSelectStage').classList.contains('selecting')||!player.videoWidth)return;sourceBoxOrigin=srcPoint(e);sourceBoxDrawing=true;c.setPointerCapture(e.pointerId);});c.addEventListener('pointermove',e=>{if(!sourceBoxDrawing)return;const p=srcPoint(e),o=sourceBoxOrigin,v=player,w=v.clientWidth,h=v.clientHeight,z=Math.min(w/v.videoWidth,h/v.videoHeight),dw=v.videoWidth*z,dh=v.videoHeight*z;sourceBoxStart=[(w-dw)/2+Math.min(o.x,p.x)*dw/100,(h-dh)/2+Math.min(o.y,p.y)*dh/100,Math.abs(p.x-o.x)*dw/100,Math.abs(p.y-o.y)*dh/100];drawSourceSelection();});c.addEventListener('pointerup',e=>{if(!sourceBoxDrawing)return;const p=srcPoint(e),o=sourceBoxOrigin,b={x:Math.min(o.x,p.x),y:Math.min(o.y,p.y),w:Math.abs(p.x-o.x),h:Math.abs(p.y-o.y)};sourceBoxDrawing=false;sourceBoxStart=null;sourceBoxOrigin=null;if(b.w<3||b.h<3)return;sourceBoxes[sourceBoxMode]=b;drawSourceSelection();if(currentProject&&selected){currentProject.sourceBoxes=sourceBoxes;dbPut(currentProject).catch(()=>{});}if(sourceBoxMode==='main')setSourceBoxMode('facecam');else{$('sourceSelectStage').classList.remove('selecting');$('sourceEditorNote').textContent='Both boxes selected. Review the vertical preview.';}});}
function updateFacecamPreview(){
 const canvas=$('facecamPreviewCanvas'),empty=$('facecamPreviewEmpty');
 if(!canvas)return;
 const ctx=canvas.getContext('2d'),width=canvas.width,height=canvas.height;
 if(!selected||!player.videoWidth||!player.videoHeight){ctx.fillStyle='#090713';ctx.fillRect(0,0,width,height);if(empty)empty.hidden=false;return;}
 if(empty)empty.hidden=true;
 const vw=player.videoWidth,vh=player.videoHeight;
 ctx.fillStyle='#090713';ctx.fillRect(0,0,width,height);
 const fitScale=Math.min(width/vw,height/vh),fitW=vw*fitScale,fitH=vh*fitScale,fitX=(width-fitW)/2,fitY=(height-fitH)/2;
 ctx.save();ctx.filter='blur(13px) brightness(.42) saturate(1.1)';ctx.drawImage(player,0,0,vw,vh,-18,-18,width+36,height+36);ctx.restore();
 ctx.save();ctx.filter='contrast(1.035) saturate(1.04)';const mb=(currentProject?.sourceBoxes||sourceBoxes).main;let mx=mb.x/100*vw,my=mb.y/100*vh,mw=mb.w/100*vw,mh=mb.h/100*vh;const ar=width/height;if(mw/mh>ar)mw=mh*ar;else{const nh=mw/ar;my+=(mh-nh)/2;mh=nh;}ctx.drawImage(player,mx,my,mw,mh,0,0,width,height);ctx.restore();
 const crop=getFacecamCropSettings(),fb=(currentProject?.sourceBoxes||sourceBoxes).facecam;
 const sx=Math.min(vw,Math.max(0,fb.x/100*vw)),sy=Math.min(vh,Math.max(0,fb.y/100*vh));
 const sw=Math.max(1,Math.min(vw-sx,fb.w/100*vw)),sh=Math.max(1,Math.min(vh-sy,fb.h/100*vh));
 let overlayW=width*Math.max(.45,Math.min(1,crop.outputWidth/100)),overlayH=overlayW/(sw/sh);
 const maxOverlayH=height*.43;if(overlayH>maxOverlayH){overlayW*=maxOverlayH/overlayH;overlayH=maxOverlayH;}
 const overlayX=(width-overlayW)/2,overlayY=height*Math.max(0,Math.min(.35,crop.outputTop/100)),radius=Math.min(22,overlayW*.035);
 ctx.save();ctx.shadowColor='rgba(0,0,0,.72)';ctx.shadowBlur=12;ctx.shadowOffsetY=4;ctx.fillStyle='#090812';ctx.beginPath();ctx.roundRect(overlayX-3,overlayY-3,overlayW+6,overlayH+6,radius+3);ctx.fill();ctx.restore();
 ctx.save();ctx.beginPath();ctx.roundRect(overlayX,overlayY,overlayW,overlayH,radius);ctx.clip();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(player,sx,sy,sw,sh,overlayX,overlayY,overlayW,overlayH);ctx.restore();
 if($('subtitles')?.checked){
  const seg=(currentProject?.transcript||[]).find(x=>player.currentTime>=x.start&&player.currentTime<=x.end&&x.text);
  if(seg){const capTop=Math.min(height-75,overlayY+overlayH+10),capH=Math.max(75,height-capTop);ctx.save();ctx.beginPath();ctx.rect(0,capTop,width,capH);ctx.clip();ctx.translate(0,capTop);drawStyledSubtitles(ctx,String(seg.text).trim().slice(0,100),width,capH,$('captionStyle')?.value||'classic',$('captionPosition')?.value||'bottom',$('captionSize')?.value||'medium');ctx.restore();}
 }
}
function startFacecamPreviewLoop(){
 if(facecamPreviewRaf)cancelAnimationFrame(facecamPreviewRaf);
 const tick=()=>{updateFacecamPreview();if(!player.paused&&!player.ended)facecamPreviewRaf=requestAnimationFrame(tick);else facecamPreviewRaf=0;};
 tick();
}
function updateFacecamCropLabels(){
 ['facecamX','facecamY','facecamW','facecamH','facecamOutputWidth','facecamOutputTop'].forEach(id=>{const input=$(id),output=$(id+'Value');if(input&&output)output.textContent=input.value+'%';});
 const panel=$('facecamControls');if(panel)panel.hidden=$('videoLayout').value!=='facecam-gameplay';if($('videoLayout').value==='facecam-gameplay')updateFacecamPreview();
}
function updateCaptionStyleSample(){
 const sample=$('captionStyleSample');if(!sample)return;
 sample.dataset.style=$('captionStyle').value||'classic';
 sample.dataset.position=$('captionPosition').value||'bottom';
 sample.dataset.size=$('captionSize').value||'medium';
}
function drawStyledSubtitles(ctx,text,width,height,style,position='bottom',size='medium'){
 const lines=[];
 const presets={
  classic:{font:'800 27px Arial',line:36,padX:17,padY:13,bg:'rgba(12,8,24,.88)',fg:'#ffffff',radius:13,stroke:null,shadow:'rgba(0,0,0,.35)',shadowBlur:8},
  bold:{font:'900 34px Arial',line:41,padX:13,padY:10,bg:null,fg:'#ffffff',radius:8,stroke:'#21152f',strokeWidth:1.5,shadow:'#000000',shadowBlur:11},
  neon:{font:'900 29px Arial',line:37,padX:17,padY:13,bg:'rgba(19,10,37,.94)',fg:'#f8edff',radius:14,stroke:'#b98aff',strokeWidth:1.2,shadow:'#a76bff',shadowBlur:18},
  minimal:{font:'900 30px Arial',line:38,padX:8,padY:7,bg:null,fg:'#ffffff',radius:0,stroke:'#100b18',strokeWidth:3,shadow:'#000000',shadowBlur:12},
  highlight:{font:'900 29px Arial',line:37,padX:15,padY:11,bg:'#f5d84f',fg:'#171020',radius:7,stroke:null,shadow:'rgba(0,0,0,.45)',shadowBlur:8},
  glass:{font:'800 28px Arial',line:37,padX:19,padY:14,bg:'rgba(20,43,67,.91)',fg:'#f4faff',radius:16,stroke:'#9ac9ed',strokeWidth:1,shadow:'#071a2b',shadowBlur:12},
  coral:{font:'900 30px Arial',line:38,padX:17,padY:12,bg:'#f05f61',fg:'#ffffff',radius:9,stroke:'#ffd0c8',strokeWidth:1,shadow:'#6e2028',shadowBlur:10},
  mint:{font:'900 29px Arial',line:37,padX:16,padY:11,bg:'#a8f0d0',fg:'#102c27',radius:6,stroke:'#e1fff1',strokeWidth:1,shadow:'#174b3e',shadowBlur:7},
  cinema:{font:'800 28px Arial',line:37,padX:18,padY:13,bg:'rgba(5,7,12,.94)',fg:'#ffffff',radius:3,stroke:null,shadow:'#000000',shadowBlur:9,fullWidth:true,border:'#ffffff45'},
  gradient:{font:'900 29px Arial',line:37,padX:18,padY:12,bg:['#6d42dc','#d64f9b'],fg:'#ffffff',radius:12,stroke:'#ffffff',strokeWidth:.7,shadow:'#35104f',shadowBlur:13}
 };
 const p=presets[style]||presets.classic,scale=size==='small'?.82:size==='large'?1.18:1;
 ctx.save();ctx.font=p.font.replace(/(\d+(?:\.\d+)?)px/,(_,n)=>(Number(n)*scale).toFixed(1)+'px');
 const lineHeight=p.line*scale,padX=p.padX*scale,padY=p.padY*scale,shadowBlur=(p.shadowBlur||0)*scale;
 let line='';
 for(const word of String(text||'').split(/\s+/)){
  const test=line?line+' '+word:word;
  if(ctx.measureText(test).width>width-64&&line){lines.push(line);line=word;}else line=test;
 }
 if(line)lines.push(line);
 const visible=lines.slice(-3);if(!visible.length){ctx.restore();return;}
 const lineWidths=visible.map(t=>ctx.measureText(t).width),boxW=Math.min(width-28,Math.max(...lineWidths)+padX*2);
 const boxH=visible.length*lineHeight+padY*2,x=(width-boxW)/2,safeTop=88,safeBottom=112;
 const y=position==='top'?safeTop:position==='center'?(height-boxH)/2:height-safeBottom-boxH;
 if(shadowBlur){ctx.shadowColor=p.shadow;ctx.shadowBlur=shadowBlur;}
 if(p.fullWidth){ctx.fillStyle=p.bg;ctx.fillRect(0,y,width,boxH);if(p.border){ctx.strokeStyle=p.border;ctx.lineWidth=1;ctx.strokeRect(0,y,width,boxH);}}
 else if(p.bg){
  if(Array.isArray(p.bg)){const grad=ctx.createLinearGradient(x,y,x+boxW,y+boxH);grad.addColorStop(0,p.bg[0]);grad.addColorStop(1,p.bg[1]);ctx.fillStyle=grad;}
  else ctx.fillStyle=p.bg;
  ctx.beginPath();ctx.roundRect(x,y,boxW,boxH,p.radius*scale);ctx.fill();
 }
 ctx.shadowBlur=0;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
 visible.forEach((t,i)=>{
  const ty=y+padY+lineHeight*(i+.5);
  if(p.stroke){ctx.lineWidth=(p.strokeWidth||1)*scale;ctx.strokeStyle=p.stroke;ctx.strokeText(t,width/2,ty,boxW-padX*2);}
  ctx.fillStyle=p.fg;ctx.fillText(t,width/2,ty,boxW-padX*2);
 });
 ctx.restore();
}
async function saveCaptionLayoutSettings(){
 updateCaptionStyleSample();
 if(!currentProject||!selected)return;
 try{
  currentProject.captionStyle=$('captionStyle').value||'classic';
  currentProject.captionPosition=$('captionPosition').value||'bottom';
  currentProject.captionSize=$('captionSize').value||'medium';
  currentProject.updated=Date.now();await dbPut(currentProject);await renderRecent();
  showStatus('Caption style, position and size saved. They will be used in your next export.');
 }catch(e){showStatus('Caption settings could not be auto-saved. Please use Save Project.',true);}
}
['captionStyle','captionPosition','captionSize'].forEach(id=>$(id).addEventListener('change',saveCaptionLayoutSettings));
function saveFacecamSettings(){updateFacecamCropLabels();if(!currentProject||!selected)return;try{currentProject.facecamCrop=getFacecamCropSettings();currentProject.updated=Date.now();dbPut(currentProject).then(renderRecent).then(()=>showStatus('Facecam overlay settings saved.'));}catch(e){showStatus('Facecam settings could not be saved. Please use Save Project.',true);}}
['facecamX','facecamY','facecamW','facecamH','facecamOutputWidth','facecamOutputTop'].forEach(id=>$(id).addEventListener('input',updateFacecamCropLabels));
['facecamX','facecamY','facecamW','facecamH','facecamOutputWidth','facecamOutputTop'].forEach(id=>$(id).addEventListener('change',saveFacecamSettings));
$('videoLayout').addEventListener('change',()=>{updateFacecamCropLabels();if(currentProject&&selected){currentProject.videoLayout=$('videoLayout').value;currentProject.facecamCrop=getFacecamCropSettings();currentProject.updated=Date.now();dbPut(currentProject).then(renderRecent).then(()=>showStatus('Video layout saved.'));}});
setFacecamCropSettings();if(currentProject?.sourceBoxes)sourceBoxes=currentProject.sourceBoxes;attachSourceBoxEditor();
player.addEventListener('loadedmetadata',()=>{updateFacecamPreview();drawSourceSelection();});
player.addEventListener('loadeddata',()=>{updateFacecamPreview();drawSourceSelection();});
player.addEventListener('seeked',updateFacecamPreview);
player.addEventListener('timeupdate',updateFacecamPreview);
player.addEventListener('play',startFacecamPreviewLoop);
player.addEventListener('pause',updateFacecamPreview);
window.addEventListener('resize',()=>{updateFacecamPreview();drawSourceSelection();});

['count','length','videoLayout','language','subtitles'].forEach(id=>$(id).addEventListener('change',async()=>{if(!currentProject||!selected)return;try{currentProject.count=Number($('count').value);currentProject.length=$('length').value;currentProject.videoLayout=$('videoLayout').value||'standard';currentProject.language=$('language').value;currentProject.subtitles=$('subtitles').checked;currentProject.updated=Date.now();await dbPut(currentProject);await renderRecent();showStatus('Project settings auto-saved.');}catch(e){showStatus('Settings could not be auto-saved. Please use Save Project.',true);}}));
function updateCaptionPreferencesVisibility(){const enabled=$('subtitles').checked,panel=$('captionPreferences');panel.hidden=!enabled;panel.setAttribute('aria-hidden',String(!enabled));}
updateCaptionPreferencesVisibility();
$('subtitles').addEventListener('change',updateCaptionPreferencesVisibility);
updateCaptionStyleSample();
$('findHighlights').onclick=findHighlights;
$('transcribe').onclick=async()=>{
 if(transcriptBusy)return;
 if(!selected||!previewReady){setAnalysis('Please choose a video and wait until its preview is ready before transcribing.',0,true);return;}
 if(!currentProject){try{currentProject=makeProject();await dbPut(currentProject);await renderRecent();}catch(e){setAnalysis(e.message||'Please save the project first.',0,true);return;}}
 let audioContext=null,media=null,checkpoint=null,total=0;
 const button=$('transcribe');transcriptBusy=true;button.disabled=true;$('findHighlights').disabled=true;button.textContent='Transcribing…';player.pause();
 try{
  await authReady;
  if(!auth?.currentUser)throw new Error('Please sign in to your TrivexaAI account first. Open the main TrivexaAI website, sign in, then return here.');
  const token=await auth.currentUser.getIdToken();
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass||!window.MediaRecorder||typeof MediaRecorder.isTypeSupported!=='function')throw new Error('Audio transcription needs the latest Chrome or Edge browser.');
  const mimeType=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mimeType)throw new Error('This browser cannot record audio for transcription. Use the latest Chrome or Edge.');
  media=document.createElement('video');media.preload='auto';media.playsInline=true;media.src=previewUrl||URL.createObjectURL(selected);
  await waitForMetadata(media);
  const totalDuration=Number(media.duration)||currentProject.duration;
  if(!Number.isFinite(totalDuration)||totalDuration<1)throw new Error('The video duration could not be read.');
  if(totalDuration>3600)throw new Error('For this first version, videos must be 60 minutes or shorter.');
  const chunkSeconds=30;total=Math.ceil(totalDuration/chunkSeconds);const lang=languageCode();
  const checkpointKey=[selected.name,selected.size,selected.lastModified||0,Math.round(totalDuration*1000),lang||'auto',chunkSeconds,mimeType].join('|');
  checkpoint=await dbCheckpointGet(currentProject.id);
  if(!checkpoint||checkpoint.key!==checkpointKey||checkpoint.total!==total){
   checkpoint={projectId:currentProject.id,key:checkpointKey,total,chunkSeconds,language:lang||'auto',completed:[],segments:[],updated:Date.now()};
   await dbCheckpointPut(checkpoint);
  }
  if(!Array.isArray(checkpoint.completed))checkpoint.completed=[];
  if(!Array.isArray(checkpoint.segments))checkpoint.segments=[];
  const completed=new Set(checkpoint.completed.map(Number));
  renderTranscript(checkpoint.segments);
  const source=(() => {audioContext=new AudioContextClass();const mediaSource=audioContext.createMediaElementSource(media),destination=audioContext.createMediaStreamDestination();mediaSource.connect(destination);return destination.stream;})();
  await audioContext.resume();
  for(let i=0;i<total;i++){
   if(completed.has(i)){setAnalysis('Resuming — section '+(i+1)+' of '+total+' is already saved.',completed.size/total*100);continue;}
   const start=i*chunkSeconds,end=Math.min(totalDuration,start+chunkSeconds);
   setAnalysis('Preparing audio section '+(i+1)+' of '+total+'…',completed.size/total*100);
   const blob=await recordChunk(media,source,start,end,mimeType);
   if(blob.size<700){
    completed.add(i);checkpoint.completed=Array.from(completed).sort((a,b)=>a-b);checkpoint.updated=Date.now();await dbCheckpointPut(checkpoint);
    setAnalysis('Section '+(i+1)+' of '+total+' contains no usable audio. Progress saved.',completed.size/total*100);continue;
   }
   setAnalysis('AI is transcribing section '+(i+1)+' of '+total+'…',completed.size/total*100);
   const result=await sendTranscription(blob,blob.type||mimeType,lang,token,(nextAttempt,maxAttempts,waitMs)=>setAnalysis('Connection hiccup. Retrying section '+(i+1)+' of '+total+' (attempt '+nextAttempt+' of '+maxAttempts+')…',completed.size/total*100));
   const sectionSegments=[];
   if(Array.isArray(result.segments))result.segments.forEach(s=>{
    const localStart=Math.max(0,Math.min(totalDuration,start+(Number(s.start)||0)));
    const localEnd=Math.max(localStart,Math.min(totalDuration,start+(Number(s.end)||0)));
    const segmentText=String(s.text||'').replace(/\s+/g,' ').trim();
    if(segmentText&&localEnd-localStart>=.08)sectionSegments.push({start:localStart,end:localEnd,text:segmentText});
   });
   checkpoint.segments.push(...sectionSegments);
   completed.add(i);checkpoint.completed=Array.from(completed).sort((a,b)=>a-b);checkpoint.updated=Date.now();
   await dbCheckpointPut(checkpoint);
   renderTranscript(checkpoint.segments);
   setAnalysis('Section '+(i+1)+' of '+total+' completed and saved on this device.',completed.size/total*100);
   if(i<total-1)await new Promise(resolve=>setTimeout(resolve,350));
  }
  if(!checkpoint.segments.length)throw new Error('No speech was detected. Check that the video has clear spoken audio.');
  checkpoint.segments.sort((a,b)=>a.start-b.start);
  currentProject.transcript=checkpoint.segments;
  currentProject.transcriptLanguage=lang||'auto';
  currentProject.transcriptComplete=true;
  currentProject.transcriptionKey=checkpointKey;
  currentProject.updated=Date.now();
  await dbPut(currentProject);
  try{await dbCheckpointDelete(currentProject.id);}catch(cleanupError){console.warn('Completed transcription checkpoint cleanup:',cleanupError);}
  renderTranscript(currentProject.transcript);
  $('findHighlights').disabled=false;
  await renderRecent();
  setAnalysis('Transcript ready — '+currentProject.transcript.length+' timestamped speech segments saved. You can now create your Shorts.',100);
  showStatus('Video transcript saved successfully on this device.');
 }catch(e){
  const finished=checkpoint&&Array.isArray(checkpoint.completed)?checkpoint.completed.length:0;
  if(checkpoint&&finished){renderTranscript(checkpoint.segments||[]);const percent=total?finished/total*100:0;setAnalysis((e.message||'Transcription stopped.')+' '+finished+' of '+total+' sections are saved. Press Generate transcript again to resume; completed sections will be skipped.',percent,true);}
  else setAnalysis(e.message||'Transcription failed. Please try again.',0,true);
 }finally{
  if(media){media.pause();media.removeAttribute('src');media.load();}
  if(audioContext){try{await audioContext.close();}catch(e){}}
  transcriptBusy=false;button.disabled=false;button.textContent='✦ Generate transcript';
 }
}
async function renderRecent(){try{const list=await dbAll();const root=$('recent');if(!list.length){root.innerHTML='<div class="empty">No saved projects yet. Choose a video, then save your first project.</div>';return;}root.replaceChildren();list.forEach(p=>{const row=document.createElement('div');row.className='project';const info=document.createElement('div');const title=document.createElement('strong');title.textContent=p.name;const meta=document.createElement('small');meta.textContent=p.count+' Shorts requested • '+fmt(p.duration)+' • '+(p.highlights?.length?p.highlights.length+' AI highlights':(p.transcript?.length?p.transcript.length+' transcript segments':'No transcript yet'))+' • Saved '+new Date(p.updated).toLocaleString();info.append(title,meta);const actions=document.createElement('div');actions.style.cssText='display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end';const load=document.createElement('button');load.className='clip-create';load.textContent=currentProject?.id===p.id?'Current project':'Resume';load.disabled=currentProject?.id===p.id;load.onclick=async()=>{try{await restoreProject(p);}catch(e){showStatus(e.message||'Could not restore this project.',true);}};const del=document.createElement('button');del.className='delete';del.textContent='Delete';del.onclick=async()=>{if(confirm('Delete this saved project and its local video?')){await dbDelete(p.id);if(currentProject?.id===p.id){currentProject=null;selected=null;}await renderRecent();}};actions.append(load,del);row.append(info,actions);root.append(row);});}catch(e){$('recent').innerHTML='<div class="empty">Local project storage is not available in this browser.</div>';}}
$('recoverLegacyProjects').addEventListener('click',async()=>{
 const uid=auth?.currentUser?.uid;if(!uid){showStatus('Please sign in before recovering older projects.',true);return;}
 const button=$('recoverLegacyProjects');button.disabled=true;
 try{
  const db=await dbOpen();
  const records=await new Promise((resolve,reject)=>{const req=db.transaction(STORE,'readonly').objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error||new Error('Could not inspect older projects.'));});
  db.close();
  const legacy=records.filter(item=>item&&!item.ownerUid);
  if(!legacy.length){showStatus('No unlinked older projects were found. Projects belonging to another account were left untouched.');return;}
  if(!confirm('Found '+legacy.length+' older project(s) with no account owner saved. Recover them into the currently signed-in account? Only continue if these projects are yours. Projects already linked to another account will not be changed.'))return;
  let recovered=0;
  for(const item of legacy){try{await dbPut(item);recovered++;}catch(error){}}
  await renderRecent();
  showStatus(recovered+' older project(s) linked to this account. Other accounts’ projects were not changed.');
 }catch(error){showStatus(error.message||'Older projects could not be recovered.',true);}
 finally{button.disabled=false;}
});
async function restoreCloudProject(projectData){
 const existing=await dbAll(),names=new Set(existing.map(item=>String(item.name||"").toLowerCase()));
 const base=String(projectData.name||"Untitled Shorts Project").replace(/[<>]/g,"").slice(0,100)||"Untitled Shorts Project";
 const stem=base+" (Restored)";let name=stem,index=2;while(names.has(name.toLowerCase()))name=stem+" "+index++;
 const restored=JSON.parse(JSON.stringify(projectData)),newId=crypto.randomUUID?crypto.randomUUID():("shorts_"+Date.now().toString(36)+"_"+Math.random().toString(36).slice(2,8)),now=Date.now();
 restored.id=newId;restored.ownerUid=auth.currentUser.uid;restored.name=name;restored.created=restored.created||now;restored.updated=now;delete restored.video;restored.mediaMissing=true;restored.mediaNote="The original source video is not included in the cloud backup. Select the same video again on this device to preview and continue editing.";
 await dbAdd(restored);await renderRecent();await restoreProject(restored);return{id:newId,name};
}
let shortsAccessChecking=false;
function setShortsGate(title,message,mode){
 const titleNode=$('shortsAccessTitle'),messageNode=$('shortsAccessStatus'),spinner=$('shortsAccessSpinner');
 const retry=$('shortsAccessRetry'),signIn=$('shortsAccessSignIn'),account=$('shortsAccessAccount');
 if(titleNode)titleNode.textContent=title;
 if(messageNode)messageNode.textContent=message;
 if(spinner)spinner.hidden=mode!=='checking';
 if(retry)retry.hidden=mode==='checking'||mode==='signin';
 if(signIn)signIn.hidden=mode!=='signin';
 if(account)account.hidden=mode!=='premium';
}
async function initializeShortsWorkspace(){
 if(shortsAccessChecking||window.__shortsAccessGranted===true)return;
 shortsAccessChecking=true;
 window.__shortsAccessGranted=false;
 document.body.classList.remove('access-granted');
 setShortsGate('Verifying Premium Access','Please wait while we securely verify your TrivexaAI account and workspace permissions.','checking');
 const retry=$('shortsAccessRetry');
 if(retry)retry.disabled=true;
 try{
  await authReady;
  if(!auth?.currentUser){
   setShortsGate('Sign In Required','Please sign in to your TrivexaAI account. Premium access will be checked after sign-in.','signin');
   return;
  }
  const access=await workerRequest({action:'shorts_workspace_access'});
  if(access?.allowed!==true)throw Object.assign(new Error('Premium access could not be confirmed for this account.'),{code:'ACCESS_NOT_CONFIRMED',status:403});
  window.__shortsAccessGranted=true;
  document.body.classList.add('access-granted');
  $('authState').textContent='Premium access verified';
  if(!cloudSyncMountPromise)cloudSyncMountPromise=import('../shared/cloud-project-sync.js').then(({mountCloudProjectSync})=>mountCloudProjectSync({tool:'shorts-maker',workerRequest,getCurrent:async()=>{const p=currentProject||(selected&&selectionReady?makeProject():null);return p?({id:p.id,name:p.name,projectData:{...p,video:undefined,mediaNote:'The original source video is stored only on this device. Select the same video again on another device.'}}):null;},restoreProject:restoreCloudProject})).catch(error=>{console.warn('Shorts cloud sync is unavailable:',error);});
  try{await renderRecent();}catch(error){console.warn('Could not load recent Shorts projects:',error);}
 }catch(error){
  console.warn('Shorts Premium access verification failed:',error);
  if(error?.status===403||error?.code==='ADVANCED_ACCESS_REQUIRED'||error?.code==='ACCESS_NOT_CONFIRMED'){
   setShortsGate('Premium Access Required','AI Shorts Maker is available to active accounts with approved Premium/Advanced Access. Request access from your Account page, then try again.','premium');
  }else{
   setShortsGate('Could Not Verify Access',error?.message||'The secure access check could not be completed. Check your connection and try again.','retry');
  }
 }finally{
  shortsAccessChecking=false;
  if(retry)retry.disabled=false;
 }
}
window.verifyShortsAccess=initializeShortsWorkspace;
$('shortsAccessRetry')?.addEventListener('click',initializeShortsWorkspace);
initializeShortsWorkspace();
window.addEventListener('pagehide',()=>{downloadUrls.forEach(url=>URL.revokeObjectURL(url));downloadUrls.clear();if(previewUrl)URL.revokeObjectURL(previewUrl);});
})();
