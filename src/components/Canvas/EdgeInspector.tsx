import React from 'react';
import { useCanvas } from '../../context/CanvasContext';
import { InteractionKind } from '../../types/canvas';

const INTERACTIONS: InteractionKind[] = ['navigate', 'button_click', 'submit', 'custom'];

export const EdgeInspector: React.FC = () => {
  const {
    edges,
    selectedEdgeId,
    updateEdgeInteraction,
    removeEdge,
  } = useCanvas();

  const edge = edges.find((candidate) => candidate.id === selectedEdgeId);
  if (!edge) return null;

  const interaction = edge.data?.interaction ?? 'navigate';

  return (
    <div className="c-edge-inspector">
      <span className="c-edge-inspector__title">Interaction</span>
      <select
        className="c-edge-inspector__select"
        value={interaction}
        onChange={(event) =>
          updateEdgeInteraction(edge.id, event.target.value as InteractionKind)
        }
      >
        {INTERACTIONS.map((kind) => (
          <option key={kind} value={kind}>
            {kind}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="c-edge-inspector__delete"
        onClick={() => removeEdge(edge.id)}
      >
        Delete
      </button>
    </div>
  );
};

export default EdgeInspector;
