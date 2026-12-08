import { describe, expect, it } from "vitest";

import { createField, createTable } from "./factory";
import {
  addRelation,
  describeRelationError,
  isReferentialActionAllowed,
  primaryKeyFields,
  relationFieldName,
  removeRelation,
} from "./relations";
import { removeField, removeTable } from "./tableOps";
import type { Field, Project, Relation, Table } from "./types";

function makeField(id: string, name: string, patch: Partial<Field> = {}): Field {
  return { ...createField({ name, type: "INT" }), id, ...patch };
}

function makeTable(id: string, name: string, fields: Field[]): Table {
  return { ...createTable({ name }), id, fields };
}

interface Fixture {
  project: Project;
  parent: Table;
  child: Table;
  parentKey: Field;
  childKey: Field;
}

function fixture(): Fixture {
  const parentKey = makeField("f-parent-id", "id", {
    pk: true,
    notNull: true,
    autoInc: true,
    unsigned: true,
  });
  const childKey = makeField("f-child-id", "id", { pk: true, notNull: true });
  const parent = makeTable("t-parent", "parent", [parentKey]);
  const child = makeTable("t-child", "child", [childKey]);
  return {
    project: { schemaVersion: 0, name: "p", tables: [parent, child], relations: [] },
    parent,
    child,
    parentKey,
    childKey,
  };
}

function relationOf(project: Project): Relation {
  return project.relations[0];
}

describe("拖拽建关系：方向与命名", () => {
  it("A→B：起点是子表，落点是父表", () => {
    const { project, parent, child } = fixture();
    const result = addRelation(project, child.id, parent.id);

    expect(result.error).toBeNull();
    const relation = relationOf(result.project);
    expect(relation.childTable).toBe(child.id);
    expect(relation.parentTable).toBe(parent.id);
    expect(relation.parentField).toBe("f-parent-id");
    expect(relation.childField).toBe(result.field?.id);
  });

  it("B→A：反向拖拽得到相反方向", () => {
    const { project, parent, child } = fixture();
    const result = addRelation(project, parent.id, child.id);

    const relation = relationOf(result.project);
    expect(relation.childTable).toBe(parent.id);
    expect(relation.parentTable).toBe(child.id);
    const parentAfter = result.project.tables.find((table) => table.id === parent.id);
    expect(parentAfter?.fields.map((field) => field.name)).toEqual(["id", "child_id"]);
  });

  it("外键列名为 <父表>_<主键>，并复制类型（含 unsigned/长度/小数位）", () => {
    const { project, child } = fixture();
    const parentTable = makeTable("t-typed", "decimal_parent", [
      makeField("f-dec", "amount", { pk: true, type: "DECIMAL", len: 12, scale: 2 }),
    ]);
    const next = { ...project, tables: [...project.tables, parentTable] };

    const result = addRelation(next, child.id, parentTable.id);
    const field = result.field;
    expect(field?.name).toBe("decimal_parent_amount");
    expect(field?.type).toBe("DECIMAL");
    expect(field?.len).toBe(12);
    expect(field?.scale).toBe(2);
    expect(field?.notNull).toBe(false);
    expect(field?.pk).toBe(false);

    const unsignedParent = makeTable("t-unsigned", "orders", [
      makeField("f-u", "id", { pk: true, type: "BIGINT", unsigned: true }),
    ]);
    const result2 = addRelation(
      { ...next, tables: [...next.tables, unsignedParent] },
      child.id,
      unsignedParent.id,
    );
    expect(result2.field?.unsigned).toBe(true);
    expect(result2.field?.name).toBe("orders_id");
  });

  it("自引用允许，外键指向本表主键", () => {
    const { project, child, childKey } = fixture();
    const result = addRelation(project, child.id, child.id);

    expect(result.error).toBeNull();
    const relation = relationOf(result.project);
    expect(relation.childTable).toBe(child.id);
    expect(relation.parentTable).toBe(child.id);
    expect(relation.parentField).toBe(childKey.id);
    const childAfter = result.project.tables.find((table) => table.id === child.id);
    expect(childAfter?.fields.map((field) => field.name)).toEqual(["id", "child_id"]);
  });

  it("超长列名截断到 64 个字符", () => {
    const parent = makeTable("t-long", "p".repeat(60), [
      makeField("f-long", "a".repeat(10), { pk: true }),
    ]);
    const name = relationFieldName(parent, parent.fields[0]);
    expect(name).toHaveLength(64);
  });
});

