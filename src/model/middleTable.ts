import { createField, newId } from "./factory";
import {
  findDuplicateName,
  identifierLength,
  MAX_IDENTIFIER_LENGTH,
  validateIdentifier,
} from "./identifiers";
import { foreignKeyField, primaryKeyFields } from "./relations";
import type { Field, Index, Project, Relation, Table } from "./types";

/**
 * 一键中间表（PLAN §4）：两张单主键表 → 关联表（id + 两侧外键 + 唯一索引），
 * 两条外键均 ON DELETE/UPDATE CASCADE。命名与校验都放在这里，UI 只负责展示。
 */

export const MIDDLE_TABLE_ID_COLUMN = "id";

export interface MiddleTableInput {
  leftTableId: string;
  rightTableId: string;
  tableName: string;
  leftColumnName: string;
  rightColumnName: string;
}

export interface MiddleTableNames {
  tableName: string;
  idColumnName: string;
  leftColumnName: string;
  rightColumnName: string;
  uniqueIndexName: string;
  leftForeignKeyName: string;
  rightForeignKeyName: string;
}

export interface AddMiddleTableResult {
  project: Project;
  table: Table | null;
  error: string | null;
}

/** FNV-1a 32 位，用于超长标识符的确定性短 hash。 */
function shortHash(value: string): string {
  let hash = 0x811c9dc5;
  for (const char of value) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * 索引/FK 名 ≤64：超长时保留前 55 个字符 + `_` + 8 位 hash，共 64。
 * 同输入必得同名，避免每次打开文件重新生成出不同名字。
 */
export function shortenIdentifier(value: string): string {
  if (identifierLength(value) <= MAX_IDENTIFIER_LENGTH) {
    return value;
  }
  const chars = Array.from(value);
  return `${chars.slice(0, MAX_IDENTIFIER_LENGTH - 9).join("")}_${shortHash(value)}`;
}

/** 默认命名：表 `<左>_<右>`，列 `<表>_id`；点击顺序决定左右。 */
export function defaultMiddleTableInput(
  project: Project,
  leftTableId: string,
  rightTableId: string,
): MiddleTableInput | null {
  const left = project.tables.find((table) => table.id === leftTableId);
  const right = project.tables.find((table) => table.id === rightTableId);
  if (!left || !right) {
    return null;
  }
  return {
    leftTableId,
    rightTableId,
    tableName: `${left.name}_${right.name}`,
    leftColumnName: `${left.name}_id`,
    rightColumnName: `${right.name}_id`,
  };
}

export function middleTableNames(
  project: Project,
  input: MiddleTableInput,
): MiddleTableNames | null {
  const left = project.tables.find((table) => table.id === input.leftTableId);
  const right = project.tables.find((table) => table.id === input.rightTableId);
  if (!left || !right) {
    return null;
  }
  return {
    tableName: input.tableName,
    idColumnName: MIDDLE_TABLE_ID_COLUMN,
    leftColumnName: input.leftColumnName,
    rightColumnName: input.rightColumnName,
    uniqueIndexName: shortenIdentifier(
      `uk_${input.tableName}_${left.name}_${right.name}`,
    ),
    leftForeignKeyName: shortenIdentifier(`fk_${input.tableName}_${left.name}`),
    rightForeignKeyName: shortenIdentifier(`fk_${input.tableName}_${right.name}`),
  };
}

function singlePrimaryKey(table: Table): Field | null {
  const keys = primaryKeyFields(table);
  return keys.length === 1 ? keys[0] : null;
}

function describeColumnName(
  name: string,
  taken: readonly string[],
): string | null {
  const issue = validateIdentifier(name, "列名");
  if (issue) {
    return issue;
  }
  const duplicate = taken.find(
    (candidate) => candidate.toLowerCase() === name.toLowerCase(),
  );
  return duplicate ? `列名与「${duplicate}」重复（大小写不敏感）` : null;
}

/**
 * 校验能否创建；合法返回 null。任何一条不满足都禁用创建，
 * 而不是创建后再提示（PLAN §4）。
 */
export function describeMiddleTableError(
  project: Project,
  input: MiddleTableInput,
): string | null {
  const left = project.tables.find((table) => table.id === input.leftTableId);
  const right = project.tables.find((table) => table.id === input.rightTableId);
  if (!left || !right) {
    return "找不到表";
  }
  if (left.id === right.id) {
    return "同一张表不能重复选择";
  }

  if (!singlePrimaryKey(left)) {
    return primaryKeyFields(left).length === 0
      ? `「${left.name}」没有主键，无法创建中间表`
      : `「${left.name}」是复合主键，无法创建中间表`;
  }
  if (!singlePrimaryKey(right)) {
    return primaryKeyFields(right).length === 0
      ? `「${right.name}」没有主键，无法创建中间表`
      : `「${right.name}」是复合主键，无法创建中间表`;
  }

  const tableNameIssue = validateIdentifier(input.tableName, "表名");
  if (tableNameIssue) {
    return tableNameIssue;
  }
  const duplicateTable = findDuplicateName(project.tables, input.tableName);
  if (duplicateTable) {
    return `表名与「${duplicateTable.name}」重复（大小写不敏感）`;
  }

  const takenColumns = [MIDDLE_TABLE_ID_COLUMN];
  const leftIssue = describeColumnName(input.leftColumnName, takenColumns);
  if (leftIssue) {
    return leftIssue;
  }
  takenColumns.push(input.leftColumnName);
  const rightIssue = describeColumnName(input.rightColumnName, takenColumns);
  if (rightIssue) {
    return rightIssue;
  }

  const names = middleTableNames(project, input);
  if (!names) {
    return "找不到表";
  }
  if (
    names.leftForeignKeyName.toLowerCase() ===
    names.rightForeignKeyName.toLowerCase()
  ) {
    return "生成的外键名冲突，请修改表名或列名";
  }
  return null;
}

/**
 * 创建中间表与两条外键关系。整次创建只返回一个新 Project，
 * 调用方走一次 updateProject，因此一次操作 = 一条 undo。
 */
export function addMiddleTable(
  project: Project,
  input: MiddleTableInput,
): AddMiddleTableResult {
  const error = describeMiddleTableError(project, input);
  if (error) {
    return { project, table: null, error };
  }

  const left = project.tables.find((table) => table.id === input.leftTableId);
  const right = project.tables.find((table) => table.id === input.rightTableId);
  const leftKey = left ? singlePrimaryKey(left) : null;
  const rightKey = right ? singlePrimaryKey(right) : null;
  const names = middleTableNames(project, input);
  if (!left || !right || !leftKey || !rightKey || !names) {
    return { project, table: null, error: "找不到表或主键" };
  }

  const idField: Field = createField({
    name: names.idColumnName,
    type: "INT",
    pk: true,
    autoInc: true,
    notNull: true,
  });
  // 关联表的两个外键列参与唯一索引，用 NOT NULL 才能约束重复关联行。
  const leftField = foreignKeyField(leftKey, names.leftColumnName, true);
  const rightField = foreignKeyField(rightKey, names.rightColumnName, true);

  const uniqueIndex: Index = {
    id: newId(),
    name: names.uniqueIndexName,
    columns: [{ fieldId: leftField.id }, { fieldId: rightField.id }],
    unique: true,
    type: "BTREE",
  };

  const table: Table = {
    id: newId(),
    name: names.tableName,
    comment: "",
    x: Math.round((left.x + right.x) / 2),
    y: Math.round(Math.max(left.y, right.y) + 280),
    fields: [idField, leftField, rightField],
    indexes: [uniqueIndex],
  };

  const relation = (parent: Table, parentKey: Field, childField: Field): Relation => ({
    id: newId(),
    childTable: table.id,
    childField: childField.id,
    parentTable: parent.id,
    parentField: parentKey.id,
    onDelete: "CASCADE",
    onUpdate: "CASCADE",
  });

  return {
    project: {
      ...project,
      tables: [...project.tables, table],
      relations: [
        ...project.relations,
        relation(left, leftKey, leftField),
        relation(right, rightKey, rightField),
      ],
    },
    table,
    error: null,
  };
}
