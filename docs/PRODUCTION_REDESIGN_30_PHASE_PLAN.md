# Kidraw: 30-phase product redesign and launch plan

**Status:** Planning document, not a claim that the phases are complete

**Updated:** 2026-12-07

**Target:** A calm, trustworthy visual workspace that can serve an initial audience of about 2,000 monthly active users. Monthly users are a planning input, not a concurrency or capacity guarantee.

## How to use this plan

Work through the phases in order unless a phase explicitly says it can run in parallel. Each phase ends with a concrete artifact and a review gate. Open one issue per phase, link the design and code PRs, and record the owner, estimate, decisions, measured results, and reviewer sign-off in that issue. A phase is complete only when its **Done when** condition is met. Keep unfinished features behind feature flags and do not advertise them as shipped.

This plan supersedes the priority order in `docs/FUTURE_ROADMAP.md` for the publishing effort. That roadmap and `docs/PROJECT_REFERENCE.md` are useful historical context, but their shipped claims need checking against the current code and a running deployment. For framework changes, read the relevant installed Next.js 16 guide in `node_modules/next/dist/docs/` before coding; do not implement from older Next.js examples. Start with `01-app/01-getting-started/15-route-handlers.md`, `17-deploying.md`, `01-app/02-guides/authentication.md`, and the guide for the specific API being changed.

### Product decisions to preserve

- **Primary job:** Create a board or notebook, capture ideas quickly, find them later, and share them safely.
- **First-use path:** Sign in → choose **Board** or **Notebook** → create one useful item within a minute → see a clear **Saved** state. Keep advanced drawing, AI, import, and export in contextual menus.
- **Information architecture:** Home shows Recent, Boards, Notebooks, and Trash. A board has a canvas and optional linked notes. A notebook has ordered pages for text, ink, and PDF annotation. A sticky note remains a canvas object; it is not the notebook feature.
- **Small-screen policy:** Provide comfortable reading, note capture, and basic board review on phones; verify the editing scope with users before promising full desktop drawing on a phone.
- **Trust rule:** No pretend checkout, fabricated testimonials, unsupported security claims, or silent loss of edits. All public claims require an evidence link or removal.
- **Capacity rule:** Size the system from measured concurrent sessions, board sizes, save frequency, and collaboration traffic. Test at expected peak and at least 2× that observed peak before public launch.

### Baseline from the repository

The code currently has a Next.js 16 App Router app, a Prisma `Board` with JSON `layers`, canvas sticky notes, image/PDF insertion, comments, public-link roles, collaborators, exports, board snapshots, and AI routes. The dashboard lists boards only (`src/app/page.tsx`, `src/features/dashboard/components/DashboardView.tsx`). Autosave runs after `saveHistory()` with a 3-second debounce and posts a whole-board snapshot (`src/features/canvas/store/useCanvasStore.ts`); the UI exposes `isSaving`, but the workflow has no durable draft queue or explicit save revision. Presence and drawing events use an in-memory SSE client map (`src/app/api/board/[id]/presence/route.ts`), which cannot be assumed to work across deployment instances. The billing page simulates checkout (`src/app/info/billing/page.tsx`). These are audit findings, not a complete production assessment.

## Wave 1 — Understand the product and set a design direction

### Phase 01 — Verify the baseline
**Goal:** Establish what works today.

**Implementation:** Run the app on a clean setup; trace sign-in, board creation, edit, autosave, refresh, sharing, comment, export, and delete. Record bugs and discrepancies between code, README, landing page, and live behavior. Map routes, DB tables, background jobs, deployment dependencies, and current costs.

**Deliverable:** `docs/audits/current-state.md` with screenshots, reproducible issues, and severity.

**Done when:** Every claim used in launch copy is marked verified, unverified, or false; launch blockers have owners.

### Phase 02 — Define audience and success measures
**Goal:** Make redesign decisions for real users.

**Implementation:** Interview at least 5 target users across students, educators, and technical teams (adjust segments after interviews); observe first-board and first-note tasks. Define the primary audience, top three jobs, and metrics: activation, first save success, weekly return, note retrieval, task completion, and support requests. Avoid storing personal content in analytics.

**Deliverable:** One-page product brief, personas/jobs, baseline funnel, and measurable launch targets.

**Done when:** The team can explain whom Kidraw serves first and which tasks are intentionally out of scope for launch.

### Phase 03 — Positioning, name, and brand system
**Goal:** Prepare a consistent public identity.

