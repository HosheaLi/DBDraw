import { getTypeCapability, requiresIndexPrefix, supportsIndexType } from "../ddl/types";
import {
  MAX_FIELD_COMMENT_LENGTH,
  findDuplicateName,
  validateComment,
  validateIdentifier,
} from "../model/identifiers";
import type { Field, Index, IndexType, Project, Table } from "../model/types";

export const NUMBER_LITERAL = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export interface FieldIssues {
  name?: string;
  type?: string;
  len?: string;
  scale?: string;
  unsigned?: string;
  default?: string;
  enumValues?: string;
  autoInc?: string;
  comment?: string;
}

function hasSingleColumnUniqueIndex(table: Table, fieldId: string): boolean {
  return table.indexes.some(
    (index) =>
      index.unique &&
      index.columns.length === 1 &&
      index.columns[0].fieldId === fieldId,
  );
}

function validateLength(field: Field): Pick<FieldIssues, "len" | "scale"> {
  const capability = getTypeCapability(field.type);
  if (!capability) {
    return {};
  }

  const rule = capability.length;
  if (rule.kind === "none") {
    return field.len === undefined ? {} : { len: `${field.type} 不允许长度` };
  }

  if (rule.kind === "precision") {
    if (field.len === undefined) {
      return { len: "DECIMAL 精度必填" };
    }
    if (!Number.isInteger(field.len) || field.len < rule.min || field.len > rule.max) {
      return { len: `DECIMAL 精度必须在 ${rule.min}..${rule.max}` };
    }
    const scale = field.scale ?? 0;
    if (
      !Number.isInteger(scale) ||
      scale < (rule.scaleMin ?? 0) ||
      scale > (rule.scaleMax ?? 30) ||
      scale > field.len
    ) {
      return { scale: "DECIMAL 小数位必须在 0..30 且不超过精度" };
    }
    return {};
  }

  if (rule.kind === "fsp") {
    if (field.len === undefined) {
      return {};
    }
    if (!Number.isInteger(field.len) || field.len < rule.min || field.len > rule.max) {
      return { len: `${field.type} 小数秒精度必须在 ${rule.min}..${rule.max}` };
    }
    return {};
  }

  if (rule.kind === "bit") {
    if (field.len === undefined) {
      return {};
    }
    if (!Number.isInteger(field.len) || field.len < rule.min || field.len > rule.max) {
      return { len: `BIT 位数必须在 ${rule.min}..${rule.max}` };
    }
    return {};
  }

  if (field.len === undefined) {
    return rule.required ? { len: `${field.type} 长度必填` } : {};
  }
  if (!Number.isInteger(field.len) || field.len < rule.min || field.len > rule.max) {
    return { len: `${field.type} 长度必须在 ${rule.min}..${rule.max}` };
  }
  return {};
}

function validateDefault(field: Field): string | undefined {
  const capability = getTypeCapability(field.type);
  if (!capability) {
    return undefined;
  }
  const hasDefault =
    field.default !== undefined && field.default !== null && field.default !== "";
  if (!hasDefault) {
    return undefined;
  }

  if (capability.defaultKinds.length === 0) {
    return `${field.type} 不允许默认值`;
  }
  if (!capability.defaultKinds.includes(field.defaultKind)) {
    return `${field.type} 不支持 ${field.defaultKind} 默认值`;
  }
  if (field.defaultKind === "number") {
    if (typeof field.default === "number") {
      return Number.isFinite(field.default) ? undefined : "数字默认值必须是有限数值";
    }
    return typeof field.default === "string" && NUMBER_LITERAL.test(field.default)
      ? undefined
      : "数字默认值必须是数字字面量";
  }
  return undefined;
}

export function validateEnumValues(field: Field): string | undefined {
  const capability = getTypeCapability(field.type);
  if (!capability?.enumValues) {
    return undefined;
  }
  const rule = capability.enumValues;
  const values = field.enumValues ?? [];
  if (values.length < rule.min) {
    return `${field.type} 至少需要 ${rule.min} 个值`;
  }
  if (values.length > rule.max) {
    return `${field.type} 最多 ${rule.max} 个值`;
  }
  const tooLong = values.findIndex((value) => Array.from(value).length > rule.maxItemLength);
  if (tooLong >= 0) {
    return `第 ${tooLong + 1} 个值超过 ${rule.maxItemLength} 个字符`;
  }
  return undefined;
}

function validateAutoInc(table: Table, field: Field): string | undefined {
  if (!field.autoInc) {
    return undefined;
  }
  const capability = getTypeCapability(field.type);
  if (!capability?.autoInc) {
    return "只有整数类型支持自增";
  }
  if (table.fields.some((candidate) => candidate.id !== field.id && candidate.autoInc)) {
    return "每张表只能有一个自增列";
  }
  if (!field.pk && !hasSingleColumnUniqueIndex(table, field.id)) {
    return "自增列必须是主键或唯一键";
  }
  if (!field.notNull) {
    return "自增列必须非空";
  }
  return undefined;
}

