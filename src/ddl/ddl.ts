import {
  MAX_FIELD_COMMENT_LENGTH,
  MAX_TABLE_COMMENT_LENGTH,
  makeUniqueSqlName,
  quoteIdentifier,
  validateComment,
  validateIdentifier,
} from "../model/identifiers";
import { primaryKeyFields } from "../model/relations";
import type { Index, Project, Relation, Table } from "../model/types";
import { validateField, validateIndex } from "../grid/fieldRules";
import { DdlError, quoteSqlString, renderColumnDefinition, renderColumnType, validateExpressionDefault } from "./sql";

export interface DdlOptions {
  /** 目标库；填了则脚本首行 `USE`。开启 DROP 时必填。 */
  targetDatabase?: string | null;
  includeDrop?: boolean;
}

export interface DdlResult {
  sql: string;
  createOrder: string[];
  dropOrder: string[];
  /** 存在环时为 true，脚本用 FOREIGN_KEY_CHECKS=0 包裹。 */
  foreignKeyChecks: boolean;
}

/** 生成 DDL 前的完整校验；返回空数组表示可以生成。 */
export function collectDdlIssues(project: Project): string[] {
  const issues: string[] = [];
  const names = new Set<string>();

  for (const table of project.tables) {
    const nameIssue = validateIdentifier(table.name, "表名");
    if (nameIssue) {
      issues.push(nameIssue);
    }
    if (names.has(table.name.toLowerCase())) {
      issues.push(`表名「${table.name}」重复（大小写不敏感）`);
    }
    names.add(table.name.toLowerCase());

    const commentIssue = validateComment(
      table.comment,
      MAX_TABLE_COMMENT_LENGTH,
      `表「${table.name}」注释`,
    );
    if (commentIssue) {
      issues.push(commentIssue);
    }
    if (table.fields.length === 0) {
      issues.push(`表「${table.name}」没有任何字段`);
    }

    for (const field of table.fields) {
      const fieldIssues = validateField(table, field);
      for (const [key, message] of Object.entries(fieldIssues)) {
        issues.push(`表「${table.name}」列「${field.name}」 ${key}：${message}`);
      }
      if (
        field.default !== undefined &&
        field.default !== null &&
        field.default !== "" &&
        field.defaultKind === "expression"
      ) {
        const expressionIssue = validateExpressionDefault(field, String(field.default));
        if (expressionIssue) {
          issues.push(`表「${table.name}」列「${field.name}」默认值：${expressionIssue}`);
        }
      }
      const comment = validateComment(
        field.comment ?? "",
        MAX_FIELD_COMMENT_LENGTH,
        `表「${table.name}」列「${field.name}」注释`,
      );
      if (comment) {
        issues.push(comment);
      }
    }

    for (const index of table.indexes) {
      const indexIssues = validateIndex(table, index);
      for (const [key, message] of Object.entries(indexIssues)) {
        issues.push(
          `表「${table.name}」索引「${index.name}」 ${key}：${
            typeof message === "string" ? message : "前缀长度非法"
          }`,
        );
      }
    }
  }

  const tables = new Map(project.tables.map((table) => [table.id, table]));
  for (const relation of project.relations) {
    const child = tables.get(relation.childTable);
    const parent = tables.get(relation.parentTable);
    if (!child || !parent) {
      issues.push(`关系 ${relation.id} 引用了不存在的表`);
      continue;
    }
    const childField = child.fields.find((field) => field.id === relation.childField);
    const parentField = parent.fields.find((field) => field.id === relation.parentField);
    if (!childField || !parentField) {
      issues.push(`关系 ${relation.id} 引用了不存在的字段`);
      continue;
    }
    if (
      renderColumnType(childField).toLowerCase() !==
      renderColumnType(parentField).toLowerCase()
    ) {
      issues.push(
        `关系 ${child.name}.${childField.name} → ${parent.name}.${parentField.name} 两侧类型不一致`,
      );
    }
    if (
      (relation.onDelete === "SET NULL" || relation.onUpdate === "SET NULL") &&
      (childField.notNull || childField.autoInc)
    ) {
      issues.push(
        `关系 ${child.name}.${childField.name} 使用 SET NULL，但外键列不允许 NULL`,
      );
    }
  }

  return issues;
}

