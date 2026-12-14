import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createField, createTable } from "../model/factory";
import type { Field } from "../model/types";
import { useProjectStore } from "../model/store";
import { flushActiveEditable } from "../lib/dom";
import { FieldGrid } from "./FieldGrid";

function seed(fields: Field[]): string {
  const table = {
    ...createTable({ name: "users" }),
    fields,
  };
  useProjectStore.getState().replaceProject({
    schemaVersion: 1,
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

  it("保存前 flush 当前单元格草稿", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(first);
    await user.clear(first);
    await user.type(first, "saved_before_flush");
    flushActiveEditable();

    await waitFor(() => expect(currentFields()[0].name).toBe("saved_before_flush"));
  });

  it("Enter 提交并下移，末行 Enter 新增字段", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(first);
    await user.clear(first);
    await user.type(first, "user_id");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(currentFields()[0].name).toBe("user_id"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("第 2 行 名称")));

    const last = screen.getByLabelText("第 3 行 名称") as HTMLInputElement;
    await user.click(last);
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(useProjectStore.getState().project.tables[0].fields).toHaveLength(4),
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("第 4 行 名称")));
  });

  it("Tab 提交并右移", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(first);
    await user.clear(first);
    await user.type(first, "handle");
    await user.keyboard("{Tab}");

    await waitFor(() => expect(currentFields()[0].name).toBe("handle"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("第 1 行 类型")));
  });

  it("Esc 取消本次编辑，不写入模型", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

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
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);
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
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("第 2 行 名称")));
  });

  it("粘贴 TSV 从当前单元格开始填充并补字段", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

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

  it("已有两行时粘贴后第二行名称立即刷新，不残留空白草稿", async () => {
    tableId = seed(makeFields().slice(0, 2));
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const first = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    fireEvent.paste(first, {
      clipboardData: { getData: () => "x\tINT\ny\tVARCHAR\t50" },
    });

    await waitFor(() => {
      const second = screen.getByLabelText("第 2 行 名称") as HTMLInputElement;
      expect(second.value).toBe("y");
      expect(second.getAttribute("aria-invalid")).toBeNull();
    });
    expect(currentFields().map((field) => field.name)).toEqual(["x", "y"]);
  });

  it("必填长度为空时红框拦下且不写入模型", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const length = screen.getByLabelText("第 2 行 长度") as HTMLInputElement;
    await user.click(length);
    await user.clear(length);
    await user.keyboard("{Enter}");

    expect(currentFields()[1].len).toBe(100);
    expect(length.getAttribute("aria-invalid")).toBe("true");
    expect(length.className).toContain("invalid");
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
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    await user.click(screen.getByLabelText("第 1 行 ENUM/SET 值"));
    const textarea = screen.getByLabelText("ENUM/SET 值（每行一个）") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'a,b\nit\'s\n"quoted"\n' } });
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(currentFields()[0].enumValues).toEqual(["a,b", "it's", '"quoted"']));
  });

  it("类型下拉打开时 Enter 只确认选择，不新增行", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const type = screen.getByLabelText("第 1 行 类型") as HTMLInputElement;
    await user.click(type);
    await user.clear(type);
    await user.type(type, "VARCHAR");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(currentFields()[0].type).toBe("VARCHAR"));
    expect(useProjectStore.getState().project.tables[0].fields).toHaveLength(3);
    expect(document.activeElement).toBe(type);
  });

  it("Tab 跳过不可聚焦的长度列，落到无符号勾选框并可空格切换", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const type = screen.getByLabelText("第 1 行 类型") as HTMLInputElement;
    await user.click(type);
    await user.keyboard("{Tab}");

    const unsigned = screen.getByLabelText("第 1 行 无符号") as HTMLInputElement;
    await waitFor(() => expect(document.activeElement).toBe(unsigned));
    await user.keyboard(" ");
    await waitFor(() => expect(currentFields()[0].unsigned).toBe(true));
  });

  it("名称超过 64 字符时边输入边红框，不写入模型", async () => {
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const name = screen.getByLabelText("第 1 行 名称") as HTMLInputElement;
    await user.click(name);
    await user.clear(name);
    await user.type(name, "a".repeat(65));

    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(currentFields()[0].name).toBe("id");
  });

  it("DECIMAL 精度越界立即红框", async () => {
    const decimal: Field = {
      ...createField({ name: "amount", type: "DECIMAL" }),
      id: "d1",
      len: 10,
      scale: 2,
    };
    tableId = seed([decimal]);
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    const precision = screen.getByLabelText("第 1 行 精度") as HTMLInputElement;
    await user.click(precision);
    await user.clear(precision);
    await user.type(precision, "66");

    expect(precision.getAttribute("aria-invalid")).toBe("true");
    expect(currentFields()[0].len).toBe(10);
  });

  it("校验摘要给出具体行、列与原因", () => {
    const duplicate = makeFields().map((field) => ({ ...field, name: "same" }));
    tableId = seed(duplicate);
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);

    expect(screen.getByText(/第 2 行 · 名称：列名与/)).toBeTruthy();
  });

  it("删除字段需要确认，确认后从模型移除", async () => {
    const confirm = vi.fn(async () => true);
    const user = userEvent.setup();
    render(<FieldGrid tableId={tableId} requestConfirm={confirm} />);

    await user.click(screen.getByLabelText("删除第 2 行字段"));
    expect(confirm).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(useProjectStore.getState().project.tables[0].fields).toHaveLength(2),
    );
    expect(currentFields().map((field) => field.id)).toEqual(["f1", "f3"]);
  });

  it("非整数类型的自增开关不可用", () => {
    render(<FieldGrid tableId={tableId} requestConfirm={async () => true} />);
    expect((screen.getByLabelText("第 2 行 自增") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("第 1 行 自增") as HTMLInputElement).disabled).toBe(false);
  });
});
