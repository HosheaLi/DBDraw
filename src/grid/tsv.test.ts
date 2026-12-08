import { describe, expect, it } from "vitest";

import { parseTsv } from "./tsv";

describe("Excel TSV 粘贴解析", () => {
  it("解析多行多列与末尾换行", () => {
    expect(parseTsv("a\tb\nc\td\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(parseTsv("a\tb\r\nc\td\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("引号内的制表符与换行留在单元格内", () => {
    expect(parseTsv('"a\tb"\t"c\nd"')).toEqual([["a\tb", "c\nd"]]);
    expect(parseTsv('"a\r\nb"')).toEqual([["a\nb"]]);
  });

  it("双引号转义与引号内逗号", () => {
    expect(parseTsv('"say ""hi"""')).toEqual([['say "hi"']]);
    expect(parseTsv('"a,b"\t"it\'s"')).toEqual([["a,b", "it's"]]);
  });

  it("末尾单个换行不产生空行，中间空行保留", () => {
    expect(parseTsv("a\nb\n")).toEqual([["a"], ["b"]]);
    expect(parseTsv("a\n\n")).toEqual([["a"], [""]]);
  });

  it("保留空字段与末尾制表符", () => {
    expect(parseTsv("\t")).toEqual([["", ""]]);
    expect(parseTsv("a\t")).toEqual([["a", ""]]);
    expect(parseTsv('""')).toEqual([[""]]);
  });

  it("空文本不产生单元格", () => {
    expect(parseTsv("")).toEqual([]);
  });

  it("未在字段开头的引号按普通字符处理", () => {
    expect(parseTsv('a"b')).toEqual([['a"b']]);
  });
});
