import React, { useState } from 'react';
import { CanvasProvider, useCanvas } from './context/CanvasContext';
import { InfiniteCanvas } from './components/Canvas/InfiniteCanvas';
import { EdgeInspector } from './components/Canvas/EdgeInspector';
import {
  validateDesignDocument,
  type DesignSource,
} from './lib/designDocument';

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
  } = useCanvas();
  const [prompt, setPrompt] = useState('');
  const [brief, setBrief] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [draftSource, setDraftSource] = useState<DesignSource>('generated');
  const [isGeneratingDesign, setIsGeneratingDesign] = useState(false);
  const [designError, setDesignError] = useState<string | undefined>(undefined);
  const [isViewingDesign, setIsViewingDesign] = useState(false);
  const [acceptedDraft, setAcceptedDraft] = useState('');

  const draftProblems = draft !== null ? validateDesignDocument(draft) : [];
  const acceptedProblems = validateDesignDocument(acceptedDraft);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || !designDocument) return;
    setPrompt('');
    void generateScreen(text);
  };

  const handleGenerateDesign = async () => {
    const text = brief.trim();
    if (!text || isGeneratingDesign) return;
    setIsGeneratingDesign(true);
    setDesignError(undefined);
    setDraft('');
    setDraftSource('generated');
    try {
      const document = await generateDesignDocument(text, (progress) => setDraft(progress));
      setDraft(document);
    } catch (err) {
      setDesignError(String(err));
    } finally {
      setIsGeneratingDesign(false);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPasteText(await file.text());
      setDesignError(undefined);
    } catch {
      setDesignError('Could not read that file.');
    }
  };

  const handleUseOwn = () => {
    if (!pasteText.trim()) return;
    setDraft(pasteText);
    setDraftSource('user');
    setDesignError(undefined);
  };

  const handleAcceptDraft = () => {
    if (draft === null || draftProblems.length > 0) return;
    acceptDesignDocument(draft, draftSource);
    setDraft(null);
  };

  const openAcceptedDesign = () => {
    if (designDocument && !isViewingDesign) setAcceptedDraft(designDocument.content);
    setIsViewingDesign((v) => !v);
  };

  const handleSaveAccepted = () => {
    if (!designDocument || acceptedProblems.length > 0) return;
    acceptDesignDocument(acceptedDraft, designDocument.source);
    setIsViewingDesign(false);
  };

  const handleReplaceDesign = () => {
    clearDesignDocument();
    setIsViewingDesign(false);
    setDraft(null);
    setPasteText('');
    setBrief('');
    setDesignError(undefined);
  };

  const modelOptions = availableModels.includes(activeModel)
    ? availableModels
    : [activeModel, ...availableModels];

  return (
    <form className="c-prompt-sidebar" onSubmit={handleSubmit}>
      {!designDocument ? (
        <div className="c-prompt-sidebar__onboarding">
          <textarea
            className="c-prompt-sidebar__brief"
            aria-label="Describe your product"
            placeholder="Describe your product — what it is, who it's for, and the feeling it should have…"
            value={brief}
            disabled={isGeneratingDesign}
            rows={4}
            onChange={(e) => setBrief(e.target.value)}
          />
          {isGeneratingDesign ? (
            <button
              type="button"
              className="c-prompt-sidebar__ghost-btn"
              onClick={cancelDesignGeneration}
            >
              Cancel generation
            </button>
          ) : (
            <button
              type="button"
              className="c-prompt-sidebar__primary-btn"
              disabled={!brief.trim()}
              onClick={() => void handleGenerateDesign()}
            >
              Generate DESIGN.md
            </button>
          )}

          <details className="c-prompt-sidebar__own">
            <summary>Use your own DESIGN.md</summary>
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
              <label className="c-prompt-sidebar__ghost-btn">
                Upload .md
                <input
                  type="file"
                  accept=".md,text/markdown,text/plain"
                  className="u-visually-hidden"
                  onChange={(e) => void handleFile(e)}
                />
              </label>
              <button
                type="button"
                className="c-prompt-sidebar__ghost-btn"
                disabled={!pasteText.trim()}
                onClick={handleUseOwn}
              >
                Review
              </button>
            </div>
          </details>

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
                onChange={(e) => setDraft(e.target.value)}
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
                {draftSource === 'generated' && (
                  <button
                    type="button"
                    className="c-prompt-sidebar__ghost-btn"
                    disabled={isGeneratingDesign || !brief.trim()}
                    onClick={() => void handleGenerateDesign()}
                  >
                    Regenerate
                  </button>
                )}
              </div>
            </div>
          )}

          {designError && (
            <p className="c-prompt-sidebar__error" role="alert">
              {designError}
            </p>
          )}
        </div>
      ) : (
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
          {designError && (
            <p className="c-prompt-sidebar__error" role="alert">
              {designError}
            </p>
          )}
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
              : 'Add a DESIGN.md first — describe your product above'
          }
          value={prompt}
          disabled={!designDocument}
          onChange={(e) => setPrompt(e.target.value)}
          rows={5}
        />
        <button
          className="c-prompt-sidebar__send"
          type="submit"
          disabled={!prompt.trim() || !designDocument}
          aria-label="Generate"
          title="Generate"
        >
          ↑
        </button>
      </div>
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
