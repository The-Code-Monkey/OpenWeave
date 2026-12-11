import React, { useState } from 'react';
import { NodeProps, Handle, Position } from 'reactflow';
import { ScreenData } from '../../types/canvas';
import { useCanvas } from '../../context/CanvasContext';
import { SandboxedPreview } from './SandboxedPreview';

export const ScreenNode: React.FC<NodeProps<ScreenData>> = ({ id, data, selected }) => {
  const {
    renameScreen,
    deleteScreen,
    duplicateScreen,
    regenerateScreen,
    retryScreen,
    cancelScreenGeneration,
  } = useCanvas();
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [instruction, setInstruction] = useState('');

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const startRename = () => {
    setDraftTitle(data.title);
    setIsRenaming(true);
  };

  const commitRename = () => {
    renameScreen(id, draftTitle);
    setIsRenaming(false);
  };

  const submitRegeneration = (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim()) return;
    setIsRegenerating(false);
    const text = instruction;
    setInstruction('');
    void regenerateScreen(id, text);
  };

  const showRetry = Boolean(data.generationError) && !data.isGenerating && Boolean(data.prompt);

  return (
    <div className={`c-screen-node${selected ? ' is-selected' : ''}`}>
      <Handle type="target" position={Position.Top} className="c-screen-node__handle" />
      <div className="c-screen-node__header">
        {isRenaming ? (
          <input
            className="c-screen-node__rename-input nodrag"
            value={draftTitle}
            autoFocus
            onChange={(e) => setDraftTitle(e.target.value)}
            onPointerDown={stop}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') setIsRenaming(false);
            }}
          />
        ) : (
          <span className="c-screen-node__title">{data.title}</span>
        )}
        {data.isGenerating && <span className="c-screen-node__spinner" aria-label="Generating" />}
      </div>

      <div className="c-screen-node__actions nodrag" onPointerDown={stop}>
        {data.isGenerating ? (
          <button
            type="button"
            className="c-screen-node__action"
            onClick={() => cancelScreenGeneration(id)}
          >
            Cancel
          </button>
        ) : (
          <>
            <button type="button" className="c-screen-node__action" onClick={startRename}>
              Rename
            </button>
            <button
              type="button"
              className="c-screen-node__action"
              onClick={() => setIsRegenerating((v) => !v)}
            >
              Regenerate
            </button>
            <button
              type="button"
              className="c-screen-node__action"
              onClick={() => duplicateScreen(id)}
            >
              Duplicate
            </button>
            {showRetry && (
              <button
                type="button"
                className="c-screen-node__action"
                onClick={() => void retryScreen(id)}
              >
                Retry
              </button>
            )}
            <button
              type="button"
              className="c-screen-node__action c-screen-node__action--danger"
              onClick={() => deleteScreen(id)}
            >
              Delete
            </button>
          </>
        )}
      </div>

      {isRegenerating && !data.isGenerating && (
        <form className="c-screen-node__regen-form nodrag" onPointerDown={stop} onSubmit={submitRegeneration}>
          <textarea
            className="c-screen-node__regen-input"
            placeholder="Describe the change…"
            value={instruction}
            autoFocus
            rows={2}
            onChange={(e) => setInstruction(e.target.value)}
          />
          <div className="c-screen-node__regen-buttons">
            <button type="submit" className="c-screen-node__action" disabled={!instruction.trim()}>
              Regenerate
            </button>
            <button
              type="button"
              className="c-screen-node__action"
              onClick={() => {
                setIsRegenerating(false);
                setInstruction('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {data.generationError && data.htmlCode && !data.isGenerating && (
        <div className="c-screen-node__error-banner">
          <span>{data.generationError}</span>
          {showRetry && (
            <button
              type="button"
              className="c-screen-node__action"
              onClick={() => void retryScreen(id)}
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="c-screen-node__body">
        {data.htmlCode ? (
          <SandboxedPreview htmlCode={data.htmlCode} />
        ) : data.generationError ? (
          <div className="c-screen-node__placeholder c-screen-node__error" role="alert">
            <span>{data.generationError}</span>
            {showRetry && (
              <button
                type="button"
                className="c-screen-node__action"
                onClick={() => void retryScreen(id)}
              >
                Retry
              </button>
            )}
          </div>
        ) : (
          <div className="c-screen-node__placeholder">
            {data.isGenerating ? 'Generating layout…' : 'No preview yet'}
          </div>
        )}
      </div>
      {data.designTokens && data.designTokens.length > 0 && (
        <div className="c-screen-node__tokens">
          {data.designTokens.map((t) => (
            <span key={t} className="c-screen-node__token">{t}</span>
          ))}
        </div>
      )}
      <Handle type="source" position={Position.Bottom} className="c-screen-node__handle" />
    </div>
  );
};

export default ScreenNode;
