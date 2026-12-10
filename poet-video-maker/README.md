# Poet Video Maker — Phase 1 Foundation

Separate TrivexaAI premium studio foundation.

## Current phase
- Responsive studio shell for desktop and mobile.
- Premium Projects access check through the existing authenticated Worker `auth_me` response.
- Reuses the existing `videoStudio` server-verified access capability; no client UID or local role is trusted.
- Static visual foundation for template selection, preview, and future advanced timeline.
- No rendering, upload, media persistence, or export functionality is claimed in this phase.

## Security and architecture
- Uses `../auth/auth-client.js` and `getAccountProfile()`.
- Requires `profile.access.videoStudio === true`, which is currently the server-verified approved Advanced access gate for Video Studio.
- No Worker, D1, Firebase configuration, or production service changes.
- No third-party APIs, paid dependencies, or external media services.
- The project is isolated under `poet-video-maker/`; existing editors are not modified.

## Next phases
1. Curated template data and user video upload with local validation.
2. Typography engine, including correct Urdu/Arabic shaping and RTL rendering.
3. Advanced multi-track timeline.
4. Text animation and audio tracks.
5. Local MP4 rendering and device/browser compatibility tests.
6. Local project save/restore and full regression testing.

## Verification
Manual browser sign-in/access checks and mobile/desktop visual testing are still required. Do not consider this phase production-ready until those tests pass.
