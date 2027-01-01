import React, { useMemo, useState } from 'react';
import { NodeProps, Handle, Position, useStore } from 'reactflow';
import { ScreenData } from '../../types/canvas';
import { useCanvas } from '../../context/CanvasContext';
import { SandboxedPreview } from './SandboxedPreview';
import { buildTokenCss } from '../../lib/designDocument';

export const ScreenNode: React.FC<NodeProps<ScreenData>> = ({ id, data, selected }) => {
  const { renameScreen, cancelScreenGeneration, designDocument } = useCanvas();
  const tokenCss = useMemo(
    () => (designDocument ? buildTokenCss(designDocument.content) : ''),
    [designDocument],
  );
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  const startRename = () => {
    if (data.isGenerating) return;
    setDraftTitle(data.title);
    setIsRenaming(true);
  };

  const commitRename = () => {
    renameScreen(id, draftTitle);
    setIsRenaming(false);
  };

  const previewHtml = data.streamingHtmlCode ?? data.htmlCode;

  // Counter-scale the label pill against canvas zoom (clamped) so screen
  // names stay readable when zoomed far out.
  const zoom = useStore((state) => state.transform[2]);
  const pillScale = Math.min(Math.max(zoom > 0 ? 1 / zoom : 1, 1), 2.5);

  // Placeholder titles written while a new screen generates are not labels.
  const hasRealTitle = Boolean(data.title) && !data.title.startsWith('Generating');
  const showErrorPill = Boolean(data.generationError) && !data.isGenerating && Boolean(data.htmlCode);

  const deviceType = data.deviceType ?? 'desktop';

  return (
    <div
      className={`c-screen-node is-${deviceType}${selected ? ' is-selected' : ''}${
        data.isGenerating ? ' is-generating' : ''
      }`}
    >
      {(hasRealTitle || data.isGenerating || showErrorPill) && (
        <div
          className="c-screen-node__label-stack nodrag"
          style={{ transform: `scale(${pillScale})` }}
        >
          {(hasRealTitle || data.isGenerating) && (
            <div
              className={`c-screen-node__label-pill${data.isGenerating ? ' is-dimmed' : ''}`}
            >
              {isRenaming ? (
                <input
                  className="c-screen-node__rename-input"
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
                hasRealTitle && (
                  <span
                    className="c-screen-node__label-text"
                    title={data.isGenerating ? data.title : 'Click to rename'}
                    onClick={data.isGenerating ? undefined : startRename}
                  >
                    {data.title}
                  </span>
                )
              )}
              {data.isGenerating && (
                <span className="c-screen-node__readout">
                  {(data.streamedChars ?? data.streamingHtmlCode?.length ?? 0).toLocaleString()} chars
                </span>
              )}
              {data.isGenerating && (
                <button
                  type="button"
                  className="c-screen-node__cancel"
                  aria-label="Cancel generation"
                  title="Cancel generation"
                  onClick={() => cancelScreenGeneration(id)}
                >
                  ✕
                </button>
              )}
            </div>
          )}
          {showErrorPill && (
            <div className="c-screen-node__error-pill" role="alert">
              {data.generationError}
            </div>
          )}
        </div>
      )}

      <div className="c-screen-node__card">
        <Handle type="target" position={Position.Top} className="c-screen-node__handle" />
        <div className="c-screen-node__body">
          {previewHtml ? (
            <SandboxedPreview
              htmlCode={previewHtml}
              streaming={Boolean(data.streamingHtmlCode) || Boolean(data.editCursorSelector)}
              tokenCss={tokenCss || undefined}
              cursorSelector={data.editCursorSelector}
            />
          ) : data.generationError && !data.isGenerating ? (
            <div className="c-screen-node__placeholder c-screen-node__error" role="alert">
              <span>{data.generationError}</span>
            </div>
          ) : (
            <div className="c-screen-node__placeholder">
              {data.isGenerating ? '' : 'No preview yet'}
            </div>
          )}
          {data.isGenerating && (
            <div className="c-screen-node__rainbow-glass" aria-hidden="true">
              <div className="c-screen-node__rainbow-color" />
            </div>
          )}
          {data.isGenerating && <span className="u-visually-hidden">Generating…</span>}
        </div>
        <Handle type="source" position={Position.Bottom} className="c-screen-node__handle" />
      </div>
    </div>
  );
};

export default ScreenNode;
