/* Shared local video export finalizer for TrivexaAI.
 * All media stays in the browser. Recorder output is decoded and re-encoded
 * with fresh timestamps before it is offered as a download.
 */
const FFMPEG_SCRIPT = "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/umd/ffmpeg.js";
const FFMPEG_CORE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";
let ffmpegPromise = null;

function appendFFmpegScript() {
  if (window.FFmpegWASM?.FFmpeg) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = [...document.scripts].find(item => item.src === FFMPEG_SCRIPT);
    if (!script) {
      script = document.createElement("script");
      script.src = FFMPEG_SCRIPT;
      script.async = true;
      document.head.append(script);
    }
    script.addEventListener("load", () => window.FFmpegWASM?.FFmpeg ? resolve() : reject(new Error("The local video finalizer did not load correctly.")), { once: true });
    script.addEventListener("error", () => reject(new Error("Could not load the free local video finalizer. Check your internet connection and retry.")), { once: true });
  });
}

async function loadFFmpeg() {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      await appendFFmpegScript();
      const instance = new window.FFmpegWASM.FFmpeg();
      const fetchBlobUrl = async (url, mime) => {
        const response = await fetch(url, { cache: "force-cache" });
        if (!response.ok) throw new Error("Could not download a required local video codec (" + response.status + ").");
        return URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: mime }));
      };
      const coreURL = await fetchBlobUrl(FFMPEG_CORE + "/ffmpeg-core.js", "text/javascript");
      const wasmURL = await fetchBlobUrl(FFMPEG_CORE + "/ffmpeg-core.wasm", "application/wasm");
      try {
        const classWorkerURL = new URL("./ffmpeg-worker-bootstrap.js", import.meta.url).href;
        await instance.load({ coreURL, wasmURL, classWorkerURL });
      } catch (error) {
        URL.revokeObjectURL(coreURL);
        URL.revokeObjectURL(wasmURL);
        throw error;
      }
      URL.revokeObjectURL(coreURL);
      URL.revokeObjectURL(wasmURL);
      return instance;
    })().catch(error => { ffmpegPromise = null; throw error; });
  }
  return ffmpegPromise;
}

function waitForVideoMetadata(blob, expectedDuration) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(blob);
    const timer = setTimeout(() => finish(new Error("The finalized video could not be verified. Please retry the export.")), 20000);
    const cleanup = () => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
    const finish = error => {
      cleanup();
      if (error) reject(error);
      else resolve({ duration: video.duration, width: video.videoWidth, height: video.videoHeight });
    };
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const actual = Number(video.duration);
      if (!Number.isFinite(actual) || actual <= 0) return finish(new Error("The finalized file has no valid video duration."));
      if (expectedDuration > 0 && Math.abs(actual - expectedDuration) > Math.max(0.8, expectedDuration * 0.025)) {
        return finish(new Error("The finalized video duration does not match the timeline. The download was stopped to prevent a broken file."));
      }
      if (!video.videoWidth || !video.videoHeight) return finish(new Error("The finalized video has invalid frame dimensions."));
      const metadata = { duration: actual, width: video.videoWidth, height: video.videoHeight };
      cleanup();
      resolve(metadata);
    };
    video.onerror = () => finish(new Error("The exported file could not be decoded by this browser. The download was stopped."));
    video.src = url;
    video.load();
  });
}

