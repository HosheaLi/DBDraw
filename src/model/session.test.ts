import { describe, expect, it } from "vitest";

import { shouldOfferDraft } from "./session";
import type { Draft, FileMeta } from "./types";

const file: FileMeta = { mtimeMs: 1_000, size: 100, hash: "file-hash" };

function draft(overrides: Partial<Draft> = {}): Draft {
  return {
    filePath: "/tmp/a.erd.json",
    baseMtimeMs: file.mtimeMs,
    baseHash: file.hash,
    contentHash: "draft-hash",
    content: "{\"name\":\"draft\"}",
    updatedAtMs: file.mtimeMs + 10,
    ...overrides,
  };
}

describe("草稿恢复判定", () => {
  it("草稿更新且 base 匹配时提示", () => {
    expect(shouldOfferDraft(draft(), file)).toBe(true);
  });

  it("草稿比文件旧时不提示", () => {
    expect(shouldOfferDraft(draft({ updatedAtMs: file.mtimeMs - 1 }), file)).toBe(false);
  });

  it("base mtime 不匹配时不提示", () => {
    expect(shouldOfferDraft(draft({ baseMtimeMs: file.mtimeMs + 5 }), file)).toBe(false);
  });

  it("base hash 不匹配时不提示", () => {
    expect(shouldOfferDraft(draft({ baseHash: "other" }), file)).toBe(false);
  });

  it("草稿内容与文件相同时不提示", () => {
    expect(shouldOfferDraft(draft({ contentHash: file.hash }), file)).toBe(false);
  });

  it("空草稿不提示", () => {
    expect(shouldOfferDraft(draft({ content: "   " }), file)).toBe(false);
    expect(shouldOfferDraft(null, file)).toBe(false);
  });

  it("新项目草稿（无基准文件）提示，带 base 的孤儿草稿不提示", () => {
    expect(
      shouldOfferDraft(draft({ filePath: null, baseMtimeMs: null, baseHash: null }), null),
    ).toBe(true);
    expect(shouldOfferDraft(draft(), null)).toBe(false);
  });
});
