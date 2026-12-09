import { describe, expect, it } from "vitest";

import { createField } from "../../model/factory";
import type { Field } from "../../model/types";
import {
  classNameFor,
  fieldNameFor,
  isValidPackageName,
  javaTypeFor,
  planClassNames,
} from "./naming";

function field(patch: Partial<Field>): Field {
  return { ...createField({ name: "col", type: "INT" }), ...patch };
}

describe("Java 命名清洗", () => {
  it("表名 → PascalCase；数字开头加 _", () => {
    expect(classNameFor("user_profile")).toBe("UserProfile");
    expect(classNameFor("order-items")).toBe("OrderItems");
    expect(classNameFor("2fa_codes")).toBe("_2faCodes");
    expect(classNameFor("订单")).toBe("Table");
    expect(classNameFor("class")).toBe("Class");
  });

  it("列名 → lowerCamel；关键字/getClass/serialVersionUID 追加 _", () => {
    expect(fieldNameFor("user_id")).toBe("userId");
    expect(fieldNameFor("2fa")).toBe("_2fa");
    expect(fieldNameFor("class")).toBe("class_");
    expect(fieldNameFor("record")).toBe("record_");
    expect(fieldNameFor("getClass")).toBe("getClass_");
    expect(fieldNameFor("serialVersionUID")).toBe("serialVersionUID_");
    expect(fieldNameFor("订单")).toBe("field");
  });

  it("类名大小写不敏感冲突追加 _2", () => {
    const plans = planClassNames([
      { id: "a", name: "user_profile" },
      { id: "b", name: "UserProfile" },
      { id: "c", name: "user-profile" },
    ]);
    expect(plans.map((plan) => plan.className)).toEqual([
      "UserProfile",
      "UserProfile_2",
      "UserProfile_3",
    ]);
  });
});

describe("Java 类型映射", () => {
  it("按 PLAN §5.2 映射全部类型", () => {
    expect(javaTypeFor(field({ type: "BOOLEAN" }))).toBe("Boolean");
    expect(javaTypeFor(field({ type: "TINYINT" }))).toBe("Integer");
    expect(javaTypeFor(field({ type: "SMALLINT" }))).toBe("Integer");
    expect(javaTypeFor(field({ type: "MEDIUMINT" }))).toBe("Integer");
    expect(javaTypeFor(field({ type: "INT" }))).toBe("Integer");
    expect(javaTypeFor(field({ type: "INT", unsigned: true }))).toBe("Long");
    expect(javaTypeFor(field({ type: "BIGINT" }))).toBe("Long");
    expect(javaTypeFor(field({ type: "BIGINT", unsigned: true }))).toBe("BigInteger");
    expect(javaTypeFor(field({ type: "DECIMAL" }))).toBe("BigDecimal");
    expect(javaTypeFor(field({ type: "FLOAT" }))).toBe("Float");
    expect(javaTypeFor(field({ type: "DOUBLE" }))).toBe("Double");
    expect(javaTypeFor(field({ type: "BIT", len: 1 }))).toBe("Boolean");
    expect(javaTypeFor(field({ type: "BIT", len: 8 }))).toBe("byte[]");
    expect(javaTypeFor(field({ type: "CHAR" }))).toBe("String");
    expect(javaTypeFor(field({ type: "VARCHAR" }))).toBe("String");
    expect(javaTypeFor(field({ type: "TEXT" }))).toBe("String");
    expect(javaTypeFor(field({ type: "ENUM" }))).toBe("String");
    expect(javaTypeFor(field({ type: "SET" }))).toBe("String");
    expect(javaTypeFor(field({ type: "JSON" }))).toBe("String");
    expect(javaTypeFor(field({ type: "BINARY" }))).toBe("byte[]");
    expect(javaTypeFor(field({ type: "BLOB" }))).toBe("byte[]");
    expect(javaTypeFor(field({ type: "DATE" }))).toBe("LocalDate");
    expect(javaTypeFor(field({ type: "DATETIME" }))).toBe("LocalDateTime");
    expect(javaTypeFor(field({ type: "TIMESTAMP" }))).toBe("LocalDateTime");
    expect(javaTypeFor(field({ type: "TIME" }))).toBe("LocalTime");
    expect(javaTypeFor(field({ type: "YEAR" }))).toBe("Year");
    expect(javaTypeFor(field({ type: "GEOMETRY" }))).toBe("byte[]");
  });
});

describe("包名校验", () => {
  it("拒绝空段、非法标识符与关键字", () => {
    expect(isValidPackageName("com.example.dbdraw")).toBeNull();
    expect(isValidPackageName("com..example")).toContain("空段");
    expect(isValidPackageName("com.2fa")).toContain("合法");
    expect(isValidPackageName("com.class.demo")).toContain("关键字");
    expect(isValidPackageName("")).toContain("不能为空");
    expect(isValidPackageName("../../tmp")).toContain("空段");
  });
});
