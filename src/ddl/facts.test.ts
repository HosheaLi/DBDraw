import { describe, expect, it } from "vitest";

import middleTableProject from "../../fixtures/ddl/middle-table.erd.json";
import relationsProject from "../../fixtures/ddl/relations.erd.json";
import typesProject from "../../fixtures/ddl/types.erd.json";
import type { Project } from "../model/types";
import { expectedSchemaFacts } from "./facts";

/** 期望 schema 事实（information_schema 比对的基准），与 DDL 共用命名/类型规则。 */
describe("期望 schema 事实", () => {
  it("types", async () => {
    const facts = expectedSchemaFacts(typesProject as unknown as Project);
    await expect(`${JSON.stringify(facts, null, 2)}\n`).toMatchFileSnapshot(
      "../../fixtures/golden/facts/types.json",
    );
  });

  it("relations", async () => {
    const facts = expectedSchemaFacts(relationsProject as unknown as Project);
    await expect(`${JSON.stringify(facts, null, 2)}\n`).toMatchFileSnapshot(
      "../../fixtures/golden/facts/relations.json",
    );
  });

  it("middle-table", async () => {
    const facts = expectedSchemaFacts(middleTableProject as unknown as Project);
    await expect(`${JSON.stringify(facts, null, 2)}\n`).toMatchFileSnapshot(
      "../../fixtures/golden/facts/middle-table.json",
    );
  });
});
