import dagre from "@dagrejs/dagre";

import type { Project, Table } from "../model/types";

/**
 * dagre 自动布局（PLAN §5 自动布局）：
 * - 节点尺寸由模型计算（字段数/折叠高度），不依赖 DOM 测量；
 * - 父表在上、子表在下（FK 方向分层）；
 * - 孤立表在底部按网格排列；
 * - 返回全部表的新坐标，调用方一次写入模型 = 一条 undo。
 */

export const TABLE_NODE_WIDTH = 240;
export const TABLE_HEADER_HEIGHT = 31;
export const TABLE_FIELD_HEIGHT = 20;
export const TABLE_FIELD_PADDING = 4;
export const TABLE_SUMMARY_HEIGHT = 26;
export const ISOLATED_COLUMN_GAP = 70;
export const ISOLATED_ROW_GAP = 60;
export const ISOLATED_START_GAP = 100;

export interface NodeSize {
  width: number;
  height: number;
}

export interface NodePosition {
  x: number;
  y: number;
}

export interface NodeRect extends NodePosition, NodeSize {}

export interface LayoutResult {
  positions: Record<string, NodePosition>;
  rects: Record<string, NodeRect>;
  connected: Set<string>;
  isolated: Set<string>;
}

export function tableNodeSize(
  table: Table,
  collapsed: Record<string, boolean>,
): NodeSize {
  const body =
    collapsed[table.id] || table.fields.length === 0
      ? TABLE_SUMMARY_HEIGHT
      : TABLE_FIELD_PADDING + table.fields.length * TABLE_FIELD_HEIGHT;
  return {
    width: TABLE_NODE_WIDTH,
    height: TABLE_HEADER_HEIGHT + body + 1,
  };
}

function relationTableIds(project: Project): Set<string> {
  const ids = new Set<string>();
  for (const relation of project.relations) {
    ids.add(relation.childTable);
    ids.add(relation.parentTable);
  }
  return ids;
}

function layoutConnected(
  project: Project,
  tables: Table[],
  sizes: Map<string, NodeSize>,
): Record<string, NodeRect> {
  const result: Record<string, NodeRect> = {};
  if (tables.length === 0) {
    return result;
  }

  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({
    rankdir: "TB",
    nodesep: 60,
    ranksep: 90,
    // 顶部留出画布工具栏高度，避免自动布局后首排节点被浮层遮住。
    marginx: 60,
    marginy: 80,
  });
  graph.setDefaultEdgeLabel(() => ({}));

  const included = new Set(tables.map((table) => table.id));
  for (const table of tables) {
    const size = sizes.get(table.id) ?? { width: TABLE_NODE_WIDTH, height: 60 };
    graph.setNode(table.id, { width: size.width, height: size.height });
  }

  const edges = new Set<string>();
  for (const relation of project.relations) {
    if (
      !included.has(relation.childTable) ||
      !included.has(relation.parentTable) ||
      relation.childTable === relation.parentTable
    ) {
      continue;
    }
    // 父表 → 子表：rankdir=TB 时父表在上一行。
    const key = `${relation.parentTable}->${relation.childTable}`;
    if (edges.has(key)) {
      continue;
    }
    edges.add(key);
    graph.setEdge(relation.parentTable, relation.childTable, {}, key);
  }

  dagre.layout(graph);

  for (const table of tables) {
    const node = graph.node(table.id) as { x: number; y: number } | undefined;
    const size = sizes.get(table.id) ?? { width: TABLE_NODE_WIDTH, height: 60 };
    const centerX = node?.x ?? 0;
    const centerY = node?.y ?? 0;
    result[table.id] = {
      x: Math.round(centerX - size.width / 2),
      y: Math.round(centerY - size.height / 2),
      width: size.width,
      height: size.height,
    };
  }
  return result;
}

