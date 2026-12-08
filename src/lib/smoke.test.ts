import { describe, expect, it } from "vitest";

import App from "../App";

describe("smoke", () => {
  it("App 模块可加载并为组件函数", () => {
    expect(typeof App).toBe("function");
  });
});
