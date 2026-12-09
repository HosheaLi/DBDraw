import { describe, expect, it } from "vitest";

import { createField, createTable } from "../model/factory";
import { addMiddleTable, defaultMiddleTableInput } from "../model/middleTable";
import type { Field, Index, Project, Relation, Table } from "../model/types";
import {
  buildDdl,
  collectDdlIssues,
  foreignKeyNames,
  orderTablesForCreate,
  selectExportScope,
} from "./ddl";
import { DdlError } from "./sql";

function makeField(id: string, name: string, patch: Partial<Field> = {}): Field {
  return { ...createField({ name, type: "INT" }), id, ...patch };
}

function makeTable(id: string, name: string, fields: Field[], indexes: Index[] = []): Table {
  return { ...createTable({ name }), id, fields, indexes };
}

function projectOf(tables: Table[], relations: Relation[] = []): Project {
  return { schemaVersion: 1, name: "p", tables, relations };
}

function baseFixture(): {
  project: Project;
  users: Table;
  posts: Table;
  relation: Relation;
} {
  const users = makeTable("t-users", "users", [
    makeField("f-users-id", "id", {
      pk: true,
      notNull: true,
      autoInc: true,
      unsigned: true,
    }),
    makeField("f-users-name", "name", { type: "VARCHAR", len: 64, notNull: true }),
  ]);
  const posts = makeTable("t-posts", "posts", [
    makeField("f-posts-id", "id", { pk: true, notNull: true, autoInc: true }),
    makeField("f-posts-user", "user_id", { unsigned: true, notNull: true }),
    makeField("f-posts-title", "title", { type: "VARCHAR", len: 120 }),
  ]);
  const relation: Relation = {
    id: "r-posts-users",
    childTable: "t-posts",
    childField: "f-posts-user",
    parentTable: "t-users",
    parentField: "f-users-id",
    onDelete: "RESTRICT",
    onUpdate: "RESTRICT",
  };
  return { project: projectOf([users, posts], [relation]), users, posts, relation };
}

describe("DDL 校验", () => {
  it("缺失外键列、类型不一致、SET NULL 非法都被拦下", () => {
    const { project, posts, relation } = baseFixture();
    const missing = {
      ...project,
      relations: [{ ...relation, childField: "missing" }],
    };
    expect(collectDdlIssues(missing).join("\n")).toContain("不存在的字段");

    const mismatch = {
      ...project,
      relations: [{ ...relation, childField: posts.fields[1].id }],
      tables: project.tables.map((table) =>
        table.id === posts.id
          ? {
              ...table,
              fields: table.fields.map((field) =>
                field.id === "f-posts-user"
                  ? { ...field, type: "BIGINT" }
                  : field,
              ),
            }
          : table,
      ),
    };
    expect(collectDdlIssues(mismatch).join("\n")).toContain("类型不一致");

    const setNull = {
      ...project,
      relations: [{ ...relation, onDelete: "SET NULL" as const }],
    };
    expect(collectDdlIssues(setNull).join("\n")).toContain("SET NULL");
  });

  it("非法模型抛 DdlError 并列出 issues，不生成半截 SQL", () => {
    const empty = makeTable("t-empty", "empty", []);
    expect(() => buildDdl(projectOf([empty]))).toThrow(DdlError);
    try {
      buildDdl(projectOf([empty]));
    } catch (error) {
      expect((error as DdlError).issues.join("\n")).toContain("没有任何字段");
    }
  });
});

