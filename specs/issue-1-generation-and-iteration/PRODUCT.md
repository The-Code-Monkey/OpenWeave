# PRODUCT — Real generation output and per-screen iteration (Issue #1)

Source spec: GitHub issue #1 "Spec: Real generation output and per-screen iteration (Steps 1–2)", labelled `ready-for-agent`. This file is the checked-in copy of its user-facing content; keep it in sync with the implementation.

## Problem Statement

As a user of OpenWeave, every generated screen arrives mislabelled and indistinguishable: they are all titled "Generated Screen", and every screen claims the same two design tokens regardless of what it actually contains. I cannot trust the tokens shown on a screen, find a screen on the canvas by name, or tell what a screen is meant to be. That makes the canvas unusable as a multi-screen project beyond the first one or two screens.

When a screen is close but not right, I also have no way to fix it in place. My only option is to generate a brand-new, disconnected screen from a fresh prompt and lose the work already done. There is no way to rename, duplicate, delete, or regenerate a single screen, and no way to stop a generation that is going wrong — I must wait for it to finish or fail, and I cannot start another generation while one is running. Failed generations dump raw error text into the screen as if it were content.

Finally, new screens are placed by a simple counting rule, so after I delete screens the next generation can land on top of an existing screen. The canvas quickly turns into an overlapping pile I have to disentangle by hand before I can keep working.

## Solution

Each completed generation is honestly labelled from its own output: the screen gets a title derived from the generated content, and its design-token list reflects the CSS custom properties the generated screen actually defines or uses. The fake, constant token list and the invented "next actions" are removed.

A screen becomes a workable unit on the canvas. I can rename it, duplicate it, delete it (with its connections), regenerate it in place from an edit instruction while keeping my existing version if the regeneration fails or is cancelled, and cancel any in-flight generation. Several generations can run at once, each tracked independently, and a failed or cancelled new screen stays on the canvas in an explicit error state with a retry action instead of masquerading as content. New screens are placed in the first free slot on the canvas, so they never land on top of an existing screen, including after deletions.

## User Stories

1. As a user, I want a generated screen to be titled after its actual content, so that I can find and distinguish screens on a crowded canvas.
2. As a user, I want the title to come from the screen's main heading when one exists, so that the name reflects what the screen is.
3. As a user, I want a sensible title fallback when the generated HTML has no heading, so that screens are never all identically named by default.
4. As a user, I want the design tokens shown on a screen to be the CSS custom properties that screen actually defines or uses, so that I can trust the list.
5. As a user, I want each token listed once even if the generated screen uses it repeatedly, so that the token list stays readable.
6. As a user, I want generated screens to not display invented actions or tokens that the screen does not contain, so that I am not misled about what was generated.
7. As a user, I want a screen's own generated styles to take precedence in its preview, with the app's default token values only as a fallback, so that each preview looks like the screen that was actually generated.
8. As a user, I want to rename a screen by editing its title in place, so that I can give screens meaningful names.
9. As a user, I want an empty or unchanged rename to leave the previous title intact, so that I cannot accidentally blank a screen's name.
10. As a user, I want to abandon a rename while typing, so that I can change my mind without side effects.
11. As a user, I want to delete a screen from the canvas, so that I can remove screens I no longer need.
12. As a user, I want deleting a screen to also remove its connections to other screens, so that no orphan edges are left pointing at a screen that no longer exists.
13. As a user, I want to duplicate a finished screen, so that I can explore a variation without regenerating from scratch.
14. As a user, I want a duplicate to carry the original's content, tokens, and originating prompt, but none of its connections, so that the copy is a clean starting point.
15. As a user, I want a duplicate to be clearly marked as a copy, so that I can tell original and copy apart on the canvas.
16. As a user, I want duplication to be unavailable while the original is still generating, so that I never copy a half-finished screen.
17. As a user, I want to regenerate a screen in place from an edit instruction, so that I can refine it without losing its place or its connections.
18. As a user, I want regeneration to send both my instruction and the screen's current content to the provider, so that the result builds on what already exists rather than starting over.
19. As a user, I want my existing screen to stay visible while its regeneration is running, so that I can keep judging the current version.
20. As a user, I want a failed regeneration to leave my existing screen untouched, so that a provider error never destroys finished work.
21. As a user, I want a cancelled regeneration to restore my existing screen exactly as it was, so that cancelling is always safe.
22. As a user, I want to cancel an in-flight generation, so that I can abandon a run that is going in the wrong direction instead of waiting for it.
23. As a user, I want cancelling to stop the provider request promptly, so that no further work or cost is incurred.
24. As a user, I want late output from a cancelled or finished generation to be ignored, so that a stale stream cannot overwrite a screen afterwards.
25. As a user, I want to start a new generation while another is still running, so that I am not blocked waiting for a single slow provider.
26. As a user, I want each running generation to report its own progress on its own screen only, so that concurrent generations do not corrupt each other's status.
27. As a user, I want a failed new screen to remain on the canvas showing the error, so that I can see what failed without error text being rendered as screen content.
28. As a user, I want to retry a failed or cancelled new screen with its original prompt, so that I can recover from transient provider failures.
29. As a user, I want to delete a failed or cancelled screen instead of retrying it, so that dead ends can be cleared away.
30. As a user, I want a newly generated screen to appear in a free area of the canvas, so that it never covers an existing screen.
31. As a user, I want placement to keep working correctly after I delete screens, so that freed space is reused instead of causing overlaps.
32. As a user, I want a screen generated in response to a specific existing screen to appear beside that screen, so that related screens stay grouped.
33. As a user, I want regeneration to be unavailable while that same screen is already generating, so that a single screen never has two competing generations.
34. As a user, I want my screens, their titles, tokens, prompts, and connections to survive an app reload, so that iteration can continue across sessions.
35. As a user, I want canvases saved by the previous version to still load after this change, so that upgrading does not lose my existing work.
36. As a user, I want a generation interrupted by closing the app to be marked as interrupted on reload rather than spinning forever, so that the canvas state stays truthful.
37. As a user, I want the design-token list and title I see after regeneration to describe the new content, so that screen metadata is always current.
38. As a user, I want duplicate, rename, and regenerate controls to be reachable from the screen itself on the canvas, so that I do not need a separate management view to iterate.

## Out of Scope

- Agent context beyond regeneration: neighbouring screens, project-wide context, parallel variations, and design critique remain future work; regeneration's current-screen context is the only context injection here.
- Design-system authoring, DESIGN.md import/export, and using tokens as input to future generations.
- Project files on disk: save/load/export of projects as folders, HTML/React export, and multi-project support. Persistence remains the single-canvas autosave, made backward compatible.
- Screen stitching: clickable previews, inferred next screens, connection-driven navigation, and any prediction of next actions (the field is removed, not implemented).
- Structured-output enforcement by the model (JSON mode, tool calling, grammar decoding) and provider-specific response shaping.
- Endpoint configuration UI and persisting provider/model/key settings. (Post-spec follow-up in the same PR: local Ollama model discovery was added — the sidebar scans the local Ollama server for installed models; provider selection and API-key entry were removed from the UI, making generation local-Ollama-only for now.)
- Undo/redo, multi-select operations, resizing screens, device/viewport frames, and image, screenshot, URL, or voice input.
