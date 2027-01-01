import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import {
  Node,
  Edge,
  OnNodesChange,
  OnEdgesChange,
  OnConnect,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
} from 'reactflow';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  ScreenData,
  ScreenDeviceType,
  LLMRequestPayload,
  ScreenGenerationOutput,
  InteractionEdgeData,
  InteractionKind,
} from '../types/canvas';
import {
  fetchOllamaModelsViaHttp,
  OLLAMA_UNREACHABLE_MESSAGE,
} from '../lib/ollamaModels';
import {
  DESIGN_MD_SYSTEM_PROMPT,
  closeUnterminatedFrontmatter,
  consolidateStyles,
  deriveTitle,
  deviceSystemPrompt,
  extractDesignTokens,
  isStageBoundary,
  screenSystemPrompt,
  streamGenerateViaHttp,
  stripCodeFences,
} from '../lib/ollamaGeneration';
import { inferDeviceType, widthForDevice } from '../lib/screenSize';
import { extractSiteContext } from '../lib/siteContext';
import { planScreens } from '../lib/screenPlanner';
import {
  EDIT_SYSTEM_PROMPT,
  buildEditPrompt,
  cursorSelectorForInstruction,
  isLocalizedEdit,
  spliceFragment,
} from '../lib/targetedEdit';
import { buildDesignPreviewHtml, parseDesignFrontmatter } from '../lib/designPreview';
import {
  designKeyForProject,
  parseDesignDocument,
  serializeDesignDocument,
  type DesignDocument,
  type DesignSource,
} from '../lib/designDocument';
import {
  imagesKeyForProject,
  parseProjectImages,
  serializeProjectImages,
  toImagePayload,
  type ProjectImage,
} from '../lib/projectAssets';
import { placementForNewScreen } from '../lib/placement';
import {
  canvasKeyForProject,
  parsePersistedCanvas,
  sanitizeNode,
  sanitizeEdge,
  type PersistedCanvas,
} from '../lib/persistence';
import { touchProject } from '../lib/projects';
import {
  beginGeneration,
  buildRegenerationPrompt,
  emptyRegistry,
  finishGeneration,
  makeGenerationId,
  routeChunk,
  withChunk,
  type ActiveGeneration,
  type GenerationKind,
  type GenerationRegistry,
  type ScreenSnapshot,
} from '../lib/generationRouting';

export interface CanvasContextType {
  nodes: Node<ScreenData>[];
  edges: Edge<InteractionEdgeData>[];
  selectedEdgeId: string | null;
  activeModel: string;
  availableModels: string[];
  isLoadingModels: boolean;
  modelsError?: string;
  refreshModels: () => Promise<void>;
  onNodesChange: OnNodesChange;
  onEdgesChange: OnEdgesChange;
  onConnect: OnConnect;
  setModel: (model: string) => void;
  selectEdge: (id: string | null) => void;
  updateEdgeInteraction: (id: string, interaction: InteractionKind) => void;
  removeEdge: (id: string) => void;
  clearCanvas: () => void;
  addScreenNode: (id: string, x: number, y: number, data: ScreenData) => void;
  updateScreenNode: (id: string, patch: Partial<ScreenData>) => void;
  generateScreen: (prompt: string, sourceNodeId?: string) => Promise<void>;
  regenerateScreen: (nodeId: string, instruction: string) => Promise<void>;
  retryScreen: (nodeId: string) => Promise<void>;
  cancelScreenGeneration: (nodeId: string) => void;
  renameScreen: (nodeId: string, title: string) => void;
  deleteScreen: (nodeId: string) => void;
  duplicateScreen: (nodeId: string) => void;
  designDocument: DesignDocument | null;
  generateDesignDocument: (
    brief: string,
    onProgress?: (text: string) => void,
  ) => Promise<string>;
  cancelDesignGeneration: () => void;
  acceptDesignDocument: (content: string, source: DesignSource) => boolean;
  clearDesignDocument: () => void;
  projectImages: ProjectImage[];
  addProjectImages: (images: { name: string; dataUrl: string }[]) => void;
  removeProjectImage: (id: string) => void;
  imagesStorageError?: string;
  canvasStorageError?: string;
  projectId: string;
  projectName: string;
  renameProject: (name: string) => void;
  deselectNode: (id: string) => void;
  chatHistory: ChatEntry[];
  recordChat: (role: ChatRole, text: string) => void;
}

export type ChatRole = 'user' | 'system';

export interface ChatEntry {
  id: string;
  role: ChatRole;
  text: string;
  ts: number;
}

const loadChatHistory = (storageKey: string): ChatEntry[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is ChatEntry =>
        !!e &&
        typeof e === 'object' &&
        typeof (e as ChatEntry).text === 'string' &&
        ((e as ChatEntry).role === 'user' || (e as ChatEntry).role === 'system'),
    );
  } catch {
    return [];
  }
};

