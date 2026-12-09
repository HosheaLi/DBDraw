import { describe, expect, it } from "vitest";

import { createField, createTable } from "./factory";
import { serializeProject } from "./serialize";
import {
  addMiddleTable,
  defaultMiddleTableInput,
  describeMiddleTableError,
  middleTableNames,
  shortenIdentifier,
  type MiddleTableInput,
} from "./middleTable";
import type { Field, Project, Table } from "./types";
import { parseProject } from "./validation";

function makeField(id: string, name: string, patch: Partial<Field> = {}): Field {
  return { ...createField({ name, type: "INT" }), id, ...patch };
}

function makeTable(id: string, name: string, fields: Field[]): Table {
  return { ...createTable({ name }), id, fields };
}

function fixture(): { project: Project; left: Table; right: Table } {
  const left = makeTable("t-users", "users", [
    makeField("f-users-id", "id", {
      pk: true,
      notNull: true,
      autoInc: true,
      unsigned: true,
    }),
  ]);
  const right = makeTable("t-orders", "orders", [
    makeField("f-orders-id", "id", { pk: true, notNull: true, type: "BIGINT" }),
  ]);
  return {
    project: {
      schemaVersion: 0,
      name: "p",
      tables: [left, right],
      relations: [],
    },
    left,
    right,
  };
}

function inputFor(project: Project, leftId: string, rightId: string): MiddleTableInput {
  const input = defaultMiddleTableInput(project, leftId, rightId);
  if (!input) {
    throw new Error("fixture 缺少表");
  }
  return input;
}

describe("一键中间表：默认命名", () => {
  it("表名 <左>_<右>，列 id + <表>_id，索引/FK 名按 PLAN §4", () => {
    const { project, left, right } = fixture();
    const input = inputFor(project, left.id, right.id);
    expect(input).toEqual({
      leftTableId: left.id,
      rightTableId: right.id,
      tableName: "users_orders",
      leftColumnName: "users_id",
      rightColumnName: "orders_id",
    });

    expect(middleTableNames(project, input)).toEqual({
      tableName: "users_orders",
      idColumnName: "id",
      leftColumnName: "users_id",
      rightColumnName: "orders_id",
      uniqueIndexName: "uk_users_orders_users_orders",
      leftForeignKeyName: "fk_users_orders_users",
      rightForeignKeyName: "fk_users_orders_orders",
    });
  });

  it("点击顺序决定左右：反向选择得到 <右>_<左>", () => {
    const { project, left, right } = fixture();
    const input = inputFor(project, right.id, left.id);
    expect(input.tableName).toBe("orders_users");
    expect(input.leftColumnName).toBe("orders_id");
    expect(middleTableNames(project, input)?.leftForeignKeyName).toBe(
      "fk_orders_users_orders",
    );
  });

  it("超长的索引/FK 名截断到 64 并带确定性短 hash", () => {
    const first = "x".repeat(80);
    const second = "y".repeat(80);
    expect(shortenIdentifier(first)).toHaveLength(64);
    expect(shortenIdentifier(first)).toBe(shortenIdentifier(first));
    expect(shortenIdentifier(first)).not.toBe(shortenIdentifier(second));

    const left = makeTable("t-long-left", "a".repeat(24), [
      makeField("f-long-left", "id", { pk: true }),
    ]);
    const right = makeTable("t-long-right", "b".repeat(24), [
      makeField("f-long-right", "id", { pk: true }),
    ]);
    const project: Project = {
      schemaVersion: 0,
      name: "p",
      tables: [left, right],
      relations: [],
    };
    const input = inputFor(project, left.id, right.id);
    expect(input.tableName.length).toBeLessThanOrEqual(64);
    const names = middleTableNames(project, input);
    expect(names?.uniqueIndexName.length).toBeLessThanOrEqual(64);
    expect(names?.leftForeignKeyName.length).toBeLessThanOrEqual(64);
    expect(names?.rightForeignKeyName.length).toBeLessThanOrEqual(64);
    expect(names?.uniqueIndexName).not.toBe(names?.leftForeignKeyName);
  });

  it("表名超过 64 字符时禁用，不能创建", () => {
    const { project, left, right } = fixture();
    const input: MiddleTableInput = {
      ...inputFor(project, left.id, right.id),
      tableName: "t".repeat(65),
    };
    expect(describeMiddleTableError(project, input)).toContain("64");
    expect(addMiddleTable(project, input).project).toBe(project);
  });
});