**Implementation:** Decide whether to keep **Kidraw** or rename it after domain, trademark, and social-handle checks; write a plain-language promise and tone guide. Create logo variants, favicon, color direction, typography, icon rules, and dark/light examples. Do not rename code or URLs until the name is approved.

**Deliverable:** Brand brief and exportable identity assets in `public/brand/` with usage notes.

**Done when:** A reviewer can apply the identity consistently to landing, dashboard, editor, emails, and help content.

### Phase 04 — Reference research and original design images
**Goal:** Give implementers concrete visual and feature references without cloning another product.

**Implementation:** Capture dated desktop, tablet, and phone screenshots of approved public reference screens. Annotate what to borrow as a *pattern* and what to avoid. Produce original Kidraw high-fidelity images for landing, home, board editor, notebook library, note page, and save/error states. Include light/dark variants and a narrow-screen version. Record design tokens, spacing, responsive behavior, and interaction notes alongside each image.

**Deliverable:** `docs/design/reference-board.md`, `docs/design/design-brief.md`, and versioned mockup exports under `docs/design/images/` (or linked design-file exports).

**Done when:** Each core screen has an original visual, a mobile treatment, and a cited interaction reference; no borrowed image is shipped as a Kidraw asset.

### Phase 05 — Map journeys and reduce complexity
**Goal:** Make the app understandable before adding features.

**Implementation:** Draw the flows for new user, returning user, quick note, board editing, sharing, offline/reconnect, recovery, and deletion. Run a 5-person usability test on wireframes. Remove or hide controls that do not serve the current task; make labels consistent (Board, Notebook, Note, Save, Share).

**Deliverable:** Flow diagrams, wireframes, tested task scripts, and a prioritized UX issue list.

**Done when:** Users can create, save, reopen, and find a board or note without coaching; any failed step has a redesign action.

## Wave 2 — Build a calm interface

### Phase 06 — Design tokens and accessible components
**Goal:** Establish reusable UI rules.

**Implementation:** Define semantic colors, typography scale, 8-point spacing rhythm, focus styles, elevation, motion, and icon sizes. Consolidate buttons, fields, menus, dialogs, toasts, empty states, loading states, and error states. Measure contrast; support reduced motion and keyboard focus.

**Deliverable:** Token documentation and a component gallery or Storybook equivalent.

**Done when:** New screens can be assembled from documented components; light and dark themes pass contrast review.

### Phase 07 — Honest landing and publishing content
**Goal:** Explain the product in one screen and earn trust.

**Implementation:** Replace generic or unverified claims with tested benefits and actual screenshots. Add a single primary CTA, use-case examples, product FAQ, contact/support, privacy/terms, and clear plan status. Remove or substantiate testimonials, encryption claims, technical performance claims, and billing promises. Optimize metadata, social preview, and image loading.

**Deliverable:** Responsive landing page plus claim-evidence checklist.

**Done when:** A new visitor can describe the product and choose a next step in under 30 seconds; every claim is supported.

### Phase 08 — Sign-in and first-run experience
**Goal:** Get users to first value quickly.

**Implementation:** Simplify OAuth entry and errors; explain why sign-in is needed to save. Provide one first-run chooser (Board or Notebook), a blank option, and a small set of useful starter templates. Add a dismissible, task-based introduction; do not require a tour.

**Deliverable:** Auth and onboarding screens with real empty/error states.

**Done when:** A first-time user creates a saved item within one minute in usability testing.

### Phase 09 — Home and library redesign
**Goal:** Make saved work easy to find.

**Implementation:** Build Home with recent items, Boards, Notebooks, search, sort, favorites, and Trash. Use clear item cards with title, type, owner, last edited, and preview. Keep New prominent and allow rename, duplicate, move, and soft delete through a predictable menu. Paginate or cursor-load large libraries.

**Deliverable:** Responsive home/library states for empty, loading, populated, search-no-results, and error.

**Done when:** Users can find a previously saved item and recover an accidentally deleted one without support.

### Phase 10 — Board editor shell
**Goal:** Keep the canvas central and tools predictable.

**Implementation:** Put board title and save state together; separate creation tools, collaboration/share, and navigation. Show only frequent tools at first; move specialist tools to labeled menus. Make selection properties contextual, persist panel preferences, and reserve space for notes without covering work. Provide consistent escape/close behavior and visible shortcuts.

**Deliverable:** Editor shell spec and implementation across supported widths.

**Done when:** Users locate draw, text, sticky note, undo, zoom, notes, and share in task tests without scanning multiple crowded bars.

## Wave 3 — Real notes and dependable saving

### Phase 11 — Notes data model and ownership
**Goal:** Add durable notes separate from canvas sticky notes.

