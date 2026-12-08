import { MarkerType, type Edge, type Node } from "@xyflow/react";

import type { Field, Project, Table } from "../model/types";

/** 右侧锚点：拖拽建关系的起点（子表）。 */
export const RELATION_SOURCE_HANDLE_ID = "relation-out";
/** 底部锚点：关系线的起点（子表），不参与拖拽。 */
export const RELATION_BOTTOM_HANDLE_ID = "relation-out-bottom";
/** 顶部锚点：关系线的落点（父表），不参与拖拽。 */
export const RELATION_TARGET_HANDLE_ID = "relation-in-top";

export type TableNodeData = {
  table: Table;
  collapsed: boolean;
  selected: boolean;
  /** 本表中作为外键（关系子端）的字段 id。 */
  fkFieldIds: string[];
};

export type TableFlowNode = Node<TableNodeData, "table">;

export interface BuildTableNodesOptions {
  collapsed?: Record<string, boolean>;
  selectedTableId?: string | null;
  /** 拖拽中的临时坐标；缺省用模型里的 x/y。 */
  positions?: Record<string, { x: number; y: number }>;
}

export function collectFkFieldIds(project: Project): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const relation of project.relations) {
    const list = result[relation.childTable] ?? [];
    if (!list.includes(relation.childField)) {
      list.push(relation.childField);
    }
    result[relation.childTable] = list;
  }
  return result;
}

export function buildTableNodes(
  project: Project,
  options: BuildTableNodesOptions = {},
): TableFlowNode[] {
  const { collapsed = {}, selectedTableId = null, positions = {} } = options;
  const fkIds = collectFkFieldIds(project);

  return project.tables.map((table) => {
    const position = positions[table.id] ?? { x: table.x, y: table.y };
    return {
      id: table.id,
      type: "table",
      position: { x: position.x, y: position.y },
      data: {
        table,
        collapsed: Boolean(collapsed[table.id]),
        selected: selectedTableId === table.id,
        fkFieldIds: fkIds[table.id] ?? [],
      },
    };
  });
}

/** 关系线：source = 子表（拖拽起点），target = 父表（落点）。 */
export function buildRelationEdges(project: Project): Edge[] {
  return project.relations.map((relation) => ({
    id: relation.id,
    source: relation.childTable,
    target: relation.parentTable,
    sourceHandle:
      relation.childTable === relation.parentTable
        ? RELATION_SOURCE_HANDLE_ID
        : RELATION_BOTTOM_HANDLE_ID,
    targetHandle: RELATION_TARGET_HANDLE_ID,
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed },
    data: {
      relationId: relation.id,
      onDelete: relation.onDelete,
      onUpdate: relation.onUpdate,
    },
  }));
}

/** 节点里的类型展示：INT / VARCHAR(64) / DECIMAL(12,2) / BIGINT unsigned。 */
export function formatFieldType(field: Field): string {
  let text = field.type;
  if (field.len !== undefined) {
    text +=
      field.type === "DECIMAL" && field.scale !== undefined
        ? `(${field.len},${field.scale})`
        : `(${field.len})`;
  }
  if (field.unsigned) {
    text += " unsigned";
  }
  return text;
}
