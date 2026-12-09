import { describe, expect, it } from "vitest";

import fixture100 from "../../fixtures/100tables.erd.json";
import fixture3 from "../../fixtures/3tables.erd.json";
import { createField, createTable } from "../model/factory";
import type { Project, Table } from "../model/types";
import {
  applyLayout,
  countEdgeCrossings,
  layoutProject,
  tableNodeSize,
} from "./layout";

function projectOf(tables: Table[], relations: Project["relations"] = []): Project {
  return { schemaVersion: 1, name: "p", tables, relations };
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

describe("dagre 自动布局", () => {
  it("100 表：零重叠，p50/p95 与交叉数记录基线", () => {
    const project = fixture100 as unknown as Project;
    const samples: number[] = [];
    let layout = layoutProject(project);
    const crossings = countEdgeCrossings(project, layout);

    for (let index = 0; index < 5; index += 1) {
      const started = performance.now();
      layout = layoutProject(project);
      samples.push(performance.now() - started);
    }

    expect(Object.keys(layout.positions)).toHaveLength(project.tables.length);
    const rects = Object.values(layout.rects);
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        expect(overlaps(rects[i], rects[j])).toBe(false);
      }
    }

    const sorted = [...samples].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length / 2)];
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
    console.log(
      `[perf] dagre 100 表 p50=${p50.toFixed(1)}ms p95=${p95.toFixed(
        1,
      )}ms crossings=${crossings}`,
    );
  });

  it("父表在子表上方；孤立表在底部网格且不重叠", () => {
    const project = fixture3 as unknown as Project;
    const layout = layoutProject(project);
    for (const relation of project.relations) {
      const parent = layout.rects[relation.parentTable];
      const child = layout.rects[relation.childTable];
      expect(parent.y + parent.height).toBeLessThanOrEqual(child.y);
    }

    const parent = createTable({ name: "parent" });
    parent.fields = [createField({ name: "id", pk: true, notNull: true })];
    const child = createTable({ name: "child" });
    child.fields = [createField({ name: "parent_id" })];
    const isolated = Array.from({ length: 5 }, (_, index) =>
      createTable({ name: `solo_${index}` }),
    );
    const withRelation = projectOf([parent, child, ...isolated], [
      {
        id: "r",
        childTable: child.id,
        childField: child.fields[0].id,
        parentTable: parent.id,
        parentField: parent.fields[0].id,
        onDelete: "RESTRICT",
        onUpdate: "RESTRICT",
      },
    ]);
    const mixed = layoutProject(withRelation);
    const connectedBottom = Math.max(
      mixed.rects[parent.id].y + mixed.rects[parent.id].height,
      mixed.rects[child.id].y + mixed.rects[child.id].height,
    );
    for (const table of isolated) {
      expect(mixed.rects[table.id].y).toBeGreaterThan(connectedBottom);
    }
    expect(mixed.isolated.size).toBe(5);
    const rects = Object.values(mixed.rects);
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        expect(overlaps(rects[i], rects[j])).toBe(false);
      }
    }
  });

  it("节点高度由字段数与折叠状态计算", () => {
    const table = createTable({ name: "t" });
    table.fields = [createField({ name: "a" }), createField({ name: "b" })];
    const expanded = tableNodeSize(table, {});
    const collapsed = tableNodeSize(table, { [table.id]: true });
    expect(collapsed.height).toBeLessThan(expanded.height);
    // 2 行 × 20px + 列表 padding 4px - 摘要 26px = 18px。
    expect(expanded.height - collapsed.height).toBe(18);
  });

  it("applyLayout 只改坐标；一次调用可整体 undo", () => {
    const project = fixture3 as unknown as Project;
    const layout = layoutProject(project);
    const next = applyLayout(project, layout);
    expect(next).not.toBe(project);
    expect(next.tables.map((table) => table.id)).toEqual(
      project.tables.map((table) => table.id),
    );
    expect(next.relations).toBe(project.relations);
    expect(applyLayout(next, layout)).toBe(next);
  });
});