describe("拖拽建关系：拦截规则", () => {
  it("父表没有主键时拒绝", () => {
    const { project, child } = fixture();
    const noPk = makeTable("t-nopk", "no_pk", [makeField("f-x", "x")]);
    const next = { ...project, tables: [...project.tables, noPk] };

    const error = describeRelationError(next, child.id, noPk.id);
    expect(error).toContain("没有主键");
    const result = addRelation(next, child.id, noPk.id);
    expect(result.project).toBe(next);
    expect(result.field).toBeNull();
  });

  it("父表为复合主键时拒绝", () => {
    const { project, child } = fixture();
    const composite = makeTable("t-composite", "composite", [
      makeField("f-c1", "a", { pk: true }),
      makeField("f-c2", "b", { pk: true }),
    ]);
    const next = { ...project, tables: [...project.tables, composite] };

    expect(describeRelationError(next, child.id, composite.id)).toContain("复合主键");
    expect(addRelation(next, child.id, composite.id).project).toBe(next);
  });

  it("重复关系被拦截", () => {
    const { project, parent, child } = fixture();
    const first = addRelation(project, child.id, parent.id);
    const second = addRelation(first.project, child.id, parent.id);

    expect(second.error).toContain("不能重复");
    expect(second.project).toBe(first.project);
    expect(second.project.relations).toHaveLength(1);
  });

  it("子表已有同名列时拒绝，大小写不敏感", () => {
    const { project, child } = fixture();
    const clash = makeField("f-clash", "PARENT_ID");
    const next = {
      ...project,
      tables: project.tables.map((table) =>
        table.id === child.id ? { ...table, fields: [...table.fields, clash] } : table,
      ),
    };

    const error = describeRelationError(next, child.id, "t-parent");
    expect(error).toContain("已有列");
    expect(addRelation(next, child.id, "t-parent").project).toBe(next);
  });

  it("找不到表时拒绝", () => {
    const { project } = fixture();
    expect(describeRelationError(project, "missing", "t-parent")).toBe("找不到表");
  });
});

describe("关系删除与级联", () => {
  it("删除关系会删除对应外键列", () => {
    const { project, parent, child } = fixture();
    const result = addRelation(project, child.id, parent.id);
    const childFieldId = result.field?.id ?? "";
    const next = removeRelation(result.project, relationOf(result.project).id);

    expect(next.relations).toHaveLength(0);
    const childAfter = next.tables.find((table) => table.id === child.id);
    expect(childAfter?.fields.map((field) => field.id)).toEqual(["f-child-id"]);
    expect(childAfter?.fields.some((field) => field.id === childFieldId)).toBe(false);
  });

  it("删除父表后子表不残留孤儿外键列（判据）", () => {
    const { project, parent, child } = fixture();
    const result = addRelation(project, child.id, parent.id);
    const relation = relationOf(result.project);
    const childFieldId = relation.childField;

    const next = removeTable(result.project, parent.id);
    expect(next.tables.map((table) => table.id)).toEqual([child.id]);
    expect(next.relations).toHaveLength(0);
    const childAfter = next.tables[0];
    expect(childAfter.fields.some((field) => field.id === childFieldId)).toBe(false);
    expect(childAfter.fields.map((field) => field.id)).toEqual(["f-child-id"]);
  });

  it("删除父表主键字段会删除子表外键列", () => {
    const { project, parent, child, parentKey } = fixture();
    const result = addRelation(project, child.id, parent.id);
    const childFieldId = relationOf(result.project).childField;

    const next = removeField(result.project, parent.id, parentKey.id);
    const parentAfter = next.tables.find((table) => table.id === parent.id);
    const childAfter = next.tables.find((table) => table.id === child.id);
    expect(parentAfter?.fields).toHaveLength(0);
    expect(childAfter?.fields.some((field) => field.id === childFieldId)).toBe(false);
    expect(next.relations).toHaveLength(0);
  });

  it("外键列仍被其他关系引用时保留", () => {
    const { project, parent, child } = fixture();
    const result = addRelation(project, child.id, parent.id);
    const first = relationOf(result.project);
    // 手工追加第二条关系复用同一外键列（模拟外部文件）。
    const shared: Relation = {
      ...first,
      id: "r-shared",
      parentTable: child.id,
      parentField: "f-child-id",
    };
    const withShared = {
      ...result.project,
      relations: [...result.project.relations, shared],
    };

    const next = removeRelation(withShared, first.id);
    const childAfter = next.tables.find((table) => table.id === child.id);
    expect(childAfter?.fields.some((field) => field.id === first.childField)).toBe(true);
  });

  it("主键列表与 SET NULL 可用性", () => {
    const { project, parent } = fixture();
    expect(primaryKeyFields(parent).map((field) => field.name)).toEqual(["id"]);

    const result = addRelation(project, "t-child", "t-parent");
    const relation = relationOf(result.project);
    expect(isReferentialActionAllowed(result.project, relation, "SET NULL")).toBe(true);
    expect(isReferentialActionAllowed(result.project, relation, "CASCADE")).toBe(true);

    const required = {
      ...result.project,
      tables: result.project.tables.map((table) =>
        table.id === relation.childTable
          ? {
              ...table,
              fields: table.fields.map((field) =>
                field.id === relation.childField ? { ...field, notNull: true } : field,
              ),
            }
          : table,
      ),
    };
    expect(isReferentialActionAllowed(required, relation, "SET NULL")).toBe(false);
  });
});