/** 父表在前、子表在后的创建顺序；有环时剩余表按项目顺序追加。 */
export function orderTablesForCreate(project: Project): {
  order: Table[];
  cyclic: boolean;
} {
  const tables = project.tables;
  const byId = new Map(tables.map((table) => [table.id, table]));
  const indegree = new Map(tables.map((table) => [table.id, 0]));
  const children = new Map<string, string[]>();

  for (const relation of project.relations) {
    if (relation.childTable === relation.parentTable) {
      continue;
    }
    if (!byId.has(relation.childTable) || !byId.has(relation.parentTable)) {
      continue;
    }
    indegree.set(relation.childTable, (indegree.get(relation.childTable) ?? 0) + 1);
    const list = children.get(relation.parentTable) ?? [];
    list.push(relation.childTable);
    children.set(relation.parentTable, list);
  }

  const queue = tables.filter((table) => (indegree.get(table.id) ?? 0) === 0);
  const order: Table[] = [];
  while (queue.length > 0) {
    const table = queue.shift() as Table;
    order.push(table);
    for (const childId of children.get(table.id) ?? []) {
      const next = (indegree.get(childId) ?? 0) - 1;
      indegree.set(childId, next);
      if (next === 0) {
        const child = byId.get(childId);
        if (child) {
          queue.push(child);
        }
      }
    }
  }

  if (order.length === tables.length) {
    return { order, cyclic: false };
  }
  const ordered = new Set(order.map((table) => table.id));
  return {
    order: [...order, ...tables.filter((table) => !ordered.has(table.id))],
    cyclic: true,
  };
}

function indexIsUsableForForeignKey(index: Index, fieldId: string): boolean {
  const type = index.type ?? "BTREE";
  return (
    type === "BTREE" &&
    index.columns.length > 0 &&
    index.columns[0].fieldId === fieldId
  );
}

/** 关系名：`fk_<child>_<parent>`；同一对表有多条关系时追加 `_1`、`_2`。 */
export function foreignKeyNames(project: Project): Map<string, string> {
  const byId = new Map(project.tables.map((table) => [table.id, table]));
  const groups = new Map<string, Relation[]>();
  for (const relation of project.relations) {
    const key = `${relation.childTable}\u0000${relation.parentTable}`;
    const list = groups.get(key) ?? [];
    list.push(relation);
    groups.set(key, list);
  }

  const taken = new Set<string>();
  const names = new Map<string, string>();
  for (const relation of project.relations) {
    const child = byId.get(relation.childTable);
    const parent = byId.get(relation.parentTable);
    if (!child || !parent) {
      continue;
    }
    const group = groups.get(`${relation.childTable}\u0000${relation.parentTable}`) ?? [];
    const position = group.indexOf(relation);
    const base =
      group.length === 1
        ? `fk_${child.name}_${parent.name}`
        : `fk_${child.name}_${parent.name}_${position + 1}`;
    names.set(relation.id, makeUniqueSqlName(base, taken));
  }
  return names;
}

export interface TableDdlPlan {
  extraIndexes: { name: string; fieldId: string }[];
  foreignKeys: { relation: Relation; name: string }[];
}

export function tableDdlPlan(
  project: Project,
  table: Table,
  fkNames: Map<string, string>,
): TableDdlPlan {
  const takenIndexNames = new Set(table.indexes.map((index) => index.name.toLowerCase()));
  const pkFieldIds = primaryKeyFields(table).map((field) => field.id);
  const fkFieldIds = project.relations
    .filter((relation) => relation.childTable === table.id)
    .map((relation) => relation.childField);

  const extraIndexes: { name: string; fieldId: string }[] = [];
  const covered = new Set<string>();
  for (const fieldId of fkFieldIds) {
    if (covered.has(fieldId)) {
      continue;
    }
    const usable =
      pkFieldIds[0] === fieldId ||
      table.indexes.some((index) => indexIsUsableForForeignKey(index, fieldId));
    if (usable) {
      continue;
    }
    const field = table.fields.find((candidate) => candidate.id === fieldId);
    if (!field) {
      continue;
    }
    const name = makeUniqueSqlName(`idx_${table.name}_${field.name}`, takenIndexNames);
    extraIndexes.push({ name, fieldId });
    covered.add(fieldId);
  }

  const foreignKeys = project.relations
    .filter((relation) => relation.childTable === table.id)
    .map((relation) => ({ relation, name: fkNames.get(relation.id) ?? "" }));

  return { extraIndexes, foreignKeys };
}

function buildCreateTable(
  project: Project,
  table: Table,
  fkNames: Map<string, string>,
): string {
  const byId = new Map(project.tables.map((candidate) => [candidate.id, candidate]));
  const plan = tableDdlPlan(project, table, fkNames);
  const definitions = table.fields.map(renderColumnDefinition);

  const pk = primaryKeyFields(table);
  if (pk.length > 0) {
    definitions.push(`PRIMARY KEY (${pk.map((field) => quoteIdentifier(field.name)).join(", ")})`);
  }

  for (const index of table.indexes) {
    const type = index.type ?? "BTREE";
    const keyword =
      type === "FULLTEXT"
        ? "FULLTEXT KEY"
        : type === "SPATIAL"
          ? "SPATIAL KEY"
          : index.unique
            ? "UNIQUE KEY"
            : "KEY";
    const columns = index.columns
      .map((column) => {
        const field = table.fields.find((candidate) => candidate.id === column.fieldId);
        const name = quoteIdentifier(field?.name ?? "?");
        return column.prefixLength === undefined ? name : `${name}(${column.prefixLength})`;
      })
      .join(", ");
    definitions.push(`${keyword} ${quoteIdentifier(index.name)} (${columns})`);
  }

  for (const extra of plan.extraIndexes) {
    const field = table.fields.find((candidate) => candidate.id === extra.fieldId);
    definitions.push(
      `KEY ${quoteIdentifier(extra.name)} (${quoteIdentifier(field?.name ?? "?")})`,
    );
  }

  for (const { relation, name } of plan.foreignKeys) {
    const field = table.fields.find((candidate) => candidate.id === relation.childField);
    const parent = byId.get(relation.parentTable);
    const parentField = parent?.fields.find(
      (candidate) => candidate.id === relation.parentField,
    );
    if (!field || !parent || !parentField) {
      continue;
    }
    definitions.push(
      `CONSTRAINT ${quoteIdentifier(name)} FOREIGN KEY (${quoteIdentifier(field.name)}) REFERENCES ${quoteIdentifier(parent.name)} (${quoteIdentifier(parentField.name)}) ON DELETE ${relation.onDelete} ON UPDATE ${relation.onUpdate}`,
    );
  }

  const tableComment = table.comment
    ? ` COMMENT=${quoteSqlString(table.comment)}`
    : "";
  return `CREATE TABLE ${quoteIdentifier(table.name)} (\n  ${definitions.join(",\n  ")}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci${tableComment};`;
}

