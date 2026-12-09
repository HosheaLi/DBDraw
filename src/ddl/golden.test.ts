import { describe, expect, it } from "vitest";

import middleTableProject from "../../fixtures/ddl/middle-table.erd.json";
import relationsProject from "../../fixtures/ddl/relations.erd.json";
import typesProject from "../../fixtures/ddl/types.erd.json";
import type { Project } from "../model/types";
import { buildDdl } from "./ddl";

/**
 * 黄金文件测试（PLAN §5）：用 toMatchFileSnapshot，`pnpm test -u` 可更新。
 * 更新后必须人工 diff 并跑 scripts/verify-ddl 真库验证。
 */
describe("DDL 黄金文件", () => {
  it("types.sql 覆盖全类型/默认值/索引/注释", async () => {
    const sql = buildDdl(typesProject as unknown as Project).sql;
    await expect(sql).toMatchFileSnapshot("../../fixtures/golden/types.sql");
  });

  it("relations.sql 覆盖拓扑、外键命名与级联、自动外键索引", async () => {
    const sql = buildDdl(relationsProject as unknown as Project).sql;
    await expect(sql).toMatchFileSnapshot("../../fixtures/golden/relations.sql");
  });

  it("middle-table.sql 覆盖中间表命名与唯一索引", async () => {
    const sql = buildDdl(middleTableProject as unknown as Project).sql;
    await expect(sql).toMatchFileSnapshot("../../fixtures/golden/middle-table.sql");
  });

  it("drop.sql 覆盖 USE、反向拓扑 DROP 与重建", async () => {
    const sql = buildDdl(relationsProject as unknown as Project, {
      includeDrop: true,
      targetDatabase: "dbdraw_test",
    }).sql;
    await expect(sql).toMatchFileSnapshot("../../fixtures/golden/drop.sql");
  });
});
