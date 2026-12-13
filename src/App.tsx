import React, { useState } from 'react';
import { CanvasProvider, useCanvas } from './context/CanvasContext';
import { InfiniteCanvas } from './components/Canvas/InfiniteCanvas';
import { EdgeInspector } from './components/Canvas/EdgeInspector';
import { ProviderType } from './types/canvas';

const PROVIDERS: ProviderType[] = ['Ollama', 'LMStudio', 'OpenAI', 'Anthropic', 'Gemini'];

const PromptBar: React.FC = () => {
  const {
    selectedProvider,
    setProvider,
    activeModel,
    setModel,
    apiKey,
    setApiKey,
    clearCanvas,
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

  return (
    <form className="c-prompt-bar" onSubmit={handleSubmit}>
      <select
        className="c-prompt-bar__select"
        value={selectedProvider}
        onChange={(e) => setProvider(e.target.value as ProviderType)}
      >
        {PROVIDERS.map((p) => (
          <option key={p} value={p}>{p}</option>
        ))}
      </select>
      <input
        className="c-prompt-bar__input"
        type="text"
        placeholder="Model"
        value={activeModel}
        onChange={(e) => setModel(e.target.value)}
      />
      {(selectedProvider === 'OpenAI' || selectedProvider === 'Anthropic' || selectedProvider === 'Gemini') && (
        <input
          className="c-prompt-bar__input"
          type="password"
          placeholder="API key"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
      )}
      <textarea
        className="c-prompt-bar__textarea"
        placeholder="Describe the screen you want to generate…"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={2}
      />
      <button className="c-prompt-bar__button" type="submit" disabled={!prompt.trim()}>
        Generate
      </button>
      <button
        className="c-prompt-bar__button c-prompt-bar__button--ghost"
        type="button"
        onClick={clearCanvas}
      >
        Clear
      </button>
    </form>
  );
};

const App: React.FC = () => {
  return (
    <CanvasProvider>
      <div className="o-app">
        <InfiniteCanvas />
        <EdgeInspector />
        <PromptBar />
      </div>
    </CanvasProvider>
  );
};

export default App;
