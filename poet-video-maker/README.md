# Poet Video Maker — Phase 5 Animation Studio

Separate TrivexaAI Premium Projects studio.

## Delivered in Phase 2
- Fourteen curated cinematic video templates, category filters and local background-video preview.

## Delivered in Phase 3
- Live poetry text editor with a 500-character limit and instant preview updates.
- Device-installed font stacks: classic serif, modern sans, Urdu/Arabic Nastaliq/Naskh fallback and elegant display.
- Font size, text color, alignment, line spacing, letter spacing and opacity controls.
- Soft shadow, outline, glow and no-effect styles, plus optional translucent text panel.
- Drag-to-position text on the portrait preview with a percentage position readout.
- Responsive controls and touch pointer support; no external font CDN or paid service.
- Fourteen curated cinematic video templates across Sad, Romantic, Motivational, Nature and Dreamy categories.
- Live search across scene names, categories, mood labels and keywords.
- Category filters and accessible selected-template states.
- Live preview updates when a scene is selected.
- Custom background video picker for MP4, WebM, MOV and OGV files.
- Client-side file validation: non-empty file, maximum 100 MB and maximum 2 minutes.
- Local object-URL preview only; media bytes are not uploaded to a server or persisted.
- Responsive layout and keyboard-operable template/filter controls.

## Delivered in Phase 4
- Multi-layer text timeline with as many independently timed text layers as needed.
- Add, select and delete text layers; each layer retains its own text and typography settings.
- Per-layer start/end time controls, duration readout, and draggable clip blocks with independent start/end trim handles.
- Adjustable project duration from 15 to 120 seconds, time ruler, playhead scrubbing, play/pause and stop controls.
- Live preview visibility follows each layer's time range; text layers can be repositioned independently on the preview.
- Responsive timeline layout with touch-friendly clip manipulation and accessible control labels.

## Curated cinematic footage library
All 18 curated templates now load real moving video backgrounds rather than CSS-only scene artwork. Each template retains its own typography and motion preset, and the live preview and canvas renderer use the selected footage. The CSS scene remains a visual fallback only when no video source is selected.
- **Vintage Gallop** — Muybridge horse sequence; Public Domain Mark 1.0.
- **Rainbow Falls** — rainbow over Murchison Falls; CC0 1.0.
- **Pink Horizon** — pink-and-gold beach sunrise; CC0 1.0.
- **Golden Horizon** — golden sunset in Mexico; CC0 1.0.
- **After the rain** — rainy city window; CC0 1.0.
- **Midnight window** — Glacier Bay moon and aurora; US federal public-domain footage.
- **Golden hour** — sunset over a coastal sandbar; CC0 1.0.
- **Petal Glow** — close-up flower and pollinator; CC0 1.0.
- **New beginnings** — beach sunset time-lapse; CC0 1.0.
- **Summit light** — Federation Hut near Mount Feathertop; CC0 1.0.
- **Quiet places** — flowing stream; CC0 1.0.
- **Azure Waves** — Pangong Tso lake waves; CC0 1.0.
- **Stardust** — aurora borealis time-lapse near Berlin; CC0 1.0.
- **Lavender dream** — foggy aurora; CC0 1.0.
- Footage is streamed from Wikimedia Commons; raw video files are not copied into this Git repository. Each source's author, license and technical details are recorded with its template metadata.
- All online clips are loaded with anonymous CORS and canvas pixel-access preflight. A source that fails the browser's canvas check is blocked from export rather than producing a tainted or broken file.

## Security and architecture
- Uses `../auth/auth-client.js` and `getAccountProfile()`.
- Requires `profile.access.videoStudio === true`, the existing server-verified access capability.
- No client UID or local role is trusted.
- No Worker, D1, Firebase configuration, production service or existing editor changes.
- No third-party APIs, paid dependencies, external media services or cloud media uploads.

## Phase 3 limitations
- Font names are local-device font stacks, not bundled or downloaded font files; exact Urdu/Nastaliq appearance depends on installed fonts.
- Text styling, layer timing and position are still preview-only; timeline content is not yet rendered into an exported video.
- Timeline layers currently exist in browser memory only and are not saved/restored. Project persistence is a later phase.

