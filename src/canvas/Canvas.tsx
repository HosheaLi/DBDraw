import { useCallback, useEffect, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type FinalConnectionState,
  type NodeMouseHandler,
  type NodeTypes,
  type OnNodeDrag,
  type OnNodesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { applyLayout, layoutProject } from "../layout/layout";
import { isEditableTarget, prefersReducedMotion } from "../lib/dom";
import { defaultMiddleTableInput, type MiddleTableInput } from "../model/middleTable";
import { addRelation, describeRelationError } from "../model/relations";
import { useProjectStore } from "../model/store";
import { addTable, patchTable } from "../model/tableOps";
import { useCanvasUiStore } from "./uiStore";
import { buildRelationEdges, buildTableNodes, type TableFlowNode } from "./nodes";
import { MiddleTableDialog } from "./MiddleTableDialog";
import { TableNode } from "./TableNode";
import { TableSearch } from "./TableSearch";

const nodeTypes: NodeTypes = { table: TableNode };

function pointerClientPosition(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ("touches" in event) {
    const touch = event.changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }
  return { x: event.clientX, y: event.clientY };
}

/** 拖到节点主体（而非锚点）时，按落点反查节点 id。 */
function tableIdAtPoint(event: MouseEvent | TouchEvent): string | null {
  const point = pointerClientPosition(event);
  if (!point) {
    return null;
  }
  const element = document
    .elementFromPoint(point.x, point.y)
    ?.closest<HTMLElement>(".react-flow__node");
  return element?.getAttribute("data-id") ?? null;
}

function CanvasInner() {
  const project = useProjectStore((state) => state.project);
  const selectedTableId = useCanvasUiStore((state) => state.selectedTableId);
  const collapsed = useCanvasUiStore((state) => state.collapsed);
  const notice = useCanvasUiStore((state) => state.notice);
  const selectTable = useCanvasUiStore((state) => state.selectTable);
  const setNotice = useCanvasUiStore((state) => state.setNotice);
  const focusRequest = useCanvasUiStore((state) => state.focusRequest);
  const sessionToken = useProjectStore((state) => state.session?.token ?? null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [middlePick, setMiddlePick] = useState<{ leftTableId: string | null } | null>(null);
  const [middleInput, setMiddleInput] = useState<MiddleTableInput | null>(null);
  const [fps, setFps] = useState<number | null>(null);
  const [livePositions, setLivePositions] = useState<Record<string, { x: number; y: number }>>({});
  const wrapperRef = useRef<HTMLDivElement>(null);
  const fpsRef = useRef({ frames: 0, start: 0, raf: 0 });
  const { screenToFlowPosition, setCenter, getNodes, fitView } = useReactFlow<TableFlowNode>();

  const nodes = buildTableNodes(project, {
    collapsed,
    selectedTableId,
    positions: livePositions,
  });
  const edges = buildRelationEdges(project);

  const connect = useCallback(
    (childTableId: string | null | undefined, parentTableId: string | null | undefined) => {
      if (!childTableId || !parentTableId) {
        return;
      }
      const store = useProjectStore.getState();
      const result = addRelation(store.project, childTableId, parentTableId);
      if (result.error) {
        setNotice(result.error);
        return;
      }
      setNotice(null);
      store.updateProject(() => result.project);
      selectTable(childTableId);
    },
    [selectTable, setNotice],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      connect(connection.source, connection.target);
    },
    [connect],
  );

  const handleConnectEnd = useCallback(
    (_event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid) {
        // 锚点对锚点的合法连接已经由 onConnect 处理。
        return;
      }
      const source = state.fromNode?.id;
      const target = tableIdAtPoint(_event);
      // 落点可以是别的表，也可以是起点表本身（自引用）。
      if (source && target) {
        connect(source, target);
      }
    },
    [connect],
  );

  const isValidConnection = useCallback((connection: Connection | Edge) => {
    if (!connection.source || !connection.target) {
      return false;
    }
    return (
      describeRelationError(
        useProjectStore.getState().project,
        connection.source,
        connection.target,
      ) === null
    );
  }, []);

  // 拖动中的坐标只留在本地，落点后一次写入模型：一次拖动 = 一条 undo。
  const onNodesChange: OnNodesChange<TableFlowNode> = useCallback((changes) => {
    setLivePositions((current) => {
      const next = { ...current };
      let changed = false;
      for (const change of changes) {
        if (change.type !== "position") {
          continue;
        }
        if (change.dragging === false) {
          if (change.id in next) {
            delete next[change.id];
            changed = true;
          }
          continue;
        }
        if (!change.position) {
          continue;
        }
        const previous = next[change.id];
        if (!previous || previous.x !== change.position.x || previous.y !== change.position.y) {
          next[change.id] = change.position;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, []);

  const onNodeDragStart: OnNodeDrag<TableFlowNode> = useCallback(() => {
    if (!import.meta.env.DEV) {
      return;
    }
    const state = fpsRef.current;
    state.frames = 0;
    state.start = performance.now();
    const tick = () => {
      state.frames += 1;
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }, []);

  const onNodeDragStop: OnNodeDrag<TableFlowNode> = useCallback((_event, node) => {
    const table = useProjectStore
      .getState()
      .project.tables.find((candidate) => candidate.id === node.id);
    const x = Math.round(node.position.x);
    const y = Math.round(node.position.y);
    if (table && (table.x !== x || table.y !== y)) {
      useProjectStore.getState().updateProject((current) => patchTable(current, node.id, { x, y }));
    }
    setLivePositions((current) => {
      if (!(node.id in current)) {
        return current;
      }
      const next = { ...current };
      delete next[node.id];
      return next;
    });
    if (!import.meta.env.DEV) {
      return;
    }
    const state = fpsRef.current;
    cancelAnimationFrame(state.raf);
    const elapsed = performance.now() - state.start;
    if (elapsed > 0 && state.frames > 0) {
      setFps(Math.round((state.frames * 1000) / elapsed));
    }
  }, []);

  const onNodeClick: NodeMouseHandler<TableFlowNode> = useCallback(
    (_event, node) => {
      if (middlePick) {
        if (!middlePick.leftTableId) {
          setMiddlePick({ leftTableId: node.id });
          selectTable(node.id);
          setNotice("已选左表，请再点击右表（Esc 取消）");
          return;
        }
        if (middlePick.leftTableId === node.id) {
          setNotice("同一张表不能重复选择，请点击另一张表");
          return;
        }
        const input = defaultMiddleTableInput(project, middlePick.leftTableId, node.id);
        setMiddlePick(null);
        setNotice(null);
        if (input) {
          setMiddleInput(input);
        }
        return;
      }
      selectTable(node.id);
    },
    [middlePick, project, selectTable, setNotice],
  );

  const createTable = useCallback(() => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    const center = rect
      ? screenToFlowPosition({
          x: rect.left + rect.width / 2 - 120,
          y: rect.top + 96,
        })
      : { x: 0, y: 0 };
    const store = useProjectStore.getState();
    const next = addTable(store.project, {
      x: Math.round(center.x),
      y: Math.round(center.y),
    });
    store.updateProject(() => next);
    const created = next.tables[next.tables.length - 1];
    if (created) {
      selectTable(created.id);
      window.dispatchEvent(new CustomEvent("dbdraw:focus-table-name"));
    }
  }, [screenToFlowPosition, selectTable]);

  const locateTable = useCallback(
    (tableId: string) => {
      const node = getNodes().find((candidate) => candidate.id === tableId);
      if (!node) {
        return;
      }
      const width = node.measured?.width ?? 240;
      const height = node.measured?.height ?? 120;
      void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
        zoom: 1,
        duration: prefersReducedMotion() ? 0 : 300,
      });
      selectTable(tableId);
    },
    [getNodes, selectTable, setCenter],
  );

  const locateRef = useRef(locateTable);
  locateRef.current = locateTable;

  // 打开/新建项目后把视口适配到内容，避免沿用上一个项目的缩放。
  const lastSessionRef = useRef(sessionToken);
  useEffect(() => {
    if (lastSessionRef.current === sessionToken) {
      return;
    }
    lastSessionRef.current = sessionToken;
    setNotice(null);
    setFps(null);
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.2, maxZoom: 1, duration: 0 });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [sessionToken, fitView]);

  useEffect(() => {
    if (focusRequest) {
      locateRef.current(focusRequest.tableId);
    }
  }, [focusRequest]);

  useEffect(() => {
    const fit = () => {
      void fitView({ padding: 0.2, duration: prefersReducedMotion() ? 0 : 300 });
    };
    window.addEventListener("dbdraw:fit", fit);
    return () => window.removeEventListener("dbdraw:fit", fit);
  }, [fitView]);

  useEffect(() => {
    if (!middlePick) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMiddlePick(null);
        setNotice(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [middlePick, setNotice]);

  const autoLayout = useCallback(() => {
    const store = useProjectStore.getState();
    if (store.project.tables.length === 0) {
      setNotice("没有表可布局");
      return;
    }
    store.updateProject((current) =>
      applyLayout(current, layoutProject(current, useCanvasUiStore.getState().collapsed)),
    );
    setNotice(null);
    window.setTimeout(() => {
      void fitView({ padding: 0.2, duration: prefersReducedMotion() ? 0 : 300 });
    }, 0);
  }, [fitView, setNotice]);

  const startMiddleTable = useCallback(() => {
    if (project.tables.length < 2) {
      setNotice("至少需要两张表才能创建中间表");
      return;
    }
    setMiddleInput(null);
    setMiddlePick({ leftTableId: null });
    setNotice("一键中间表：先点击左表，再点击右表（Esc 取消）");
  }, [project.tables.length, setNotice]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey || event.key.toLowerCase() !== "f") {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }
      event.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="canvas" ref={wrapperRef}>
      <ReactFlow<TableFlowNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={onNodeClick}
        onPaneClick={() => selectTable(null)}
        onConnect={handleConnect}
        onConnectEnd={handleConnectEnd}
        isValidConnection={isValidConnection}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={36}
        elementsSelectable={false}
        deleteKeyCode={null}
        minZoom={0.2}
        maxZoom={2.5}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} />
        <Panel position="top-left" className="canvas-toolbar">
          <button type="button" onClick={createTable}>
            + 新建表
          </button>
          <button type="button" onClick={autoLayout}>
            自动布局
          </button>
          <button
            type="button"
            onClick={() => {
              void fitView({ padding: 0.2, duration: prefersReducedMotion() ? 0 : 300 });
            }}
          >
            适配窗口
          </button>
          <button type="button" onClick={startMiddleTable}>
            中间表…
          </button>
          <button type="button" aria-keyshortcuts="Meta+F" onClick={() => setSearchOpen(true)}>
            查找…<span className="shortcut">⌘F</span>
          </button>
        </Panel>
      </ReactFlow>

      {notice ? (
        <div className="canvas-notice" role="status">
          {notice}
        </div>
      ) : null}

      {import.meta.env.DEV && fps !== null ? (
        <div className="perf-badge">拖动 {fps} FPS</div>
      ) : null}

      {searchOpen ? (
        <TableSearch
          tables={project.tables}
          onSelect={locateTable}
          onClose={() => setSearchOpen(false)}
        />
      ) : null}

      {middleInput ? (
        <MiddleTableDialog initialInput={middleInput} onClose={() => setMiddleInput(null)} />
      ) : null}
    </div>
  );
}

export function Canvas() {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  );
}