const CanvasContext = createContext<CanvasContextType | undefined>(undefined);

const loadCanvas = (storageKey: string): PersistedCanvas => {
  if (typeof localStorage === 'undefined') return { nodes: [], edges: [] };
  try {
    return parsePersistedCanvas(localStorage.getItem(storageKey));
  } catch {
    return { nodes: [], edges: [] };
  }
};

/** Fallback shown until the local Ollama scan returns available models. */
const DEFAULT_MODEL = 'llama3:latest';

/** Preferred when installed: same family at half the context, noticeably faster. */
const PREFERRED_MODEL = 'unsloth3.5-iq2xs-200k:latest';

/** True inside the Tauri shell; a plain browser `pnpm dev` session has no
 * `__TAURI_INTERNALS__`, and `invoke`/`listen` throw there. */
const isTauriRuntime = (): boolean =>
  typeof window !== 'undefined' &&
  ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

/** Backend cancellation is a no-op without a Tauri shell (nothing to cancel). */
const cancelGenerationViaTauri = (generationId: string) => {
  if (!isTauriRuntime()) return;
  invoke('cancel_generation', { generationId }).catch(() => {});
};

interface RunGenerationArgs {
  nodeId: string;
  prompt: string;
  kind: GenerationKind;
  deviceType: ScreenDeviceType;
  titleSuffix?: string;
  previous?: ScreenSnapshot;
}

