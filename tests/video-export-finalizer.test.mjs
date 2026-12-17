import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const finalizer=read("shared/video-export-finalizer.js");
const shorts=read("shorts-maker/app.js");
const poet=read("poet-video-maker/studio.js");
const editor=read("video-studio/editor.js");
const localTools=read("video-studio/local-video-tools.js");

test("shared finalizer uses local FFmpeg and regenerates presentation timestamps",()=>{
 assert.match(finalizer,/finalizeVideoExport/);
 assert.match(finalizer,/\+genpts/);
 assert.match(finalizer,/-avoid_negative_ts/);
 assert.match(finalizer,/-fps_mode",\s*"cfr/);
 assert.match(finalizer,/libx264/);
 assert.match(finalizer,/aresample=async=1:first_pts=0/);
 assert.match(finalizer,/ffmpeg\.exec\(\["-v",\s*"warning",\s*"-i",\s*outputName/);
 assert.match(finalizer,/non-monotonically increasing dts/);
 assert.match(finalizer,/waitForVideoMetadata/);
});

test("finalizer refuses empty, oversized, invalid-duration and unverified exports",()=>{
 for(const message of ["temporary video recording is empty","up to 3 minutes","150 MB","duration does not match","could not be decoded"])assert.ok(finalizer.includes(message),message);
 assert.match(finalizer,/The download was stopped/);
});

test("Shorts Maker finalizes and verifies MP4 before offering a download",()=>{
 assert.match(shorts,/import \{finalizeVideoExport\} from "\.\.\/shared\/video-export-finalizer\.js"/);
 assert.match(shorts,/duration:clipSeconds,fps:24,width:540,height:960,format:'mp4'/);
 assert.match(shorts,/const finalBlob=finalized\.blob/);
 assert.match(shorts,/timestamps and duration verified/);
});

test("VerseMotion Studio finalizes both selected recording formats before download",()=>{
 assert.match(poet,/import \{finalizeVideoExport\} from "\.\.\/shared\/video-export-finalizer\.js"/);
 assert.match(poet,/recorder\.onstop=async/);
 assert.match(poet,/duration,fps,width,height,format:mime==="video\/mp4"\?"mp4":"webm"/);
 assert.match(poet,/duration and playback verified/);
});

test("Video Studio finalizes native and fallback recordings before exposing the download",()=>{
 assert.match(editor,/import \{finalizeVideoExport\} from "\.\.\/shared\/video-export-finalizer\.js"/);
 assert.match(editor,/const finalized=await finalizeVideoExport\(blob/);
 assert.match(editor,/hasAudio:mediaItems\.some/);
 assert.match(editor,/const finalBlob=finalized\.blob/);
 assert.match(editor,/lastExportBlob=finalBlob/);
});

test("Video Studio validates converted and reversed derived video files",()=>{
 assert.match(localTools,/async function verifyVideoOutput/);
 assert.match(localTools,/non-monotonically increasing dts\|non-monotonous dts/);
 assert.match(localTools,/await verifyVideoOutput\(ffmpeg,outputName,resultBlob,duration,logLines\)/);
 assert.match(localTools,/await verifyVideoOutput\(ffmpeg, outputName, blob, sourceDuration, logLines\)/);
});
