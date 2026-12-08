import { describe, expect, it } from "vitest";

import { createTable } from "../model/factory";
import { filterTables } from "./search";

describe("表名搜索", () => {
  const tables = [
    createTable({ name: "users" }),
    createTable({ name: "Orders" }),
    createTable({ name: "order_items" }),
  ];

  it("空查询返回全部", () => {
    expect(filterTables(tables, "")).toHaveLength(3);
    expect(filterTables(tables, "   ")).toHaveLength(3);
  });

  it("大小写不敏感包含匹配", () => {
    expect(filterTables(tables, "ORDER").map((table) => table.name)).toEqual([
      "Orders",
      "order_items",
    ]);
    expect(filterTables(tables, "items").map((table) => table.name)).toEqual([
      "order_items",
    ]);
  });

  it("去首尾空格；无匹配返回空数组", () => {
    expect(filterTables(tables, "  users  ").map((table) => table.name)).toEqual(["users"]);
    expect(filterTables(tables, "nope")).toEqual([]);
  });
});
