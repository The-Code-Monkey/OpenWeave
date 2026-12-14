# OpenWeave

AI-native UI design canvas and prototyping desktop app. Generate screens with natural language, preview them in isolated iframes, and connect screens visually on an infinite React Flow canvas.

## Stack

- **Host:** Tauri v2 (Rust) — `src-tauri/`
- **UI:** React 18 + TypeScript + Vite
- **Canvas:** React Flow (`reactflow`)
- **Styling:** ITCSS with CSS Custom Properties — no Tailwind
- **State:** Native React Context (`CanvasContext.tsx`) — no Zustand/Redux/Jotai

Third-party runtime packages are limited to `react`, `react-dom`, `reactflow`, and `@tauri-apps/api`.

## Project layout

```
src-tauri/
  src/main.rs            Tauri commands + event emission
  src/ai/mod.rs          Provider endpoints, payloads, auth, response parsing
  src/ai/types.rs        LLMRequest / ScreenGenerationOutput / ProviderType
src/
  App.tsx                Canvas + right prompt sidebar (Ollama model picker)
  context/CanvasContext.tsx
  components/Canvas/
    InfiniteCanvas.tsx
    ScreenNode.tsx
    SandboxedPreview.tsx
  styles/                ITCSS layers + main.css
  types/canvas.ts
```

## Development

```bash
pnpm install
pnpm tauri:dev      # or: pnpm dev for the browser-only frontend
pnpm test           # frontend unit tests for the pure canvas logic
```

Build:

```bash
pnpm build           # type-check + Vite production build
pnpm tauri:build     # native bundle
```

### Linux prerequisites for Tauri

Tauri v2 needs WebKitGTK 4.1 and GTK 3 development packages plus `pkg-config`:

```bash
sudo apt install pkg-config libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

The frontend builds without these; only the native shell requires them.

## AI providers

The UI is currently Ollama-only: the right sidebar's model dropdown is populated by scanning the local Ollama server (`list_ollama_models` → `GET http://localhost:11434/api/tags`, with a direct-fetch fallback in browser-only dev), and generation always uses the `Ollama` provider with the selected model. Refresh button rescans; if Ollama is unreachable the sidebar shows an alert and keeps the last/default model selectable.

The backend router still supports the other providers below (dormant, not reachable from the UI) for future re-enabling. `generate_screen_layout` routes to:

| Provider | Default endpoint | Auth |
| --- | --- | --- |
| Ollama | `http://localhost:11434/api/generate` | none |
| LM Studio | `http://localhost:1234/v1/chat/completions` | none |
| OpenAI | `https://api.openai.com/v1/chat/completions` | `Authorization: Bearer` |
| Anthropic | `https://api.anthropic.com/v1/messages` | `x-api-key` |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` | `?key=` |

Override any endpoint with `baseUrl` on the request payload (not exposed in the current UI).

The command streams provider output (SSE for OpenAI-compatible/Anthropic/Gemini, NDJSON for Ollama) and emits Tauri events while working. Every event payload carries the request's `generationId`, so concurrent generations are routed independently:

- `ai-generation-start` — `{ generationId, endpoint }`
- `ai-generation-chunk` — `{ generationId, delta }`, one text delta from the stream
- `ai-generation-complete` — `{ generationId, htmlCode }`

The `cancel_generation` command aborts an in-flight generation by id. On completion the screen's title and design tokens are derived from the generated HTML itself (first heading; CSS custom property names actually used), not invented by the backend.

The generating screen shows a live character count while it streams in.

Rust unit tests for the stream parsers:

```bash
cd src-tauri && cargo test
```

## Canvas behaviour

- Each generation creates a `screenNode` with a generating spinner and live character count, placed in the first free canvas slot (never overlapping an existing screen). Several generations can run concurrently; the prompt sidebar is not locked while one runs. The sidebar's send button sits inside the prompt textarea.
- Screen nodes support rename (inline), regenerate-in-place from an edit instruction (current HTML is sent as context; the old screen is preserved on failure/cancel), duplicate, delete (with connected edges), cancel while generating, and retry after failure using the retained prompt.
- Generated HTML is rendered in a sandboxed iframe (`sandbox="allow-scripts"`) with its own scoped CSS variables, so generated styles cannot leak into the host UI.
- Nodes expose source/target handles so screens can be linked with React Flow edges.
- New edges default to the `navigate` interaction. Click an edge (or its label) to open the inspector and switch it to `button_click`, `submit`, `custom`, or delete it.
- Nodes and edges autosave to `localStorage` under `openweave.canvas.v1` (debounced). Interrupted generations are marked on reload instead of respawning a spinner.
- Background dots, minimap, and zoom controls are enabled.

## Styling

ITCSS layers live in `src/styles/`:

1. Settings — variables
2. Tools — reserved for reusable patterns
3. Generic — reset
4. Elements — base element styles
5. Objects — layout and canvas
6. Components — screen node, prompt sidebar, preview
7. Utilities — helpers

All colors, spacing, radii, typography, and shadows come from `var(--…)` tokens in `1-settings/_variables.css`.
