# RESUME — OpenWeave PR #3 review-comment sweep

Task: fix every review comment on https://github.com/The-Code-Monkey/OpenWeave/pull/3,
reply to each thread when fixed, resolve the thread, and push once all are handled.
(User also said: new comments may appear — re-fetch the comment list before replying.)

## State right now

- Branch: `feat/issue-1-generation-and-iteration` (checked out locally, tracks origin).
- Local commit **`dae7265`** ("fix: address review findings in parsing, streaming, and persistence")
  is **committed but NOT pushed**. It contains 10 file fixes (details below).
- Verified: `pnpm test` 30/30 pass, `pnpm build` (tsc + vite) passes, `cargo fmt --check` clean
  (run from `src-tauri/`). `cargo test`/`check` cannot run in this sandbox (missing pkg-config/WebKitGTK —
  known, already disclaimed in the PR body).
- Working tree is clean except untracked junk that must NOT be committed:
  `.agents/ .claude/ .cursor/ .github/ prometheus.lock prometheus.manifest resume.md`.
- Env setup for node tooling (node is NOT on default PATH):
  `export PATH="$HOME/.local/share/pnpm/bin:$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"`
- `gh` CLI is authed as The-Code-Monkey (repo owner) — can reply and resolve threads.

## What dae7265 already fixed (reply: "Fixed in dae7265")

| Comment | File | Fix |
|---|---|---|
| 5074275439 (2nd finding, UTF-8) | src-tauri/src/main.rs | stream buffer is now `Vec<u8>`, decoded per complete line (cancel/select part was fixed earlier in 258183e) |
| 5098379388 | src/lib/designDocument.ts | `content.replace(/\r\n?/g, '\n')` before split (validator + buildTokenCss) |
| 5098379403 | src/lib/designDocument.ts | front-matter lines skipped BEFORE fence-state toggling |
| 5107456602 | src/lib/designDocument.ts | `resolveTokenRef` maps `{typography.X.fontSize}` → `--type-X-size` etc (TOKEN_HEADS/TYPE_PROPS) |
| 5107456610 | src/lib/designDocument.ts | `stripYamlComment` + flow-mapping parsing in `buildTokenCss`; empty values skipped |
| 5107456615 | src/lib/designDocument.ts | component key `rounded` → `border-radius` |
| 5107456624 | src/lib/designPreview.ts | flow mappings + any-indent colors/spacing/rounded children + comment stripping + CRLF |
| 5107456628 | src/lib/ollamaGeneration.ts | `consolidateStyles` keeps LAST occurrence of repeated rules |
| 5107456634 | src/lib/ollamaGeneration.ts | numeric entities via `String.fromCodePoint` with range/surrogate guard |
| 5107456640 | src/lib/ollamaGeneration.ts | non-ok responses report `Ollama returned <status>: <body>`; unreachable msg reserved for fetch failures |
| 5107456649 (partial) | src/lib/placement.ts | `PositionedScreen.height` + `occupiedHeightOf` + exported `screensOverlap` — PLUMBING STILL PENDING (see below) |
| 5107456654 | src/lib/projects.ts | `memoryProjects` in-memory fallback in load/save |
| 5107456661 | src/lib/projects.ts | `MIGRATION_KEY` flag recorded once; empty list no longer re-migrates |
| 5107456666 | src/lib/projects.ts | migration wrapped in try/catch; storage failure no longer escapes startup |
| 5107456675 | src/lib/screenPlanner.ts | split only on trailing plural "pages" or a segment containing "page" |
| 5107456682 | src/lib/screenPlanner.ts | shared leading modifiers carried into every planned prompt |
| 5107456692 | src/lib/targetedEdit.ts | `WHOLE_PAGE_SCOPE` + ≥2 `REGION_PATTERNS` ⇒ not a localized edit |
| 5107456700 | src/lib/targetedEdit.ts | splice prefers exact `id` match; ties/ambiguity ⇒ reject (return null) |
| 5107463063 | src/lib/siteContext.ts | brand/logo markup checked before `h1` fallback |
| 5107463070 (partial) | src/lib/persistence.ts | `CANVAS_VERSION = 2` + legacy overlap re-layout in `parsePersistedCanvas` — **save sites must stamp the version (pending, in CanvasContext)** |