describe("DDL 拓扑与 DROP", () => {
  it("父表在前、子表在后；DROP 反向", () => {
    const { project } = baseFixture();
    const result = buildDdl(project);
    expect(result.createOrder).toEqual(["users", "posts"]);
    expect(result.dropOrder).toEqual(["posts", "users"]);
    expect(result.sql.indexOf("CREATE TABLE `users`")).toBeLessThan(
      result.sql.indexOf("CREATE TABLE `posts`"),
    );
    expect(result.foreignKeyChecks).toBe(false);
  });

  it("环用 FOREIGN_KEY_CHECKS 包裹", () => {
    const a = makeTable("t-a", "a", [makeField("fa", "id", { pk: true })]);
    const b = makeTable("t-b", "b", [makeField("fb", "id", { pk: true })]);
    const relations: Relation[] = [
      {
        id: "r1",
        childTable: "t-a",
        childField: "fa",
        parentTable: "t-b",
        parentField: "fb",
        onDelete: "RESTRICT",
        onUpdate: "RESTRICT",
      },
      {
        id: "r2",
        childTable: "t-b",
        childField: "fb",
        parentTable: "t-a",
        parentField: "fa",
        onDelete: "RESTRICT",
        onUpdate: "RESTRICT",
      },
    ];
    const result = buildDdl(projectOf([a, b], relations));
    expect(result.foreignKeyChecks).toBe(true);
    expect(orderTablesForCreate(projectOf([a, b], relations)).cyclic).toBe(true);
    expect(result.sql).toContain("SET FOREIGN_KEY_CHECKS=0;");
    expect(result.sql).toContain("SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS;");
  });

  it("DROP 开启时目标库必填；填了则首行 USE", () => {
    const { project } = baseFixture();
    expect(() => buildDdl(project, { includeDrop: true })).toThrow(DdlError);

    const withDrop = buildDdl(project, {
      includeDrop: true,
      targetDatabase: "dbdraw_test",
    });
    expect(withDrop.sql.startsWith("USE `dbdraw_test`;")).toBe(true);
    expect(withDrop.sql.indexOf("DROP TABLE IF EXISTS `posts`")).toBeLessThan(
      withDrop.sql.indexOf("DROP TABLE IF EXISTS `users`"),
    );
    expect(withDrop.sql.indexOf("DROP TABLE IF EXISTS `users`")).toBeLessThan(
      withDrop.sql.indexOf("CREATE TABLE `users`"),
    );

    const noDrop = buildDdl(project, { targetDatabase: "dbdraw_test" });
    expect(noDrop.sql).not.toContain("DROP TABLE");
    expect(noDrop.sql.startsWith("USE `dbdraw_test`;")).toBe(true);
  });
});