function validateTargetDatabase(target: string): string | null {
  const issue = validateIdentifier(target, "目标库");
  if (issue) {
    return issue;
  }
  return null;
}

/**
 * 生成完整 DDL。表顺序按 FK 依赖拓扑；有环时用 FOREIGN_KEY_CHECKS 包裹。
 * 不写时间戳，保证黄金文件稳定。
 */
export function buildDdl(project: Project, options: DdlOptions = {}): DdlResult {
  const issues = collectDdlIssues(project);
  if (issues.length > 0) {
    throw new DdlError(issues);
  }

  const target = options.targetDatabase?.trim() ?? "";
  if (target) {
    const targetIssue = validateTargetDatabase(target);
    if (targetIssue) {
      throw new DdlError([targetIssue]);
    }
  }
  if (options.includeDrop && !target) {
    throw new DdlError(["开启 DROP 时必须填写目标库"]);
  }

  const { order, cyclic } = orderTablesForCreate(project);
  const fkNames = foreignKeyNames(project);
  const lines: string[] = [];

  if (target) {
    lines.push(`USE ${quoteIdentifier(target)};`, "");
  }
  lines.push(
    "-- 由 DBDraw 生成（MySQL 9）",
    target
      ? `-- 目标库：${target}`
      : "-- 未填写目标库：执行前请先 USE <目标库>;",
    "",
  );

  if (cyclic) {
    lines.push(
      "-- 检测到外键环：临时关闭外键检查",
      "SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS;",
      "SET FOREIGN_KEY_CHECKS=0;",
      "",
    );
  }

  if (options.includeDrop) {
    lines.push("-- DROP（反向拓扑）");
    for (const table of [...order].reverse()) {
      lines.push(`DROP TABLE IF EXISTS ${quoteIdentifier(table.name)};`);
    }
    lines.push("");
  }

  for (const table of order) {
    lines.push(buildCreateTable(project, table, fkNames), "");
  }

  if (cyclic) {
    lines.push("SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS;", "");
  }

  return {
    sql: `${lines.join("\n").replace(/\n+$/, "")}\n`,
    createOrder: order.map((table) => table.name),
    dropOrder: [...order].reverse().map((table) => table.name),
    foreignKeyChecks: cyclic,
  };
}

export interface ExportScope {
  project: Project;
  missingParents: string[];
}

/**
 * 导出范围：tableId 为空表示全部表；否则只导出该表。
 * includeParents 时递归带上被引用的父表；否则返回缺失的父表名，
 * 这些父表对应的外键会被一并省略，导出脚本仍可独立执行。
 */
export function selectExportScope(
  project: Project,
  tableId: string | null,
  includeParents: boolean,
): ExportScope {
  if (!tableId) {
    return { project, missingParents: [] };
  }

  const byId = new Map(project.tables.map((table) => [table.id, table]));
  if (!byId.has(tableId)) {
    return { project: { ...project, tables: [], relations: [] }, missingParents: [] };
  }

  const included = new Set<string>([tableId]);
  if (includeParents) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const relation of project.relations) {
        if (included.has(relation.childTable) && !included.has(relation.parentTable)) {
          included.add(relation.parentTable);
          changed = true;
        }
      }
    }
  }

  const tables = project.tables.filter((table) => included.has(table.id));
  const relations = project.relations.filter(
    (relation) =>
      included.has(relation.childTable) && included.has(relation.parentTable),
  );
  const missing = new Set<string>();
  for (const relation of project.relations) {
    if (included.has(relation.childTable) && !included.has(relation.parentTable)) {
      const parent = byId.get(relation.parentTable);
      if (parent) {
        missing.add(parent.name);
      }
    }
  }

  return {
    project: { ...project, tables, relations },
    missingParents: [...missing],
  };
}
