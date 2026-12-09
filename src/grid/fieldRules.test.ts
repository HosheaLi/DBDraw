import { describe, expect, it } from "vitest";

import { createField, createTable } from "../model/factory";
import type { Field, Index, Table } from "../model/types";
import {
  formatEnumValues,
  parseEnumValues,
  validateEnumValues,
  validateField,
  validateIndex,
  validateTableName,
} from "./fieldRules";

function makeField(overrides: Partial<Field> = {}): Field {
  const base = createField({
    name: overrides.name ?? "col",
    type: overrides.type ?? "VARCHAR",
  });
  return { ...base, len: 100, ...overrides };
}

function makeTable(fields: Field[], indexes: Index[] = []): Table {
  return { ...createTable({ name: "t" }), fields, indexes };
}

function makeIndex(overrides: Partial<Index> & { columns: Index["columns"] }): Index {
  return {
    id: overrides.id ?? "index-1",
    name: overrides.name ?? "idx_t",
    unique: overrides.unique ?? false,
    type: overrides.type ?? "BTREE",
    ...overrides,
  };
}

describe("字段校验", () => {
  it("合法 VARCHAR 无错误", () => {
    const field = makeField({ type: "VARCHAR", len: 100 });
    expect(validateField(makeTable([field]), field)).toEqual({});
  });

  it("列名大小写不敏感查重", () => {
    const first = makeField({ id: "f1", name: "User", type: "INT" });
    const second = makeField({ id: "f2", name: "user", type: "INT" });
    const table = makeTable([first, second]);

    expect(validateField(table, second).name).toContain("重复");
    expect(validateField(makeTable([first]), first).name).toBeUndefined();
  });

  it("长度/精度按类型矩阵校验，缺失必填长度报错", () => {
    const cases: Array<[string, number | undefined, number | undefined, keyof ReturnType<typeof validateField>]> = [
      ["VARCHAR", undefined, undefined, "len"],
      ["VARCHAR", 0, undefined, "len"],
      ["VARCHAR", 16384, undefined, "len"],
      ["CHAR", 256, undefined, "len"],
      ["BINARY", undefined, undefined, "len"],
      ["VARBINARY", 65536, undefined, "len"],
      ["INT", 11, undefined, "len"],
      ["DECIMAL", 66, 0, "len"],
      ["DECIMAL", 10, 31, "scale"],
      ["DECIMAL", 5, 6, "scale"],
      ["DATETIME", 7, undefined, "len"],
      ["BIT", 65, undefined, "len"],
    ];

    for (const [type, len, scale, key] of cases) {
      const field = makeField({ type, len, scale });
      expect(validateField(makeTable([field]), field)[key], `${type}/${len}/${scale}`).toBeTruthy();
    }

    expect(
      validateField(makeTable([makeField({ type: "VARCHAR", len: 16383 })]), makeField({ type: "VARCHAR", len: 16383 })).len,
    ).toBeUndefined();
    expect(
      validateField(makeTable([makeField({ type: "DECIMAL", len: 65, scale: 30 })]), makeField({ type: "DECIMAL", len: 65, scale: 30 })).scale,
    ).toBeUndefined();
    expect(
      validateField(makeTable([makeField({ type: "DATETIME", len: 6 })]), makeField({ type: "DATETIME", len: 6 })).len,
    ).toBeUndefined();
    expect(
      validateField(makeTable([makeField({ type: "BIT", len: 64 })]), makeField({ type: "BIT", len: 64 })).len,
    ).toBeUndefined();
  });

  it("unsigned 只允许整数类型", () => {
    const decimal = makeField({ type: "DECIMAL", len: 10, scale: 0, unsigned: true });
    expect(validateField(makeTable([decimal]), decimal).unsigned).toContain("不支持无符号");

    const bigint = makeField({ type: "BIGINT", unsigned: true });
    expect(validateField(makeTable([bigint]), bigint).unsigned).toBeUndefined();
  });

  it("默认值按类型与 defaultKind 校验", () => {
    const textDefault = makeField({ type: "TEXT", default: "x", defaultKind: "string" });
    expect(validateField(makeTable([textDefault]), textDefault).default).toContain("不允许默认值");

    const badNumber = makeField({ type: "INT", default: "abc", defaultKind: "number" });
    expect(validateField(makeTable([badNumber]), badNumber).default).toContain("数字字面量");

    const goodNumber = makeField({ type: "INT", default: "-12.5", defaultKind: "number" });
    expect(validateField(makeTable([goodNumber]), goodNumber).default).toBeUndefined();

    const bitExpression = makeField({ type: "BIT", len: 1, default: "b'0'", defaultKind: "expression" });
    expect(validateField(makeTable([bitExpression]), bitExpression).default).toBeUndefined();

    const bitLiteral = makeField({ type: "BIT", len: 1, default: "0", defaultKind: "number" });
    expect(validateField(makeTable([bitLiteral]), bitLiteral).default).toContain("不支持");
  });

  it("自增：整数、每表一个、主键或唯一键、隐含非空", () => {
    const valid = makeField({ type: "BIGINT", pk: true, notNull: true, autoInc: true });
    expect(validateField(makeTable([valid]), valid).autoInc).toBeUndefined();

    const missingNotNull = makeField({ type: "BIGINT", pk: true, autoInc: true });
    expect(validateField(makeTable([missingNotNull]), missingNotNull).autoInc).toContain("非空");

    const varcharAuto = makeField({ type: "VARCHAR", len: 10, pk: true, notNull: true, autoInc: true });
    expect(validateField(makeTable([varcharAuto]), varcharAuto).autoInc).toContain("整数");

    const noKey = makeField({ id: "ai", type: "BIGINT", notNull: true, autoInc: true });
    expect(validateField(makeTable([noKey]), noKey).autoInc).toContain("主键或唯一键");

    const uniqueIndex = makeIndex({ columns: [{ fieldId: "ai" }], unique: true });
    expect(validateField(makeTable([noKey], [uniqueIndex]), noKey).autoInc).toBeUndefined();

    const compositeUnique = makeIndex({
      columns: [{ fieldId: "ai" }, { fieldId: "other" }],
      unique: true,
    });
    const other = makeField({ id: "other", type: "INT" });
    expect(
      validateField(makeTable([noKey, other], [compositeUnique]), noKey).autoInc,
    ).toContain("主键或唯一键");

    const first = makeField({ id: "a1", type: "BIGINT", pk: true, notNull: true, autoInc: true });
    const second = makeField({ id: "a2", type: "BIGINT", pk: true, notNull: true, autoInc: true });
    const table = makeTable([first, second]);
    expect(validateField(table, first).autoInc).toContain("只能有一个");
    expect(validateField(table, second).autoInc).toContain("只能有一个");
  });

  it("ENUM/SET 值允许逗号与引号，按数量与单值长度校验", () => {
    const enumField = makeField({
      type: "ENUM",
      enumValues: ["a", "b,c", "it's", 'a"b'],
    });
    expect(validateEnumValues(enumField)).toBeUndefined();

    const empty = makeField({ type: "ENUM", enumValues: [] });
    expect(validateEnumValues(empty)).toContain("至少");

    const tooManySetValues = Array.from({ length: 65 }, (_, index) => `v${index}`);
    expect(validateEnumValues(makeField({ type: "SET", enumValues: tooManySetValues }))).toContain("64");

    const longValue = ["a".repeat(256)];
    expect(validateEnumValues(makeField({ type: "ENUM", enumValues: longValue }))).toContain("255");
  });

  it("ENUM/SET 文本编辑器按行解析，保留逗号与引号", () => {
    const text = 'a,b\nit\'s\n"quoted"\n\n';
    expect(parseEnumValues(text)).toEqual(["a,b", "it's", '"quoted"']);
    expect(formatEnumValues(["a,b", "it's"])).toBe("a,b\nit's");
  });
});

