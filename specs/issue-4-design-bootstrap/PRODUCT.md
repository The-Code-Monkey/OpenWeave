# PRODUCT — Design bootstrap: DESIGN.md before screens (Issue #4)

Source spec: GitHub issue #4 "Spec: Design bootstrap — DESIGN.md before screens + initial prompt contract", labelled `ready-for-agent`. Checked-in copy of its user-facing content; keep in sync with the implementation.

## Problem Statement

As a user starting a new project in OpenWeave, I can immediately ask for screens, but nothing anchors what those screens should look like. Every generation starts from a one-line system prompt, so screens drift from each other in colour, typography, spacing, and voice, and there is no shared design language for the project. I also have no way to bring my own design system into OpenWeave, even though DESIGN.md (google-labs-code/design.md) exists precisely so a design system can be given to coding agents as a persistent document with machine-readable tokens and human-readable rationale.

I need a project to begin with a DESIGN.md: either generated for me from a short description of the product, or supplied by me (pasted or uploaded). Only once that document exists and I have accepted it should screens be built, and every screen built afterwards should follow it.

Separately, the contract for how the model returns code is only implied by today's one-line prompt. I need an explicit initial prompt that tells the model how to build a screen and exactly what to send back so it can be placed on the canvas reliably.

## Solution

A new project starts in a bootstrap state with no DESIGN.md. There is no separate brief field: the original bottom composer doubles as the brief. Sending a normal message there before a DESIGN.md exists generates a pretty basic DESIGN.md — neutral colours with a single primary accent — unless the message specifies specific colours, moods, or styles, which then drive the design. I can instead supply my own DESIGN.md by paste or file upload from a small + button in the composer, which also lets me attach images such as logos to the project. A generated document streams in and lands in an editable editor; I can revise it, regenerate it, or accept it. Acceptance is gated by light validation mirroring the DESIGN.md linter's key checks (frontmatter present, a primary colour defined, canonical sections present, no duplicate sections): a document with problems stays editable with the problems named, and cannot be accepted until they are fixed.

Until a DESIGN.md is accepted, no screen is built: sending in the composer creates the DESIGN.md draft instead, and its placeholder explains this. Existing screens on a canvas are never removed or altered by the gate. Once a DESIGN.md is accepted, it is persisted with the project, shown in the sidebar as the active design system (viewable, editable, replaceable), and injected into every screen generation — including regeneration and retry — as the normative source of truth.

Screen generation gets a real initial prompt (system prompt) with an output contract: reply with exactly one raw HTML fragment and nothing else; begin with a single style block defining `:root` custom properties copied from DESIGN.md tokens; then semantic markup using DESIGN.md component names; no scripts, external assets, or inline styles; designed for a narrow screen column. The existing return path (streamed fragment, assisted fence-stripping, title/token derivation, sandboxed rendering) stays as is — the contract strengthens what the model sends, not the transport.

## User Stories

1. As a user starting a new project, I want sending my first normal message in the original composer to generate a DESIGN.md for me, so that the project starts from a coherent design system instead of a blank guess.
2. As a user, I want the generated DESIGN.md to follow the DESIGN.md format (token frontmatter plus the canonical prose sections), so that it is usable by other agents and tools, not just OpenWeave.
3. As a user, I want to watch the DESIGN.md generate via streamed progress and cancel it if it goes wrong, so that I am not stuck waiting on a bad generation.
4. As a user, I want to edit the generated DESIGN.md before accepting it, so that the accepted document is mine, not just the model's first draft.
5. As a user, I want to regenerate the DESIGN.md from the same brief when the first attempt misses the mark, so that I can iterate before committing to a design system.
6. As a user, I want broken DESIGN.md documents to be flagged with the specific problem (missing frontmatter, missing primary colour, missing sections, duplicates), so that I can fix them instead of silently accepting a broken design system.
7. As a user, I want an invalid DESIGN.md to be un-acceptable until fixed, so that screens are never built against a broken source of truth.
8. As a user, I want to paste in a DESIGN.md I already have, so that an existing design system can drive a new OpenWeave project.
9. As a user, I want to upload a DESIGN.md file from disk, so that I do not have to copy large documents through a text box.
10. As a user, I want pasted and uploaded documents to go through the same validation and review step as generated ones, so that no path bypasses the quality gate.
11. As a user, I want my first message in a new project to create a basic DESIGN.md instead of a screen, so that the project cannot drift before its design system exists.
12. As a user, I want the composer placeholder to explain that a basic DESIGN.md is created first, so that the gate reads as guidance rather than a broken app.
13. As a user, I want DESIGN.md generation itself to use the model I have selected, so that the whole bootstrap works with my local setup.
14. As a user, I want every screen generated after acceptance to follow the DESIGN.md's colours, typography, spacing, shape, motion, and voice, so that screens cohere as one product.
15. As a user, I want the model to be told exactly what to send back — one HTML fragment, a style block sourced from DESIGN.md tokens, semantic markup, no scripts or external assets — so that screens render on the canvas reliably and consistently.
16. As a user, I want the screen's own style block to carry the DESIGN.md token values, so that previews and token lists reflect the accepted design system rather than invented values.
17. As a user, I want regeneration and retry to follow the same DESIGN.md and output contract as first generation, so that iterated screens do not drift from the system.
18. As a user, I want the accepted DESIGN.md to survive reloading the app, so that the project resumes with its design system intact.
19. As a user, I want to view the accepted DESIGN.md later, so that I can check what the screens are being built from.
20. As a user, I want to edit the accepted DESIGN.md, so that the design system can evolve as the project does.
21. As a user, I want to replace the accepted DESIGN.md with a newly generated or supplied one, so that a project can rebrand without starting over.
22. As an existing user with screens already on the canvas, I want my screens to remain untouched when the gate appears, so that adopting DESIGN.md never destroys work.
23. As a user, I want a project with existing screens but no DESIGN.md to be asked for one before new screens are built, so that old projects gain a design system before growing further.
24. As a user, I want the generated DESIGN.md's colours to pass basic contrast expectations, so that the system it establishes is usable out of the box.

## Out of Scope

- Parsing DESIGN.md frontmatter tokens into preview CSS variables, Tailwind/DTCG export, and embedding the upstream design.md linter/CLI as a dependency.
- Multi-project support and project folders on disk; DESIGN.md persists with the single current project only.
- Structured-output (JSON/tool-call) screen generation; the raw-fragment contract is strengthened, not replaced.
- Neighbouring-screen context, parallel variations, and design critique (agent-context step remains separate future work).
- Automatic conformance checking of generated screens against DESIGN.md (e.g. detecting invented colours in a fragment), and token reconciliation across screens.
- Rich markdown rendering/preview of DESIGN.md; editing is plain markdown text.
- Provider/model settings beyond the local Ollama scan already built; DESIGN.md generation uses the same selected local model.
