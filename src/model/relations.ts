import { createField, newId } from "./factory";
import { findDuplicateName, identifierLength, MAX_IDENTIFIER_LENGTH } from "./identifiers";
import { removeForeignKeyColumnIfUnused } from "./tableOps";
import type { Field, Project, Relation, Table } from "./types";

/** 关系的引用动作（PLAN §3）；SET NULL 只对可空外键列合法。 */
export const REFERENTIAL_ACTIONS = [
  "RESTRICT",
  "CASCADE",
  "SET NULL",
  "NO ACTION",
] as const;

export function primaryKeyFields(table: Table): Field[] {
  return table.fields.filter((field) => field.pk);
}

/**
 * 复制被引用主键的类型信息（含 unsigned/长度/小数位/枚举值），生成外键列。
 * 中间表与拖拽关系共用，避免类型复制规则分叉。
 */
export function foreignKeyField(
  parentKey: Field,
  name: string,
  notNull = false,
): Field {
  return {
    ...createField({ name, type: parentKey.type, notNull }),
    ...(parentKey.len === undefined ? {} : { len: parentKey.len }),
    ...(parentKey.scale === undefined ? {} : { scale: parentKey.scale }),
    ...(parentKey.unsigned ? { unsigned: true } : {}),
    ...(parentKey.enumValues ? { enumValues: [...parentKey.enumValues] } : {}),
  };
}

/** 子表外键列名：`<父表>_<父主键>`，超过 64 字符截断。 */
export function relationFieldName(parent: Table, parentKey: Field): string {
  const raw = `${parent.name}_${parentKey.name}`;
  if (identifierLength(raw) <= MAX_IDENTIFIER_LENGTH) {
    return raw;
  }
  return Array.from(raw).slice(0, MAX_IDENTIFIER_LENGTH).join("");
}

/**
 * 校验「起点（子表）→ 落点（父表）」能否建关系。
 * 合法返回 null，否则返回可直接展示的原因。
 */
export function describeRelationError(
  project: Project,
  childTableId: string,
  parentTableId: string,
): string | null {
  const child = project.tables.find((table) => table.id === childTableId);
  const parent = project.tables.find((table) => table.id === parentTableId);
  if (!child || !parent) {
    return "找不到表";
  }

  const keys = primaryKeyFields(parent);
  if (keys.length === 0) {
    return `父表「${parent.name}」没有主键，无法建立关系`;
  }
  if (keys.length > 1) {
    return `父表「${parent.name}」是复合主键，无法建立关系`;
  }

  const parentKey = keys[0];
  const duplicate = project.relations.find(
    (relation) =>
      relation.childTable === child.id &&
      relation.parentTable === parent.id &&
      relation.parentField === parentKey.id,
  );
  if (duplicate) {
    return `「${child.name}」已引用「${parent.name}.${parentKey.name}」，不能重复建立`;
  }

  const name = relationFieldName(parent, parentKey);
  const clash = findDuplicateName(child.fields, name);
  if (clash) {
    return `子表已有列「${clash.name}」，请先重命名或删除后再建关系`;
  }

  return null;
}

export interface AddRelationResult {
  project: Project;
  relation: Relation | null;
  field: Field | null;
  error: string | null;
}

/** 复制父表主键类型（含 unsigned/长度/小数位/枚举值），生成子表外键列与关系。 */
export function addRelation(
  project: Project,
  childTableId: string,
  parentTableId: string,
): AddRelationResult {
  const error = describeRelationError(project, childTableId, parentTableId);
  if (error) {
    return { project, relation: null, field: null, error };
  }

  const child = project.tables.find((table) => table.id === childTableId);
  const parent = project.tables.find((table) => table.id === parentTableId);
  const parentKey = parent ? primaryKeyFields(parent)[0] : undefined;
  if (!child || !parent || !parentKey) {
    return { project, relation: null, field: null, error: "找不到表或主键" };
  }

  const field = foreignKeyField(
    parentKey,
    relationFieldName(parent, parentKey),
    false,
  );

  const relation: Relation = {
    id: newId(),
    childTable: child.id,
    childField: field.id,
    parentTable: parent.id,
    parentField: parentKey.id,
    onDelete: "RESTRICT",
    onUpdate: "RESTRICT",
  };

  return {
    project: {
      ...project,
      tables: project.tables.map((table) =>
        table.id === child.id
          ? { ...table, fields: [...table.fields, field] }
          : table,
      ),
      relations: [...project.relations, relation],
    },
    relation,
    field,
    error: null,
  };
}

/**
 * 删除关系；子表外键列在没有其他关系引用时一并删除。
 * 撤销由 store 的快照历史负责。
 */
export function removeRelation(project: Project, relationId: string): Project {
  const relation = project.relations.find((candidate) => candidate.id === relationId);
  if (!relation) {
    return project;
  }

  const remaining: Project = {
    ...project,
    relations: project.relations.filter((candidate) => candidate.id !== relationId),
  };
  return removeForeignKeyColumnIfUnused(remaining, relation);
}

/** SET NULL 要求外键列可空（PLAN §3）。 */
export function isReferentialActionAllowed(
  project: Project,
  relation: Relation,
  action: string,
): boolean {
  if (action !== "SET NULL") {
    return true;
  }
  const child = project.tables.find((table) => table.id === relation.childTable);
  const field = child?.fields.find((candidate) => candidate.id === relation.childField);
  return Boolean(field && !field.notNull);
}