export const CanvasProvider: React.FC<{
  children: React.ReactNode;
  projectId: string;
  projectName: string;
  onRenameProject: (name: string) => void;
}> = ({ children, projectId, projectName, onRenameProject }) => {
  const canvasKey = canvasKeyForProject(projectId);
  const designKey = designKeyForProject(projectId);
  const imagesKey = imagesKeyForProject(projectId);
  const chatKey = `openweave.chat.${projectId}`;
  const [initialCanvas] = useState(() => loadCanvas(canvasKey));
  const [nodes, setNodes] = useState<Node<ScreenData>[]>(initialCanvas.nodes);
  const [edges, setEdges] = useState<Edge<InteractionEdgeData>[]>(initialCanvas.edges);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [activeModel, setModel] = useState<string>(DEFAULT_MODEL);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [designDocument, setDesignDocumentState] = useState<DesignDocument | null>(() => {
    if (typeof localStorage === 'undefined') return null;
    try {
      return parseDesignDocument(localStorage.getItem(designKey));
    } catch {
      return null;
    }
  });
  const designGenerationIdRef = useRef<string | null>(null);
  const [projectImages, setProjectImages] = useState<ProjectImage[]>(() => {
    if (typeof localStorage === 'undefined') return [];
    try {
      return parseProjectImages(localStorage.getItem(imagesKey));
    } catch {
      return [];
    }
  });
  const projectImagesRef = useRef(projectImages);
  useEffect(() => {
    projectImagesRef.current = projectImages;
  }, [projectImages]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | undefined>(undefined);
  const modelScanIdRef = useRef(0);
  const [imagesStorageError, setImagesStorageError] = useState<string | undefined>(undefined);
  const [canvasStorageError, setCanvasStorageError] = useState<string | undefined>(undefined);
  const [chatHistory, setChatHistory] = useState<ChatEntry[]>(() => loadChatHistory(chatKey));

  const recordChat = useCallback((role: ChatRole, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setChatHistory((history) => [
      ...history.slice(-199),
      { id: makeGenerationId(), role, text: trimmed, ts: Date.now() },
    ]);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(chatKey, JSON.stringify(chatHistory));
    } catch {
      // History is best-effort; a full/blocked storage keeps it in memory.
    }
  }, [chatHistory, chatKey]);

  const refreshModels = useCallback(async () => {
    const scanId = ++modelScanIdRef.current;
    setIsLoadingModels(true);
    try {
      let names: string[];
      try {
        names = await invoke<string[]>('list_ollama_models');
      } catch {
        if (scanId !== modelScanIdRef.current) return;
        // Browser-only dev (no Tauri shell): ask Ollama directly.
        names = await fetchOllamaModelsViaHttp();
      }
      if (scanId !== modelScanIdRef.current) return;
      setAvailableModels(names);
      setModelsError(undefined);
      if (names.length > 0) {
        setModel((current) =>
          names.includes(PREFERRED_MODEL)
            ? PREFERRED_MODEL
            : names.includes(current)
              ? current
              : names[0],
        );
      }
    } catch {
      if (scanId === modelScanIdRef.current) setModelsError(OLLAMA_UNREACHABLE_MESSAGE);
    } finally {
      if (scanId === modelScanIdRef.current) setIsLoadingModels(false);
    }
  }, []);

  useEffect(() => {
    void refreshModels();
  }, [refreshModels]);

  const nodesRef = useRef(nodes);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);
  const edgesRef = useRef(edges);
  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  const registryRef = useRef<GenerationRegistry>(emptyRegistry());
  const cancelledRef = useRef<Set<string>>(new Set());
  // Browser-fallback abort controllers, keyed by generation id.
  const browserAbortRef = useRef(new Map<string, AbortController>());
  // Serializes multi-screen batches so each screen starts (and inherits
  // site context from earlier screens) only after the previous one lands.
  const generationQueueRef = useRef<Promise<void>>(Promise.resolve());
  // Accumulated streamed text per generation (Tauri chunk path) and the
  // stream length at its last staged-preview commit.
  const streamTextRef = useRef(new Map<string, string>());
  const lastCommitRef = useRef(new Map<string, number>());

  const abortBrowserGeneration = useCallback((generationId: string) => {
    browserAbortRef.current.get(generationId)?.abort();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload: PersistedCanvas = {
          nodes: nodes.map(sanitizeNode),
          edges: edges.map(sanitizeEdge),
        };
        localStorage.setItem(canvasKey, JSON.stringify(payload));
        touchProject(projectId);
        setCanvasStorageError(undefined);
      } catch {
        // Storage can be unavailable or full; the canvas still works in memory,
        // but the user must know unsaved work will not survive a reload.
        setCanvasStorageError(
          'Canvas changes could not be saved — storage is full or unavailable. Reloading restores the last saved canvas.',
        );
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [nodes, edges]);

  const updateScreenNode = useCallback((id: string, patch: Partial<ScreenData>) => {
    setNodes((nds) =>
      nds.map((node) =>
        node.id === id ? { ...node, data: { ...node.data, ...patch } } : node,
      ),
    );
  }, []);

  /** Commits accumulated HTML to the node's staged preview at section
   * boundaries (or after a long stretch without one), so the page appears
   * to build top-to-bottom while it streams. */
  const commitStreamingStage = useCallback(
    (nodeId: string, generationId: string, accumulated: string) => {
      if (cancelledRef.current.has(generationId)) return;
      const lastCommitted = lastCommitRef.current.get(generationId) ?? 0;
      const grown = accumulated.length - lastCommitted;
      // Typing effect: also commit on growth outside any <style>/tag, so
      // titles/paragraphs visibly type out instead of appearing whole.
      const inStyle =
        accumulated.lastIndexOf('<style') > accumulated.lastIndexOf('</style>');
      const inTag = accumulated.lastIndexOf('<') > accumulated.lastIndexOf('>');
      const typingCommit = grown >= 120 && !inStyle && !inTag;
      if (!isStageBoundary(accumulated) && grown < 1500 && !typingCommit) return;
      const staged = stripCodeFences(accumulated);
      if (!staged) return;
      lastCommitRef.current.set(generationId, accumulated.length);
      updateScreenNode(nodeId, { streamingHtmlCode: staged });
    },
    [updateScreenNode],
  );

  // Single lifetime listener: streamed chunks are routed by generation id,
  // so concurrent generations never cross-talk and late chunks are ignored.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    let disposed = false;
    listen<{ generationId?: string; delta?: string }>('ai-generation-chunk', (event) => {
      const generationId = event.payload?.generationId;
      const delta = event.payload?.delta ?? '';
      if (!generationId) return;
      const entry = routeChunk(registryRef.current, cancelledRef.current, generationId);
      if (!entry) return;
      registryRef.current = withChunk(registryRef.current, generationId, delta);
      const accumulated = (streamTextRef.current.get(generationId) ?? '') + delta;
      streamTextRef.current.set(generationId, accumulated);
      updateScreenNode(entry.nodeId, { streamedChars: accumulated.length });
      if (entry.kind !== 'edit') {
        commitStreamingStage(entry.nodeId, generationId, accumulated);
      }
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      disposed = true;
      try {
        unlisten?.();
      } catch {
        // noop
      }
    };
  }, [commitStreamingStage, updateScreenNode]);

  const runGeneration = useCallback(
    async ({ nodeId, prompt, kind, deviceType, titleSuffix, previous }: RunGenerationArgs) => {
      const generationId = makeGenerationId();
      const entry: ActiveGeneration = {
        generationId,
        nodeId,
        kind,
        streamedChars: 0,
        previous,
      };
      registryRef.current = beginGeneration(registryRef.current, entry);
      if (kind === 'edit') {
        updateScreenNode(nodeId, {
          editCursorSelector: cursorSelectorForInstruction(prompt),
        });
      }
      cancelledRef.current.delete(generationId);

      setNodes((nds) =>
        nds.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  prompt,
                  generationError: undefined,
                  isGenerating: true,
                  ...(kind === 'new'
                    ? { title: 'Generating…', htmlCode: '', designTokens: [] }
                    : {}),
                },
              }
            : node,
        ),
      );

      try {
        // Shared facts from screens already on the canvas, so this screen
        // reuses the same persona/navigation/contacts instead of inventing new ones.
        const siteContext = extractSiteContext(
          nodesRef.current
            .filter((n) => n.id !== nodeId && !n.id.startsWith('design-') && n.data.htmlCode)
            .map((n) => n.data.htmlCode),
          designDocument?.content,
          projectName,
        );
        const effectiveDesignMd =
          [designDocument?.content, siteContext].filter(Boolean).join('\n\n') || undefined;
        const isEdit = kind === 'edit';
        const payload: LLMRequestPayload = {
          provider: 'Ollama',
          model: activeModel,
          prompt: isEdit ? buildEditPrompt(prompt, previous?.htmlCode ?? '') : prompt,
          generationId,
          systemPrompt: isEdit ? EDIT_SYSTEM_PROMPT : deviceSystemPrompt(deviceType),
          designMd: effectiveDesignMd,
          images: (() => {
            const payloadImages = toImagePayload(projectImages);
            return payloadImages.length > 0 ? payloadImages : undefined;
          })(),
        };
        let result: ScreenGenerationOutput;
        if (isTauriRuntime()) {
          result = await invoke<ScreenGenerationOutput>('generate_screen_layout', {
            request: payload,
          });
        } else {
          // Browser-only dev: stream from Ollama directly, mirroring the
          // Rust command's prompt assembly and title/token derivation.
          const controller = new AbortController();
          browserAbortRef.current.set(generationId, controller);
          const htmlCode = await streamGenerateViaHttp({
            model: payload.model,
            prompt: payload.prompt,
            system: isEdit
              ? `${EDIT_SYSTEM_PROMPT}${payload.designMd ? `\n\n${payload.designMd}` : ''}`
              : screenSystemPrompt(payload.designMd, deviceType),
            images: payload.images,
            signal: controller.signal,
            onProgress: (accumulated) => {
              updateScreenNode(nodeId, { streamedChars: accumulated.length });
              if (!isEdit) commitStreamingStage(nodeId, generationId, accumulated);
            },
          });
          result = {
            screenId: nodeId,
            generationId,
            title: deriveTitle(htmlCode, payload.prompt),
            htmlCode,
            designTokens: extractDesignTokens(htmlCode),
          };
        }
        if (cancelledRef.current.has(generationId)) return;
        if (kind === 'edit') {
          const spliced = previous ? spliceFragment(previous.htmlCode, result.htmlCode) : null;
          if (!spliced) throw new Error('Could not apply targeted edit');
          result = { ...result, htmlCode: spliced };
        }
        const consolidatedHtml = consolidateStyles(result.htmlCode);
        // Regenerations/edits keep the node's existing title (identity/
        // position), new screens take the derived title.
        const currentTitle =
          kind !== 'new'
            ? nodesRef.current.find((n) => n.id === nodeId)?.data.title
            : undefined;
        const finalTitle =
          currentTitle || `${result.title || 'Generated Screen'}${titleSuffix ?? ''}`;
        updateScreenNode(nodeId, {
          title: finalTitle,
          htmlCode: consolidatedHtml,
          streamingHtmlCode: undefined,
          streamedChars: undefined, editCursorSelector: undefined,
          designTokens: result.designTokens || [],
          isGenerating: false,
          generationError: undefined,
        });
        recordChat(
          'system',
          kind === 'edit'
            ? `Edited "${finalTitle}"`
            : kind === 'regenerate'
              ? `Updated "${finalTitle}"`
              : `Generated "${finalTitle}"`,
        );
      } catch (err) {
        if (cancelledRef.current.has(generationId)) return;
        const message = String(err);
        recordChat('system', `Failed: ${message.slice(0, 160)}`);
        if ((kind === 'regenerate' || kind === 'edit') && previous) {
          updateScreenNode(nodeId, {
            ...previous,
            streamingHtmlCode: undefined,
            streamedChars: undefined, editCursorSelector: undefined,
            isGenerating: false,
            generationError: message,
          });
        } else {
          updateScreenNode(nodeId, {
            streamingHtmlCode: undefined,
            streamedChars: undefined, editCursorSelector: undefined,
            isGenerating: false,
            generationError: message,
          });
        }
      } finally {
        registryRef.current = finishGeneration(registryRef.current, generationId);
        cancelledRef.current.delete(generationId);
        browserAbortRef.current.delete(generationId);
        streamTextRef.current.delete(generationId);
        lastCommitRef.current.delete(generationId);
      }
    },
    [activeModel, designDocument, projectImages, updateScreenNode, commitStreamingStage, recordChat, projectName],
  );

  const cancelScreenGeneration = useCallback((nodeId: string) => {
    const entry = [...registryRef.current.values()].find((g) => g.nodeId === nodeId);
    if (!entry) return;
    recordChat(
      'system',
      `Cancelled "${nodesRef.current.find((n) => n.id === nodeId)?.data.title ?? 'screen'}"`,
    );
    cancelledRef.current.add(entry.generationId);
    cancelGenerationViaTauri(entry.generationId);
    abortBrowserGeneration(entry.generationId);
    if (entry.previous) {
      updateScreenNode(nodeId, {
        ...entry.previous,
        streamingHtmlCode: undefined,
        streamedChars: undefined, editCursorSelector: undefined,
        isGenerating: false,
        generationError: undefined,
      });
    } else {
      updateScreenNode(nodeId, {
        streamingHtmlCode: undefined,
        streamedChars: undefined, editCursorSelector: undefined,
        isGenerating: false,
        generationError: 'Generation cancelled',
      });
    }
  }, [updateScreenNode, abortBrowserGeneration, recordChat]);

  const onNodesChange: OnNodesChange = useCallback(
    (changes) => setNodes((nds) => applyNodeChanges(changes, nds)),
    [],
  );

  const onEdgesChange: OnEdgesChange = useCallback((changes) => {
    setEdges((eds) => applyEdgeChanges(changes, eds) as Edge<InteractionEdgeData>[]);
  }, []);

  const onConnect: OnConnect = useCallback((connection) => {
    if (!connection.source || !connection.target) return;

    const data: InteractionEdgeData = { interaction: 'navigate' };
    const edge: Edge<InteractionEdgeData> = {
      id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle,
      targetHandle: connection.targetHandle,
      type: 'interaction',
      label: data.interaction,
      data,
    };
    setEdges((eds) => addEdge(edge, eds) as Edge<InteractionEdgeData>[]);
  }, []);

  const selectEdge = useCallback((id: string | null) => {
    setSelectedEdgeId(id);
  }, []);

  const deselectNode = useCallback((id: string) => {
    setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, selected: false } : n)));
  }, []);

  const updateEdgeInteraction = useCallback((id: string, interaction: InteractionKind) => {
    setEdges((eds) =>
      eds.map((edge) =>
        edge.id === id ? { ...edge, label: interaction, data: { interaction } } : edge
      )
    );
  }, []);

  const removeEdge = useCallback((id: string) => {
    setEdges((eds) => eds.filter((edge) => edge.id !== id));
    setSelectedEdgeId((current) => (current === id ? null : current));
  }, []);

  const clearCanvas = useCallback(() => {
    for (const entry of registryRef.current.values()) {
      cancelledRef.current.add(entry.generationId);
      cancelGenerationViaTauri(entry.generationId);
    }
    registryRef.current = emptyRegistry();
    cancelledRef.current.clear();
    setNodes([]);
    setEdges([]);
    setSelectedEdgeId(null);
    try {
      localStorage.removeItem(canvasKey);
    } catch {
      // Ignore unavailable storage.
    }
  }, []);

  const addScreenNode = useCallback((id: string, x: number, y: number, data: ScreenData) => {
    const node: Node<ScreenData> = { id, type: 'screenNode', position: { x, y }, data };
    nodesRef.current = [...nodesRef.current, node];
    setNodes((nds) => [...nds, node]);
  }, []);

  const generateScreen = useCallback(
    async (prompt: string, sourceNodeId?: string) => {
      if (!designDocument) return;
      // Pre-process: one prompt may intend several screens (variations or a
      // page list). Each planned screen gets its own node up front.
      const planned = planScreens(prompt);

      // Referencing the selected screen in chat: a plain/update instruction
      // modifies that screen in place; "duplicate and modify" clones it
      // first and modifies the copy; a bare "duplicate" just clones.
      if (planned.length === 1) {
        const references = (
          sourceNodeId
            ? nodesRef.current.filter((n) => n.id === sourceNodeId)
            : nodesRef.current.filter((n) => n.selected)
        ).filter((n) => !n.data.isGenerating && !n.id.startsWith('design-'));
        if (references.length > 0) {
          const text = planned[0].prompt;
          const wantsDuplicate = /\b(duplicate|copy)\b/i.test(text);
          const hasModifyVerb =
            /\b(modify|change|update|edit|tweak|alter|adjust|redesign|restyle|improve)\b/i.test(text);

          const cloneReference = (refNode: (typeof references)[number], forModify: boolean) => {
            const cloneId = `screen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const deviceType = refNode.data.deviceType ?? 'desktop';
            const { x, y } = placementForNewScreen(
              nodesRef.current.map((n) => ({
                id: n.id,
                position: n.position,
                width: widthForDevice(n.data.deviceType),
              })),
              refNode.id,
              widthForDevice(deviceType),
            );
            const title = `${refNode.data.title} copy`;
            addScreenNode(cloneId, x, y, {
              ...refNode.data,
              title,
              prompt: text,
              deviceType,
              isGenerating: forModify,
              generationError: undefined,
              streamingHtmlCode: undefined,
              streamedChars: undefined, editCursorSelector: undefined,
            });
            recordChat('system', `Duplicated "${title}"`);
            return { id: cloneId, deviceType, title };
          };

          if (wantsDuplicate && !hasModifyVerb) {
            for (const refNode of references) cloneReference(refNode, false);
            return;
          }

          // Serialized through the queue: each target starts only after the
          // previous one lands, inheriting its site context.
          let chain = generationQueueRef.current;
          if (wantsDuplicate) {
            for (const refNode of references) {
              const clone = cloneReference(refNode, true);
              const previous: ScreenSnapshot = {
                title: clone.title,
                htmlCode: refNode.data.htmlCode,
                designTokens: refNode.data.designTokens,
              };
              const editMode = isLocalizedEdit(text) && Boolean(refNode.data.htmlCode);
              const regenPrompt = editMode
                ? text
                : buildRegenerationPrompt(text, refNode.data.htmlCode);
              const cloneId = clone.id;
              const cloneDeviceType = clone.deviceType;
              chain = chain.then(() =>
                runGeneration({
                  nodeId: cloneId,
                  prompt: regenPrompt,
                  kind: editMode ? 'edit' : 'regenerate',
                  deviceType: cloneDeviceType,
                  previous,
                }),
              );
            }
          } else {
            for (const refNode of references) {
              const previous: ScreenSnapshot = {
                title: refNode.data.title,
                htmlCode: refNode.data.htmlCode,
                designTokens: refNode.data.designTokens,
              };
              const editMode = isLocalizedEdit(text) && Boolean(refNode.data.htmlCode);
              const regenPrompt = editMode
                ? text
                : buildRegenerationPrompt(text, refNode.data.htmlCode);
              const refId = refNode.id;
              const refDeviceType = refNode.data.deviceType ?? 'desktop';
              chain = chain.then(() =>
                runGeneration({
                  nodeId: refId,
                  prompt: regenPrompt,
                  kind: editMode ? 'edit' : 'regenerate',
                  deviceType: refDeviceType,
                  previous,
                }),
              );
            }
          }
          generationQueueRef.current = chain.catch(() => {});
          await chain;
          return;
        }
      }
      const screens = planned.map((plan) => {
        const id = `screen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const deviceType = inferDeviceType(plan.prompt);
        const { x, y } = placementForNewScreen(
          nodesRef.current.map((n) => ({
            id: n.id,
            position: n.position,
            width: widthForDevice(n.data.deviceType),
          })),
          sourceNodeId,
          widthForDevice(deviceType),
        );
        addScreenNode(id, x, y, {
          title: 'Generating…',
          htmlCode: '',
          designTokens: [],
          prompt: plan.prompt,
          deviceType,
          isGenerating: true,
        });
        return { id, prompt: plan.prompt, deviceType, titleSuffix: plan.titleSuffix };
      });

      if (screens.length === 1) {
        const [only] = screens;
        await runGeneration({
          nodeId: only.id,
          prompt: only.prompt,
          kind: 'new',
          deviceType: only.deviceType,
          titleSuffix: only.titleSuffix,
        });
        return;
      }

      // Multi-screen batch: run serialized so each screen inherits site
      // context from the siblings that completed before it.
      let chain = generationQueueRef.current;
      for (const screen of screens) {
        chain = chain.then(() =>
          runGeneration({
            nodeId: screen.id,
            prompt: screen.prompt,
            kind: 'new',
            deviceType: screen.deviceType,
            titleSuffix: screen.titleSuffix,
          }),
        );
      }
      generationQueueRef.current = chain.catch(() => {});
      await chain;
    },
    [addScreenNode, runGeneration, designDocument],
  );

  const regenerateScreen = useCallback(
    async (nodeId: string, instruction: string) => {
      const node = nodesRef.current.find((n) => n.id === nodeId);
      if (!node || !designDocument || node.data.isGenerating || !instruction.trim()) return;
      const previous: ScreenSnapshot = {
        title: node.data.title,
        htmlCode: node.data.htmlCode,
        designTokens: node.data.designTokens,
      };
      await runGeneration({
        nodeId,
        prompt: buildRegenerationPrompt(instruction.trim(), node.data.htmlCode),
        kind: 'regenerate',
        deviceType: node.data.deviceType ?? 'desktop',
        previous,
      });
    },
    [runGeneration, designDocument],
  );

  const retryScreen = useCallback(
    async (nodeId: string) => {
      const node = nodesRef.current.find((n) => n.id === nodeId);
      if (!node || !designDocument || node.data.isGenerating || !node.data.prompt) return;
      const isRegenerate = Boolean(node.data.htmlCode?.trim());
      const previous: ScreenSnapshot = {
        title: node.data.title,
        htmlCode: node.data.htmlCode,
        designTokens: node.data.designTokens,
      };
      await runGeneration({
        nodeId,
        prompt: node.data.prompt,
        kind: isRegenerate ? 'regenerate' : 'new',
        deviceType: node.data.deviceType ?? 'desktop',
        previous: isRegenerate ? previous : undefined,
      });
    },
    [runGeneration, designDocument],
  );

  const renameScreen = useCallback((nodeId: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const node = nodesRef.current.find((n) => n.id === nodeId);
    if (!node || node.data.isGenerating) return;
    updateScreenNode(nodeId, { title: trimmed });
  }, [updateScreenNode]);

  const deleteScreen = useCallback((nodeId: string) => {
    cancelScreenGeneration(nodeId);
    nodesRef.current = nodesRef.current.filter((n) => n.id !== nodeId);
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    const selected = edgesRef.current.find((e) => e.id === selectedEdgeId);
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    if (selected && (selected.source === nodeId || selected.target === nodeId)) {
      setSelectedEdgeId(null);
    }
  }, [cancelScreenGeneration, selectedEdgeId]);

  // Delete/Backspace removes the selected screen (ReactFlow's own delete
  // handling is disabled in InfiniteCanvas so this also cleans up edges,
  // cancels any generation, and persists via deleteScreen).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      const selected = nodesRef.current.find((n) => n.selected);
      if (!selected) return;
      e.preventDefault();
      deleteScreen(selected.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteScreen]);

  const duplicateScreen = useCallback((nodeId: string) => {
    const source = nodesRef.current.find((n) => n.id === nodeId);
    if (!source || source.data.isGenerating) return;
    const id = `screen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { x, y } = placementForNewScreen(
      nodesRef.current.map((n) => ({
        id: n.id,
        position: n.position,
        width: widthForDevice(n.data.deviceType),
      })),
      nodeId,
      widthForDevice(source.data.deviceType),
    );
    const node: Node<ScreenData> = {
      id,
      type: 'screenNode',
      position: { x, y },
      data: {
        ...source.data,
        title: `${source.data.title} copy`,
        isGenerating: false,
        generationError: undefined,
      },
    };
    nodesRef.current = [...nodesRef.current, node];
    setNodes((nds) => [...nds, node]);
  }, []);

  const generateDesignDocument = useCallback(
    async (brief: string, onProgress?: (text: string) => void): Promise<string> => {
      const briefWithProject = `${brief}\n\nProject context: this project is named "${projectName}". Unless the brief above explicitly gives a different business name, use "${projectName}" as the brand/studio name throughout the DESIGN.md (front-matter name and description).`;
      const generationId = makeGenerationId();
      designGenerationIdRef.current = generationId;
      if (!isTauriRuntime()) {
        // Browser-only dev: stream from Ollama directly (see runGeneration).
        const controller = new AbortController();
        browserAbortRef.current.set(generationId, controller);
        try {
          const document = await streamGenerateViaHttp({
            model: activeModel,
            prompt: briefWithProject,
            system: DESIGN_MD_SYSTEM_PROMPT,
            images: (() => {
              const payloadImages = toImagePayload(projectImages);
              return payloadImages.length > 0 ? payloadImages : undefined;
            })(),
            signal: controller.signal,
            onProgress,
          });
          if (cancelledRef.current.has(generationId)) {
            throw new Error('Generation cancelled');
          }
          return closeUnterminatedFrontmatter(document);
        } finally {
          if (designGenerationIdRef.current === generationId) {
            designGenerationIdRef.current = null;
          }
          cancelledRef.current.delete(generationId);
          browserAbortRef.current.delete(generationId);
        }
      }
      let accumulated = '';
      const unlisten = await listen<{ generationId?: string; delta?: string }>(
        'ai-generation-chunk',
        (event) => {
          if (event.payload?.generationId !== generationId) return;
          accumulated += event.payload.delta ?? '';
          onProgress?.(accumulated);
        },
      ).catch(() => () => {});

      try {
        // Cancel may have been requested while `listen()` was still pending;
        // the backend only learns of a cancellation once the request is
        // registered, so reject here instead of starting the generation.
        if (cancelledRef.current.has(generationId)) {
          throw new Error('Generation cancelled');
        }
        const document = await invoke<string>('generate_design_document', {
          request: {
            provider: 'Ollama',
            model: activeModel,
            prompt: briefWithProject,
            generationId,
            images: (() => {
              const payloadImages = toImagePayload(projectImages);
              return payloadImages.length > 0 ? payloadImages : undefined;
            })(),
          } satisfies LLMRequestPayload,
        });
        // A cancel landing after the check above can still be missed by the
        // backend when the command had not registered yet; drop the document.
        if (cancelledRef.current.has(generationId)) {
          throw new Error('Generation cancelled');
        }
        return closeUnterminatedFrontmatter(document);
      } finally {
        try {
          unlisten();
        } catch {
          // noop
        }
        if (designGenerationIdRef.current === generationId) {
          designGenerationIdRef.current = null;
        }
        cancelledRef.current.delete(generationId);
      }
    },
    [activeModel, projectImages, projectName],
  );

  const persistProjectImages = useCallback((images: ProjectImage[]) => {
    projectImagesRef.current = images;
    setProjectImages(images);
    try {
      localStorage.setItem(imagesKey, serializeProjectImages(images));
      setImagesStorageError(undefined);
    } catch {
      // Storage can be unavailable or full; images stay in memory, but
      // additions and removals are not persisted and must be reported.
      setImagesStorageError(
        'Project images could not be saved — storage is full or unavailable. Changes are used in this session but lost on reload.',
      );
    }
  }, []);

  const addProjectImages = useCallback(
    (images: { name: string; dataUrl: string }[]) => {
      if (images.length === 0) return;
      const withIds = images.map((image, index) => ({
        ...image,
        id: `img-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      }));
      persistProjectImages([...projectImagesRef.current, ...withIds]);
    },
    [persistProjectImages],
  );

  const removeProjectImage = useCallback(
    (id: string) => {
      persistProjectImages(projectImagesRef.current.filter((image) => image.id !== id));
    },
    [persistProjectImages],
  );

  const cancelDesignGeneration = useCallback(() => {
    const generationId = designGenerationIdRef.current;
    if (!generationId) return;
    // Record the cancellation locally: the backend may not have registered the
    // generation yet (e.g. while the chunk listener is still being set up).
    cancelledRef.current.add(generationId);
    cancelGenerationViaTauri(generationId);
    abortBrowserGeneration(generationId);
  }, [abortBrowserGeneration]);

  const acceptDesignDocument = useCallback(
    (content: string, source: DesignSource): boolean => {
      const doc: DesignDocument = {
        content,
        source,
        updatedAt: new Date().toISOString(),
      };
      setDesignDocumentState(doc);

      // Keep a host-rendered design-system screen on the canvas, updated in
      // place whenever a DESIGN.md is (re)accepted.
      const designNodeId = `design-${projectId}`;
      const previewHtml = buildDesignPreviewHtml(content);
      const designData: ScreenData = {
        title: `${parseDesignFrontmatter(content).name} — Design System`,
        htmlCode: previewHtml,
        designTokens: extractDesignTokens(previewHtml),
        deviceType: 'desktop',
      };
      if (nodesRef.current.some((n) => n.id === designNodeId)) {
        const updatedNodes = nodesRef.current.map((n) =>
          n.id === designNodeId ? { ...n, data: { ...n.data, ...designData } } : n,
        );
        nodesRef.current = updatedNodes;
        setNodes(updatedNodes);
      } else {
        const { x, y } = placementForNewScreen(
          nodesRef.current.map((n) => ({
            id: n.id,
            position: n.position,
            width: widthForDevice(n.data.deviceType),
          })),
          undefined,
          widthForDevice('desktop'),
        );
        addScreenNode(designNodeId, x, y, designData);
      }
      recordChat('system', `DESIGN.md accepted (${parseDesignFrontmatter(content).name})`);

      try {
        localStorage.setItem(designKey, serializeDesignDocument(doc));
        return true;
      } catch {
        // Storage can be unavailable in restricted webviews; keep it in memory
        // and report that the document was not persisted.
        return false;
      }
    },
    [addScreenNode, designKey, projectId, recordChat],
  );

  const clearDesignDocument = useCallback(() => {
    setDesignDocumentState(null);
    const designNodeId = `design-${projectId}`;
    nodesRef.current = nodesRef.current.filter((n) => n.id !== designNodeId);
    setNodes((nds) => nds.filter((n) => n.id !== designNodeId));
    setEdges((eds) =>
      eds.filter((e) => e.source !== designNodeId && e.target !== designNodeId),
    );
    recordChat('system', 'DESIGN.md cleared');
    try {
      localStorage.removeItem(designKey);
    } catch {
      // Ignore unavailable storage.
    }
  }, [designKey, projectId, recordChat]);

  return (
    <CanvasContext.Provider
      value={{
        nodes,
        edges,
        selectedEdgeId,
        activeModel,
        availableModels,
        isLoadingModels,
        modelsError,
        refreshModels,
        onNodesChange,
        onEdgesChange,
        onConnect,
        setModel,
        selectEdge,
        updateEdgeInteraction,
        removeEdge,
        clearCanvas,
        addScreenNode,
        updateScreenNode,
        generateScreen,
        regenerateScreen,
        retryScreen,
        cancelScreenGeneration,
        renameScreen,
        deleteScreen,
        duplicateScreen,
        designDocument,
        generateDesignDocument,
        cancelDesignGeneration,
        acceptDesignDocument,
        clearDesignDocument,
        projectImages,
        addProjectImages,
        removeProjectImage,
        imagesStorageError,
        canvasStorageError,
        projectId,
        projectName,
        renameProject: onRenameProject,
        deselectNode,
        chatHistory,
        recordChat,
      }}
    >
      {children}
    </CanvasContext.Provider>
  );
};

export const useCanvas = () => {
  const context = useContext(CanvasContext);
  if (!context) throw new Error('useCanvas must be used within a CanvasProvider');
  return context;
};