## Already fixed in EARLIER commits (reply referencing those commits)

- 4911554893 (main.rs:42 scan timeout) — fixed in `8372938` (reqwest `.timeout(5s)` + AbortController in ollamaModels.ts). Reply + resolve.
- 4911554908 (CanvasContext stale model scans) — fixed in `8372938` (`modelScanIdRef` guards). Reply + resolve.
- 5074275439 (1st finding, Cancel before streaming) — fixed in `258183e` (tokio::select on send()/error-body). Same thread as UTF-8 finding; one reply covers both, cite both commits. Reply + resolve.
- 5074275480 (image persistence failure) — fixed in `258183e` (`imagesStorageError` surfaced + rendered in App.tsx). Reply + resolve.
- 5074275501 (headings inside code fences) — fixed in `258183e` (fence tracking). Reply + resolve.
- ALREADY RESOLVED threads (no resolve needed; optional short confirmation reply):
  5074275448 (258183e), 5074275469 (258183e), 5074275490 (258183e), 5074275497 (258183e).

## REMAINING CODE WORK (not started) — exact plan

### src/context/CanvasContext.tsx
1. Import `CANVAS_VERSION` from `../lib/persistence`; stamp `version: CANVAS_VERSION` in the
   debounced save effect's payload AND in the new flush effect (completes 5107463070).
2. **5107456553** refreshModels `setModel`: keep the user's model —
   `names.includes(current) && current !== DEFAULT_MODEL ? current : names.includes(PREFERRED_MODEL) ? PREFERRED_MODEL : names[0]`.
3. **5074275463** DESIGN.md gate: `regenerateScreen`/`retryScreen` have ZERO callers (UI removed in
   6cacdd0; composer routes briefs to DESIGN.md generation when no doc is accepted). DELETE both
   functions, their `CanvasContextType` entries (lines ~113-114), and provider-value entries.
   Reply: form/buttons removed in 6cacdd0, gate unreachable, dead code deleted.
4. Interface: add `reportScreenHeight: (nodeId: string, height: number) => void` (for 5107456649).
5. New refs near the other refs (~line 308): `unmountedRef`, `screenHeightsRef` (Map<string, number>),
   `queuedJobsRef` (Set<string>), `cancelQueuedRef` (Set<string>); `reportScreenHeight` callback
   (set if `Number.isFinite(height)`).
6. **5107456557 + 5107456561** one unmount effect (deps `[canvasKey, projectId, abortBrowserGeneration]`):
   body sets `unmountedRef.current = false`; cleanup sets it `true`, cancels every registry entry
   (`cancelledRef.add` + `cancelGenerationViaTauri` + `abortBrowserGeneration`), then flushes canvas:
   `localStorage.setItem(canvasKey, JSON.stringify({ version: CANVAS_VERSION, nodes: nodesRef.current.map(sanitizeNode), edges: edgesRef.current.map(sanitizeEdge) }))` + `touchProject(projectId)` in try/catch.
   Also add `if (unmountedRef.current) return;` at the top of `runGeneration` (stops queued jobs).
7. **5107456585** `updateScreenNode`: also update `nodesRef.current` synchronously (map the same patch)
   so queued batches see completed HTML before React re-renders.
8. **5107456582** cancel-while-queued: in `runGeneration` after the unmount guard:
   `queuedJobsRef.current.delete(nodeId); if (cancelQueuedRef.current.delete(nodeId)) { updateScreenNode(nodeId, { isGenerating: false, generationError: 'Generation cancelled' }); return; }`.
   Register `queuedJobsRef.current.add(id)` when enqueueing every queued job (reference branch,
   duplicate branch, multi-screen batch). In `cancelScreenGeneration`, when there is NO registry entry
   but `queuedJobsRef.current.has(nodeId)`: delete from queuedJobsRef, add to cancelQueuedRef,
   recordChat cancelled, `updateScreenNode(nodeId, { isGenerating: false, generationError: 'Generation cancelled' })`.
