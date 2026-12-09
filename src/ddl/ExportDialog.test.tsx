import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createField, createTable } from "../model/factory";
import type { Field, Project, Relation } from "../model/types";
import { useProjectStore } from "../model/store";
import { useCanvasUiStore } from "../canvas/uiStore";
import { ExportDialog } from "./ExportDialog";

const { exportSql } = vi.hoisted(() => ({
  exportSql: vi.fn(async (_content: string, _suggestedName?: string) => "/tmp/schema.sql"),
}));

vi.mock("../lib/backend", () => ({
  backend: { exportSql },
  isBackendError: () => false,
  backendErrorMessage: (error: unknown) => String(error),
}));

function makeField(id: string, name: string, patch: Partial<Field> = {}): Field {
  return { ...createField({ name, type: "INT" }), id, ...patch };
}

function seed(empty = false): Project {
  const users = {
    ...createTable({ name: "users" }),
    id: "t-users",
    fields: [makeField("f-users-id", "id", { pk: true, notNull: true, autoInc: true })],
  };
  const posts = {
    ...createTable({ name: "posts" }),
    id: "t-posts",
    fields: [
      makeField("f-posts-id", "id", { pk: true, notNull: true, autoInc: true }),
      makeField("f-posts-user", "user_id", { notNull: true }),
    ],
  };
  const relation: Relation = {
    id: "r1",
    childTable: posts.id,
    childField: "f-posts-user",
    parentTable: users.id,
    parentField: "f-users-id",
    onDelete: "RESTRICT",
    onUpdate: "RESTRICT",
  };
  const project: Project = {
    schemaVersion: 1,
    name: "测试项目",
    tables: empty ? [] : [users, posts],
    relations: empty ? [] : [relation],
  };
  useProjectStore.getState().replaceProject(project);
  useCanvasUiStore.getState().selectTable(null);
  return project;
}

describe("导出 SQL 浮层", () => {
  afterEach(() => {
    cleanup();
    exportSql.mockClear();
  });

  it("默认导出全部表，不含 DROP/USE，写出 SQL 后回调路径", async () => {
    seed();
    const onExported = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<ExportDialog onClose={onClose} onExported={onExported} />);

    expect(screen.getByText(/2 张表 · 1 条外键/)).toBeTruthy();
    expect(screen.getByText("未填写")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /导出 \.sql/ }));

    await waitFor(() => expect(onExported).toHaveBeenCalledWith("/tmp/schema.sql"));
    const [sql, name] = exportSql.mock.calls[0];
    expect(String(sql)).toContain("CREATE TABLE `users`");
    expect(String(sql)).not.toContain("DROP TABLE");
    expect(String(sql)).not.toMatch(/^USE /m);
    expect(name).toBe("测试项目.sql");
    expect(onClose).toHaveBeenCalled();
  });

  it("目标库 + DROP：SQL 首行 USE 且包含反向 DROP", async () => {
    seed();
    const user = userEvent.setup();
    render(<ExportDialog onClose={() => undefined} onExported={() => undefined} />);

    const target = screen.getByLabelText(/目标库/);
    await user.type(target, "dbdraw_test");
    await user.click(screen.getByLabelText(/包含 DROP TABLE/));
    await user.click(screen.getByRole("button", { name: /导出 \.sql/ }));

    await waitFor(() => expect(exportSql).toHaveBeenCalled());
    const sql = String(exportSql.mock.calls[0][0]);
    expect(sql.startsWith("USE `dbdraw_test`;")).toBe(true);
    expect(sql).toContain("DROP TABLE IF EXISTS `posts`");
    expect(sql).toContain("DROP TABLE IF EXISTS `users`");
  });

  it("DROP 开启但没有目标库时禁用导出", async () => {
    seed();
    const user = userEvent.setup();
    render(<ExportDialog onClose={() => undefined} onExported={() => undefined} />);

    await user.click(screen.getByLabelText(/包含 DROP TABLE/));
    expect(screen.getByText(/开启 DROP 时必须填写目标库/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /导出 \.sql/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("当前表关闭包含父表时提示缺表，SQL 省略外键", async () => {
    const project = seed();
    useCanvasUiStore.getState().selectTable("t-posts");
    const user = userEvent.setup();
    render(<ExportDialog onClose={() => undefined} onExported={() => undefined} />);

    await user.selectOptions(screen.getByLabelText("范围"), "current");
    await user.click(screen.getByLabelText(/包含被引用的父表/));

    expect(screen.getByText(/缺少父表：users/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /导出 \.sql/ }));
    await waitFor(() => expect(exportSql).toHaveBeenCalled());
    const sql = String(exportSql.mock.calls[0][0]);
    expect(sql).toContain("CREATE TABLE `posts`");
    expect(sql).not.toContain("FOREIGN KEY");
    expect(sql).not.toContain("CREATE TABLE `users`");
    expect(project.tables).toHaveLength(2);
  });

  it("空项目禁用导出", () => {
    seed(true);
    render(<ExportDialog onClose={() => undefined} onExported={() => undefined} />);
    expect(screen.getByText(/没有可导出的表/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /导出 \.sql/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
