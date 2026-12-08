import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createField, createTable } from "../model/factory";
import type { Field } from "../model/types";
import { useProjectStore } from "../model/store";
import { FieldGrid } from "./FieldGrid";

function seed(fields: Field[]): string {
  const table = {
    ...createTable({ name: "users" }),
    fields,
  };
  useProjectStore.getState().replaceProject({
    schemaVersion: 0,
    name: "测试项目",
    tables: [table],
    relations: [],
  });
  return table.id;
}

function currentFields() {
  return useProjectStore.getState().project.tables[0].fields;
}

function makeFields(): Field[] {
  return [
    {
      ...createField({ name: "id", type: "INT" }),
      id: "f1",
      pk: true,
      notNull: true,
      autoInc: true,
    },
    {
      ...createField({ name: "title", type: "VARCHAR" }),
      id: "f2",
      len: 100,
    },
    {
      ...createField({ name: "note", type: "TEXT" }),
      id: "f3",
    },
  ];
}

describe("行内字段网格键盘流", () => {
  let tableId = "";

  beforeEach(() => {
    tableId = seed(makeFields());
  });

  afterEach(() => {
    cleanup();
  });

  it("Enter 提交并下移，末行 Enter 新增字段", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(first);
    await user.clear(first);
    await user.type(first, "user_id");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(currentFields()[0].name).toBe("user_id"));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("第 2 行 名称")),
    );

    const last = screen.getByLabelText("第 3 行 名称") as HTMLInputElement;
    await user.click(last);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(useProjectStore.getState().project.tables[0].fields).toHaveLength(4));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("第 4 行 名称")),
    );
  });

  it("Tab 提交并右移", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(first);
    await user.clear(first);
    await user.type(first, "handle");
    await user.keyboard("{Tab}");

    await waitFor(() => expect(currentFields()[0].name).toBe("handle"));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("第 1 行 类型")),
    );
  });

  it("Esc 取消本次编辑，不写入模型", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(first);
    await user.clear(first);
    await user.type(first, "temp");
    await user.keyboard("{Escape}");

    expect(first.value).toBe("id");
    expect(currentFields()[0].name).toBe("id");
    expect(document.activeElement).toBe(first);
  });

  it("IME 组合期间不处理 Enter，组合结束后恢复", async () => {
    render(<FieldGrid tableId={tableId} />);
    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    first.focus();

    fireEvent.compositionStart(first);
    fireEvent.change(first, { target: { value: "ime_name" } });
    fireEvent.keyDown(first, { key: "Enter" });

    expect(currentFields()[0].name).toBe("id");
    expect(document.activeElement).toBe(first);

    fireEvent.compositionEnd(first);
    fireEvent.keyDown(first, { key: "Enter" });

    await waitFor(() => expect(currentFields()[0].name).toBe("ime_name"));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("第 2 行 名称")),
    );
  });

  it("粘贴 TSV 从当前单元格开始填充并补字段", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(first);
    fireEvent.paste(first, {
      clipboardData: {
        getData: () => "a\tBIGINT\r\nb\tVARCHAR\r\nc\tINT",
      },
    });

    await waitFor(() => {
      const fields = currentFields();
      expect(fields).toHaveLength(3);
      expect(fields.map((field) => field.name)).toEqual(["a", "b", "c"]);
      expect(fields.map((field) => field.type)).toEqual(["BIGINT", "VARCHAR", "INT"]);
    });
  });

  it("必填长度为空时红框拦下且不写入模型", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} />);

    const length = screen.getByLabelText("第 2 行 长度") as HTMLInputElement;
    await user.click(length);
    await user.clear(length);
    await user.keyboard("{Enter}");

    expect(currentFields()[1].len).toBe(100);
    expect(length.getAttribute("aria-invalid")).toBe("true");
    expect(length.title).toContain("长度必填");

    await user.type(length, "120");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(currentFields()[1].len).toBe(120));
  });

  it("ENUM 值编辑器保留逗号与引号", async () => {
    const enumField: Field = {
      ...createField({ name: "status", type: "ENUM" }),
      id: "f1",
      enumValues: ["a"],
    };
    tableId = seed([enumField]);
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} />);

    await user.click(screen.getByLabelText("第 1 行 ENUM/SET 值"));
    const textarea = screen.getByLabelText("ENUM/SET 值（每行一个）") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'a,b\nit\'s\n"quoted"\n' } });
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() =>
      expect(currentFields()[0].enumValues).toEqual(["a,b", "it's", '"quoted"']),
    );
  });

  it("非整数类型的自增开关不可用", () => {
    render(<FieldGrid tableId={tableId} />);
    expect((screen.getByLabelText("第 2 行 自增") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("第 1 行 自增") as HTMLInputElement).disabled).toBe(false);
  });
});
