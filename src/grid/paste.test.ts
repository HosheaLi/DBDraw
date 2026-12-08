import { describe, expect, it } from "vitest";

import { createField, createTable } from "../model/factory";
import type { Field, Table } from "../model/types";
import { applyPaste } from "./paste";
import { parseTsv } from "./tsv";

function makeTable(fields: Field[]): Table {
  return { ...createTable({ name: "t" }), fields };
}

describe("TSV 粘贴到字段网格", () => {
  it("从当前单元格开始按列对齐填充", () => {
    const table = makeTable([createField({ name: "old", type: "INT" })]);
    const matrix = parseTsv(
      "id\tBIGINT\t20\t1\t1\t1\t1\t0\t\tpk\n" +
        "title\tVARCHAR\t120\t\t\t\t\thello\t\tname",
    );

    const result = applyPaste(table, 0, 0, matrix);
    const [id, title] = result.table.fields;

    expect(result.table.fields).toHaveLength(2);
    expect(id).toMatchObject({
      name: "id",
      type: "BIGINT",
      unsigned: true,
      notNull: true,
      pk: true,
      autoInc: true,
    });
    expect(title).toMatchObject({
      name: "title",
      type: "VARCHAR",
      len: 120,
      default: "hello",
      comment: "name",
    });
  });

  it("行数超过已有字段时自动补字段", () => {
    const table = makeTable([createField({ name: "old", type: "INT" })]);
    const result = applyPaste(table, 0, 0, [
      ["a", "INT"],
      ["b", "INT"],
      ["c", "INT"],
    ]);

    expect(result.table.fields).toHaveLength(3);
    expect(result.addedFieldIds).toHaveLength(2);
    expect(result.table.fields.map((field) => field.name)).toEqual(["a", "b", "c"]);
  });

  it("列越界忽略，未知类型不写入", () => {
    const table = makeTable([createField({ name: "keep", type: "INT" })]);
    const result = applyPaste(table, 0, 9, [["comment", "ignored"]]);
    expect(result.table.fields[0].name).toBe("keep");
    expect(result.table.fields[0].comment).toBe("comment");

    const unknown = applyPaste(table, 0, 0, [["x", "NOT_A_TYPE"]]);
    expect(unknown.table.fields[0].name).toBe("x");
    expect(unknown.table.fields[0].type).toBe("INT");
  });

  it("DECIMAL 粘贴 p,s 与布尔值 yes/no", () => {
    const table = makeTable([
      { ...createField({ name: "amount", type: "DECIMAL" }), len: 10, scale: 2 },
    ]);
    const result = applyPaste(table, 0, 2, [["12,4"]]);
    expect(result.table.fields[0]).toMatchObject({ len: 12, scale: 4 });

    const bools = applyPaste(table, 0, 3, [["yes"]]);
    expect(bools.table.fields[0].unsigned).toBe(true);

    const no = applyPaste(bools.table, 0, 3, [["no"]]);
    expect(no.table.fields[0].unsigned).toBe(false);
  });

  it("空默认值清除，类型切换会清掉不支持的能力", () => {
    const enumField = {
      ...createField({ name: "status", type: "ENUM" }),
      enumValues: ["a", "b"],
      default: "a",
      defaultKind: "string" as const,
    };
    const table = makeTable([enumField]);
    const result = applyPaste(table, 0, 1, [["INT"]]);

    expect(result.table.fields[0].type).toBe("INT");
    expect(result.table.fields[0].enumValues).toBeUndefined();

    const cleared = applyPaste(result.table, 0, 7, [[""]]);
    expect(cleared.table.fields[0].default).toBeUndefined();
  });

  it("空矩阵不改变表", () => {
    const table = makeTable([createField({ name: "a", type: "INT" })]);
    expect(applyPaste(table, 0, 0, [])).toEqual({ table, addedFieldIds: [] });
  });
});