export async function finalizeVideoExport(blob, options = {}) {
  if (!(blob instanceof Blob) || blob.size < 1000) throw new Error("The temporary video recording is empty.");
  const duration = Number(options.duration) || 0;
  const fps = Math.max(15, Math.min(60, Math.round(Number(options.fps) || 30)));
  const width = Math.max(1, Math.round(Number(options.width) || 1280));
  const height = Math.max(1, Math.round(Number(options.height) || 720));
  const format = options.format === "webm" ? "webm" : "mp4";
  if (!(duration > 0 && duration <= 180)) throw new Error("Video finalization supports timelines up to 3 minutes.");
  if (Math.max(width, height) > 1920) throw new Error("Video finalization supports up to 1080p.");
  if (blob.size > 150 * 1024 * 1024) throw new Error("The temporary video exceeds the 150 MB local finalization limit. Choose a lower resolution or shorter timeline.");
  if (typeof options.isCancelled === "function" && options.isCancelled()) {
    const error = new Error("Export cancelled."); error.name = "AbortError"; throw error;
  }

  const ffmpeg = await loadFFmpeg();
  let cancelled = false;
  const terminate = () => {
    if (cancelled) return;
    cancelled = true;
    try { ffmpeg.terminate(); } catch (error) {}
    ffmpegPromise = null;
  };
  if (typeof options.onReady === "function") options.onReady(terminate);
  const inputName = "trivexa-finalize-input." + (blob.type.includes("mp4") ? "mp4" : "webm");
  const outputName = format === "mp4" ? "trivexa-finalized.mp4" : "trivexa-finalized.webm";
  const logLines = [];
  const onLog = ({ message }) => { if (message) logLines.push(message); };
  const onProgress = ({ progress }) => {
    if (typeof options.onProgress === "function") options.onProgress(Math.max(0, Math.min(1, Number(progress) || 0)));
  };
  const checkCancelled = () => {
    if (cancelled || (typeof options.isCancelled === "function" && options.isCancelled())) {
      const error = new Error("Export cancelled."); error.name = "AbortError"; throw error;
    }
  };
  ffmpeg.on("log", onLog);
  ffmpeg.on("progress", onProgress);
  try {
    if (!cancelled) {
      try { await ffmpeg.deleteFile(inputName); } catch (error) {}
      try { await ffmpeg.deleteFile(outputName); } catch (error) {}
    }
    await ffmpeg.writeFile(inputName, new Uint8Array(await blob.arrayBuffer()));
    checkCancelled();

    const codecScan = await ffmpeg.exec(["-hide_banner", "-encoders"]);
    if (codecScan !== 0) throw new Error("The local video encoders are unavailable in this browser.");
    const encoders = logLines.join("\n");
    const videoCodec = format === "mp4" ? "libx264" : "libvpx";
    const audioCodec = format === "mp4" ? "aac" : "libopus";
    if (!encoders.includes(videoCodec)) throw new Error("This browser does not have the required " + format.toUpperCase() + " video encoder. Choose MP4 if available.");
    if (options.hasAudio && !encoders.includes(audioCodec)) throw new Error("This browser cannot preserve the selected audio track during finalization. No download was created.");
    checkCancelled();

    const args = [
      "-y", "-hide_banner", "-fflags", "+genpts", "-i", inputName,
      "-map", "0:v:0", "-map", "0:a?",
      "-t", duration.toFixed(3),
      "-vf", "fps=" + fps + ",scale='min(" + width + ",iw)':-2",
      "-fps_mode", "cfr", "-avoid_negative_ts", "make_zero",
      "-c:v", videoCodec
    ];
    if (format === "mp4") args.push("-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart");
    else args.push("-deadline", "realtime", "-cpu-used", "6", "-b:v", "1800k");
    if (encoders.includes(audioCodec)) {
      args.push("-af", "aresample=async=1:first_pts=0", "-c:a", audioCodec);
      if (format === "mp4") args.push("-b:a", "160k");
      else args.push("-b:a", "128k");
    } else {
      args.push("-an");
    }
    args.push(outputName);
    const result = await ffmpeg.exec(args);
    checkCancelled();
    if (result !== 0 || logLines.some(line => /non-monotonically increasing dts|non-monotonous dts|invalid data found|error while decoding/i.test(line))) {
      const detail = logLines.slice(-8).join(" ").replace(/\s+/g, " ").slice(-350);
      throw new Error("The video could not be finalized with clean timestamps. " + (detail || "Please retry using a lower resolution."));
    }
    const output = await ffmpeg.readFile(outputName);
    checkCancelled();
    if (!output || output.length < 1000) throw new Error("The local finalizer produced an empty video.");
    const finalBlob = new Blob([output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength)], { type: format === "mp4" ? "video/mp4" : "video/webm" });
    const metadata = await waitForVideoMetadata(finalBlob, duration);
    const decodeLog = [];
    const onDecodeLog = ({ message }) => { if (message) decodeLog.push(message); };
    ffmpeg.on("log", onDecodeLog);
    try {
        const checkResult = await ffmpeg.exec(["-v", "warning", "-i", outputName, "-map", "0:v:0", "-f", "null", "-"]);
      if (checkResult !== 0 || decodeLog.some(line => /non-monotonically increasing dts|invalid data found|non-monotonically increasing dts|non-monotonous dts|invalid data found|error while decoding/i.test(line))) {
        throw new Error("The finalized video failed its timestamp or decoding check. The download was stopped.");
      }
    } finally {
      ffmpeg.off("log", onDecodeLog);
    }
    if (options.hasAudio) {
      const audioCheckLog = [];
      const onAudioLog = ({ message }) => { if (message) audioCheckLog.push(message); };
      ffmpeg.on("log", onAudioLog);
      try {
        const audioCheck = await ffmpeg.exec(["-v", "error", "-i", outputName, "-map", "0:a:0", "-f", "null", "-"]);
        if (audioCheck !== 0) throw new Error("The exported video is missing its expected audio track or the audio could not be decoded. No download was created.");
      } finally {
        ffmpeg.off("log", onAudioLog);
      }
    }
    if (typeof options.onProgress === "function") options.onProgress(1);
    return { blob: finalBlob, metadata, format, filename: options.filename || ("trivexaai-video." + format) };
  } finally {
    ffmpeg.off("log", onLog);
    ffmpeg.off("progress", onProgress);
    try { await ffmpeg.deleteFile(inputName); } catch (error) {}
    try { await ffmpeg.deleteFile(outputName); } catch (error) {}
  }
}