describe("表名校验", () => {
  it("大小写不敏感查重且改名忽略自身", () => {
    const table = { ...createTable({ name: "User" }) };
    const project = {
      schemaVersion: 1 as const,
      name: "p",
      tables: [table, { ...createTable({ name: "user" }) }],
      relations: [],
    };
    expect(validateTableName(project, table, "user")).toContain("重复");
    expect(validateTableName(project, table, "other")).toBeNull();
    expect(validateTableName(project, table, "")).toContain("不能为空");
    expect(
      validateTableName({ ...project, tables: [table] }, table, "User"),
    ).toBeNull();
  });
});

describe("索引校验", () => {
  const id = makeField({ id: "id", name: "id", type: "INT" });
  const body = makeField({ id: "body", name: "body", type: "TEXT" });
  const geo = makeField({ id: "geo", name: "geo", type: "GEOMETRY", notNull: true });
  const nullableGeo = makeField({ id: "ngeo", name: "ngeo", type: "GEOMETRY" });
  const table = makeTable([id, body, geo, nullableGeo]);

  it("TEXT/BLOB 普通索引必须带 1..255 前缀", () => {
    const missing = makeIndex({ columns: [{ fieldId: "body" }] });
    expect(validateIndex(table, missing).prefixes?.body).toContain("前缀");

    const zero = makeIndex({ columns: [{ fieldId: "body", prefixLength: 0 }] });
    expect(validateIndex(table, zero).prefixes?.body).toContain("1..255");

    const tooLong = makeIndex({ columns: [{ fieldId: "body", prefixLength: 256 }] });
    expect(validateIndex(table, tooLong).prefixes?.body).toContain("1..255");

    const valid = makeIndex({ columns: [{ fieldId: "body", prefixLength: 191 }] });
    expect(validateIndex(table, valid).prefixes).toBeUndefined();
  });

  it("非 TEXT/BLOB 列不允许前缀，FULLTEXT 不允许前缀", () => {
    const intPrefix = makeIndex({ columns: [{ fieldId: "id", prefixLength: 10 }] });
    expect(validateIndex(table, intPrefix).prefixes?.id).toContain("TEXT/BLOB");

    const fulltext = makeIndex({
      name: "ft",
      type: "FULLTEXT",
      columns: [{ fieldId: "body" }],
    });
    expect(validateIndex(table, fulltext).prefixes).toBeUndefined();

    const fulltextPrefix = makeIndex({
      name: "ft2",
      type: "FULLTEXT",
      columns: [{ fieldId: "body", prefixLength: 10 }],
    });
    expect(validateIndex(table, fulltextPrefix).prefixes?.body).toContain("FULLTEXT");
  });

  it("FULLTEXT 只允许字符族，SPATIAL 要求 GEOMETRY 且非空", () => {
    const fulltextOnInt = makeIndex({
      name: "ft",
      type: "FULLTEXT",
      columns: [{ fieldId: "id" }],
    });
    expect(validateIndex(table, fulltextOnInt).type).toBeTruthy();

    const spatial = makeIndex({
      name: "sp",
      type: "SPATIAL",
      columns: [{ fieldId: "geo" }],
    });
    expect(validateIndex(table, spatial).type).toBeUndefined();

    const spatialNullable = makeIndex({
      name: "sp2",
      type: "SPATIAL",
      columns: [{ fieldId: "ngeo" }],
    });
    expect(validateIndex(table, spatialNullable).type).toContain("非空");
  });

  it("索引名大小写不敏感唯一、列不为空且不重复", () => {
    const first = makeIndex({ id: "i1", name: "Idx_User", columns: [{ fieldId: "id" }] });
    const second = makeIndex({ id: "i2", name: "idx_user", columns: [{ fieldId: "body", prefixLength: 10 }] });
    const withIndexes = makeTable([id, body], [first, second]);
    expect(validateIndex(withIndexes, second).name).toContain("重复");

    const empty = makeIndex({ id: "i3", name: "empty", columns: [] });
    expect(validateIndex(withIndexes, empty).columns).toContain("至少");

    const duplicateColumns = makeIndex({
      id: "i4",
      name: "dup",
      columns: [{ fieldId: "id" }, { fieldId: "id" }],
    });
    expect(validateIndex(withIndexes, duplicateColumns).columns).toContain("重复");

    const missingField = makeIndex({
      id: "i5",
      name: "missing",
      columns: [{ fieldId: "nope" }],
    });
    expect(validateIndex(withIndexes, missingField).columns).toContain("不存在");
  });

  it("FULLTEXT/SPATIAL 不能唯一", () => {
    const fulltext = makeIndex({
      name: "ft",
      type: "FULLTEXT",
      unique: true,
      columns: [{ fieldId: "body" }],
    });
    expect(validateIndex(table, fulltext).unique).toContain("不能唯一");
  });
});
