import React, { useEffect, useRef, useState } from 'react';
import { CanvasProvider, useCanvas } from './context/CanvasContext';
import { InfiniteCanvas } from './components/Canvas/InfiniteCanvas';
import { EdgeInspector } from './components/Canvas/EdgeInspector';
import {
  validateDesignDocument,
  type DesignSource,
} from './lib/designDocument';
import {
  createProject,
  deleteProject,
  ensureInitialProject,
  loadProjects,
  renameProject as renameStoredProject,
  screenCountForProject,
  type ProjectMeta,
} from './lib/projects';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const DESIGN_NOT_PERSISTED_MESSAGE =
  'Storage is full or unavailable — DESIGN.md is active for this session but was not saved to disk and will be lost on reload.';

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const PromptSidebar: React.FC = () => {
  const {
    activeModel,
    setModel,
    availableModels,
    isLoadingModels,
    modelsError,
    refreshModels,
    generateScreen,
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
    projectName,
    renameProject,
    nodes,
    deselectNode,
    chatHistory,
    recordChat,
  } = useCanvas();
  const chatLogRef = useRef<HTMLDivElement>(null);
  const referencedScreens = nodes.filter((n) => n.selected);
  const userChatHistory = chatHistory.filter((entry) => entry.role === 'user');
  const [isRenamingProject, setIsRenamingProject] = useState(false);
  const [draftProjectName, setDraftProjectName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [designBrief, setDesignBrief] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [isAttachOpen, setIsAttachOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [draftSource, setDraftSource] = useState<DesignSource>('generated');
  const [isGeneratingDesign, setIsGeneratingDesign] = useState(false);
  const [designError, setDesignError] = useState<string | undefined>(undefined);
  const [isViewingDesign, setIsViewingDesign] = useState(false);
  const [acceptedDraft, setAcceptedDraft] = useState('');
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const designInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  // Ownership token for the draft text: each operation that replaces the draft
  // (generation, file read, paste, manual edit) claims it, so a superseded
  // operation can never overwrite a newer draft with stale progress/output.
  const designOpRef = useRef(0);

  // Keep the streaming tail visible while a DESIGN.md is being generated.
  useEffect(() => {
    const el = draftRef.current;
    if (el && isGeneratingDesign) el.scrollTop = el.scrollHeight;
  }, [draft, isGeneratingDesign]);

  useEffect(() => {
    const el = chatLogRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatHistory]);

  const draftProblems = draft !== null ? validateDesignDocument(draft) : [];
  const acceptedProblems = validateDesignDocument(acceptedDraft);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || isGeneratingDesign) return;
    setPrompt('');
    recordChat('user', text);
    // Before a DESIGN.md exists, the normal composer message doubles as the
    // design brief: sending creates the DESIGN.md draft instead of a screen.
    if (!designDocument) {
      void handleGenerateDesign(text);
    } else {
      void generateScreen(text);
    }
  };

  const handleGenerateDesign = async (briefText: string) => {
    const text = briefText.trim();
    if (!text || isGeneratingDesign) return;
    const operation = ++designOpRef.current;
    setDesignBrief(text);
    setIsGeneratingDesign(true);
    setDesignError(undefined);
    setDraft('');
    setDraftSource('generated');
    try {
      const document = await generateDesignDocument(text, (progress) => {
        if (designOpRef.current === operation) setDraft(progress);
      });
      if (designOpRef.current === operation) setDraft(document);
      recordChat('system', 'DESIGN.md draft ready — review and accept it');
    } catch (err) {
      if (designOpRef.current === operation) setDesignError(String(err));
      recordChat('system', `DESIGN.md generation failed: ${String(err).slice(0, 160)}`);
    } finally {
      setIsGeneratingDesign(false);
    }
  };

  const pickDesignFile = () => {
    setIsAttachOpen(false);
    designInputRef.current?.click();
  };

  const pickImageFile = () => {
    setIsAttachOpen(false);
    imageInputRef.current?.click();
  };

  const handleDesignFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const operation = ++designOpRef.current;
    try {
      const text = await file.text();
      // A newer draft operation may have started while the file was reading.
      if (designOpRef.current !== operation) return;
      setDraft(text);
      setDraftSource('user');
      setShowPaste(false);
      setDesignError(undefined);
    } catch {
      if (designOpRef.current !== operation) return;
      setDesignError('Could not read that file.');
    }
  };

  const handleImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const valid: { name: string; dataUrl: string }[] = [];
    let rejected = false;
    for (const file of files) {
      if (!file.type.startsWith('image/') || file.size > MAX_IMAGE_BYTES) {
        rejected = true;
        continue;
      }
      try {
        valid.push({ name: file.name, dataUrl: await readAsDataUrl(file) });
      } catch {
        rejected = true;
      }
    }
    if (valid.length > 0) addProjectImages(valid);
    if (rejected) setDesignError('Only image files up to 5 MB can be attached.');
  };

  const handleUseOwn = () => {
    if (!pasteText.trim()) return;
    designOpRef.current += 1;
    setDraft(pasteText);
    setDraftSource('user');
    setShowPaste(false);
    setDesignError(undefined);
  };

  const handleAcceptDraft = () => {
    if (draft === null || draftProblems.length > 0) return;
    if (acceptDesignDocument(draft, draftSource)) {
      setDraft(null);
    } else {
      // Keep the draft so the edit is not lost, and report what committed.
      setDesignError(DESIGN_NOT_PERSISTED_MESSAGE);
    }
  };

  const openAcceptedDesign = () => {
    if (designDocument && !isViewingDesign) setAcceptedDraft(designDocument.content);
    setIsViewingDesign((v) => !v);
  };

  const handleSaveAccepted = () => {
    if (!designDocument || acceptedProblems.length > 0) return;
    if (acceptDesignDocument(acceptedDraft, designDocument.source)) {
      setIsViewingDesign(false);
    } else {
      // Keep the editor open so the edit is not lost, and report what committed.
      setDesignError(DESIGN_NOT_PERSISTED_MESSAGE);
    }
  };

  const handleReplaceDesign = () => {
    clearDesignDocument();
    setIsViewingDesign(false);
    setDraft(null);
    setPasteText('');
    setShowPaste(false);
    setIsAttachOpen(false);
    setDesignBrief('');
    setDesignError(undefined);
  };

  const modelOptions = availableModels.includes(activeModel)
    ? availableModels
    : [activeModel, ...availableModels];

  return (
    <form className="c-prompt-sidebar" onSubmit={handleSubmit}>
      <div className="c-project-bar">
        <a className="c-project-bar__back" href="#/">
          ← Projects
        </a>
        {isRenamingProject ? (
          <input
            className="c-project-bar__name-input"
            value={draftProjectName}
            autoFocus
            onChange={(e) => setDraftProjectName(e.target.value)}
            onBlur={() => {
              if (draftProjectName.trim()) renameProject(draftProjectName.trim());
              setIsRenamingProject(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (draftProjectName.trim()) renameProject(draftProjectName.trim());
                setIsRenamingProject(false);
              }
              if (e.key === 'Escape') setIsRenamingProject(false);
            }}
          />
        ) : (
          <button
            type="button"
            className="c-project-bar__name"
            title="Rename project"
            onClick={() => {
              setDraftProjectName(projectName);
              setIsRenamingProject(true);
            }}
          >
            {projectName}
          </button>
        )}
      </div>
      {designDocument && (
        <div className="c-prompt-sidebar__design-bar">
          <button
            type="button"
            className="c-prompt-sidebar__chip"
            aria-expanded={isViewingDesign}
            onClick={openAcceptedDesign}
          >
            DESIGN.md ✓
          </button>
          {isViewingDesign && (
            <div className="c-prompt-sidebar__editor-wrap">
              <label className="u-visually-hidden" htmlFor="ow-design-accepted">
                DESIGN.md
              </label>
              <textarea
                id="ow-design-accepted"
                className="c-prompt-sidebar__editor"
                value={acceptedDraft}
                rows={14}
                spellCheck={false}
                onChange={(e) => setAcceptedDraft(e.target.value)}
              />
              {acceptedProblems.length > 0 && (
                <ul className="c-prompt-sidebar__problems" role="alert">
                  {acceptedProblems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              )}
              <div className="c-prompt-sidebar__row">
                <button
                  type="button"
                  className="c-prompt-sidebar__primary-btn"
                  disabled={acceptedProblems.length > 0 || !acceptedDraft.trim()}
                  onClick={handleSaveAccepted}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="c-prompt-sidebar__ghost-btn"
                  onClick={handleReplaceDesign}
                >
                  Replace…
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {draft !== null && (
        <div className="c-prompt-sidebar__editor-wrap">
          <label className="u-visually-hidden" htmlFor="ow-design-draft">
            DESIGN.md draft
          </label>
          <textarea
            ref={draftRef}
            id="ow-design-draft"
            className="c-prompt-sidebar__editor"
            value={draft}
            rows={14}
            spellCheck={false}
            onChange={(e) => {
              designOpRef.current += 1;
              setDraft(e.target.value);
            }}
          />
          {draftProblems.length > 0 && draft.trim() && !isGeneratingDesign && (
            <ul className="c-prompt-sidebar__problems" role="alert">
              {draftProblems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <div className="c-prompt-sidebar__row">
            <button
              type="button"
              className="c-prompt-sidebar__primary-btn"
              disabled={draftProblems.length > 0 || isGeneratingDesign || !draft.trim()}
              onClick={handleAcceptDraft}
            >
              Accept DESIGN.md
            </button>
            {isGeneratingDesign && (
              <button
                type="button"
                className="c-prompt-sidebar__ghost-btn"
                onClick={cancelDesignGeneration}
              >
                Cancel generation
              </button>
            )}
            {draftSource === 'generated' && (
              <button
                type="button"
                className="c-prompt-sidebar__ghost-btn"
                disabled={isGeneratingDesign || !designBrief.trim()}
                onClick={() => void handleGenerateDesign(designBrief)}
              >
                Regenerate
              </button>
            )}
          </div>
        </div>
      )}

      {showPaste && (
        <div className="c-prompt-sidebar__editor-wrap">
          <textarea
            className="c-prompt-sidebar__paste"
            aria-label="Paste DESIGN.md"
            placeholder="Paste DESIGN.md contents (YAML front matter + sections)…"
            value={pasteText}
            rows={6}
            spellCheck={false}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <div className="c-prompt-sidebar__row">
            <button
              type="button"
              className="c-prompt-sidebar__ghost-btn"
              onClick={pickDesignFile}
            >
              Upload .md
            </button>
            <button
              type="button"
              className="c-prompt-sidebar__ghost-btn"
              disabled={!pasteText.trim()}
              onClick={handleUseOwn}
            >
              Review
            </button>
          </div>
        </div>
      )}

      {designError && (
        <p className="c-prompt-sidebar__error" role="alert">
          {designError}
        </p>
      )}

      {userChatHistory.length > 0 && (
        <div className="c-chat-history" ref={chatLogRef} aria-label="Chat history">
          {userChatHistory.map((entry) => (
            <div
              key={entry.id}
              className={`c-chat-history__entry c-chat-history__entry--${entry.role}`}
            >
              <span className="c-chat-history__role">
                {entry.role === 'user' ? 'You' : 'OpenWeave'}
              </span>
              <span className="c-chat-history__text">{entry.text}</span>
            </div>
          ))}
        </div>
      )}

      <div className="c-prompt-sidebar__field">
        <div className="c-prompt-sidebar__model-row">
          <select
            id="ow-model"
            className="c-prompt-sidebar__select"
            aria-label="Model"
            value={activeModel}
            disabled={isLoadingModels}
            onChange={(e) => setModel(e.target.value)}
          >
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="c-prompt-sidebar__refresh"
            onClick={() => void refreshModels()}
            disabled={isLoadingModels}
            aria-label="Refresh Ollama models"
            title="Refresh models"
          >
            ↻
          </button>
        </div>
        {modelsError && (
          <p className="c-prompt-sidebar__error" role="alert">
            {modelsError}
          </p>
        )}
      </div>

      {projectImages.length > 0 && (
        <div className="c-prompt-sidebar__attachments">
          {projectImages.map((image) => (
            <div key={image.id} className="c-prompt-sidebar__attachment" title={image.name}>
              <img src={image.dataUrl} alt={image.name} />
              <button
                type="button"
                className="c-prompt-sidebar__attachment-remove"
                aria-label={`Remove ${image.name}`}
                onClick={() => removeProjectImage(image.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {imagesStorageError && (
        <p className="c-prompt-sidebar__error" role="alert">
          {imagesStorageError}
        </p>
      )}
      {canvasStorageError && (
        <p className="c-prompt-sidebar__error" role="alert">
          {canvasStorageError}
        </p>
      )}

      {referencedScreens.length > 0 && (
        <div className="c-prompt-sidebar__refs" aria-label="Referenced screens">
          {referencedScreens.map((screen) => (
            <span key={screen.id} className="c-prompt-sidebar__ref-pill" title={screen.data.title}>
              <span className="c-prompt-sidebar__ref-name">{screen.data.title}</span>
              <button
                type="button"
                className="c-prompt-sidebar__ref-remove"
                aria-label={`Remove reference to ${screen.data.title}`}
                onClick={() => deselectNode(screen.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="c-prompt-sidebar__compose">
        <label className="u-visually-hidden" htmlFor="ow-prompt">
          Prompt
        </label>
        <textarea
          id="ow-prompt"
          className="c-prompt-sidebar__textarea"
          placeholder={
            designDocument
              ? 'Describe the screen you want to generate…'
              : 'Describe your product or a screen — a basic DESIGN.md is created first'
          }
          value={prompt}
          disabled={isGeneratingDesign}
          onChange={(e) => setPrompt(e.target.value)}
          rows={5}
        />
        <button
          type="button"
          className="c-prompt-sidebar__attach-btn"
          aria-label="Add DESIGN.md or image"
          aria-haspopup="menu"
          aria-expanded={isAttachOpen}
          title="Add DESIGN.md or image"
          onClick={() => setIsAttachOpen((v) => !v)}
        >
          +
        </button>
        {isAttachOpen && (
          <div
            className="c-prompt-sidebar__attach-menu"
            role="menu"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setIsAttachOpen(false);
            }}
          >
            <button
              type="button"
              role="menuitem"
              className="c-prompt-sidebar__ghost-btn c-prompt-sidebar__attach-option"
              onClick={pickDesignFile}
            >
              Upload DESIGN.md…
            </button>
            <button
              type="button"
              role="menuitem"
              className="c-prompt-sidebar__ghost-btn c-prompt-sidebar__attach-option"
              onClick={() => {
                setIsAttachOpen(false);
                setShowPaste(true);
              }}
            >
              Paste DESIGN.md…
            </button>
            <button
              type="button"
              role="menuitem"
              className="c-prompt-sidebar__ghost-btn c-prompt-sidebar__attach-option"
              onClick={pickImageFile}
            >
              Upload image…
            </button>
          </div>
        )}
        <button
          className="c-prompt-sidebar__send"
          type="submit"
          disabled={!prompt.trim() || isGeneratingDesign}
          aria-label="Generate"
          title="Generate"
        >
          ↑
        </button>
      </div>

      <input
        ref={designInputRef}
        type="file"
        accept=".md,text/markdown,text/plain"
        className="u-visually-hidden"
        aria-label="Upload DESIGN.md file"
        onChange={(e) => void handleDesignFile(e)}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="u-visually-hidden"
        aria-label="Upload image file"
        onChange={(e) => void handleImageFiles(e)}
      />
    </form>
  );
};

type Route = { name: 'home' } | { name: 'project'; id: string };

const parseRoute = (): Route => {
  const match = window.location.hash.match(/^#\/project\/([\w-]+)/);
  return match ? { name: 'project', id: match[1] } : { name: 'home' };
};

const ProjectHome: React.FC<{
  projects: ProjectMeta[];
  onCreate: (name: string) => void;
  onDelete: (id: string) => void;
}> = ({ projects, onCreate, onDelete }) => {
  const [newName, setNewName] = useState('');
  const sorted = [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <div className="c-project-home">
      <div className="c-project-home__panel">
        <h1 className="c-project-home__title">OpenWeave projects</h1>
        <form
          className="c-project-home__create"
          onSubmit={(e) => {
            e.preventDefault();
            onCreate(newName);
            setNewName('');
          }}
        >
          <input
            className="c-project-home__input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New project name…"
            aria-label="New project name"
          />
          <button type="submit" className="c-project-home__create-btn">
            New project
          </button>
        </form>
        {sorted.length === 0 ? (
          <p className="c-project-home__empty">No projects yet — create your first one above.</p>
        ) : (
          <ul className="c-project-home__list">
            {sorted.map((project) => (
              <li key={project.id} className="c-project-home__item">
                <a className="c-project-home__link" href={`#/project/${project.id}`}>
                  <span className="c-project-home__name">{project.name}</span>
                  <span className="c-project-home__meta">
                    {screenCountForProject(project.id)} screens ·{' '}
                    {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                </a>
                <button
                  type="button"
                  className="c-project-home__delete"
                  onClick={() => {
                    if (window.confirm(`Delete "${project.name}" and all its screens?`)) {
                      onDelete(project.id);
                    }
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

const App: React.FC = () => {
  const [initial] = useState(() => ensureInitialProject());
  const [projects, setProjects] = useState<ProjectMeta[]>(initial.projects);
  const [route, setRoute] = useState<Route>(() => parseRoute());

  useEffect(() => {
    if (!window.location.hash) {
      window.location.hash = `#/project/${initial.activeId}`;
    }
    const onHashChange = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [initial.activeId]);

  const refreshProjects = () => setProjects(loadProjects());

  const activeProject =
    route.name === 'project' ? projects.find((p) => p.id === route.id) : undefined;

  if (route.name !== 'project' || !activeProject) {
    return (
      <ProjectHome
        projects={projects}
        onCreate={(name) => {
          const project = createProject(name);
          refreshProjects();
          window.location.hash = `#/project/${project.id}`;
        }}
        onDelete={(id) => {
          deleteProject(id);
          refreshProjects();
        }}
      />
    );
  }

  return (
    <CanvasProvider
      key={activeProject.id}
      projectId={activeProject.id}
      projectName={activeProject.name}
      onRenameProject={(name) => {
        renameStoredProject(activeProject.id, name);
        refreshProjects();
      }}
    >
      <div className="o-app">
        <InfiniteCanvas />
        <EdgeInspector />
        <PromptSidebar />
      </div>
    </CanvasProvider>
  );
};

export default App;