export function layoutProject(
  project: Project,
  collapsed: Record<string, boolean> = {},
): LayoutResult {
  const sizes = new Map(
    project.tables.map((table) => [table.id, tableNodeSize(table, collapsed)]),
  );
  const connectedIds = relationTableIds(project);
  const connected = project.tables.filter((table) => connectedIds.has(table.id));
  const isolated = project.tables.filter((table) => !connectedIds.has(table.id));

  const rects = layoutConnected(project, connected, sizes);

  let startY = 0;
  for (const rect of Object.values(rects)) {
    startY = Math.max(startY, rect.y + rect.height);
  }
  if (connected.length > 0) {
    startY += ISOLATED_START_GAP;
  }

  if (isolated.length > 0) {
    const columns = Math.max(1, Math.ceil(Math.sqrt(isolated.length)));
    const cellWidth = TABLE_NODE_WIDTH + ISOLATED_COLUMN_GAP;
    let rowY = startY;
    for (let rowStart = 0; rowStart < isolated.length; rowStart += columns) {
      const row = isolated.slice(rowStart, rowStart + columns);
      let rowHeight = 0;
      row.forEach((table, column) => {
        const size = sizes.get(table.id) ?? { width: TABLE_NODE_WIDTH, height: 60 };
        rects[table.id] = {
          x: column * cellWidth,
          y: rowY,
          width: size.width,
          height: size.height,
        };
        rowHeight = Math.max(rowHeight, size.height);
      });
      rowY += rowHeight + ISOLATED_ROW_GAP;
    }
  }

  const positions: Record<string, NodePosition> = {};
  const rectsById: Record<string, NodeRect> = {};
  for (const [id, rect] of Object.entries(rects)) {
    positions[id] = { x: rect.x, y: rect.y };
    rectsById[id] = rect;
  }

  return {
    positions,
    rects: rectsById,
    connected: new Set(connected.map((table) => table.id)),
    isolated: new Set(isolated.map((table) => table.id)),
  };
}

/** 把布局结果写入项目；只改 x/y，一次 updateProject = 一条 undo。 */
export function applyLayout(project: Project, layout: LayoutResult): Project {
  let changed = false;
  const tables = project.tables.map((table) => {
    const position = layout.positions[table.id];
    if (!position || (table.x === position.x && table.y === position.y)) {
      return table;
    }
    changed = true;
    return { ...table, x: position.x, y: position.y };
  });
  return changed ? { ...project, tables } : project;
}

/**
 * 交叉数基线：用节点矩形中心连线近似（渲染实际为曲线），只用于记录趋势。
 */
export function countEdgeCrossings(project: Project, layout: LayoutResult): number {
  const lines = project.relations
    .filter((relation) => relation.childTable !== relation.parentTable)
    .map((relation) => {
      const child = layout.rects[relation.childTable];
      const parent = layout.rects[relation.parentTable];
      if (!child || !parent) {
        return null;
      }
      return {
        a: { x: child.x + child.width / 2, y: child.y + child.height / 2 },
        b: { x: parent.x + parent.width / 2, y: parent.y + parent.height / 2 },
      };
    })
    .filter((line): line is { a: { x: number; y: number }; b: { x: number; y: number } } => line !== null);

  const cross = (
    p: { x: number; y: number },
    q: { x: number; y: number },
    r: { x: number; y: number },
    s: { x: number; y: number },
  ): boolean => {
    const orientation = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      c: { x: number; y: number },
    ) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    const o1 = orientation(p, q, r);
    const o2 = orientation(p, q, s);
    const o3 = orientation(r, s, p);
    const o4 = orientation(r, s, q);
    return o1 !== o2 && o3 !== o4;
  };

  let crossings = 0;
  for (let i = 0; i < lines.length; i += 1) {
    for (let j = i + 1; j < lines.length; j += 1) {
      if (cross(lines[i].a, lines[i].b, lines[j].a, lines[j].b)) {
        crossings += 1;
      }
    }
  }
  return crossings;
}
