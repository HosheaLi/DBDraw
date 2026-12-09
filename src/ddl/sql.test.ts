import { describe, expect, it } from "vitest";

import { createField } from "../model/factory";
import type { Field } from "../model/types";
import {
  quoteSqlString,
  renderColumnDefinition,
  renderColumnType,
  renderDefaultValue,
  validateExpressionDefault,
} from "./sql";

function field(patch: Partial<Field>): Field {
  return { ...createField({ name: "col", type: "INT" }), ...patch };
}

describe("quoteSqlString", () => {
  it("转义单引号、反斜杠、NUL、换行、回车与 Ctrl-Z", () => {
    expect(quoteSqlString("O'Reilly")).toBe("'O''Reilly'");
    expect(quoteSqlString("a\\b")).toBe("'a\\\\b'");
    expect(quoteSqlString("a\u0000b")).toBe("'a\\0b'");
    expect(quoteSqlString("a\r\nb")).toBe("'a\\r\\nb'");
    expect(quoteSqlString("a\u001ab")).toBe("'a\\Zb'");
    expect(quoteSqlString("普通")).toBe("'普通'");
  });
});

describe("renderColumnType", () => {
  it("BOOLEAN 输出 TINYINT，整数不带 display width", () => {
    expect(renderColumnType(field({ type: "BOOLEAN" }))).toBe("TINYINT");
    expect(renderColumnType(field({ type: "INT" }))).toBe("INT");
    expect(renderColumnType(field({ type: "BIGINT", unsigned: true }))).toBe(
      "BIGINT unsigned",
    );
  });

  it("长度/精度/小数秒/位宽", () => {
    expect(renderColumnType(field({ type: "VARCHAR", len: 20 }))).toBe("VARCHAR(20)");
    expect(renderColumnType(field({ type: "DECIMAL", len: 12, scale: 2 }))).toBe(
      "DECIMAL(12,2)",
    );
    expect(renderColumnType(field({ type: "DATETIME", len: 3 }))).toBe("DATETIME(3)");
    expect(renderColumnType(field({ type: "DATETIME" }))).toBe("DATETIME");
    expect(renderColumnType(field({ type: "BIT" }))).toBe("BIT(1)");
    expect(renderColumnType(field({ type: "BIT", len: 8 }))).toBe("BIT(8)");
    expect(renderColumnType(field({ type: "TEXT" }))).toBe("TEXT");
  });

  it("ENUM/SET 值数组逐个转义", () => {
    expect(
      renderColumnType(
        field({ type: "ENUM", enumValues: ["a", "b'c", "d\\e"] }),
      ),
    ).toBe("ENUM('a','b''c','d\\\\e')");
    expect(renderColumnType(field({ type: "SET", enumValues: ["x", "y"] }))).toBe(
      "SET('x','y')",
    );
  });
});

describe("renderDefaultValue", () => {
  it("字符串加引号、数字原样、表达式按字面量", () => {
    expect(
      renderDefaultValue(field({ default: "O'Reilly", defaultKind: "string" })),
    ).toBe("'O''Reilly'");
    expect(renderDefaultValue(field({ default: 5, defaultKind: "number" }))).toBe("5");
    expect(
      renderDefaultValue(
        field({ type: "TIMESTAMP", default: "CURRENT_TIMESTAMP", defaultKind: "expression" }),
      ),
    ).toBe("CURRENT_TIMESTAMP");
    expect(
      renderDefaultValue(field({ default: "NULL", defaultKind: "expression" })),
    ).toBe("NULL");
    expect(
      renderDefaultValue(
        field({ type: "DATE", default: "CURRENT_DATE", defaultKind: "expression" }),
      ),
    ).toBe("(CURRENT_DATE)");
    expect(
      renderDefaultValue(
        field({ type: "TIME", default: "CURRENT_TIME", defaultKind: "expression" }),
      ),
    ).toBe("(CURRENT_TIME)");
    expect(renderDefaultValue(field({} ))).toBeNull();
    expect(renderDefaultValue(field({ default: "" }))).toBeNull();
  });

  it("表达式默认值按类型族限定", () => {
    const timestamp = field({ type: "TIMESTAMP" });
    expect(validateExpressionDefault(timestamp, "CURRENT_TIMESTAMP(3)")).toBeNull();
    expect(validateExpressionDefault(timestamp, "CURRENT_DATE")).toContain(
      "CURRENT_TIMESTAMP",
    );
    expect(validateExpressionDefault(timestamp, "NOW()")).toContain("CURRENT_TIMESTAMP");

    expect(validateExpressionDefault(field({ type: "DATE" }), "CURRENT_DATE")).toBeNull();
    expect(validateExpressionDefault(field({ type: "TIME" }), "CURRENT_TIME")).toBeNull();
    expect(validateExpressionDefault(field({ type: "DATE" }), "CURRENT_TIME")).toContain(
      "CURRENT_DATE",
    );

    const bit = field({ type: "BIT" });
    expect(validateExpressionDefault(bit, "b'1'")).toBeNull();
    expect(validateExpressionDefault(bit, "1")).toContain("b'0'");

    const int = field({ type: "INT" });
    expect(validateExpressionDefault(int, "NULL")).toBeNull();
    expect(validateExpressionDefault(int, "0")).toContain("NULL");
  });
});

describe("renderColumnDefinition", () => {
  it("组合 NOT NULL / DEFAULT / AUTO_INCREMENT / COMMENT", () => {
    expect(
      renderColumnDefinition(
        field({
          name: "id",
          type: "INT",
          unsigned: true,
          notNull: true,
          autoInc: true,
          pk: true,
          comment: "主键",
        }),
      ),
    ).toBe("`id` INT unsigned NOT NULL AUTO_INCREMENT COMMENT '主键'");

    expect(
      renderColumnDefinition(
        field({
          name: "status",
          type: "ENUM",
          enumValues: ["on", "off"],
          notNull: true,
          default: "on",
          defaultKind: "string",
        }),
      ),
    ).toBe("`status` ENUM('on','off') NOT NULL DEFAULT 'on'");
  });
});
