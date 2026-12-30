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
  DESIGN_STORAGE_KEY,
  parseDesignDocument,
  serializeDesignDocument,
  type DesignDocument,
  type DesignSource,
} from '../lib/designDocument';
import {
  PROJECT_IMAGES_KEY,
  parseProjectImages,
  serializeProjectImages,
  toImagePayload,
  type ProjectImage,
} from '../lib/projectAssets';
import { placementForNewScreen } from '../lib/placement';
import {
  STORAGE_KEY,
  parsePersistedCanvas,
  sanitizeNode,
  sanitizeEdge,
  type PersistedCanvas,
} from '../lib/persistence';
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
}

const CanvasContext = createContext<CanvasContextType | undefined>(undefined);

const loadCanvas = (): PersistedCanvas => {
  if (typeof localStorage === 'undefined') return { nodes: [], edges: [] };
  try {
    return parsePersistedCanvas(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { nodes: [], edges: [] };
  }
};

/** Fallback shown until the local Ollama scan returns available models. */
const DEFAULT_MODEL = 'llama3:latest';

interface RunGenerationArgs {
  nodeId: string;
  prompt: string;
  kind: GenerationKind;
  previous?: ScreenSnapshot;
}

export const CanvasProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initialCanvas] = useState(loadCanvas);
  const [nodes, setNodes] = useState<Node<ScreenData>[]>(initialCanvas.nodes);
  const [edges, setEdges] = useState<Edge<InteractionEdgeData>[]>(initialCanvas.edges);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [activeModel, setModel] = useState<string>(DEFAULT_MODEL);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [designDocument, setDesignDocumentState] = useState<DesignDocument | null>(() => {
    if (typeof localStorage === 'undefined') return null;
    try {
      return parseDesignDocument(localStorage.getItem(DESIGN_STORAGE_KEY));
    } catch {
      return null;
    }
  });
  const designGenerationIdRef = useRef<string | null>(null);
  const [projectImages, setProjectImages] = useState<ProjectImage[]>(() => {
    if (typeof localStorage === 'undefined') return [];
    try {
      return parseProjectImages(localStorage.getItem(PROJECT_IMAGES_KEY));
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
        setModel((current) => (names.includes(current) ? current : names[0]));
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

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const payload: PersistedCanvas = {
          nodes: nodes.map(sanitizeNode),
          edges: edges.map(sanitizeEdge),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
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

  // Single lifetime listener: streamed chunks are routed by generation id,
  // so concurrent generations never cross-talk and late chunks are ignored.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    listen<{ generationId?: string; delta?: string }>('ai-generation-chunk', (event) => {
      const generationId = event.payload?.generationId;
      const delta = event.payload?.delta ?? '';
      if (!generationId) return;
      const entry = routeChunk(registryRef.current, cancelledRef.current, generationId);
      if (!entry) return;
      registryRef.current = withChunk(registryRef.current, generationId, delta);
      const updated = registryRef.current.get(generationId);
      if (updated && entry.kind === 'new') {
        updateScreenNode(entry.nodeId, {
          title: `Generating… ${updated.streamedChars} chars`,
        });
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
  }, [updateScreenNode]);

  const runGeneration = useCallback(
    async ({ nodeId, prompt, kind, previous }: RunGenerationArgs) => {
      const generationId = makeGenerationId();
      const entry: ActiveGeneration = {
        generationId,
        nodeId,
        kind,
        streamedChars: 0,
        previous,
      };
      registryRef.current = beginGeneration(registryRef.current, entry);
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
        const payload: LLMRequestPayload = {
          provider: 'Ollama',
          model: activeModel,
          prompt,
          generationId,
          designMd: designDocument?.content || undefined,
          images: (() => {
            const payloadImages = toImagePayload(projectImages);
            return payloadImages.length > 0 ? payloadImages : undefined;
          })(),
        };
        const result = await invoke<ScreenGenerationOutput>('generate_screen_layout', {
          request: payload,
        });
        if (cancelledRef.current.has(generationId)) return;
        updateScreenNode(nodeId, {
          title: result.title || 'Generated Screen',
          htmlCode: result.htmlCode,
          designTokens: result.designTokens || [],
          isGenerating: false,
          generationError: undefined,
        });
      } catch (err) {
        if (cancelledRef.current.has(generationId)) return;
        const message = String(err);
        if (kind === 'regenerate' && previous) {
          updateScreenNode(nodeId, { ...previous, isGenerating: false, generationError: message });
        } else {
          updateScreenNode(nodeId, { isGenerating: false, generationError: message });
        }
      } finally {
        registryRef.current = finishGeneration(registryRef.current, generationId);
        cancelledRef.current.delete(generationId);
      }
    },
    [activeModel, designDocument, projectImages, updateScreenNode],
  );

  const cancelScreenGeneration = useCallback((nodeId: string) => {
    const entry = [...registryRef.current.values()].find((g) => g.nodeId === nodeId);
    if (!entry) return;
    cancelledRef.current.add(entry.generationId);
    invoke('cancel_generation', { generationId: entry.generationId }).catch(() => {});
    if (entry.previous) {
      updateScreenNode(nodeId, { ...entry.previous, isGenerating: false, generationError: undefined });
    } else {
      updateScreenNode(nodeId, { isGenerating: false, generationError: 'Generation cancelled' });
    }
  }, [updateScreenNode]);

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
      invoke('cancel_generation', { generationId: entry.generationId }).catch(() => {});
    }
    registryRef.current = emptyRegistry();
    cancelledRef.current.clear();
    setNodes([]);
    setEdges([]);
    setSelectedEdgeId(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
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
      const id = `screen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const { x, y } = placementForNewScreen(nodesRef.current, sourceNodeId);
      addScreenNode(id, x, y, {
        title: 'Generating…',
        htmlCode: '',
        designTokens: [],
        prompt,
        isGenerating: true,
      });
      await runGeneration({ nodeId: id, prompt, kind: 'new' });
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

  const duplicateScreen = useCallback((nodeId: string) => {
    const source = nodesRef.current.find((n) => n.id === nodeId);
    if (!source || source.data.isGenerating) return;
    const id = `screen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { x, y } = placementForNewScreen(nodesRef.current, nodeId);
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
      const generationId = makeGenerationId();
      designGenerationIdRef.current = generationId;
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
            prompt: brief,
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
        return document;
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
    [activeModel, projectImages],
  );

  const persistProjectImages = useCallback((images: ProjectImage[]) => {
    projectImagesRef.current = images;
    setProjectImages(images);
    try {
      localStorage.setItem(PROJECT_IMAGES_KEY, serializeProjectImages(images));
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
    invoke('cancel_generation', { generationId }).catch(() => {});
  }, []);

  const acceptDesignDocument = useCallback(
    (content: string, source: DesignSource): boolean => {
      const doc: DesignDocument = {
        content,
        source,
        updatedAt: new Date().toISOString(),
      };
      setDesignDocumentState(doc);
      try {
        localStorage.setItem(DESIGN_STORAGE_KEY, serializeDesignDocument(doc));
        return true;
      } catch {
        // Storage can be unavailable in restricted webviews; keep it in memory
        // and report that the document was not persisted.
        return false;
      }
    },
    [],
  );

  const clearDesignDocument = useCallback(() => {
    setDesignDocumentState(null);
    try {
      localStorage.removeItem(DESIGN_STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
  }, []);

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
