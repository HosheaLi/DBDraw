import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createField, createTable } from "../../model/factory";
import { useProjectStore } from "../../model/store";
import type { Project } from "../../model/types";
import { JavaExportDialog } from "./JavaExportDialog";

const { pickJavaDir, javaExportConflicts, exportJava } = vi.hoisted(() => ({
  pickJavaDir: vi.fn(async () => ({ token: "tok", path: "/tmp/out" })),
  javaExportConflicts: vi.fn(async (_token: string, _path: string, _names: string[]) => [] as string[]),
  exportJava: vi.fn(
    async (
      _token: string,
      _path: string,
      _files: { fileName: string; content: string }[],
      _overwrite: boolean,
    ) => ({ path: "/tmp/out/com/example/dbdraw", written: true, conflicts: [] as string[] }),
  ),
}));

vi.mock("../../lib/backend", () => ({
  backend: { pickJavaDir, javaExportConflicts, exportJava },
  isBackendError: () => false,
  backendErrorMessage: (error: unknown) => String(error),
}));

function seed(): Project {
  const table = {
    ...createTable({ name: "users" }),
    id: "t-users",
    fields: [
      { ...createField({ name: "id", type: "INT", pk: true, notNull: true, autoInc: true }), id: "f-id" },
      { ...createField({ name: "name", type: "VARCHAR" }), id: "f-name", len: 64 },
    ],
  };
  const project: Project = {
    schemaVersion: 1,
    name: "测试项目",
    tables: [table],
    relations: [],
  };
  useProjectStore.getState().replaceProject(project);
  return project;
}

describe("导出 Java 浮层", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("默认 plain：选择目录后按包路径写文件", async () => {
    seed();
    const onExported = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <JavaExportDialog
        onClose={onClose}
        onExported={onExported}
        requestConfirm={vi.fn(async () => true)}
      />,
    );

    expect(screen.getByText(/1 个类/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /选择目录并导出/ }));

    await waitFor(() => expect(onExported).toHaveBeenCalled());
    expect(pickJavaDir).toHaveBeenCalled();
    expect(javaExportConflicts).toHaveBeenCalledWith("tok", "com/example/dbdraw", [
      "Users.java",
    ]);
    const [token, path, files, overwrite] = exportJava.mock.calls[0];
    expect(token).toBe("tok");
    expect(path).toBe("com/example/dbdraw");
    expect(files).toHaveLength(1);
    expect(files[0].fileName).toBe("Users.java");
    expect(files[0].content).toContain("public class Users");
    expect(overwrite).toBe(false);
    expect(onClose).toHaveBeenCalled();
  });

  it("JPA 模板生成注解；Lombok 选项仅 plain 可用", async () => {
    seed();
    const user = userEvent.setup();
    render(
      <JavaExportDialog
        onClose={() => undefined}
        onExported={() => undefined}
        requestConfirm={vi.fn(async () => true)}
      />,
    );

    await user.selectOptions(screen.getByLabelText("模板"), "jpa");
    expect((screen.getByLabelText(/Lombok/) as HTMLInputElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /选择目录并导出/ }));
    await waitFor(() => expect(exportJava).toHaveBeenCalled());
    expect(exportJava.mock.calls[0][2][0].content).toContain("@Entity");
    expect(exportJava.mock.calls[0][2][0].content).not.toContain("@Data");
  });

  it("同名文件先确认，取消则不写", async () => {
    seed();
    javaExportConflicts.mockResolvedValueOnce(["Users.java"]);
    const requestConfirm = vi.fn(
      async (_message: string, _confirmLabel?: string, _cancelLabel?: string) => false,
    );
    const user = userEvent.setup();
    render(
      <JavaExportDialog
        onClose={() => undefined}
        onExported={() => undefined}
        requestConfirm={requestConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: /选择目录并导出/ }));
    await waitFor(() => expect(requestConfirm).toHaveBeenCalled());
    expect(requestConfirm.mock.calls[0][0]).toContain("同名文件");
    expect(exportJava).not.toHaveBeenCalled();
  });

  it("确认覆盖后以 overwrite=true 再写", async () => {
    seed();
    javaExportConflicts.mockResolvedValueOnce(["Users.java"]);
    const exportWithConflict = vi.fn(
      async (
        _token: string,
        _path: string,
        _files: { fileName: string; content: string }[],
        _overwrite: boolean,
      ) => ({ path: "/tmp/out", written: true, conflicts: ["Users.java"] }),
    );
    exportJava.mockImplementationOnce(exportWithConflict);
    const user = userEvent.setup();
    render(
      <JavaExportDialog
        onClose={() => undefined}
        onExported={() => undefined}
        requestConfirm={vi.fn(async () => true)}
      />,
    );

    await user.click(screen.getByRole("button", { name: /选择目录并导出/ }));
    await waitFor(() => expect(exportWithConflict).toHaveBeenCalled());
    expect(exportWithConflict.mock.calls[0][3]).toBe(true);
  });

  it("非法包名禁用导出并显示原因", async () => {
    seed();
    const user = userEvent.setup();
    render(
      <JavaExportDialog
        onClose={() => undefined}
        onExported={() => undefined}
        requestConfirm={vi.fn(async () => true)}
      />,
    );

    const packageInput = screen.getByLabelText("包名");
    await user.clear(packageInput);
    await user.type(packageInput, "com.2fa");
    expect(screen.getByText(/不是合法 Java 标识符/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /选择目录并导出/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