describe("DDL 索引与外键命名", () => {
  it("外键列无索引时补 idx_<表>_<列>；已有可用索引则不补", () => {
    const { project } = baseFixture();
    const sql = buildDdl(project).sql;
    expect(sql).toContain("KEY `idx_posts_user_id` (`user_id`)");

    const covered = {
      ...project,
      tables: project.tables.map((table) =>
        table.id === "t-posts"
          ? {
              ...table,
              indexes: [
                {
                  id: "i-user",
                  name: "idx_user",
                  columns: [{ fieldId: "f-posts-user" }],
                  unique: false,
                  type: "BTREE" as const,
                },
              ],
            }
          : table,
      ),
    };
    const coveredSql = buildDdl(covered).sql;
    expect(coveredSql).not.toContain("idx_posts_user_id");
    expect(coveredSql).toContain("KEY `idx_user` (`user_id`)");
  });

  it("FK 名 fk_<child>_<parent>，同表对多条关系加 _1/_2", () => {
    const { project, posts } = baseFixture();
    expect([...foreignKeyNames(project).values()]).toEqual(["fk_posts_users"]);

    const editor = makeField("f-posts-editor", "editor_id", {
      unsigned: true,
      notNull: true,
    });
    const withEditor: Project = {
      ...project,
      tables: project.tables.map((table) =>
        table.id === posts.id
          ? { ...table, fields: [...table.fields, editor] }
          : table,
      ),
      relations: [
        ...project.relations,
        {
          id: "r-posts-users-2",
          childTable: "t-posts",
          childField: editor.id,
          parentTable: "t-users",
          parentField: "f-users-id",
          onDelete: "CASCADE",
          onUpdate: "CASCADE",
        },
      ],
    };
    const names = foreignKeyNames(withEditor);
    expect(names.get("r-posts-users")).toBe("fk_posts_users_1");
    expect(names.get("r-posts-users-2")).toBe("fk_posts_users_2");
    const sql = buildDdl(withEditor).sql;
    expect(sql).toContain("CONSTRAINT `fk_posts_users_1` FOREIGN KEY (`user_id`)");
    expect(sql).toContain("CONSTRAINT `fk_posts_users_2` FOREIGN KEY (`editor_id`)");
  });

  it("唯一/前缀/FULLTEXT/SPATIAL 索引的输出", () => {
    const table = makeTable(
      "t-articles",
      "articles",
      [
        makeField("f-id", "id", { pk: true, notNull: true, autoInc: true }),
        makeField("f-slug", "slug", { type: "VARCHAR", len: 80, notNull: true }),
        makeField("f-body", "body", { type: "TEXT" }),
        makeField("f-geo", "geo", { type: "GEOMETRY", notNull: true }),
      ],
      [
        {
          id: "i-uk",
          name: "uk_articles_slug",
          columns: [{ fieldId: "f-slug" }],
          unique: true,
          type: "BTREE",
        },
        {
          id: "i-ft",
          name: "ft_articles_body",
          columns: [{ fieldId: "f-body" }],
          unique: false,
          type: "FULLTEXT",
        },
        {
          id: "i-sp",
          name: "sp_articles_geo",
          columns: [{ fieldId: "f-geo" }],
          unique: false,
          type: "SPATIAL",
        },
        {
          id: "i-prefix",
          name: "idx_articles_body",
          columns: [{ fieldId: "f-body", prefixLength: 32 }],
          unique: false,
          type: "BTREE",
        },
      ],
    );
    const sql = buildDdl(projectOf([table])).sql;
    expect(sql).toContain("UNIQUE KEY `uk_articles_slug` (`slug`)");
    expect(sql).toContain("FULLTEXT KEY `ft_articles_body` (`body`)");
    expect(sql).toContain("SPATIAL KEY `sp_articles_geo` (`geo`)");
    expect(sql).toContain("KEY `idx_articles_body` (`body`(32))");
    expect(sql).toContain("ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci");
  });

  it("中间表沿用 Step 4 命名：fk_<中间表>_<左>/<右>", () => {
    const users = makeTable("t-users", "users", [
      makeField("f-users-id", "id", { pk: true, notNull: true, autoInc: true }),
    ]);
    const orders = makeTable("t-orders", "orders", [
      makeField("f-orders-id", "id", { pk: true, notNull: true, autoInc: true }),
    ]);
    const base = projectOf([users, orders]);
    const input = defaultMiddleTableInput(base, users.id, orders.id);
    if (!input) {
      throw new Error("缺少 fixture");
    }
    const result = addMiddleTable(base, input);
    const sql = buildDdl(result.project).sql;
    expect(sql).toContain("CONSTRAINT `fk_users_orders_users` FOREIGN KEY (`users_id`)");
    expect(sql).toContain("CONSTRAINT `fk_users_orders_orders` FOREIGN KEY (`orders_id`)");
    expect(sql).toContain("UNIQUE KEY `uk_users_orders_users_orders` (`users_id`, `orders_id`)");
    expect(sql).toContain("ON DELETE CASCADE ON UPDATE CASCADE");
  });
});

describe("导出范围", () => {
  it("当前表默认递归带父表；关闭时报告缺表并省略外键", () => {
    const { project, posts } = baseFixture();
    const withParent = selectExportScope(project, posts.id, true);
    expect(withParent.project.tables.map((table) => table.name)).toEqual([
      "users",
      "posts",
    ]);
    expect(withParent.project.relations).toHaveLength(1);
    expect(withParent.missingParents).toEqual([]);

    const withoutParent = selectExportScope(project, posts.id, false);
    expect(withoutParent.project.tables.map((table) => table.name)).toEqual(["posts"]);
    expect(withoutParent.project.relations).toHaveLength(0);
    expect(withoutParent.missingParents).toEqual(["users"]);

    const sql = buildDdl(withoutParent.project).sql;
    expect(sql).not.toContain("FOREIGN KEY");
    expect(sql).not.toContain("idx_posts_user_id");
  });

  it("全部表不裁剪关系", () => {
    const { project } = baseFixture();
    const all = selectExportScope(project, null, false);
    expect(all.project.tables).toHaveLength(2);
    expect(all.project.relations).toHaveLength(1);
  });
});
