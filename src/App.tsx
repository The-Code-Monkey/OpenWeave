import React, { useState } from 'react';
import { CanvasProvider, useCanvas } from './context/CanvasContext';
import { InfiniteCanvas } from './components/Canvas/InfiniteCanvas';
import { EdgeInspector } from './components/Canvas/EdgeInspector';

const PromptSidebar: React.FC = () => {
  const {
    activeModel,
    setModel,
    availableModels,
    isLoadingModels,
    modelsError,
    refreshModels,
    generateScreen,
  } = useCanvas();
  const [prompt, setPrompt] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text) return;
    setPrompt('');
    void generateScreen(text);
  };

  const modelOptions = availableModels.includes(activeModel)
    ? availableModels
    : [activeModel, ...availableModels];

  return (
    <form className="c-prompt-sidebar" onSubmit={handleSubmit}>
      <div className="c-prompt-sidebar__heading">
        <h1 className="c-prompt-sidebar__title">OpenWeave</h1>
        <p className="c-prompt-sidebar__subtitle">
          Describe a screen and generate it locally with Ollama.
        </p>
      </div>

      <div className="c-prompt-sidebar__field">
        <label className="c-prompt-sidebar__label" htmlFor="ow-model">
          Model
        </label>
        <div className="c-prompt-sidebar__model-row">
          <select
            id="ow-model"
            className="c-prompt-sidebar__select"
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
        {modelsError ? (
          <p className="c-prompt-sidebar__hint c-prompt-sidebar__hint--error" role="alert">
            {modelsError}
          </p>
        ) : (
          <p className="c-prompt-sidebar__hint">
            {isLoadingModels
              ? 'Scanning local Ollama…'
              : 'Models installed on your local Ollama server.'}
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
          placeholder="Describe the screen you want to generate…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={5}
        />
        <button
          className="c-prompt-sidebar__send"
          type="submit"
          disabled={!prompt.trim()}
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