9. **5107456564 + 5107456571** (~line 685):
   `wantsDuplicate = /\bduplicate\b/i.test(text) || /\bcopy\s+(?:this|that|it|them|the|screen|page|node)\b/i.test(text) || /\bmake\s+(?:a|an)\s+copy\b/i.test(text)`
   and add `make` to the `hasModifyVerb` regex list.
10. **5107456578 (MAJOR)** snapshot at job start: in the reference branch and duplicate-and-modify
    branch, the `.then()` callback must read `nodesRef.current.find(n => n.id === <id>)` WHEN THE JOB
    STARTS and build `previous`, `editMode` (`isLocalizedEdit(text) && Boolean(latest.data.htmlCode)`),
    `regenPrompt`, and `deviceType` from that latest node (return early if the node is gone).
    No more pre-captured `previous`/`regenPrompt` at enqueue time.
11. **5107456597** Delete-key handler: collect ALL selected ids
    (`nodesRef.current.filter(n => n.selected).map(n => n.id)`) and `deleteScreen` each (preventDefault once).
12. **5107456649** the four `placementForNewScreen` call sites (cloneReference ~692, screens map ~780,
    duplicateScreen ~919, acceptDesignDocument ~1096): add `height: screenHeightsRef.current.get(n.id)`
    to the mapped `PositionedScreen` objects. (Two of the four map-blocks are textually identical at
    10-space indent — use replaceAll or include surrounding context.)
13. Provider value object: drop `regenerateScreen`/`retryScreen`, add `reportScreenHeight`.

### src/App.tsx
1. **5074275456 + 5098379377** `handleAcceptDraft` success branch: add
   `setIsViewingDesign(false); setAcceptedDraft(''); setDesignError(undefined);`
   `handleSaveAccepted` success branch: add `setDesignError(undefined);`.
2. **5107456534** project-name input (~line 239): add `name="project-name"` and `aria-label="Project name"`.
3. **5107456541** move `const refreshProjects = () => setProjects(loadProjects());` ABOVE the route
   effect; `onHashChange` becomes `{ refreshProjects(); setRoute(parseRoute()); }`.

### src/components/Canvas/ScreenNode.tsx
1. **5107456544** `hasRealTitle`: `Boolean(data.title) && data.title !== 'Generating…'` (exact
   placeholder match, so a user rename starting with "Generating" stays visible/renameable).
2. **5107456548** label `<span>` → native `<button type="button">` (same className/title/onClick
   logic); add `aria-label="Screen name"` to the rename input.
3. **5107456649** destructure `reportScreenHeight` from `useCanvas()`; pass
   `onHeightReport={(h) => reportScreenHeight(id, h)}` to `<SandboxedPreview>`.

### src/components/Canvas/SandboxedPreview.tsx
1. **5107463058 (MAJOR)** 100vh growth loop: reporter script adds `viewport: window.innerHeight` to the
   postMessage; parent keeps `lastReportRef` ({content, viewport}, reset on htmlCode change) and REJECTS
   a report when `content > last.content && viewport - last.viewport === content - last.content`
   (growth fully explained by viewport growth). Guard needs finite viewport.
2. **5107456649** new prop `onHeightReport?: (height: number) => void`;
   `useEffect(() => { onHeightReport?.(height); }, [height, onHeightReport]);`.

