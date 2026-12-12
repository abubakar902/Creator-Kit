import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const html=read("poet-video-maker/index.html");
const css=read("poet-video-maker/studio.css");
const js=read("poet-video-maker/studio.js");
const docs=read("poet-video-maker/README.md");

test("studio shell includes core creator workspace regions",()=>{
 for(const id of ["workspace","stateScreen","templateGrid","templateSearch","categoryFilters","backgroundVideoInput","previewStage"])assert.ok(html.includes('id="'+id+'"'),id);
 for(const label of ["Templates","LIVE PREVIEW","Timeline","PROJECT DETAILS"])assert.ok(html.includes(label),label);
});

test("studio keeps the existing authenticated server access gate",()=>{
 assert.match(js,/getAccountProfile/);
 assert.match(js,/profile\?\.access\?\.videoStudio!==true/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|role\s*===/);
});

test("curated template library includes all five approved categories",()=>{
 for(const category of ["Sad","Romantic","Motivational","Nature","Dreamy"])assert.ok(js.includes('category:"'+category+'"'),category);
 assert.match(js,/templateSearch/);
 assert.match(js,/data-category/);
 assert.ok(html.includes('data-category="Cinematic"'));
 assert.match(js,/function renderTemplates/);
 assert.match(js,/function selectTemplate/);
});

test("custom video upload is local and validates format, size and duration",()=>{
 assert.match(html,/accept="video\/mp4,video\/webm,video\/quicktime,video\/ogg/);
 assert.match(js,/URL\.createObjectURL/);
 assert.match(js,/URL\.revokeObjectURL/);
 assert.match(js,/100\*1024\*1024/);
 assert.match(js,/video\.duration>120/);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|localStorage|sessionStorage/);
});

test("studio remains responsive and supports reduced motion",()=>{
 assert.match(css,/@media\(max-width:760px\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});

test("phase two documentation clearly distinguishes presets from actual video clips",()=>{
 assert.match(docs,/All 18 curated templates now load real moving video backgrounds/);
 assert.match(docs,/media bytes are not uploaded/);
 assert.match(html,/MP4 rendering|MP4 where supported|later phases|later tested phases/);
});

test("custom preview exposes playback controls and cleans pending object URLs",()=>{
 assert.match(html,/<video id="backgroundPreview"[^>]*controls/);
 assert.match(js,/video\.onloadedmetadata=null;video\.onloadeddata=null;video\.onerror=null/);
 assert.match(js,/URL\.revokeObjectURL\(url\)/);
});

test("Phase 3 typography editor exposes live text and styling controls",()=>{
 for(const id of ["typographyEditor","poemText","fontFamily","fontSize","textColor","textAlign","lineSpacing","letterSpacing","textOpacity","fontWeight","outlineEnabled","outlineColor","outlineWidth","shadowEnabled","shadowColor","shadowBlur","shadowOffsetY","glowEnabled","glowColor","glowIntensity","textPanel","panelColor","panelOpacity","panelRadius","textRotation","resetTypography","positionReadout"])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(js,/function setupTypography/);
 assert.match(js,/pointerdown/);
 assert.match(js,/pointermove/);
 assert.match(js,/URL\.createObjectURL/);
 assert.match(css,/\.typography-editor/);
 assert.match(css,/touch-action:none/);
});
test("typography uses device-local font stacks without external font services",()=>{
 assert.match(js,/Noto Nastaliq Urdu/);
 assert.doesNotMatch(html,/fonts\.googleapis|use\.typekit|@import/);
 assert.match(docs,/Device-installed font stacks/);
});

test("Phase 4 timeline supports independent timed text layers",()=>{
 for(const id of ["timelineEditor","projectDuration","playhead","timelinePlay","timelineStop","textLane","layerStart","layerEnd","layerDurationValue","deleteTextLayer"])assert.ok(html.includes('id="'+id+'"'),id);
 for(const feature of ["function setupTimeline","function renderTimeline","function renderTimelinePreview","function applyTypographyToLayer","timelineLayers","pointermove","requestAnimationFrame","clip-edge"])assert.ok(js.includes(feature),feature);
 assert.match(js,/function createTextLayer/);
 assert.match(js,/layer\.start=Math\.max/);
 assert.match(js,/layer\.end=Math\.max/);
 assert.match(css,/\.timeline-editor/);
 assert.match(css,/\.layer-clip/);
 assert.match(css,/@media\(max-width:760px\)/);
 assert.match(docs,/as many text layers as needed/);
});
test("Phase 4 preserves the Premium Projects gate and local-only media policy",()=>{
 assert.match(js,/profile\?\.access\?\.videoStudio!==true/);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|localStorage|sessionStorage/);
 assert.match(docs,/No Worker, D1, Firebase configuration/);
});


test("Phase 5 exposes independent per-layer entrance, exit and continuous animation controls",()=>{
 for(const id of ["animationNav","animationHeading","entranceAnimation","exitAnimation","loopAnimation","animationDirection","entranceDuration","exitDuration","animationDelay","animationSpeed"])assert.ok(html.includes('id="'+id+'"'),id);
 for(const feature of ["function applyLayerAnimation","layer.entrance","layer.exit","layer.loop","layer.delay","layer.speed","applyLayerAnimation(node,layer)"])assert.ok(js.includes(feature),feature);
 assert.match(js,/const activeDuration=Math.max\(0,duration-delay\)/);
 assert.match(js,/const exitStart=activeDuration-exitDuration/);
 for(const animation of ["typewriter","gentle-zoom","float","pulse"])assert.ok(js.includes(animation),animation);
 assert.match(css,/\.animation-inspector/);
 assert.match(docs,/Phase 5/);
});
test("hidden workspace and inactive preview stay hidden until authenticated setup completes",()=>{
 assert.match(css,/\[hidden\]\\?\{display:none!important\}/);
 assert.match(html,/<main class="workspace" id="workspace" hidden>/);
 assert.match(js,/previewCopy.*remove/);
});
test("Phase 5 keeps animation preview local and preserves the Premium Projects access gate",()=>{
 assert.match(js,/profile\?\.access\?\.videoStudio!==true/);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|localStorage|sessionStorage/);
 assert.match(docs,/does not require external libraries, APIs, fonts or paid services/);
});


