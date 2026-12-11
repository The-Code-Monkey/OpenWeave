OpenWeave Overview & Architecture
What is OpenWeave?
OpenWeave is an AI-native UI design canvas and prototyping environment. Unlike traditional design applications (such as Figma or Adobe XD) that require building interfaces element-by-element on a blank frame, OpenWeave lets users generate, iterate on, and prototype full user interfaces (web and mobile) using natural language, screenshots, code snippets, or voice commands.
Key Features & How It Works
Infinite AI Design Canvas: Users start on a dynamic canvas where they provide product briefs, sketches, or URLs. The platform generates high-fidelity, component-driven UI layouts complete with color schemes, typography, and spacing.
AI Design Agent: Rather than handling single isolated prompts, an underlying agent maintains full project context across screens. It tracks user feedback, generates parallel layout variations, and critiques design choices in real time.
Interactive Screen Stitching: Users can link screens visually. OpenWeave infers user interaction paths (e.g., clicking a button generates and transitions to an appropriate "next screen" like a checkout or success page).
Design Systems (DESIGN.md): It extracts or exports design tokens (colors, typography rules, component constraints) into standard formats like DESIGN.md or connects via Model Context Protocol (MCP) to sync directly with developer coding tools.
Code Rendering Core: Under the hood, OpenWeave renders generated layouts into real HTML/CSS.
Desktop Application Architecture
Building a desktop app equivalent that can run any AI backend (local open-weights models via Ollama/vLLM, or hosted models like Claude, OpenAI, and Gemini) requires decoupled, local-first system engineering.
System Topology
+-------------------------------------------------------------------------+

|                        DESKTOP ENGINE (Tauri / Electron)                 |
|                                                                         |
|  +---------------------------+       +-------------------------------+  |
|  |   Canvas UI Frontend      |       |    Local Design Runtime       |  |
|  |   (React Flow / Canvas)   | <---> |   (Sandboxed HTML Renderer)   |  |
|  +---------------------------+       +-------------------------------+  |
|                ^                                    ^                   |
+----------------|------------------------------------|-------------------+
                 v                                    v
   +---------------------------+        +---------------------------+
   |    Unified AI Router      | <----> |  Structured Parser/Agent  |
   +---------------------------+        +---------------------------+
        /                 \
       v                   v
+----------------+   +-------------------+
|  Local Engines |   |   Hosted APIs     |
| (Ollama, LM    |   | (Anthropic, OpenAI|
| Studio, vLLM)  |   |  Google Gemini)   |
+----------------+   +-------------------+
Component breakdown
Layer
Recommended Stack
Core Responsibility
Desktop Core
Tauri (Rust) / Electron
Application shell, native OS access, local file system operations, low-memory background processing.
Canvas Engine
React Flow / tldraw / Pixi.js
Rendering the infinite workspace, managing visual screen nodes, and handling user layout interactions.
Sandbox Runtime
Web Components / Iframes
Isolating generated HTML/Tailwind CSS rendering from the host desktop application environment.
Model Router
Vercel AI SDK Core / Custom API Router
Standardizing prompt structures and normalizing responses between cloud models and local backends.

1. Core Architecture Layers
Desktop Application Core: Build with Tauri (Rust) or Electron. Tauri is recommended for lighter memory consumption and low latency when running beside local AI engines.
Canvas Engine: Use libraries like React Flow, tldraw, or Pixi.js for an infinite canvas UI that displays screens, wireframes, and connection paths.
UI Sandboxing & Preview: Use iframe-based isolation or standard Web Components to render generated HTML/Tailwind CSS safely inside canvas nodes without clashing with the main UI styles.
2. Model Agnostic Integration (Bring-Your-Own-AI)
To allow users to switch seamlessly between cloud APIs and offline local hardware, implement a Provider Translation Abstraction:

Standard Interface Engine: Normalize inputs across providers using frameworks like standard OpenAI-compatible API contracts or Vercel AI SDK Core.
Local Provider Endpoints:
Connect to local servers using standard REST/Ollama channels: http://localhost:11434 (Ollama), http://localhost:1234/v1 (LM Studio), or vLLM.
Structured Output Enforcement: Small local models can struggle with raw layout synthesis. Enforce strict JSON Schema output (using tool-calling capabilities, JSON Mode, or Grammar-guided decoding like GBNF via llama.cpp) to guarantee valid code/component structure generation.
3. Execution & Workflow Logic
Prompt & Context Injection:
Provide system prompts detailing a modern frontend component library (e.g., Tailwind CSS + Shadcn design tokens).
Include neighboring screens and design system context (DESIGN.md) in the active context window.
Layout Synthesis:
The selected model outputs structured UI descriptions or raw HTML/Tailwind fragments.
The app parses the response and mounts the rendered preview on the canvas.
Screen Linkage (Flow Prototyping):
Maintain a canvas graph structure where screen nodes are connected by interaction edges (e.g., Screen A -> button_click -> Screen B).
Local Export:
Allow users to save projects locally as standard project directories containing HTML/CSS/React components and DESIGN.md files.

