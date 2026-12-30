import React, { useRef, useState } from 'react';
import { CanvasProvider, useCanvas } from './context/CanvasContext';
import { InfiniteCanvas } from './components/Canvas/InfiniteCanvas';
import { EdgeInspector } from './components/Canvas/EdgeInspector';
import {
  validateDesignDocument,
  type DesignSource,
} from './lib/designDocument';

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
  } = useCanvas();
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
  const designInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  // Ownership token for the draft text: each operation that replaces the draft
  // (generation, file read, paste, manual edit) claims it, so a superseded
  // operation can never overwrite a newer draft with stale progress/output.
  const designOpRef = useRef(0);

  const draftProblems = draft !== null ? validateDesignDocument(draft) : [];
  const acceptedProblems = validateDesignDocument(acceptedDraft);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || isGeneratingDesign) return;
    setPrompt('');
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
    } catch (err) {
      if (designOpRef.current === operation) setDesignError(String(err));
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
          {draftProblems.length > 0 && (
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

const App: React.FC = () => {
  return (
    <CanvasProvider>
      <div className="o-app">
        <InfiniteCanvas />
        <EdgeInspector />
        <PromptSidebar />
      </div>
    </CanvasProvider>
  );
};

export default App;
