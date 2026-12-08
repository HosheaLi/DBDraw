import { describe, expect, it } from "vitest";

import { createEmptyProject } from "./factory";
import {
  EMPTY_HISTORY,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryOptions,
} from "./history";
import type { Project } from "./types";

const options: HistoryOptions = { maxEntries: 100, maxBytes: 1024 * 1024 };

function project(name: string): Project {
  return { ...createEmptyProject(name), name };
}

describe("快照撤销历史", () => {
  it("push 后可以 undo/redo", () => {
    const first = project("first");
    const second = project("second");
    let history = pushHistory(EMPTY_HISTORY, first, options);
    history = pushHistory(history, second, options);

    const undo = undoHistory(history, project("third"), options);
    expect(undo?.project.name).toBe("second");
    expect(undo?.history.past).toHaveLength(1);

    const redo = redoHistory(undo!.history, undo!.project, options);
    expect(redo?.project.name).toBe("third");
  });

  it("空历史时 undo/redo 返回 null", () => {
    expect(undoHistory(EMPTY_HISTORY, project("a"), options)).toBeNull();
    expect(redoHistory(EMPTY_HISTORY, project("a"), options)).toBeNull();
  });

  it("新编辑清空 redo 栈", () => {
    let history = pushHistory(EMPTY_HISTORY, project("a"), options);
    const undo = undoHistory(history, project("b"), options)!;
    history = pushHistory(undo.history, undo.project, options);

    expect(history.future).toHaveLength(0);
  });

  it("相同 mergeKey 的连续变更合并为一条历史", () => {
    let history = pushHistory(EMPTY_HISTORY, project("a"), options, "field-1");
    history = pushHistory(history, project("b"), options, "field-1");
    history = pushHistory(history, project("c"), options, "field-1");

    expect(history.past).toHaveLength(1);
    expect(history.past[0].name).toBe("a");

    history = pushHistory(history, project("d"), options, "field-2");
    expect(history.past).toHaveLength(2);
  });

  it("按 maxEntries 截断最旧快照", () => {
    const small = { ...options, maxEntries: 3 };
    let history = EMPTY_HISTORY;
    for (let index = 0; index < 6; index += 1) {
      history = pushHistory(history, project(`p${index}`), small);
    }

    expect(history.past).toHaveLength(3);
    expect(history.past[0].name).toBe("p3");
    expect(history.past[2].name).toBe("p5");
  });

  it("按字节上限截断但至少保留一条", () => {
    const small = {
      maxEntries: 100,
      maxBytes: 25,
      estimateBytes: () => 10,
    };
    let history = EMPTY_HISTORY;
    for (let index = 0; index < 5; index += 1) {
      history = pushHistory(history, project(`p${index}`), small);
    }

    expect(history.past).toHaveLength(2);

    const tiny = { maxEntries: 100, maxBytes: 1, estimateBytes: () => 10 };
    expect(pushHistory(EMPTY_HISTORY, project("only"), tiny).past).toHaveLength(1);
  });

  it("undo 后新编辑不再与旧 mergeKey 合并", () => {
    let history = pushHistory(EMPTY_HISTORY, project("a"), options, "same");
    const undo = undoHistory(history, project("b"), options)!;
    history = pushHistory(undo.history, undo.project, options, "same");

    expect(history.past).toHaveLength(1);
  });
});