## Verification still required
- Automated Node regression tests and JavaScript syntax checks.
- Manual signed-in / no-access checks.
- Desktop and mobile browser QA, including actual file playback across supported browsers.
- Confirm video codecs are supported by the user's browser. File extension/MIME validation cannot guarantee codec compatibility.
- This phase is not production-ready until browser QA is complete.

## Delivered in Phase 5
- Per-layer entrance animations: fade, directional slide, zoom and typewriter reveal.
- Per-layer exit animations: fade, directional slide and zoom.
- Continuous motion: floating, pulse and gentle zoom.
- Independent direction, entrance/exit duration, delay and speed controls for each selected text layer.
- Animation state is calculated from the timeline playhead, so scrubbing and playback show the matching animation frame.
- Animation preview remains local and does not require external libraries, APIs, fonts or paid services.

## Phase 5 limitations
- Animation settings are currently held in browser memory and are not saved/restored.
- The animation engine updates the live preview only; MP4 rendering/export will be implemented and validated in a later phase.
- Typewriter reveal uses a visual clip reveal rather than per-glyph timing.
- Continuous motion is preview-synchronised and uses deterministic timeline time rather than wall-clock animation.


## Guided workflow foundation (current main)
- Reorganizes the studio into five sequential steps: template, typography, optional audio, timeline, and save/download.
- The first visible editor step is template selection; later steps unlock in order, with Back navigation and a persistent live preview.
- Adds optional local audio upload, playback preview and volume control. Audio bytes are not uploaded to a server.
- Adds local JSON project-settings export. Uploaded background/audio media are not embedded in that settings file.
- Adds a 15-second access-verification timeout so a stalled Worker request does not leave the user waiting indefinitely.

## Remaining guided-workflow work
- The final video rendering/export engine is not implemented yet. The export settings screen is intentionally explicit about this and does not pretend a video download is ready.
- The current wizard foundation is not release-ready until the rendering engine, project restore/persistence, and desktop/mobile browser QA are completed.

## Local video rendering phase
- Adds browser-native canvas rendering for portrait 9:16 output at 480p, 720p or 1080p and 24/30/60 FPS.
- Draws the selected local background video or generated scene gradient, text layers, typography, text panels, timing and entrance/exit/continuous animations.
- Captures optional local audio through the Web Audio API and mixes it at the selected volume.
- Uses native MediaRecorder and checks actual browser codec support. MP4 is offered only when supported; WebM is the fallback in common Chromium browsers.
- Rendering is real-time: a 30-second project takes approximately 30 seconds. Keep the tab open until the download begins.
- No server upload, paid API, cloud rendering, external media service or third-party library.

## Rendering limitations and QA
- Curated templates are generated scene gradients, not stock footage. Uploaded videos are rendered as moving backgrounds.
- Browser codec availability varies by browser and operating system.
- Canvas rendering recreates the editor's styling and motion; exact font appearance depends on device fonts. Cross-browser visual/audio-sync tests remain required.
- Long renders can use significant memory. A real browser export test with Urdu/Arabic text, uploaded footage and audio is still required.


## Typography upgrade — editable style controls
- Adds editable outline enable/disable, custom stroke color and thickness for each selected text layer.
- Adds font weight, independent shadow color/blur/vertical offset, independent glow color/intensity, configurable text panel color/opacity/corner radius, and text rotation.
- Selected-layer settings load back into the controls when switching timeline layers.
- The same style properties are applied to the live layer preview and canvas export renderer.
- Emoji characters can be entered directly in poetry text; glyph appearance depends on the browser/device font support.
- This update does not yet add bundled stock-video footage. Curated scene cards are still visual presets; cinematic footage library remains a separate implementation task and must use properly licensed, locally renderable assets.


## Curated template style presets
- Each of the ten curated scene choices now carries its own editable typography and motion preset, including font stack, size, color, alignment, spacing, weight, outline, shadow, glow, optional panel, placement, entrance/exit and continuous animation.
- Selecting a curated scene applies the preset to the currently selected text layer; the user's poem text is preserved and every setting remains editable in the Typography and Timeline steps.
- Template cards identify that a typography + motion preset is included.
- Important: these ten curated backgrounds are still CSS scene artwork, not real stock footage. No external video URL or unverified third-party media has been embedded. Bundled licensed cinematic footage remains outstanding and must be added only after the actual media file, redistribution terms, file size and canvas playback/export are verified.


