# TECH — Design bootstrap: DESIGN.md before screens (Issue #4)

Architecture, sequencing, and validation for the approved spec in `PRODUCT.md` (GitHub issue #4). Keep in sync with the implementation.

## Implementation Decisions

- **Bootstrap state:** A project is in bootstrap until an accepted DESIGN.md exists. Bootstrap UI lives in the sidebar's (currently empty) upper area; the bottom-pinned model field and composer remain visible, with the composer disabled and its placeholder explaining the gate. Model selection is not gated — DESIGN.md generation uses the currently selected model.
- **Two supply paths, one review step:** Generated (from a single free-text brief), pasted, and uploaded documents all land in the same editable draft with the same validation and accept/reject outcome. File upload reads a local `.md` text file in the browser/webview; no native file dialog dependency is introduced.
- **DESIGN.md generation prompt:** A dedicated system prompt instructs the model to output exactly one DESIGN.md document and nothing else, following the published format: YAML frontmatter tokens (`version`, `name`, `description`, `colors` including a `primary`, `typography` levels, `rounded`, `spacing`, `motion`, `components` values referencing tokens by `{path}` syntax) followed by the canonical sections in order (Overview, Colors, Typography, Layout, Shapes, Motion & Micro-interaction, Voice & Content Strategy, Components, Do's and Don'ts). Constraints: only widely available font-stack names, WCAG AA contrast for implied text/background pairs, prose values matching frontmatter exactly, product-specific Do's and Don'ts.
- **Validation (accept gate):** Deterministic checks only, mirroring the key linter rules without adopting the external linter as a dependency: frontmatter fences present, a `colors.primary` token defined in the frontmatter, Overview and Colors sections present, no duplicate section headings. Problems are listed by name; a document with any problem cannot be accepted. Unknown sections and extra tokens are tolerated, per the format's consumer behaviour.
- **Screen initial prompt:** The one-line default system prompt is replaced by a screen-builder prompt with an explicit output contract: reply with exactly one HTML fragment and nothing else (no fences, explanation, doctype/html/head/body); begin with a single style block defining `:root` custom properties for every token used, values copied from DESIGN.md; then semantic markup using DESIGN.md component names as classes; no scripts, external assets, or inline style attributes; inert links/buttons; designed for a narrow (~320px) screen column with flowing height. If a needed value is missing from DESIGN.md, the closest token is used rather than an invented value.
- **DESIGN.md injection:** The accepted document's full text is appended to the screen-generation system prompt on the backend when present, for first generation, regeneration, and retry alike. DESIGN.md generation itself never receives a DESIGN.md injection. Injection is prompt-level only in this work: frontmatter tokens are not yet parsed into preview CSS variables (each fragment's style block carries its own values).
- **Code return path unchanged:** Streamed raw fragment → assisted fence-stripping → title/token derivation → sandboxed iframe rendering, with generation-ID-scoped streaming and cancellation as already built. DESIGN.md generation streams through the same provider/cancellation plumbing via its own command, returning the stripped markdown text to the frontend.
- **Persistence:** The accepted DESIGN.md (content, source, updated time) is stored separately from the canvas payload and sanitized on load with safe defaults; absence means bootstrap state. Replacing or clearing it returns the project to bootstrap (existing screens untouched, new generation blocked again).
- **Existing projects:** Canvases with screens but no DESIGN.md enter bootstrap for new generations only. Nothing migrates or deletes existing nodes/edges.

## Sequencing

1. Backend: screen-builder initial prompt + DESIGN.md generation prompt, DESIGN.md injection into screen generations, shared streaming core, `generate_design_document` command.
2. Frontend pure logic: DESIGN.md validation + persistence parsing (+ unit tests).
3. Frontend state: design document state in the canvas owner, generation of a DESIGN.md via streamed events, hard gate on screen generation.
4. Frontend UI: sidebar bootstrap (brief, generate, paste/upload, editable draft with problems, accept), active-document view/replace, disabled composer before acceptance.
5. Verify: frontend tests/build, backend tests where system dependencies allow, live paste/upload/accept flow in the browser, native generation checklist.

## Testing Decisions

- A good test asserts external behaviour only: given this document text, these problems (or none) are reported and it is/isn't acceptable; given this stored payload, this is the loaded state; given a generation request with a DESIGN.md, the system prompt sent to the provider contains it after the builder contract.
- **DESIGN.md validation and persistence parsing (new pure seam):** Unit tests for the validation rules (valid minimal document, missing frontmatter, missing primary colour, missing sections, duplicate headings) and for stored-payload parsing (previous/absent/malformed payloads load as bootstrap or safe defaults). This mirrors the existing pure-logic test style for placement/persistence/routing.
- **Prompt composition (existing backend seam):** Unit tests alongside the existing payload tests asserting the screen-builder contract is the default system prompt and that a supplied DESIGN.md is appended to it, and that DESIGN.md generation uses its own prompt without injection. No network or provider mocking.
- **Acceptance flow:** Exercised through the public canvas/design actions in tests where the harness allows (draft with problems cannot be accepted; valid draft becomes the active document and unblocks generation payload construction). 
- **Manual verification:** In the running app: paste a valid minimal DESIGN.md and accept it (composer enables, sidebar shows the active document); paste an invalid one and confirm named problems block acceptance; upload a `.md` file and confirm it lands in the draft; replace the accepted document and confirm the gate returns; reload and confirm persistence. Live model generation of a DESIGN.md and of a screen under the new prompt require the native shell and are verified there (the sandbox cannot run it — generation commands need the desktop bridge).
- **Regression gates:** Existing frontend unit tests and production build keep passing; backend unit tests keep passing where system dependencies allow.

## Further Notes

- This is the bootstrap half of the roadmap's DESIGN.md work (previously Step 5); agent context (Step 3) and project export (Step 4) remain separate specs. The accepted-DESIGN.md injection point is designed so those later steps can reuse it.
- The DESIGN.md format is version `alpha` and evolving upstream (google-labs-code/design.md). The generation prompt targets the current published schema and canonical section order; validation tolerates unknown content per the format's consumer behaviour to reduce churn when the format changes.
- The hard gate is a deliberate product choice for this step: screens built before a design system exists are exactly the drift this feature exists to prevent. Existing canvases keep their screens; only new generation waits for a DESIGN.md.
- Note on process: this spec was published to GitHub Issues with the `ready-for-agent` label, following the repo's established spec flow from issue #1.
