import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  EdgeProps,
  getBezierPath,
} from 'reactflow';
import { InteractionEdgeData } from '../../types/canvas';
import { useCanvas } from '../../context/CanvasContext';

export const InteractionEdge: React.FC<EdgeProps<InteractionEdgeData>> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  data,
  selected,
}) => {
  const { selectEdge } = useCanvas();
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  return (
    <>
      <BaseEdge id={id} path={edgePath} markerEnd={markerEnd} style={style} />
      <EdgeLabelRenderer>
        <button
          type="button"
          className={`c-interaction-edge${selected ? ' is-selected' : ''}`}
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            pointerEvents: 'all',
          }}
          onClick={(event) => {
            event.stopPropagation();
            selectEdge(id);
          }}
        >
          {data?.interaction ?? 'navigate'}
        </button>
      </EdgeLabelRenderer>
    </>
  );
};

export default InteractionEdge;