## First real moving-footage template
- Added **Vintage Gallop**, an actual 23-second, 1920×1080 horse-gallop WebM from Wikimedia Commons: https://commons.wikimedia.org/wiki/File:Muybridge_race_horse.webm
- The page identifies the underlying Muybridge photographs as public domain and the file as Public Domain Mark 1.0. The video file is hosted by Wikimedia Commons (11.55 MB); the project links to the source rather than republishing the raw file in the Git repository.
- The template loads the video directly from Wikimedia's media host, sets anonymous CORS before loading, and probes canvas pixel access before allowing export. If media playback or canvas access is blocked, the user sees an honest status and can use a local upload instead. Rendering uses the same canvas video frame as the live background.
- The template also applies its own editable Urdu-friendly typography, outline, shadow, glow, placement and motion preset. The remaining curated templates are still CSS scene artwork; additional real footage is not claimed until each source, licence and canvas export is verified.


## Colourful cinematic footage — Rainbow Falls
- Added **Rainbow Falls**, a real 6.4-second, 1920×1080 moving video showing a rainbow above Murchison Falls National Park in Uganda.
- Source: https://commons.wikimedia.org/wiki/File:V8.webm
- Creator: BMKME. The source page identifies the clip as **CC0 1.0 Universal Public Domain Dedication**, so it may be reused and adapted without attribution requirements.
- The clip is hosted by Wikimedia Commons and loaded with anonymous CORS. The editor probes canvas pixel access before enabling export; playback/export can still depend on browser codec and network support.
- Its own vivid teal, blue, amber and violet colour direction is paired with a matching typography/motion preset. The original footage colours remain visible in the video; the card artwork uses a matching palette.


## Additional colourful moving backgrounds
- **Pink Horizon** — a 26-second portrait 1080×1920 beach sunrise clip with pink, yellow and warm sand tones. Source: https://commons.wikimedia.org/wiki/File:Sunrise_Glow_Over_Surf_Beach_with_Pink_Horizon_and_Vibrant_Sand_Tones.webm — creator JaredMcKenzie, CC0 1.0.
- **Golden Horizon** — a 37-second 1920×1080 golden sunset filmed in Mexico. Source: https://commons.wikimedia.org/wiki/File:Golden_sunset_filmed_in_January.webm — creator Vicky Ponce, CC0 1.0.
- Both use the same anonymous-CORS and canvas pixel-access check as Rainbow Falls, with their own warm colour and typography/motion presets.


### Expanded cinematic library and fonts

The curated library now includes 18 licensed moving video backgrounds, including Cloud Drift, River Mirror, Misty River and River Stories. Each added clip is CC0 1.0 and streams from its Wikimedia Commons source; no footage is bundled in the repository. Typography offers 14 device-local font stacks (including Urdu Nastaliq and Arabic Naskh fallbacks); exact typefaces depend on fonts available on the user's device. The timeline preview reuses the primary preview text layer so poetry stays above the cinematic footage. Template selection places the preview playhead beyond the entrance animation's initial invisible frame.
\n\n## Typography Studio refresh\n- Text layers are created only from Typography Studio; template selection never inserts sample poetry.\n- Users can add as many text layers as needed and select them from the Typography layer strip.\n- English and Urdu font families are grouped separately. Availability depends on local installed fonts; no paid font service is used.\n- Outline, shadow, glow and panel are off by default. Panel width, height, padding, opacity and corner radius are adjustable.\n- Timeline remains for timing and animation; adding text is intentionally removed from timeline controls.\n

## Timeline Studio upgrade
- Replaces the text-only lane layout with distinct Video, Text and Audio tracks in a multi-track editor.
- Video and audio source clips appear as timeline clips after their local media metadata is available.
- Select a clip to inspect its type and timing; trim either edge, move it, split it at the playhead, duplicate it or delete it.
- Text clips can be split into independently timed layers while retaining their own typography and animation settings.
- Adds local undo/redo history and timeline zoom controls.
- Scrubbing the playhead seeks the active background footage. Removing a video segment leaves a visual gap in the timeline and local render.
- Animation controls are explicitly labelled as text-only; they do not animate the background video.
- All media remains local to the browser. No Worker, D1, Firebase configuration, paid service or external editing dependency is introduced.
- Remaining verification: real-browser QA is required for clip seek accuracy, audio synchronization, drag/trim on touch screens, export behavior across codecs and long projects.