test("guided workflow starts on template step and contains five distinct steps",()=>{
 assert.match(js,/function setupWizard\(\)/);
 assert.match(js,/setupWizard\(\);/);
 assert.match(js,/wizard-workspace/);
 assert.match(js,/setStep\(0\)/);
 assert.match(js,/Choose a background/);
 assert.match(js,/Write and style/);
 assert.match(js,/Add music \(optional\)/);
 assert.match(js,/Set timing/);
 assert.match(js,/Export your video/);
 assert.match(js,/profile\?\.access\?\.videoStudio!==true/);
});
test("audio upload remains local and optional, with volume control",()=>{
 assert.match(js,/poetAudioInput/);
 assert.match(js,/URL\.createObjectURL\(file\)/);
 assert.match(js,/URL\.revokeObjectURL\(audioUrl\)/);
 assert.match(js,/audioPreview\.volume/);
});
test("wizard exposes honest export limitation and local project settings save",()=>{
 assert.match(js,/Browser-native video renderer/);
 assert.match(js,/saveProjectSettings/);
 assert.match(js,/poet-video-project\.json/);
});

test("access verification has a bounded timeout before showing the editor",()=>{
 assert.match(js,/Promise\.race\(\[getAccountProfile\(\),new Promise/);
 assert.match(js,/Access verification timed out/);
});

test("local video renderer exports the canvas timeline with browser-supported formats",()=>{
 assert.match(js,/function paintExportFrame/);assert.match(js,/function renderAndDownload/);assert.match(js,/canvas\.captureStream\(fps\)/);assert.match(js,/new MediaRecorder\(stream/);assert.match(js,/MediaRecorder\.isTypeSupported/);assert.match(js,/timelineLayers/);assert.match(js,/audioDestination\.stream/);assert.match(js,/trivexaai-poetry-video/);assert.match(js,/video\.currentTime=0/);assert.match(js,/startVideoExport/);assert.match(js,/profile\?\.access\?\.videoStudio!==true/);assert.doesNotMatch(js,/fetch\(|XMLHttpRequest/);
});

test("typography has editable outline, weight, shadow, glow, panel and rotation controls",()=>{
 for(const id of ["fontWeight","outlineEnabled","outlineColor","outlineWidth","shadowEnabled","shadowColor","shadowBlur","shadowOffsetY","glowEnabled","glowColor","glowIntensity","panelColor","panelOpacity","panelRadius","textRotation"])assert.ok(html.includes('id="'+id+'"'),id);
 for(const feature of ["outlineEnabled","outlineColor","outlineWidth","fontWeight","shadowBlur","glowIntensity","panelOpacity","panelRadius","rotation"])assert.ok(js.includes(feature),feature);
 assert.match(js,/ctx\.strokeStyle=layer\.outlineColor/);
 assert.match(js,/ctx\.lineWidth=Number\(layer\.outlineWidth/);
 assert.match(js,/title\.style\.webkitTextStroke/);
 assert.match(js,/title\.style\.fontWeight/);
});
test("per-layer typography styling is loaded, previewed and included in local render",()=>{
 assert.match(js,/function applyTypographyToLayer/);
 assert.match(js,/const v=\{/);
 assert.match(js,/ctx\.rotate\(\(Number\(layer\.rotation\)/);
 assert.match(js,/layer\.panelColor/);
 assert.match(js,/layer\.glowColor/);
 assert.match(js,/layer\.shadowColor/);
});


test("template selection does not auto-create text or apply effects",()=>{
 assert.equal((js.match(/preset:\{fontKey:/g)||[]).length,18);
 assert.match(js,/function applyTemplateStylePreset\(item\)/);
 assert.match(js,/no text or effects are added automatically/);
 assert.match(js,/applyTemplateStylePreset\(item\)/);
 assert.match(js,/STYLE YOUR TEXT YOURSELF/);
 for(const key of ["fontKey","fontSize","outlineColor","outlineWidth","glowColor","glowIntensity","entrance","exit","loop","entranceDuration","exitDuration","x","y"])assert.match(js,new RegExp(key));
 assert.match(css,/\.template-preset-tag/);
});


test("public-domain moving horse footage is a curated template and is canvas-export guarded",()=>{
 assert.match(js,/id:"vintage-gallop"/);
 assert.match(js,/https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/1\/18\/Muybridge_race_horse\.webm/);
 assert.match(js,/footageLicense:"Public Domain Mark 1\.0"/);
 assert.match(js,/function loadTemplateFootage\(item\)/);
 assert.match(js,/video\.crossOrigin="anonymous"/);
 assert.match(js,/probeContext\.getImageData\(0,0,1,1\)/);
 assert.match(js,/activeTemplate\?\.footageUrl/);
 assert.match(js,/Background footage is not ready yet/);
 assert.match(js,/cross-origin restrictions/);
 assert.match(js,/REAL VIDEO · LICENSED/);
});

test("colourful Rainbow Falls footage is a CC0 cinematic template with canvas export protection",()=>{
 assert.match(js,/id:"rainbow-falls"/);
 assert.match(js,/https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/a\/a7\/V8\.webm/);
 assert.match(js,/footageLicense:"CC0 1\.0 Universal Public Domain Dedication"/);
 assert.match(js,/Rainbow over Murchison Falls National Park/);
 assert.match(js,/function loadTemplateFootage\(item\)/);
 assert.match(js,/probeContext\.getImageData\(0,0,1,1\)/);
 assert.match(js,/REAL VIDEO · LICENSED/);
});

test("Pink Horizon portrait beach footage is a CC0 cinematic template",()=>{
 assert.match(js,/id:"sunrise-beach"/);
 assert.match(js,/https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/e\/ee\/Sunrise_Glow_Over_Surf_Beach_with_Pink_Horizon_and_Vibrant_Sand_Tones\.webm/);
 assert.match(js,/footageDetails:"26 seconds · 1080 × 1920/);
 assert.match(js,/JaredMcKenzie/);
});
test("Golden Horizon sunset footage is a CC0 cinematic template",()=>{
 assert.match(js,/id:"sunset-gold"/);
 assert.match(js,/https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/2\/27\/Golden_sunset_filmed_in_January\.webm/);
 assert.match(js,/footageDetails:"37 seconds · 1920 × 1080/);
 assert.match(js,/Vicky Ponce/);
});

test("all fourteen curated templates use real licensed footage with source metadata",()=>{
 const ids=["vintage-gallop","rainbow-falls","sunrise-beach","sunset-gold","after-rain","midnight-window","golden-hour","rose-evening","new-beginnings","summit-light","quiet-places","ocean-breath","stardust","lavender-dream","cloud-drift","river-mirror","misty-river","river-stories"];
 for(const id of ids){
  const start=js.indexOf('id:"'+id+'"');
  assert.notEqual(start,-1,id);
  const end=js.indexOf("preset:{",start);
  const entry=js.slice(start,end);
  for(const field of ["footageUrl:","footageSource:","footageCreator:","footageLicense:","footageDetails:"])assert.ok(entry.includes(field),id+" "+field);
 }
 assert.equal((js.match(/footageUrl:/g)||[]).length,18);
 assert.match(js,/REAL VIDEO · LICENSED/);
 assert.match(js,/Licensed footage playing/);
 assert.match(js,/video\.crossOrigin="anonymous"/);
 assert.match(js,/probeContext\.getImageData\(0,0,1,1\)/);
});

test("live poetry preview renders each timeline text layer as an absolutely positioned stage overlay",()=>{
 assert.match(js,/node\.style\.position="absolute"/);
 assert.match(js,/title\.textContent=layer\.text\|\|"Your words appear here"/);
 assert.match(js,/node\.style\.display=.*layer\.start/);
 assert.match(css,/\.timeline-layer/);
 assert.match(js,/controls\.forEach\(id=>e\(id\)\.addEventListener/);
});

test("cinematic footage preview keeps one dedicated timeline text node and expanded device-local fonts",()=>{
 assert.match(js,/previewCopy.*remove/);
 assert.match(js,/node=document\.createElement/);
 assert.match(js,/node\.className="preview-copy timeline-layer"/);
 assert.match(js,/title\.textContent=layer\.text/);
 for(const id of ["playfair","cormorant","libre-baskerville","inter","montserrat","poppins","oswald","nastaliq","jameel","nafees","urdu-typesetting","naskh","amiri"])assert.ok(html.includes('value="'+id+'"'),id);
 assert.match(js,/const FONT_STACKS=/);
 assert.match(js,/function fontStackFor|const fontStackFor=/);
 assert.match(js,/fontStackFor\(layer\.fontKey\)/);
 assert.match(css,/\.type-studio-header/);
});
test("licensed video templates retain preview when canvas access is blocked and retry without CORS",()=>{
 assert.match(js,/video\.dataset\.canvasSafe="false"/);
 assert.match(js,/video\.removeAttribute\("crossorigin"\)/);
 assert.match(js,/Retrying this video in preview-only mode/);
 assert.match(js,/window\.setTimeout/);
 assert.match(js,/Video is ready\. Press Play background if it has not started moving/);
 assert.match(js,/This video format or source is not supported here/);
});
test("cinematic footage preview uses a dedicated single text layer and preserves visible poetry",()=>{
 assert.match(js,/node\.style\.zIndex="5"/);
 assert.match(js,/no text or effects are added automatically/);
 assert.doesNotMatch(js,/liveCopy\.classList\.add\("timeline-layer"\)/);
});
test("workflow heading and editor markup contain no visible escaped newline artifact",()=>{
 assert.match(js,/POET VIDEO MAKER/);
 assert.doesNotMatch(js,/POET VIDEO WORKFLOW/);
 assert.doesNotMatch(html,/\\\\n\s*<section class="timeline-editor"/);
});


test("cinematic template playback handles delayed readiness, stale selections and failed sources",()=>{
 assert.match(js,/const requestId=String\(\(Number\(video\.dataset\.loadRequest\)\|\|0\)\+1\)/);
 assert.match(js,/const isCurrent=\(\)=>video\.dataset\.loadRequest===requestId&&activeTemplate\?\.id===item\.id/);
 assert.match(js,/video\.oncanplay=\(\)=>startPlayback\(\)/);
 assert.match(js,/video\.onplaying=/);
 assert.match(js,/video\.onwaiting=/);
 assert.match(js,/video\.onstalled=/);
 assert.match(js,/video\.preload="auto"/);
 assert.match(js,/video\.autoplay=true/);
 assert.match(js,/retryWithoutCors\(\)/);
 assert.match(js,/setPlaybackButton\("ready"\)/);
});


test("preview exposes a direct user-gesture playback control for every selected background",()=>{
 assert.match(html,/id="previewPlaybackToggle"/);
 assert.match(js,/playbackToggle\?\.addEventListener\("click"/);
 assert.match(js,/await backgroundVideo\.play\(\)/);
 assert.match(js,/setPlaybackButton\("playing"\)/);
});


test("all 14 curated video templates use direct upload.wikimedia.org media URLs, not Commons redirect pages",()=>{
 const urls=[...js.matchAll(/footageUrl:"([^"]+)"/g)].map(match=>match[1]);
 assert.equal(urls.length,18);
 assert.ok(urls.every(url=>url.startsWith("https://upload.wikimedia.org/wikipedia/commons/")));
 assert.ok(urls.every(url=>!url.includes("Special:Redirect")));
 for(const id of ["after-rain","midnight-window","golden-hour","rose-evening","new-beginnings","summit-light","quiet-places","ocean-breath","stardust","lavender-dream"]){
  const entry=js.match(new RegExp('\\{id:"'+id+'"[\\s\\S]*?footageUrl:"([^"]+)"'));
  assert.ok(entry, id+" must keep its curated footage");
  assert.ok(entry[1].startsWith("https://upload.wikimedia.org/wikipedia/commons/"), id+" must use a direct media URL");
 }
});

test("Typography Studio owns text creation and allows unlimited text layers",()=>{assert.match(html,/id="addTextLayer"/);assert.match(html,/id="typographyLayerList"/);assert.match(js,/function createTextLayer/);assert.match(js,/let timelineLayers=\[\]/);assert.match(js,/e\("addTextLayer"\)\.addEventListener/);assert.match(js,/function updateTypographyLayerList/);});
test("new text layers start with all optional effects disabled",()=>{for(const p of ["outlineEnabled:false","shadowEnabled:false","glowEnabled:false","panel:false"])assert.ok(js.includes(p),p);assert.match(js,/no text or effects are added automatically/);});
test("Urdu and English font groups and adjustable panel controls are present",()=>{for(const id of ["playfair","cormorant","libre-baskerville","inter","montserrat","poppins","oswald","nastaliq","jameel","nafees","urdu-typesetting","naskh","amiri"])assert.ok(html.includes('value="'+id+'"'),id);for(const id of ["panelWidth","panelHeight","panelPaddingX","panelPaddingY","textPositionX","textPositionY"])assert.ok(html.includes('id="'+id+'"'),id);assert.match(js,/panelWidth/);assert.match(js,/panelHeight/);assert.match(js,/panelPaddingX/);assert.match(js,/panelPaddingY/);});

test("Timeline Studio exposes separate video, text and audio tracks with clip editing actions",()=>{
 for(const id of ["videoTrack","textLane","audioTrack","timelineSplit","timelineDeleteClip","timelineDuplicateClip","timelineUndo","timelineRedo","timelineZoom","selectedClipType"])assert.ok(html.includes('id="'+id+'"'),id);
 for(const feature of ["function splitSelectedClip","function deleteSelectedClip","function duplicateSelectedClip","function undoTimeline","function redoTimeline","videoSegments","audioSegments","sourceStart"])assert.ok(js.includes(feature),feature);
 assert.match(css,/\.timeline-track-row/);assert.match(css,/\.video-clip/);assert.match(css,/\.audio-clip/);
});
test("Timeline scrubbing follows selected video clips and animation is explicitly text-only",()=>{
 assert.match(js,/function syncVideoToTimeline/);assert.match(js,/function activeVideoSegment/);
 assert.match(html,/These settings animate the selected text only/);assert.match(html,/not the background video/);
 assert.match(js,/syncVideoToTimeline\(time,false\)/);assert.match(js,/function timelineSnapshot/);
});
test("Timeline video clip gaps are respected by local video export",()=>{
 assert.match(js,/activeVideoSegment\(time\)/);
 assert.match(js,/syncVideoToTimeline\(elapsed,true\)/);
 assert.match(js,/syncAudioToTimeline\(elapsed,audioPreview\)/);
 assert.match(js,/audioSegments.length/);
});


test("playhead line is draggable and updates split availability while scrubbing",()=>{
 assert.match(js,/function timelineLabelWidth/);
 assert.match(js,/function positionPlayheadLine/);
 assert.match(js,/line\.addEventListener\("pointerdown"/);
 assert.match(js,/window\.addEventListener\("pointermove"/);
 assert.match(js,/timelineScrubbing=true/);
 assert.match(js,/updateSplitAvailability\(\)/);
});
test("video, text and audio clips split at the current playhead without extending project length",()=>{
 assert.match(js,/function splitSelectedClip\(\)/);
 assert.match(js,/selectedClip\.type==="text"/);
 assert.match(js,/selectedClip\.type==="video"\?videoSegments:audioSegments/);
 assert.match(js,/sourceStart:clip\.sourceStart\+\(time-clip\.start\)\*speed/);
 assert.match(js,/updateProjectDuration\(\)/);
});
test("project length follows the final video clip and recalculates after edits",()=>{
 assert.match(js,/function updateProjectDuration\(\)/);
 assert.match(js,/const videoEnds=videoSegments\.map/);
 assert.match(js,/hasVideo\?Math\.max\(\.\.\.videoEnds\)/);
 assert.match(js,/updateProjectDuration\(\);renderTimeline\(\)/);
 assert.match(js,/durationInput\.readOnly=true/);
});
test("selected video clips expose slow-motion speeds and export uses the same source-time mapping",()=>{
 for(const speed of ["0.25","0.5","0.75","1.25","1.5","2"])assert.ok(html.includes('value="'+speed+'"'),speed);
 assert.match(html,/id="videoClipSpeed"/);
 assert.match(js,/clip\.speed=newSpeed/);
 assert.match(js,/video\.playbackRate=speed/);
 assert.match(js,/segment\.sourceStart\+Math\.max\(0,time-segment\.start\)\*speed/);
 assert.match(js,/syncVideoToTimeline\(elapsed,true\)/);
});


test("timeline clips share one row per track and selection is triggered on pointer down",()=>{
 assert.match(js,/const addClip=\(clip,type,track\)=>/);
 assert.match(js,/node\.addEventListener\("pointerdown",ev=>\{if\(type==="text"\)selectTextLayer\(clip\.id\);else selectMediaClip\(type,clip\.id\)/);
 assert.match(js,/track\.append\(node\)/);
 assert.doesNotMatch(js,/row\.className="layer-row"/);
});
test("video animation has its own intensity slider and is rendered in preview and export",()=>{
 assert.match(html,/id="videoMotionInspector"/);
 assert.match(html,/id="videoMotionAmount" type="range"/);
 assert.match(js,/function videoMotionAt\(/);
 assert.match(js,/video\.style\.transform=/);
 assert.match(js,/motion\.scale/);
 assert.match(js,/clip\.motionAmount=Number\(e\("videoMotionAmount"\)\.value\)/);
});
test("video, text and audio split clips remain in their respective shared lanes",()=>{
 assert.match(js,/timelineLayers\.forEach\(l=>addClip\(l,"text",lane\)\)/);
 assert.match(js,/videoSegments\.forEach\(c=>addClip\(c,"video",videoTrack\)\)/);
 assert.match(js,/audioSegments\.forEach\(c=>addClip\(c,"audio",audioTrack\)\)/);
 assert.match(js,/function splitSelectedClip\(\)/);
});


test("VerseMotion Studio branding and premium Typography Studio layout are present",()=>{
 assert.match(html,/<title>VerseMotion Studio/);
 assert.match(html,/STEP 2 · TYPOGRAPHY STUDIO/);
 assert.match(html,/type-main-column/);
 assert.match(html,/type-inspector-column/);
 assert.match(html,/Writing canvas/);
 assert.match(html,/Finishing effects/);
});