describe("一键中间表：模型产物", () => {
  it("复制两侧主键类型（含 unsigned/长度/小数位），建唯一索引与 CASCADE 关系", () => {
    const { project, left } = fixture();
    const decimalRight = makeTable("t-decimal", "payments", [
      makeField("f-payments-id", "id", {
        pk: true,
        notNull: true,
        type: "DECIMAL",
        len: 12,
        scale: 2,
      }),
    ]);
    const base: Project = {
      ...project,
      tables: [...project.tables, decimalRight],
    };

    const result = addMiddleTable(base, inputFor(base, left.id, decimalRight.id));
    expect(result.error).toBeNull();
    const table = result.table;
    expect(table).not.toBeNull();
    if (!table) {
      return;
    }

    expect(table.name).toBe("users_payments");
    expect(table.fields.map((field) => field.name)).toEqual([
      "id",
      "users_id",
      "payments_id",
    ]);

    const [idField, userId, paymentId] = table.fields;
    expect(idField).toMatchObject({ type: "INT", pk: true, autoInc: true, notNull: true });
    expect(userId).toMatchObject({ type: "INT", unsigned: true, notNull: true });
    expect(paymentId).toMatchObject({
      type: "DECIMAL",
      len: 12,
      scale: 2,
      notNull: true,
    });

    expect(table.indexes).toHaveLength(1);
    expect(table.indexes[0]).toMatchObject({
      name: "uk_users_payments_users_payments",
      unique: true,
      type: "BTREE",
    });
    expect(table.indexes[0].columns.map((column) => column.fieldId)).toEqual([
      userId.id,
      paymentId.id,
    ]);

    expect(result.project.relations).toHaveLength(2);
    const [leftRelation, rightRelation] = result.project.relations;
    expect(leftRelation).toMatchObject({
      childTable: table.id,
      childField: userId.id,
      parentTable: left.id,
      parentField: "f-users-id",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    });
    expect(rightRelation).toMatchObject({
      childTable: table.id,
      childField: paymentId.id,
      parentTable: decimalRight.id,
      parentField: "f-payments-id",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    });
  });

  it("创建后可被项目校验接受（无断引用/重复 ID）", () => {
    // schema 要求 UUID，使用真实 factory 生成 ID 才能过 parseProject。
    const left = createTable({ name: "users" });
    left.fields = [
      { ...createField({ name: "id", pk: true, notNull: true, autoInc: true }), unsigned: true },
    ];
    const right = createTable({ name: "orders" });
    right.fields = [createField({ name: "id", pk: true, notNull: true, type: "BIGINT" })];
    const project: Project = {
      schemaVersion: 0,
      name: "p",
      tables: [left, right],
      relations: [],
    };

    const result = addMiddleTable(project, inputFor(project, left.id, right.id));
    const table = result.table;
    expect(table).not.toBeNull();
    expect(result.project.tables.map((candidate) => candidate.name)).toEqual([
      "users",
      "orders",
      "users_orders",
    ]);
    const child = result.project.tables.find((candidate) => candidate.id === table?.id);
    expect(child?.fields).toHaveLength(3);
    expect(result.project.relations.every((relation) => relation.childTable === table?.id)).toBe(
      true,
    );

    const parsed = parseProject(serializeProject(result.project));
    expect(parsed.tables.map((candidate) => candidate.name)).toContain("users_orders");
    expect(parsed.relations).toHaveLength(2);
  });
});