### CSS
1. **5107463066** `_project-home.css` `.c-project-home`: replace `min-height: 100vh` with
   `height: 100%; overflow-y: auto;` (#root has height:100% per _reset.css).
2. **5107456548** `_screen-node.css` `.c-screen-node__label-text`: add button reset
   (`appearance:none; background:none; border:0; padding:0; font:inherit; color:inherit; cursor:pointer;`)
   and delete the `:not(.is-generating) … { cursor: text; }` rule.

### Tests to add (ponytail rule: one small test per non-trivial logic)
- `designDocument.test.ts`: CRLF doc validates clean; front matter containing a ``` block-scalar line
  doesn't hide ## Overview/## Colors; `buildTokenCss` — flow mapping `colors: {primary: "#111111"}`,
  `primary: "#111111" # brand` comment stripping, `{typography.body-md.fontSize}` → `var(--type-body-md-size)`,
  components `rounded: "{rounded.md}"` → `border-radius:var(--radius-md)`.
- NEW `screenPlanner.test.ts`: "Create a terms and conditions page" → 1 plan; "Create a black and white
  landing page" → 1 plan; "Create mobile contact and gallery pages" → ['a mobile contact page',
  'a mobile gallery page']; "make me the contact, gallery, and about pages" → 3 plans;
  "Create a contact page and a gallery page" → 2 plans.
- `placement.test.ts`: neighbour with `height: 2200` pushes a beside-placement down past its grown rect
  (expect `{x: 1608, y: 3216}` for source at (120,120) width 1440, neighbour (1608,120)).
- `persistence.test.ts`: unversioned payload with 320px-era overlapping positions gets re-spaced
  (b moves from (488,120) to (1608,120) at 1440 widths); payload stamped `version: CANVAS_VERSION`
  with overlaps loads unchanged.
- NEW `targetedEdit.test.ts` (isLocalizedEdit only — pure, no DOM): "Redesign the entire page with a new
  header and footer" → false; "Change header and footer colors" → false; "Make the heading bigger" → true;
  "Update the footer" → true.
- NEW `ollamaGeneration.test.ts`: consolidateStyles keeps last duplicate (red then blue → only blue);
  `deriveTitle('<h1>Smile &#128512;</h1>', 'x')` → contains 😀.
- NEW `designPreview.test.ts`: `colors: {primary: "#111111", neutral: "#FAFAFA"}` and 4-space children
  both parse into `parsed.colors`.
- OPTIONAL `projects.test.ts` (stub `globalThis.localStorage`): migration flag prevents re-import after
  delete-all + ensureInitialProject; blocked storage (setItem throws) doesn't escape and memory fallback
  keeps the created project visible via loadProjects.

## After the code work

1. `pnpm test`, `pnpm build`, `cd src-tauri && cargo fmt --check`. Commit (conventional message
   covering CanvasContext/App/ScreenNode/SandboxedPreview/CSS/test fixes). Do NOT push yet.
2. Re-fetch comments (new ones may have appeared):
   `gh api repos/The-Code-Monkey/OpenWeave/pulls/3/comments --paginate` (add `2>/dev/null` to silence
   the event-listen hint). Compare against the ledger above; handle any stragglers.
3. For EVERY thread: reply, then resolve.
   - Reply: `gh api repos/The-Code-Monkey/OpenWeave/pulls/3/comments/<comment_id>/replies -f body="…"`
     — cite the fixing commit (dae7265 / new commit / 8372938 / 258183e) + one line on what changed.
   - Resolve: `gh api graphql -f query='mutation($id: ID!){ resolveReviewThread(input:{threadId:$id}){ thread{ isResolved } } }' -f id=<PRRT_…>`
     NOTE: this GitHub schema uses `isResolved` (NOT `resolved`) and the mutation returns
     `thread { isResolved }`. All threads have `viewerCanResolve: true`.
   - Skip resolving the 4 already-resolved threads (5074275448, 5074275469, 5074275490, 5074275497).
