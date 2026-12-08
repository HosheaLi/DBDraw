import { describe, expect, it } from "vitest";

import { createField } from "../model/factory";
import {
  TYPE_CAPABILITIES,
  TYPE_NAMES,
  getTypeCapability,
  normalizeFieldForType,
  requiresIndexPrefix,
  supportsAutoInc,
  supportsIndexType,
} from "./types";

const PLAN_TYPES = [
  "BOOLEAN",
  "TINYINT",
  "SMALLINT",
  "MEDIUMINT",
  "INT",
  "BIGINT",
  "DECIMAL",
  "FLOAT",
  "DOUBLE",
  "BIT",
  "CHAR",
  "VARCHAR",
  "BINARY",
  "VARBINARY",
  "TINYTEXT",
  "TEXT",
  "MEDIUMTEXT",
  "LONGTEXT",
  "TINYBLOB",
  "BLOB",
  "MEDIUMBLOB",
  "LONGBLOB",
  "DATE",
  "DATETIME",
  "TIMESTAMP",
  "TIME",
  "YEAR",
  "ENUM",
  "SET",
  "JSON",
  "GEOMETRY",
];

describe("MySQL 9 类型能力矩阵（§5.1）", () => {
  it("覆盖计划列出的全部类型，且 v1 不含 VECTOR", () => {
    expect([...TYPE_NAMES].sort()).toEqual([...PLAN_TYPES].sort());
    expect(TYPE_CAPABILITIES.VECTOR).toBeUndefined();
  });

  it("整数不暴露长度，且只有整数支持无符号/自增", () => {
    for (const type of ["TINYINT", "SMALLINT", "MEDIUMINT", "INT", "BIGINT"]) {
      const capability = getTypeCapability(type);
      expect(capability?.length.kind).toBe("none");
      expect(capability?.unsigned).toBe(true);
      expect(capability?.autoInc).toBe(true);
    }
    expect(supportsAutoInc("DECIMAL")).toBe(false);
    expect(supportsAutoInc("VARCHAR")).toBe(false);
    expect(getTypeCapability("DECIMAL")?.unsigned).toBe(false);
  });

  it("长度/精度规则与计划一致", () => {
    expect(getTypeCapability("CHAR")?.length).toMatchObject({
      kind: "length",
      required: true,
      min: 1,
      max: 255,
    });
    expect(getTypeCapability("VARCHAR")?.length.max).toBe(16383);
    expect(getTypeCapability("BINARY")?.length.max).toBe(255);
    expect(getTypeCapability("VARBINARY")?.length.max).toBe(65535);
    expect(getTypeCapability("DECIMAL")?.length).toMatchObject({
      kind: "precision",
      min: 1,
      max: 65,
      scaleMin: 0,
      scaleMax: 30,
    });
    expect(getTypeCapability("DATETIME")?.length).toMatchObject({
      kind: "fsp",
      min: 0,
      max: 6,
    });
    expect(getTypeCapability("BIT")?.length).toMatchObject({
      kind: "bit",
      min: 1,
      max: 64,
    });
  });

  it("默认值能力：TEXT/BLOB/JSON/GEOMETRY 禁止，BIT 只允许表达式", () => {
    for (const type of [
      "TINYTEXT",
      "TEXT",
      "MEDIUMTEXT",
      "LONGTEXT",
      "TINYBLOB",
      "BLOB",
      "MEDIUMBLOB",
      "LONGBLOB",
      "JSON",
      "GEOMETRY",
    ]) {
      expect(getTypeCapability(type)?.defaultKinds).toEqual([]);
    }
    expect(getTypeCapability("BIT")?.defaultKinds).toEqual(["expression"]);
    expect(getTypeCapability("BOOLEAN")?.defaultKinds).toEqual(["number", "expression"]);
  });

  it("索引能力：FULLTEXT 只给字符族，SPATIAL 只给 GEOMETRY，JSON 无普通索引", () => {
    expect(supportsIndexType("TEXT", "FULLTEXT")).toBe(true);
    expect(supportsIndexType("INT", "FULLTEXT")).toBe(false);
    expect(supportsIndexType("GEOMETRY", "SPATIAL")).toBe(true);
    expect(getTypeCapability("JSON")?.indexes).toEqual([]);
    expect(requiresIndexPrefix("TEXT")).toBe(true);
    expect(requiresIndexPrefix("LONGBLOB")).toBe(true);
    expect(requiresIndexPrefix("VARCHAR")).toBe(false);
  });

  it("Java 映射覆盖 unsigned 差异", () => {
    expect(getTypeCapability("BOOLEAN")?.java).toBe("Boolean");
    expect(getTypeCapability("INT")?.java).toBe("Integer");
    expect(getTypeCapability("INT")?.javaUnsigned).toBe("Long");
    expect(getTypeCapability("BIGINT")?.javaUnsigned).toBe("BigInteger");
    expect(getTypeCapability("DECIMAL")?.java).toBe("BigDecimal");
    expect(getTypeCapability("DATETIME")?.java).toBe("LocalDateTime");
    expect(getTypeCapability("YEAR")?.java).toBe("Year");
  });

  it("切换类型会清掉新类型不支持的长度/unsigned/自增/默认值", () => {
    const intField = {
      ...createField({ type: "INT", name: "id" }),
      unsigned: true,
      autoInc: true,
      default: "1",
      defaultKind: "number" as const,
    };

    const varchar = normalizeFieldForType(intField, "VARCHAR");
    expect(varchar.len).toBeUndefined();
    expect(varchar.unsigned).toBeUndefined();
    expect(varchar.autoInc).toBe(false);

    const json = normalizeFieldForType(intField, "JSON");
    expect(json.default).toBeUndefined();
    expect(json.defaultKind).toBe("string");

    const enumeration = normalizeFieldForType(intField, "ENUM");
    expect(enumeration.enumValues).toEqual([]);
    expect(enumeration.len).toBeUndefined();

    const backToInt = normalizeFieldForType(enumeration, "INT");
    expect(backToInt.enumValues).toBeUndefined();
  });
});
