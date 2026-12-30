# TrivexaAI Presentation Studio — Rebuild Blueprint

## Approved product scope
- Rebuild the editor foundation and visual experience, not just patch the current editor.
- Keep the existing authentication client, Premium Projects access gate, Worker AI route, and $0 infrastructure.
- Do not deploy the Cloudflare Worker.
- Preserve existing saved projects and migrate them safely; never overwrite the original record during migration.
- Animations: basic transitions and object animations in the initial rebuild; advanced timeline later.
- PDF import: extract page text/content and create editable slides where possible; retain page-image fallback only where extraction is not practical.
- Multi-select, grouping, and ungrouping are part of the initial editor.
- PPTX import should preserve supported editable objects and ordering; unsupported objects must degrade gracefully rather than silently disappear.

## Audit findings
The current editor concentrates most application behavior in a large `app.js`, with presentation UI, rendering, selection, geometry, inspector behavior, persistence, AI and export responsibilities intertwined. The current object model is not a unified source of truth for slide content. Text/table/chart elements use positioned containers, while title/body content and export renderers have separate paths. The PNG, print/PDF and PPTX exporters do not share a single rendering/document pipeline. Current automated tests mainly validate pure helpers and source patterns; they do not establish real browser pointer behavior or visual export parity.

## Target architecture
1. **Document model** — versioned, serializable project/slide/element data; stable IDs; explicit element type, geometry, style, content and metadata.
2. **Geometry engine** — one coordinate system per slide; actual object bounds; hit testing; move, resize, aspect lock, snapping and alignment; optional visual background independent from geometry.
3. **Rendering engine** — deterministic rendering from document data; canvas viewport independent from slide dimensions; selection handles and guides rendered as editor chrome, never exported.
4. **Editing engine** — selection, multi-selection, grouping, layers, keyboard commands, undo/redo transactions and contextual inspector.
5. **Element modules** — rich text, shapes/connectors, tables, charts, images, diagrams and notes.
6. **AI integration** — use existing approved Worker route; generated content is inserted as ordinary editable document elements; never expose provider names in loading UI.
7. **Persistence and migration** — IndexedDB adapter; schema version; non-destructive migration; recovery snapshots; import validation.
8. **Interchange** — PPTX/PDF/DOCX/TXT import and PPTX/PDF/PNG/JPG/SVG export, with documented fidelity limits and shared document geometry.

## Document schema (v1)
- Project: `schemaVersion`, `id`, `name`, `aspectRatio`, `slides[]`, `theme`, `createdAt`, `updatedAt`, `metadata`.
- Slide: `id`, `name`, `background`, `elements[]`, `speakerNotes`, `transition`.
- Element: `id`, `type`, `name`, `geometry{x,y,width,height,rotation}`, `style`, `content`, `locked`, `visible`, `groupId`, `zIndex`, `metadata`.
- Geometry uses normalized slide coordinates (0–1) for persistence; rendering converts to viewport pixels. Text typography remains in explicit point/pixel units and is not inferred from an invisible wrapper.
- Optional background fill/border is a style property, never a prerequisite for the element's geometry or resize handles.

## Editor interaction rules
- Selection bounds correspond to the rendered object's actual layout bounds.
- Resize handles are editor-only overlays and do not affect object dimensions.
- Text resize changes the text frame; font size changes only through typography controls unless the user explicitly chooses proportional text scaling.
- Tables and charts resize their own layout/content viewport, not a nested CSS transform.
- Multi-select supports additive selection, group/ungroup, alignment, distribution, and common-property editing where meaningful.
- Snapping is configurable and can snap to slide edges, center, guides, and peer objects.
- Undo/redo stores semantic transactions and restores the full document state.
- All pointer interactions must work with mouse, touch and keyboard-accessible alternatives.

## Visual direction
- Premium TrivexaAI purple identity, but a quieter and clearer editing workspace.
- Desktop: compact top command bar, slide navigator, central canvas with generous breathing room, contextual inspector.
- Mobile: slide-first responsive editing, inspector in a drawer/sheet, no squeezed three-column layout.
- Slide zoom is independent of actual slide dimensions; canvas always shows the full slide by default.
- Inspector sections are contextual: selected object properties first; slide settings when nothing is selected.
- Consistent spacing, typography scale, focus states, contrast, disabled states and empty/loading/error states.

## Functional scope
### Creation
AI topic generation, blank deck, templates, TXT/Markdown/CSV/DOCX/PDF/PPTX imports, editable outline review, slide count/audience/language/tone/detail settings.
### Editing
Rich text formatting; shapes, lines, arrows, connectors; images with crop/fit; editable tables and charts; diagrams; layers; multi-select; grouping; alignment/distribution; guides/grid/snapping; notes; theme/layout controls.
### AI
Generate and insert editable text; create slide content, tables/charts/diagrams where data is structured; rewrite/shorten/expand selected content; improve selected slide; alternative layouts; preserve user edits and only change explicitly selected targets.
### Presenting
Fullscreen presenter, notes, navigation, next-slide preview, basic slide transitions and basic object entrances. Advanced animation timeline deferred.
### Export
PPTX editable objects, PDF visual fidelity, PNG/JPG slide images, SVG where feasible. Export must exclude selection handles, guides and editor chrome.
### Quality
Browser interaction tests, migration tests, import fixtures, export structure checks, responsive checks, keyboard/accessibility checks and visual regression snapshots where CI/browser tooling supports them.

## Delivery phases
1. Foundation: schema, normalization, geometry, selection, transactions/history, migration and test fixtures.
2. Editor shell: redesigned toolbar, navigator, canvas viewport, contextual inspector and responsive layout.
3. Elements: text, shapes, images, tables, charts, diagrams, layers, multi-select and grouping.
4. AI: editable insertions and selected-object/slide workflows using the existing Worker route.
5. Design/presentation: themes, templates, design checks, notes, presenter mode and basic animations.
6. Interchange: imports and exporters built on the new document model.
7. Release QA: browser interaction, migration, export parity, regression, security and accessibility.

## Release gates
- No regression to sign-in, Premium access or account ownership.
- Old project records remain recoverable and are migrated non-destructively.
- No production Worker deployment or new paid service.
- All automated checks pass before merge.
- Browser verification is required for pointer editing, responsive layout and exported visual fidelity; do not claim these are proven by unit tests alone.
