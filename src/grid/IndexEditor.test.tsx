import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { createField, createTable } from "../model/factory";
import type { Field, Index } from "../model/types";
import { useProjectStore } from "../model/store";
import { IndexEditor } from "./IndexEditor";

function seed(field: Field, index: Index): string {
  const table = {
    ...createTable({ name: "articles" }),
    fields: [field],
    indexes: [index],
  };
  useProjectStore.getState().replaceProject({
    schemaVersion: 1,
    name: "测试项目",
    tables: [table],
    relations: [],
  });
  return table.id;
}

describe("索引编辑器", () => {
  afterEach(() => {
    cleanup();
  });

  it("TEXT 列普通索引缺少前缀时提示，填入后写入模型", async () => {
    const body: Field = {
      ...createField({ name: "body", type: "TEXT" }),
      id: "f1",
    };
    const index: Index = {
      id: "i1",
      name: "idx_body",
      columns: [{ fieldId: "f1" }],
      unique: false,
      type: "BTREE",
    };
    const tableId = seed(body, index);
    const user = userEvent.setup();
    render(<IndexEditor tableId={tableId} />);

    expect(screen.getByText(/TEXT 列必须指定前缀长度/)).toBeTruthy();

    const prefix = screen.getByLabelText("索引 idx_body 列 body 前缀") as HTMLInputElement;
    await user.type(prefix, "191");
    await user.keyboard("{Enter}");

    await waitFor(() => {
      const saved = useProjectStore.getState().project.tables[0].indexes[0];
      expect(saved.columns[0].prefixLength).toBe(191);
    });
    expect(screen.queryByText(/TEXT 列必须指定前缀长度/)).toBeNull();
  });

  it("FULLTEXT 索引不需要前缀且添加索引有默认名称", async () => {
    const body: Field = {
      ...createField({ name: "body", type: "TEXT" }),
      id: "f1",
    };
    const table = {
      ...createTable({ name: "articles" }),
      fields: [body],
      indexes: [],
    };
    useProjectStore.getState().replaceProject({
      schemaVersion: 1,
      name: "测试项目",
      tables: [table],
      relations: [],
    });
    const user = userEvent.setup();
    render(<IndexEditor tableId={table.id} />);

    await user.click(screen.getByRole("button", { name: "+ 添加索引" }));
    await waitFor(() => {
      const indexes = useProjectStore.getState().project.tables[0].indexes;
      expect(indexes).toHaveLength(1);
      expect(indexes[0].name).toBe("idx_articles");
    });
  });
});
