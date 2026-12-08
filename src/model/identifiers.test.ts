import { describe, expect, it } from "vitest";

import {
  MAX_IDENTIFIER_LENGTH,
  MAX_TABLE_COMMENT_LENGTH,
  findDuplicateName,
  makeUniqueName,
  quoteIdentifier,
  validateComment,
  validateIdentifier,
} from "./identifiers";

describe("标识符与注释校验", () => {
  it("名称不能为空、不能包含 NUL、不能超过 64 字符", () => {
    expect(validateIdentifier("")).toBe("名称不能为空");
    expect(validateIdentifier("   ")).toBe("名称不能为空");
    expect(validateIdentifier("a\u0000b")).toContain("NUL");
    expect(validateIdentifier("a".repeat(MAX_IDENTIFIER_LENGTH))).toBeNull();
    expect(validateIdentifier("a".repeat(MAX_IDENTIFIER_LENGTH + 1))).toContain("64");
    expect(validateIdentifier(`问题_${"名".repeat(62)}`)).toContain("64");
  });

  it("大小写不敏感查重，改名时忽略自身", () => {
    const items = [
      { id: "1", name: "User" },
      { id: "2", name: "order" },
    ];
    expect(findDuplicateName(items, "user")?.id).toBe("1");
    expect(findDuplicateName(items, "USER")?.id).toBe("1");
    expect(findDuplicateName(items, "User", "1")).toBeNull();
    expect(findDuplicateName(items, "other")).toBeNull();
  });

  it("自动生成唯一名称", () => {
    expect(makeUniqueName("table", [])).toBe("table");
    expect(makeUniqueName("table", ["TABLE"])).toBe("table_1");
    expect(makeUniqueName("table", ["table", "table_1"])).toBe("table_2");
  });

  it("注释长度上限", () => {
    expect(validateComment("a".repeat(MAX_TABLE_COMMENT_LENGTH), MAX_TABLE_COMMENT_LENGTH)).toBeNull();
    expect(
      validateComment("a".repeat(MAX_TABLE_COMMENT_LENGTH + 1), MAX_TABLE_COMMENT_LENGTH),
    ).toContain("2048");
  });

  it("反引号转义标识符", () => {
    expect(quoteIdentifier("user")).toBe("`user`");
    expect(quoteIdentifier("a`b")).toBe("`a``b`");
  });
});
