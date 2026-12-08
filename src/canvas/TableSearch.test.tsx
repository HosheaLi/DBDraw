import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTable } from "../model/factory";
import { TableSearch } from "./TableSearch";

const tables = [
  createTable({ name: "users" }),
  createTable({ name: "orders" }),
];

describe("表名搜索浮层", () => {
  afterEach(() => {
    cleanup();
  });

  it("过滤后 Enter 定位第一项并关闭", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<TableSearch tables={tables} onSelect={onSelect} onClose={onClose} />);

    const input = screen.getByLabelText("表名搜索");
    await user.type(input, "ORD");
    expect(screen.queryByRole("button", { name: /users/ })).toBeNull();
    await user.keyboard("{Enter}");

    expect(onSelect).toHaveBeenCalledWith(tables[1].id);
    expect(onClose).toHaveBeenCalled();
  });

  it("Esc 关闭，不选中", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<TableSearch tables={tables} onSelect={onSelect} onClose={onClose} />);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("点击结果定位对应表", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<TableSearch tables={tables} onSelect={onSelect} onClose={() => undefined} />);

    await user.click(screen.getByRole("button", { name: /users/ }));
    expect(onSelect).toHaveBeenCalledWith(tables[0].id);
  });
});