**Implementation:** Design `Notebook`, `NotePage`, and optional `BoardNoteLink` models with owner, order, title, content format/version, timestamps, soft-delete state, and access policy. Choose a structured document format for text and a bounded stroke format for ink; document migration and export compatibility. Require server-side ownership checks for every read/write.

**Deliverable:** Reviewed schema/API contract and reversible migration plan.

**Done when:** A page can be created, reordered, linked to a board, retrieved, and deleted under the correct permissions.

### Phase 12 — Fast text notes
**Goal:** Support everyday note capture.

**Implementation:** Add a distraction-light editor with headings, lists, checkboxes, links, code blocks where useful, and paste sanitization. Create from Home or a board; allow quick rename and keyboard navigation. Start with a deliberately small formatting set. Decide whether board-linked notes open in a side panel or full page through usability tests.

**Deliverable:** Text-note UI and persisted format with export to Markdown/PDF where feasible.

**Done when:** A user can write, close, reopen, edit, and export a note without format loss.

### Phase 13 — Ink pages and PDF annotation
**Goal:** Serve Goodnotes-like visual note tasks without forcing them onto the infinite canvas.

**Implementation:** Add ordered pages with paper/background choices, pen/highlighter/eraser, touch and stylus input, undo/redo, zoom, and PDF page import. Reuse canvas drawing primitives only after checking coordinate, pressure, and export behavior. Make text and ink coexist on a page; test tablet latency and palm rejection assumptions on real devices.

**Deliverable:** Notebook page editor, import flow, and annotated PDF export.

**Done when:** Ink and annotations survive save/reload and exported pages match their on-screen order and layout.

### Phase 14 — Asset pipeline
**Goal:** Store images and PDFs safely and economically.

**Implementation:** Replace large inline data URLs in board JSON with object storage references where appropriate. Validate MIME type, size, dimensions, and file signature; scan or quarantine uploads according to risk; use scoped URLs and cleanup for deleted items. Define quotas and a migration path for existing embedded images.

**Deliverable:** Asset service, upload progress/error UI, lifecycle documentation, and cost estimate.

**Done when:** Large files do not inflate DB rows, unauthorized users cannot retrieve private assets, and orphan cleanup is verified.

### Phase 15 — Save state, conflicts, and offline draft recovery
**Goal:** Make saving trustworthy.

**Implementation:** Add `Unsaved → Saving → Saved at time` and explicit failure/retry states. Give each board/note a revision; reject or merge stale writes instead of silently overwriting. Queue unsent edits locally with scope, expiry, and privacy rules; retry after reconnect; warn before leaving only when recovery is impossible. Test rapid edits, tab switching, slow network, logout, and concurrent tabs.

**Deliverable:** Save protocol, revision migration, recovery UI, and failure-mode tests.

**Done when:** Interrupted edits can be recovered and users can tell whether the current content reached the server.

## Wave 4 — Find, share, and collaborate safely

### Phase 16 — History and recovery
**Goal:** Make mistakes reversible.

**Implementation:** Separate local undo from durable version history. Create bounded automatic checkpoints plus named snapshots for boards and notes. Add preview and restore-as-new-revision to prevent irreversible overwrite. Define retention and storage limits, including Trash recovery.

**Deliverable:** History UI, retention policy, and restore tests.

**Done when:** A user can recover an earlier version and the current version remains accessible.

### Phase 17 — Search and organization
**Goal:** Find content by meaning and location.

**Implementation:** Index titles, descriptions, typed note text, and searchable board labels. Search across the library and within an open item; results must jump to the matching page or board object. Add folders/tags only if research shows a need; start with recent and favorites. Treat OCR/handwriting search as an optional later increment with explicit quality/cost testing.

**Deliverable:** Search API/UI, indexing job and reindex procedure.

**Done when:** Users can locate a known note or board from a query, including after a rename or delete.

### Phase 18 — Permissions and sharing
**Goal:** Make access clear before users publish private work.

**Implementation:** Review owner/editor/viewer roles on boards, notes, assets, comments, exports, and presence. Default new items to private. Make public links visibly distinct from named invites; show who has access and allow revocation. Recheck all routes and server actions, including indirect asset and snapshot access. Add safe share-preview and permission error states.

**Deliverable:** Permission matrix, threat cases, and UI/API tests.

**Done when:** A viewer cannot mutate content or obtain restricted data through any endpoint.

### Phase 19 — Collaboration architecture
**Goal:** Support real concurrent work across deployment instances.

