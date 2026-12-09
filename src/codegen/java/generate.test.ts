import { describe, expect, it } from "vitest";

import { createField, createTable } from "../../model/factory";
import type { Field, Project, Table } from "../../model/types";
import { escapeJavadoc, generateJava, JavaCodegenError } from "./generate";

function makeField(id: string, name: string, patch: Partial<Field> = {}): Field {
  return { ...createField({ name, type: "INT" }), id, ...patch };
}

function makeTable(id: string, name: string, fields: Field[]): Table {
  return { ...createTable({ name }), id, fields };
}

function projectOf(tables: Table[]): Project {
  return { schemaVersion: 1, name: "p", tables, relations: [] };
}

const options = { template: "plain" as const, lombok: false, packageName: "com.example" };

describe("Javadoc 转义", () => {
  it("转义注释终止符、行首 @、尖括号与 &", () => {
    const escaped = escapeJavadoc("a */ b\n@param x\n<T> & y");
    expect(escaped).toBe("a *&#47; b\n&#64;param x\n&lt;T&gt; &amp; y");
    expect(escapeJavadoc("x".repeat(20), 5)).toBe("xxxxx…");
  });
});

describe("Java 生成", () => {
  it("plain 生成 getter/setter；Lombok 开启后只加 @Data", () => {
    const table = makeTable("t1", "users", [
      makeField("f1", "id", { pk: true, notNull: true, autoInc: true }),
      makeField("f2", "name", { type: "VARCHAR", len: 64 }),
    ]);
    const project = projectOf([table]);

    const plain = generateJava(project, options)[0].content;
    expect(plain).toContain("public class Users {");
    expect(plain).toContain("public Integer getId() {");
    expect(plain).toContain("public void setName(String name) {");
    expect(plain).not.toContain("lombok");

    const lombok = generateJava(project, { ...options, lombok: true })[0].content;
    expect(lombok).toContain("import lombok.Data;");
    expect(lombok).toContain("@Data");
    expect(lombok).not.toContain("public Integer getId()");
  });

  it("JPA 注解：@Entity/@Table/@Id/@GeneratedValue/@Column", () => {
    const table = makeTable("t1", "users", [
      makeField("f1", "id", { pk: true, notNull: true, autoInc: true }),
      makeField("f2", "name", { type: "VARCHAR", len: 64, notNull: true }),
    ]);
    const content = generateJava(projectOf([table]), {
      ...options,
      template: "jpa",
    })[0].content;
    expect(content).toContain("@Entity");
    expect(content).toContain('@Table(name = "users")');
    expect(content).toContain("@Id");
    expect(content).toContain("@GeneratedValue(strategy = GenerationType.IDENTITY)");
    expect(content).toContain('@Column(name = "name", nullable = false, length = 64)');
  });

  it("JPA 特殊类型用 columnDefinition，BLOB 用 @Lob", () => {
    const table = makeTable("t1", "docs", [
      makeField("f1", "id", { pk: true, notNull: true, autoInc: true }),
      makeField("f2", "body", { type: "TEXT" }),
      makeField("f3", "payload", { type: "BLOB" }),
      makeField("f4", "kind", { type: "ENUM", enumValues: ["a", "b"] }),
    ]);
    const content = generateJava(projectOf([table]), {
      ...options,
      template: "jpa",
    })[0].content;
    expect(content).toContain('columnDefinition = "TEXT"');
    expect(content).toContain("@Lob");
    expect(content).toContain("columnDefinition = \"ENUM('a','b')\"");
  });

  it("MyBatis-Plus：@TableName/@TableId/@TableField，自增带 IdType.AUTO", () => {
    const table = makeTable("t1", "users", [
      makeField("f1", "id", { pk: true, notNull: true, autoInc: true }),
      makeField("f2", "name", { type: "VARCHAR", len: 64 }),
    ]);
    const content = generateJava(projectOf([table]), {
      ...options,
      template: "mybatis-plus",
    })[0].content;
    expect(content).toContain('@TableName("users")');
    expect(content).toContain('@TableId(value = "id", type = IdType.AUTO)');
    expect(content).toContain('@TableField("name")');
  });

  it("字段清洗后重名、非法包名都在写文件前报错", () => {
    const table = makeTable("t1", "users", [
      makeField("f1", "user_id"),
      makeField("f2", "userId"),
    ]);
    expect(() => generateJava(projectOf([table]), options)).toThrow(JavaCodegenError);
    try {
      generateJava(projectOf([table]), options);
    } catch (error) {
      expect((error as JavaCodegenError).issues.join("\n")).toContain("userId");
    }

    expect(() =>
      generateJava(projectOf([makeTable("t2", "users", [makeField("f3", "id")])]), {
        ...options,
        packageName: "com.2fa",
      }),
    ).toThrow(JavaCodegenError);
  });
});
