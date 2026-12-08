import { beforeEach, describe, expect, it } from "vitest";

import { createEmptyProject } from "./factory";
import { selectDirty, useProjectStore } from "./store";

describe("项目 store", () => {
  beforeEach(() => {
    useProjectStore.getState().replaceProject(createEmptyProject("初始"), null);
  });

  it("编辑可撤销与重做", () => {
    const store = useProjectStore.getState();
    store.updateProject((project) => ({ ...project, name: "修改后" }));

    expect(useProjectStore.getState().project.name).toBe("修改后");
    expect(useProjectStore.getState().history.past).toHaveLength(1);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.name).toBe("初始");

    useProjectStore.getState().redo();
    expect(useProjectStore.getState().project.name).toBe("修改后");
  });

  it("保存后 dirty 清除，undo 回到基线后 dirty 重新出现", () => {
    const store = useProjectStore.getState();
    store.updateProject((project) => ({ ...project, name: "v1" }));
    useProjectStore.getState().markSaved({
      mtimeMs: 1,
      size: 10,
      hash: "hash-1",
    });

    expect(selectDirty(useProjectStore.getState())).toBe(false);

    useProjectStore.getState().updateProject((project) => ({ ...project, name: "v2" }));
    expect(selectDirty(useProjectStore.getState())).toBe(true);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.name).toBe("v1");
    expect(selectDirty(useProjectStore.getState())).toBe(false);
  });

  it("打开项目会重置历史并写入会话", () => {
    const store = useProjectStore.getState();
    store.updateProject((project) => ({ ...project, name: "旧" }));

    const opened = createEmptyProject("打开的项目");
    useProjectStore.getState().replaceProject(opened, {
      token: "token-1",
      path: "/tmp/a.erd.json",
      meta: { mtimeMs: 1, size: 2, hash: "h" },
    });

    const state = useProjectStore.getState();
    expect(state.history.past).toHaveLength(0);
    expect(state.session?.token).toBe("token-1");
    expect(selectDirty(state)).toBe(false);
  });

  it("相同 mergeKey 连续编辑只产生一条历史", () => {
    const store = useProjectStore.getState();
    store.updateProject((project) => ({ ...project, name: "a" }), "name");
    store.updateProject((project) => ({ ...project, name: "ab" }), "name");
    store.updateProject((project) => ({ ...project, name: "abc" }), "name");

    expect(useProjectStore.getState().history.past).toHaveLength(1);
  });
});