**Implementation:** Measure typical and peak concurrent editors per board. Replace the process-local SSE fanout with a shared transport or managed collaboration service as justified by load/cost tests. Define event ordering, reconnection, idempotency, presence expiry, and conflict behavior; keep durable state separate from ephemeral cursors. Add two-instance tests before claiming real-time reliability.

**Deliverable:** Architecture decision record, transport implementation, and multi-instance test report.

**Done when:** Two users on different instances see edits/presence consistently after reconnect and no last-writer data loss occurs.

### Phase 20 — Comments and activity
**Goal:** Support feedback without turning the editor into a notification wall.

**Implementation:** Keep comments contextual to a board object/page when possible, allow resolve/reopen, and show a quiet activity list. Make mention notifications opt-in and only after email delivery and unsubscribe rules exist. Filter activity by access so removed collaborators cannot see new content.

**Deliverable:** Comment/activity UX and permission-aware API behavior.

**Done when:** A reviewer can leave feedback, an owner can resolve it, and neither loses the location/context.

## Wave 5 — Quality and scale

### Phase 21 — Accessibility and inclusive interaction
**Goal:** Make core workflows usable without a mouse.

**Implementation:** Audit WCAG 2.2 AA for navigation, contrast, labels, errors, focus order, zoom, and reduced motion. Give canvas objects an accessible list/inspector with keyboard selection where feasible; document genuinely inaccessible canvas actions and provide alternatives. Test screen reader and keyboard workflows with users.

**Deliverable:** Accessibility audit, fixes, and remaining limitations.

**Done when:** Sign-in, library, text notes, sharing, and recovery work by keyboard and screen reader; known canvas gaps have tracked alternatives.

### Phase 22 — Responsive and touch behavior
**Goal:** Make the supported phone and tablet tasks feel native.

**Implementation:** Set explicit breakpoint behavior for home, note editor, board view, menus, and dialogs. Respect safe areas, touch targets, virtual keyboard, pointer gestures, and stylus input. Avoid simply shrinking the desktop toolbar. Test low-end Android, iPhone, tablet, and desktop widths with actual devices where possible.

**Deliverable:** Responsive spec and device test matrix.

**Done when:** The agreed mobile tasks are usable without horizontal overflow, hidden controls, or accidental gestures.

### Phase 23 — Performance and cost budgets
**Goal:** Keep the app fast at the intended audience size.

**Implementation:** Measure web vitals, first canvas render, note open, save latency, DB query time, bandwidth, image/PDF payload size, and cost per active user. Add pagination, lazy loading, canvas culling, thumbnail generation outside critical saves, and caching only where measured. Define budgets from baseline and user research; do not promise a fixed frame rate without device tests.

**Deliverable:** Performance dashboard, before/after traces, and monthly cost model for 2,000 MAU plus 2× growth.

**Done when:** Target budgets hold on the test devices and representative large boards/notebooks.

### Phase 24 — Export, import, and data portability
**Goal:** Let users keep their work.

**Implementation:** Audit existing PNG/JPEG/SVG/PDF/Mermaid/React exports for fidelity, permissions, and large-file failures. Add a structured Kidraw board/notebook backup format with schema version and import validation. Include images, notes, and page order; make export progress and failure visible. Document what will not round-trip.

**Deliverable:** Portability contract, sample files, and round-trip tests.

**Done when:** A sample board and notebook can be exported, reimported, and visually compared without material loss.

### Phase 25 — AI, billing, and claim boundaries
**Goal:** Make optional commercial/AI features safe to publish.

**Implementation:** Put AI behind clear consent and quotas; validate outputs before inserting layers, limit input size, and show cost/failure states. Decide whether billing is in launch scope. If yes, implement real checkout, webhook reconciliation, entitlement checks, refunds/support paths, and sandbox tests. If no, remove upgrade CTAs, sample invoices, and pricing promises. Apply the same evidence rule to marketing claims.

**Deliverable:** AI policy/limits and either verified billing flow or a free-only public experience.

**Done when:** No mock payment flow or unsubstantiated AI/security/plan claim is reachable in production.

## Wave 6 — Release with confidence

### Phase 26 — Security and privacy review
**Goal:** Protect user work and identity.

**Implementation:** Threat-model auth, sharing, uploads, HTML/Markdown rendering, embeds, AI endpoints, rate limits, CSRF, secrets, and data deletion. Add request validation, safe rendering, audit logging for sensitive changes, dependency review, and privacy/data-retention documentation. Verify backup encryption and restore access.

**Deliverable:** Risk register with fixes and reviewed privacy/terms copy.

**Done when:** Critical/high findings are closed or explicitly blocked from launch with an approved mitigation.

