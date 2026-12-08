import { describe, expect, it } from "vitest";

import { createField, createTable } from "./factory";
import type { Field, Project, Relation, Table } from "./types";
import { removeField, removeTable } from "./tableOps";

function makeField(id: string): Field {
  return { ...createField({ name: id, type: "INT" }), id };
}

function baseProject(): { project: Project; table: Table; other: Table } {
  const idField = makeField("f-id");
  const otherField = makeField("f-other");
  const table: Table = {
    ...createTable({ name: "child" }),
    fields: [idField, otherField],
    indexes: [
      {
        id: "i1",
        name: "idx_one",
        columns: [{ fieldId: "f-id" }],
        unique: false,
        type: "BTREE",
      },
      {
        id: "i2",
        name: "idx_two",
        columns: [{ fieldId: "f-id" }, { fieldId: "f-other" }],
        unique: false,
        type: "BTREE",
      },
    ],
  };
  const other: Table = { ...createTable({ name: "parent" }), fields: [makeField("f-pk")] };
  const relation: Relation = {
    id: "r1",
    childTable: table.id,
    childField: "f-id",
    parentTable: other.id,
    parentField: "f-pk",
    onDelete: "RESTRICT",
    onUpdate: "RESTRICT",
  };
  return {
    project: { schemaVersion: 0, name: "p", tables: [table, other], relations: [relation] },
    table,
    other,
  };
}

describe("字段/表删除级联", () => {
  it("删除字段会清理索引列、空索引与相关关系", () => {
    const { project, table } = baseProject();
    const next = removeField(project, table.id, "f-id");
    const nextTable = next.tables.find((candidate) => candidate.id === table.id);

    expect(nextTable?.fields.map((field) => field.id)).toEqual(["f-other"]);
    expect(nextTable?.indexes).toHaveLength(1);
    expect(nextTable?.indexes[0].id).toBe("i2");
    expect(nextTable?.indexes[0].columns).toEqual([{ fieldId: "f-other" }]);
    expect(next.relations).toHaveLength(0);
  });

  it("删除表会删除以它为子表/父表的关系，其他表保留", () => {
    const { project, table, other } = baseProject();
    const next = removeTable(project, table.id);

    expect(next.tables.map((candidate) => candidate.id)).toEqual([other.id]);
    expect(next.relations).toHaveLength(0);
  });
});