describe("一键中间表：拦截规则", () => {
  it("同一张表选两次（自引用）被拒绝", () => {
    const { project, left } = fixture();
    const input = inputFor(project, left.id, left.id);
    expect(describeMiddleTableError(project, input)).toContain("同一张表");
    expect(addMiddleTable(project, input).project).toBe(project);
  });

  it("重复点击：同名中间表已存在时拒绝，且不再追加", () => {
    const { project, left, right } = fixture();
    const input = inputFor(project, left.id, right.id);
    const first = addMiddleTable(project, input);
    expect(first.error).toBeNull();

    const second = addMiddleTable(first.project, input);
    expect(second.error).toContain("重复");
    expect(second.project).toBe(first.project);
    expect(second.project.tables).toHaveLength(3);
    expect(second.project.relations).toHaveLength(2);
  });

  it("与现有表同名（大小写不敏感）时禁用", () => {
    const { project, left, right } = fixture();
    const existing = makeTable("t-existing", "USERS_ORDERS", [
      makeField("f-existing", "id", { pk: true }),
    ]);
    const withExisting: Project = {
      ...project,
      tables: [...project.tables, existing],
    };
    const input = inputFor(withExisting, left.id, right.id);
    expect(describeMiddleTableError(withExisting, input)).toContain("重复");
    expect(addMiddleTable(withExisting, input).project).toBe(withExisting);
  });

  it("任一侧没有主键时禁用", () => {
    const { project, left, right } = fixture();
    const noPk = makeTable("t-nopk", "logs", [makeField("f-logs", "msg")]);
    const base: Project = { ...project, tables: [...project.tables, noPk] };
    expect(
      describeMiddleTableError(base, inputFor(base, left.id, noPk.id)),
    ).toContain("没有主键");
    expect(
      describeMiddleTableError(base, inputFor(base, noPk.id, right.id)),
    ).toContain("没有主键");
    expect(addMiddleTable(base, inputFor(base, left.id, noPk.id)).project).toBe(base);
  });

  it("任一侧是复合主键时禁用", () => {
    const { project, left } = fixture();
    const composite = makeTable("t-composite", "links", [
      makeField("f-link-a", "a", { pk: true }),
      makeField("f-link-b", "b", { pk: true }),
    ]);
    const base: Project = { ...project, tables: [...project.tables, composite] };
    expect(
      describeMiddleTableError(base, inputFor(base, left.id, composite.id)),
    ).toContain("复合主键");
    expect(
      describeMiddleTableError(base, inputFor(base, composite.id, left.id)),
    ).toContain("复合主键");
    expect(
      addMiddleTable(base, inputFor(base, left.id, composite.id)).project,
    ).toBe(base);
  });

  it("可改表名/列名；与 id 列或彼此重名时禁用", () => {
    const { project, left, right } = fixture();
    const input = inputFor(project, left.id, right.id);

    const renamed = {
      ...input,
      tableName: "user_order_links",
      leftColumnName: "user_ref",
      rightColumnName: "order_ref",
    };
    expect(describeMiddleTableError(project, renamed)).toBeNull();
    const result = addMiddleTable(project, renamed);
    expect(result.table?.name).toBe("user_order_links");
    expect(result.table?.fields.map((field) => field.name)).toEqual([
      "id",
      "user_ref",
      "order_ref",
    ]);
    expect(result.table?.indexes[0].name).toBe(
      "uk_user_order_links_users_orders",
    );

    expect(
      describeMiddleTableError(project, { ...input, leftColumnName: "ID" }),
    ).toContain("重复");
    expect(
      describeMiddleTableError(project, {
        ...input,
        leftColumnName: "same_ref",
        rightColumnName: "SAME_REF",
      }),
    ).toContain("重复");
    expect(
      describeMiddleTableError(project, { ...input, tableName: " " }),
    ).toContain("不能为空");
  });
});
