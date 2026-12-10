# Poet Video Maker — Phase 3 Typography Studio

Separate TrivexaAI Premium Projects studio.

## Delivered in Phase 2\n- Ten visual scene presets, category filters and local background-video preview.\n\n## Delivered in Phase 3\n- Live poetry text editor with a 500-character limit and instant preview updates.\n- Device-local font stacks: classic serif, modern sans, Urdu/Arabic Nastaliq/Naskh fallback and elegant display.\n- Font size, text color, alignment, line spacing, letter spacing and opacity controls.\n- Soft shadow, outline, glow and no-effect styles, plus optional translucent text panel.\n- Drag-to-position text on the portrait preview with a percentage position readout.\n- Responsive controls and touch pointer support; no external font CDN or paid service.
- Ten curated visual scene presets across Sad, Romantic, Motivational, Nature and Dreamy categories.
- Live search across scene names, categories, mood labels and keywords.
- Category filters and accessible selected-template states.
- Live preview updates when a scene is selected.
- Custom background video picker for MP4, WebM, MOV and OGV files.
- Client-side file validation: non-empty file, maximum 100 MB and maximum 2 minutes.
- Local object-URL preview only; media bytes are not uploaded to a server or persisted.
- Responsive layout and keyboard-operable template/filter controls.

## Important media distinction
The curated entries in this phase are visual scene presets rendered by CSS, not downloadable stock video clips. User-uploaded videos are real local video previews. Curated motion footage, advanced timeline editing, text animation, audio editing and MP4 export remain later phases and are not represented as complete.

## Security and architecture
- Uses `../auth/auth-client.js` and `getAccountProfile()`.
- Requires `profile.access.videoStudio === true`, the existing server-verified access capability.
- No client UID or local role is trusted.
- No Worker, D1, Firebase configuration, production service or existing editor changes.
- No third-party APIs, paid dependencies, external media services or cloud media uploads.

## Phase 3 limitations\n- Font names are local-device font stacks, not bundled or downloaded font files; exact Urdu/Nastaliq appearance depends on installed fonts.\n- Text styling and position are preview-only at this phase; project persistence and rendering into an exported video are not implemented.\n- Multiple independent timed text layers are planned with the advanced timeline phase.\n\n## Verification still required
- Automated Node regression tests and JavaScript syntax checks.
- Manual signed-in / no-access checks.
- Desktop and mobile browser QA, including actual file playback across supported browsers.
- Confirm video codecs are supported by the user's browser. File extension/MIME validation cannot guarantee codec compatibility.
- This phase is not production-ready until browser QA is complete.