### Phase 27 — Observability, support, and operations
**Goal:** Detect and respond to failures.

**Implementation:** Add structured server errors, client error capture, save-failure metrics, collaboration disconnect metrics, upload failures, and cost alerts without logging note contents. Define an incident owner, runbooks, uptime checks, support form/email, and data-recovery procedure.

**Deliverable:** Dashboards, alert thresholds, and incident runbook.

**Done when:** A simulated save outage triggers an alert and the on-call owner can diagnose and communicate it.

### Phase 28 — Automated and human QA
**Goal:** Prevent regressions in the core promises.

**Implementation:** Cover permissions, schema migrations, autosave/recovery, note editing, export/import, and share revocation with meaningful tests. Add browser tests for first run and cross-device layouts. Run exploratory QA with slow/offline network, two tabs, multiple editors, long notes, large boards, and assistive technology. Keep test data anonymous.

**Deliverable:** CI gates, QA matrix, and signed test report.

**Done when:** No launch-blocking issue remains and core tasks pass in staging.

### Phase 29 — Staging, migration, and load rehearsal
**Goal:** Prove the production setup before opening access.

**Implementation:** Create isolated staging with production-like auth, DB, object storage, collaboration transport, and observability. Rehearse migration and rollback on a copy of data; verify backups with an actual restore. Generate realistic traffic from measured peak assumptions and at least 2× that peak, including saves and simultaneous board sessions. Set feature flags and deploy/rollback instructions.

**Deliverable:** Migration/restore evidence, load report, release checklist, and rollback runbook.

**Done when:** Required load holds, data survives restore, and rollback has been rehearsed without losing accepted edits.

### Phase 30 — Limited release and public launch
**Goal:** Launch gradually and learn.

**Implementation:** Invite a small cohort; track activation, save success, recoveries, errors, support volume, costs, and retention. Fix blocking issues, then expand access in steps. Publish the changelog, help pages, status/support contact, and accurate pricing. Review metrics weekly for the first month and create the next roadmap from observed needs.

**Deliverable:** Launch decision log and 30-day operating report.

**Done when:** The launch owner signs off on reliability, user task success, support readiness, and published claims.

## Reference patterns to study

These are research references, not implementation specifications or assets to copy. Capture the exact screenshot and review date in Phase 04 because products change.

- [Miro toolbars](https://help.miro.com/hc/en-us/articles/360017730553-Toolbars): separate creation, collaboration, and navigation controls. Use this to test whether Kidraw's editor can expose fewer controls at once.
- [Miro templates](https://help.miro.com/hc/en-us/articles/360017572134-Templates): a guided starting point with an easy blank option. Test the template chooser during onboarding.
- [Miro visual notes](https://help.miro.com/hc/en-us/articles/360035713254-Visual-notes): board-linked written context. Kidraw should support more than one durable note and clear links to board objects.
- [Goodnotes library organization](https://support.goodnotes.com/hc/en-us/articles/15303674514191-Organize-folders-and-documents-in-Goodnotes): notebook/folder discovery and recoverable trash. Study the retrieval task, not its visual styling.
- [Goodnotes search](https://support.goodnotes.com/hc/en-us/articles/7353743594127-How-to-Search-Your-Notes): search across titles, typed text, and handwriting. Start with reliable typed-text search; validate OCR separately.
- [OneNote organization](https://support.microsoft.com/en-gb/onenote/organize-your-notes): notebooks, sections, and pages. Use as an information-architecture reference, then test a simpler Kidraw structure first.
- [Excalidraw+ feature comparison](https://plus.excalidraw.com/plus): compare autosync, dashboard, sharing, exports, and libraries. Verify each Kidraw feature independently before making similar claims.

## Release gates and handoff template

**Do not publish broadly until:** private content access is verified, save/recovery and restore tests pass, real collaboration has a multi-instance result or is clearly scoped down, the site has no mock billing/false claims, staging load and rollback rehearsals pass, and support/monitoring are active.

For each phase issue, use this handoff format:

```text
Phase / owner / target release:
User problem and success metric:
Relevant repo paths and current behavior:
Design images and interaction spec:
Data/API changes and migration/rollback:
Accessibility, privacy, and failure states:
Implementation tasks and dependencies:
Verification (automated + device/user checks):
Observed result, screenshots, and decision log:
Reviewer sign-off and follow-up issues:
```

The first implementation PR should begin with Phase 01. Phase 04 design images are a required input for the visual build in Phases 06–10; engineering work on save reliability, permissions, and security can proceed once their contracts are reviewed.
