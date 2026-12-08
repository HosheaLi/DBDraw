import { describe, expect, it } from "vitest";

import { createField, createTable } from "../model/factory";
import type { Project, Relation, Table } from "../model/types";
import {
  buildRelationEdges,
  buildTableNodes,
  collectFkFieldIds,
  formatFieldType,
  RELATION_BOTTOM_HANDLE_ID,
  RELATION_TARGET_HANDLE_ID,
} from "./nodes";

function table(id: string, name: string, x: number, y: number): Table {
  return {
    ...createTable({ name, x, y }),
    id,
    fields: [createField({ name: "id" })],
    indexes: [],
  };
}

function fixture(): { project: Project; parent: Table; child: Table } {
  const parent = table("t-parent", "parent", 100, 200);
  const child = table("t-child", "child", 0, 0);
  const relation: Relation = {
    id: "r1",
    childTable: child.id,
    childField: child.fields[0].id,
    parentTable: parent.id,
    parentField: parent.fields[0].id,
    onDelete: "CASCADE",
    onUpdate: "RESTRICT",
  };
  return {
    project: { schemaVersion: 0, name: "p", tables: [parent, child], relations: [relation] },
    parent,
    child,
  };
}

describe("画布节点与关系线", () => {
  it("节点坐标来自模型，可被拖动中的临时坐标覆盖", () => {
    const { project, parent } = fixture();
    const nodes = buildTableNodes(project);
    const parentNode = nodes.find((node) => node.id === parent.id);

    expect(parentNode?.position).toEqual({ x: 100, y: 200 });
    expect(parentNode?.type).toBe("table");

    const dragged = buildTableNodes(project, {
      positions: { [parent.id]: { x: 12, y: 34 } },
    });
    expect(dragged.find((node) => node.id === parent.id)?.position).toEqual({
      x: 12,
      y: 34,
    });
  });

  it("折叠与选中只进节点数据，不改模型坐标", () => {
    const { project, child } = fixture();
    const nodes = buildTableNodes(project, {
      collapsed: { [child.id]: true },
      selectedTableId: child.id,
    });
    const childNode = nodes.find((node) => node.id === child.id);

    expect(childNode?.data.collapsed).toBe(true);
    expect(childNode?.data.selected).toBe(true);
    expect("collapsed" in child).toBe(false);
  });

  it("外键字段按子表归集", () => {
    const { project, child } = fixture();
    const ids = collectFkFieldIds(project);
    expect(ids[child.id]).toEqual([child.fields[0].id]);
  });

  it("关系线 source=子表、target=父表，锚点 id 一致", () => {
    const { project, parent, child } = fixture();
    const edges = buildRelationEdges(project);

    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe(child.id);
    expect(edges[0].target).toBe(parent.id);
    expect(edges[0].sourceHandle).toBe(RELATION_BOTTOM_HANDLE_ID);
    expect(edges[0].targetHandle).toBe(RELATION_TARGET_HANDLE_ID);
  });

  it("类型展示包含长度、小数位与 unsigned", () => {
    const base = createField({ name: "f", type: "INT" });
    expect(formatFieldType(base)).toBe("INT");
    expect(formatFieldType({ ...base, type: "VARCHAR", len: 64 })).toBe("VARCHAR(64)");
    expect(formatFieldType({ ...base, type: "DECIMAL", len: 12, scale: 2 })).toBe(
      "DECIMAL(12,2)",
    );
    expect(formatFieldType({ ...base, type: "BIGINT", unsigned: true })).toBe(
      "BIGINT unsigned",
    );
  });
});
