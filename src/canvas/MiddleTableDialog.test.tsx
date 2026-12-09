import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createField, createTable } from "../model/factory";
import { defaultMiddleTableInput } from "../model/middleTable";
import { useProjectStore } from "../model/store";
import type { Field, Project } from "../model/types";
import { useCanvasUiStore } from "./uiStore";
import { MiddleTableDialog } from "./MiddleTableDialog";

function makeField(id: string, name: string, patch: Partial<Field> = {}): Field {
  return { ...createField({ name, type: "INT" }), id, ...patch };
}

function seed(): Project {
  const left = {
    ...createTable({ name: "users" }),
    id: "t-users",
    fields: [
      makeField("f-users-id", "id", {
        pk: true,
        notNull: true,
        autoInc: true,
        unsigned: true,
      }),
    ],
  };
  const right = {
    ...createTable({ name: "orders" }),
    id: "t-orders",
    fields: [
      makeField("f-orders-id", "id", { pk: true, notNull: true, type: "BIGINT" }),
    ],
  };
  const project: Project = {
    schemaVersion: 0,
    name: "测试项目",
    tables: [left, right],
    relations: [],
  };
  useProjectStore.getState().replaceProject(project);
  useCanvasUiStore.getState().selectTable(null);
  return project;
}

function inputOf(project: Project) {
  const input = defaultMiddleTableInput(project, "t-users", "t-orders");
  if (!input) {
    throw new Error("缺少 fixture 表");
  }
  return input;
}

describe("一键中间表浮层", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("展示默认命名、复制类型预览，创建后写入模型并关闭", async () => {
    const project = seed();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<MiddleTableDialog initialInput={inputOf(project)} onClose={onClose} />);

    expect(screen.getByText(/uk_users_orders_users_orders/)).toBeTruthy();
    expect(screen.getByText(/fk_users_orders_users/)).toBeTruthy();
    expect(screen.getByText(/INT unsigned/)).toBeTruthy();
    expect(screen.getByText(/BIGINT/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "创建" }));

    const state = useProjectStore.getState();
    expect(state.project.tables).toHaveLength(3);
    expect(state.project.tables[2].name).toBe("users_orders");
    expect(state.project.relations).toHaveLength(2);
    expect(state.project.tables[2].indexes[0].unique).toBe(true);
    expect(state.history.past).toHaveLength(1);
    expect(state.project.tables[2].id).toBe(
      useCanvasUiStore.getState().selectedTableId,
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("同一张表选两次时禁用创建并提示", async () => {
    const project = seed();
    const user = userEvent.setup();
    render(<MiddleTableDialog initialInput={inputOf(project)} onClose={() => undefined} />);

    await user.selectOptions(screen.getByLabelText("右表"), "t-users");

    expect(screen.getByText(/同一张表不能重复选择/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "创建" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("改成同名表或与 id 列重名时禁用创建", async () => {
    const project = seed();
    const user = userEvent.setup();
    render(<MiddleTableDialog initialInput={inputOf(project)} onClose={() => undefined} />);

    const nameInput = screen.getByLabelText("中间表名");
    await user.clear(nameInput);
    await user.type(nameInput, "users");
    expect(screen.getByText(/表名与「users」重复/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "创建" }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    await user.clear(nameInput);
    await user.type(nameInput, "users_orders");
    const leftColumn = screen.getByLabelText("左外键列");
    await user.clear(leftColumn);
    await user.type(leftColumn, "ID");
    expect(screen.getByText(/列名与「id」重复/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "创建" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("Esc 关闭浮层", async () => {
    const project = seed();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<MiddleTableDialog initialInput={inputOf(project)} onClose={onClose} />);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});