4. Push: `git push origin feat/issue-1-generation-and-iteration`.
5. Delete resume.md (or leave untracked — user's call), final summary to user.

## Thread ID ledger (comment id → PRRT thread id) — all currently UNRESOLVED unless noted

4911554893→PRRT_kwDOWApmBc7DvYMe · 4911554908→PRRT_kwDOWApmBc7DvYMn · 5074275439→PRRT_kwDOWApmBc7JmHvV ·
5074275448→PRRT_kwDOWApmBc7JmHvZ (RESOLVED) · 5074275456→PRRT_kwDOWApmBc7JmHvf · 5074275463→PRRT_kwDOWApmBc7JmHvj ·
5074275469→PRRT_kwDOWApmBc7JmHvn (RESOLVED) · 5074275480→PRRT_kwDOWApmBc7JmHvs · 5074275490→PRRT_kwDOWApmBc7JmHvz (RESOLVED) ·
5074275497→PRRT_kwDOWApmBc7JmHv2 (RESOLVED) · 5074275501→PRRT_kwDOWApmBc7JmHv6 · 5098379377→PRRT_kwDOWApmBc7KdirU ·
5098379388→PRRT_kwDOWApmBc7Kdire · 5098379403→PRRT_kwDOWApmBc7Kdiro · 5107456534→PRRT_kwDOWApmBc7KyL1J ·
5107456541→PRRT_kwDOWApmBc7KyL1P · 5107456544→PRRT_kwDOWApmBc7KyL1S · 5107456548→PRRT_kwDOWApmBc7KyL1V ·
5107456553→PRRT_kwDOWApmBc7KyL1Y · 5107456557→PRRT_kwDOWApmBc7KyL1b · 5107456561→PRRT_kwDOWApmBc7KyL1g ·
5107456564→PRRT_kwDOWApmBc7KyL1i · 5107456571→PRRT_kwDOWApmBc7KyL1m · 5107456578→PRRT_kwDOWApmBc7KyL1r ·
5107456582→PRRT_kwDOWApmBc7KyL1v · 5107456585→PRRT_kwDOWApmBc7KyL1y · 5107456597→PRRT_kwDOWApmBc7KyL14 ·
5107456602→PRRT_kwDOWApmBc7KyL17 · 5107456610→PRRT_kwDOWApmBc7KyL2B · 5107456615→PRRT_kwDOWApmBc7KyL2G ·
5107456624→PRRT_kwDOWApmBc7KyL2L · 5107456628→PRRT_kwDOWApmBc7KyL2P · 5107456634→PRRT_kwDOWApmBc7KyL2T ·
5107456640→PRRT_kwDOWApmBc7KyL2Y · 5107456649→PRRT_kwDOWApmBc7KyL2b · 5107456654→PRRT_kwDOWApmBc7KyL2f ·
5107456661→PRRT_kwDOWApmBc7KyL2k · 5107456666→PRRT_kwDOWApmBc7KyL2n · 5107456675→PRRT_kwDOWApmBc7KyL2t ·
5107456682→PRRT_kwDOWApmBc7KyL20 · 5107456692→PRRT_kwDOWApmBc7KyL26 · 5107456700→PRRT_kwDOWApmBc7KyL3A ·
5107463058→PRRT_kwDOWApmBc7KyMyj · 5107463063→PRRT_kwDOWApmBc7KyMyl · 5107463066→PRRT_kwDOWApmBc7KyMyo ·
5107463070→PRRT_kwDOWApmBc7KyMyr

Full comment bodies (if /tmp was wiped): re-fetch via the gh api call above; the CodeRabbit bodies
contain an "ai-agent-prompt" block per comment describing the expected fix.

## Notes / decisions already made

- 5074275463 (DESIGN.md gate): decided to DELETE dead `regenerateScreen`/`retryScreen` rather than add
  explanations — verified zero callers anywhere in src/.
- 5107463070 (legacy card overlap): decided on versioned canvas payloads + overlap-triggered re-layout
  (persistence.ts done; stamping in CanvasContext pending). Reply should mention re-spacing legacy
  overlapping layouts once, current canvases untouched.
- 5107456553: keep user's installed model; DEFAULT_MODEL placeholder still yields PREFERRED when installed.
- Height plumbing (5107456649) goes through a context-level ref map (not node data) to avoid canvas
  persistence churn; placement candidates still use MIN occupied height (new screens aren't measured yet) —
  note this limit in the reply.
- Ponytail skill is active for this session's style rules (minimal diffs, concise replies ending with
  what was skipped/risks).