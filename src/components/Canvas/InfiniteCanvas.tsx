import React, { useMemo } from 'react';
import ReactFlow, { Background, MiniMap, Controls, BackgroundVariant } from 'reactflow';
import 'reactflow/dist/style.css';
import { useCanvas } from '../../context/CanvasContext';
import ScreenNode from './ScreenNode';
import InteractionEdge from './InteractionEdge';

export const InfiniteCanvas: React.FC = () => {
  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    selectEdge,
  } = useCanvas();

  const nodeTypes = useMemo(() => ({ screenNode: ScreenNode }), []);
  const edgeTypes = useMemo(() => ({ interaction: InteractionEdge }), []);

  return (
    <div className="o-canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onEdgeClick={(_event, edge) => selectEdge(edge.id)}
        onPaneClick={() => selectEdge(null)}
        deleteKeyCode={null}
        multiSelectionKeyCode={['Meta', 'Control']}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        minZoom={0.2}
        maxZoom={2}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--color-border)" />
        <MiniMap
          nodeColor="var(--color-accent-primary)"
          maskColor="rgba(2,6,23,0.7)"
          style={{ background: 'var(--color-bg-surface)' }}
        />
        <Controls style={{ background: 'var(--color-bg-surface)' }} />
      </ReactFlow>
    </div>
  );
};

export default InfiniteCanvas;
