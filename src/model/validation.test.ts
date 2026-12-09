import { describe, expect, it } from "vitest";

import fixture from "../../fixtures/3tables.erd.json";
import v0Fixture from "../../fixtures/migrate/v0.erd.json";
import { createEmptyProject } from "./factory";
import { serializeProject } from "./serialize";
import { readSchemaVersion } from "./migrate";
import validatorSource from "./schemaV1Validator.generated.js?raw";
import { parseProject, validateProject } from "./validation";

function fixtureText(): string {
  return JSON.stringify(fixture);
}

describe("项目序列化与校验", () => {
  it("三表 fixture 序列化后再解析保持一致", () => {
    const project = parseProject(fixtureText());
    const reparsed = parseProject(serializeProject(project));

    expect(reparsed).toEqual(project);
    expect(reparsed.tables).toHaveLength(3);
    expect(reparsed.relations).toHaveLength(2);
  });

  it("空项目可以序列化并解析", () => {
    const project = createEmptyProject("空白");
    expect(parseProject(serializeProject(project))).toEqual(project);
  });

  it("损坏 JSON 给出 invalid_json", () => {
    expect(() => parseProject("{not json")).toThrowError(
      expect.objectContaining({ code: "invalid_json" }),
    );
  });

  it("生成的校验器不含 eval/require（生产 CSP 无 unsafe-eval）", () => {
    expect(validatorSource).not.toContain("new Function");
    expect(validatorSource).not.toContain("require(");
    expect(validatorSource).not.toMatch(/\beval\(/);
  });

  it("readSchemaVersion 读取原始版本，损坏输入返回 null", () => {
    expect(readSchemaVersion(JSON.stringify(v0Fixture))).toBe(0);
    expect(readSchemaVersion(JSON.stringify(fixture))).toBe(1);
    expect(readSchemaVersion("{not json")).toBeNull();
  });

  it("v0 fixture 迁移到 v1 后可解析", () => {
    const migrated = parseProject(JSON.stringify(v0Fixture));
    expect(migrated.schemaVersion).toBe(1);
    expect(migrated.tables).toHaveLength(3);
    expect(migrated.relations).toHaveLength(2);
  });

  it("未知高版本被拒绝", () => {
    const raw = JSON.parse(fixtureText()) as Record<string, unknown>;
    raw.schemaVersion = 2;

    expect(() => parseProject(JSON.stringify(raw))).toThrowError(
      expect.objectContaining({ code: "unsupported_version" }),
    );
  });

  it("重复 ID 被拒绝", () => {
    const raw = JSON.parse(fixtureText()) as {
      tables: { id: string }[];
    };
    raw.tables[1].id = raw.tables[0].id;

    expect(() => parseProject(JSON.stringify(raw))).toThrowError(
      expect.objectContaining({ code: "duplicate_id" }),
    );
  });

  it("断开的字段引用被拒绝", () => {
    const raw = JSON.parse(fixtureText()) as {
      relations: { childField: string }[];
    };
    raw.relations[0].childField = "99999999-9999-4999-8999-999999999999";

    expect(() => parseProject(JSON.stringify(raw))).toThrowError(
      expect.objectContaining({ code: "broken_reference" }),
    );
  });

  it("超过字节上限被拒绝", () => {
    const text = serializeProject(createEmptyProject());

    expect(() => parseProject(text, { maxBytes: 1 })).toThrowError(
      expect.objectContaining({ code: "too_large" }),
    );
  });

  it("schema 拒绝结构错误", () => {
    const raw = JSON.parse(fixtureText()) as {
      tables: { name: unknown }[];
    };
    raw.tables[0].name = 42;

    expect(() => validateProject(raw as never)).toThrowError(
      expect.objectContaining({ code: "invalid_shape" }),
    );
  });
});
