import { describe, expect, it } from "vitest";

import fixtureText from "../../fixtures/100tables.erd.json?raw";

import { parseProject } from "../model/validation";
import { buildRelationEdges, buildTableNodes } from "./nodes";

/** 判据（PLAN Step 3）：100 表 fixture 打开 <1s，记录数值。这里量模型侧解析+建节点。 */
describe("100 表性能 fixture", () => {
  it("解析 + 校验 + 建节点 <1s，并记录 p50", () => {
    const samples: number[] = [];
    let tables = 0;
    let relations = 0;

    for (let run = 0; run < 5; run += 1) {
      const startedAt = performance.now();
      const project = parseProject(fixtureText);
      const nodes = buildTableNodes(project);
      const edges = buildRelationEdges(project);
      samples.push(performance.now() - startedAt);
      tables = nodes.length;
      relations = edges.length;
    }

    const sorted = [...samples].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length / 2)];
    console.info(
      `[perf] 100 表 parse+build p50=${p50.toFixed(1)}ms samples=${samples
        .map((value) => value.toFixed(1))
        .join(",")}`,
    );

    expect(tables).toBe(100);
    expect(relations).toBeGreaterThan(60);
    expect(p50).toBeLessThan(1000);
  });
});