/** 字段规则（PLAN §4/§5.1）。返回空对象表示通过。 */
export function validateField(table: Table, field: Field): FieldIssues {
  const issues: FieldIssues = {};

  const nameIssue = validateIdentifier(field.name, "列名");
  if (nameIssue) {
    issues.name = nameIssue;
  } else {
    const duplicate = findDuplicateName(table.fields, field.name, field.id);
    if (duplicate) {
      issues.name = `列名与「${duplicate.name}」重复（大小写不敏感）`;
    }
  }

  if (!getTypeCapability(field.type)) {
    issues.type = `未知类型 ${field.type}`;
  }

  Object.assign(issues, validateLength(field));

  const capability = getTypeCapability(field.type);
  if (field.unsigned && !capability?.unsigned) {
    issues.unsigned = `${field.type} 不支持无符号`;
  }

  const defaultIssue = validateDefault(field);
  if (defaultIssue) {
    issues.default = defaultIssue;
  }

  const enumIssue = validateEnumValues(field);
  if (enumIssue) {
    issues.enumValues = enumIssue;
  }

  const autoIncIssue = validateAutoInc(table, field);
  if (autoIncIssue) {
    issues.autoInc = autoIncIssue;
  }

  const commentIssue = validateComment(
    field.comment ?? "",
    MAX_FIELD_COMMENT_LENGTH,
    "列注释",
  );
  if (commentIssue) {
    issues.comment = commentIssue;
  }

  return issues;
}

export function fieldHasIssues(issues: FieldIssues): boolean {
  return Object.keys(issues).length > 0;
}

export function validateTableName(
  project: Project,
  table: Table,
  name: string,
): string | null {
  const issue = validateIdentifier(name, "表名");
  if (issue) {
    return issue;
  }
  const duplicate = findDuplicateName(project.tables, name, table.id);
  return duplicate ? `表名与「${duplicate.name}」重复（大小写不敏感）` : null;
}

export interface IndexIssues {
  name?: string;
  columns?: string;
  type?: string;
  unique?: string;
  prefixes?: Record<string, string>;
}

const TEXT_INDEX_FAMILY = new Set([
  "CHAR",
  "VARCHAR",
  "TINYTEXT",
  "TEXT",
  "MEDIUMTEXT",
  "LONGTEXT",
]);

export function validateIndex(table: Table, index: Index): IndexIssues {
  const issues: IndexIssues = {};

  const nameIssue = validateIdentifier(index.name, "索引名");
  if (nameIssue) {
    issues.name = nameIssue;
  } else {
    const duplicate = findDuplicateName(table.indexes, index.name, index.id);
    if (duplicate) {
      issues.name = `索引名与「${duplicate.name}」重复（大小写不敏感）`;
    }
  }

  const indexType: IndexType = index.type ?? "BTREE";
  if (!["BTREE", "FULLTEXT", "SPATIAL"].includes(indexType)) {
    issues.type = `未知索引类型 ${indexType}`;
    return issues;
  }

  if (index.columns.length === 0) {
    issues.columns = "索引至少需要一列";
    return issues;
  }

  const seen = new Set<string>();
  const prefixes: Record<string, string> = {};

  index.columns.forEach((column, position) => {
    const field = table.fields.find((candidate) => candidate.id === column.fieldId);
    if (!field) {
      issues.columns = `索引第 ${position + 1} 列引用了不存在的字段`;
      return;
    }
    if (seen.has(field.id)) {
      issues.columns = `索引列「${field.name}」重复`;
      return;
    }
    seen.add(field.id);

    if (!supportsIndexType(field.type, indexType)) {
      issues.type = `${field.type} 不支持 ${indexType} 索引`;
      return;
    }

    if (indexType === "FULLTEXT" && !TEXT_INDEX_FAMILY.has(field.type)) {
      issues.type = "FULLTEXT 只允许 CHAR/VARCHAR/TEXT 列";
      return;
    }

    if (indexType === "SPATIAL" && !field.notNull) {
      issues.type = "SPATIAL 索引列必须非空";
      return;
    }

    if (requiresIndexPrefix(field.type)) {
      if (indexType === "FULLTEXT") {
        if (column.prefixLength !== undefined) {
          prefixes[field.id] = "FULLTEXT 索引不能指定前缀长度";
        }
        return;
      }
      if (column.prefixLength === undefined) {
        prefixes[field.id] = `${field.type} 列必须指定前缀长度`;
      } else if (
        !Number.isInteger(column.prefixLength) ||
        column.prefixLength < 1 ||
        column.prefixLength > 255
      ) {
        prefixes[field.id] = "前缀长度必须在 1..255";
      }
    } else if (column.prefixLength !== undefined) {
      prefixes[field.id] = "只有 TEXT/BLOB 列支持前缀长度";
    }
  });

  if (Object.keys(prefixes).length > 0) {
    issues.prefixes = prefixes;
  }

  if (index.unique && indexType !== "BTREE") {
    issues.unique = "FULLTEXT/SPATIAL 索引不能唯一";
  }

  return issues;
}

/** ENUM/SET 行内编辑器：每行一个值；逗号、引号、反斜杠都是普通字符。 */
export function parseEnumValues(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines.filter((line) => line.length > 0);
}

export function formatEnumValues(values: readonly string[] | undefined): string {
  return (values ?? []).join("\n");
}
