import { getTypeCapability } from "./types";
import { quoteIdentifier } from "../model/identifiers";
import type { Field } from "../model/types";

/** DDL 生成前的模型校验错误；issues 可直接展示给用户。 */
export class DdlError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`模型无法生成 DDL：${issues.length} 个问题`);
    this.name = "DdlError";
    this.issues = issues;
  }
}

/**
 * SQL 字符串字面量（PLAN §5）：`'` → `''`，`\` → `\\`，
 * NUL / `\r` / `\n` / Ctrl-Z 转义；不依赖 NO_BACKSLASH_ESCAPES。
 */
export function quoteSqlString(value: string): string {
  let output = "'";
  for (const char of value) {
    switch (char) {
      case "'":
        output += "''";
        break;
      case "\\":
        output += "\\\\";
        break;
      case "\u0000":
        output += "\\0";
        break;
      case "\r":
        output += "\\r";
        break;
      case "\n":
        output += "\\n";
        break;
      case "\u001a":
        output += "\\Z";
        break;
      default:
        output += char;
    }
  }
  return `${output}'`;
}

export { quoteIdentifier };

export function isTimeType(type: string): boolean {
  return type === "DATE" || type === "DATETIME" || type === "TIMESTAMP" || type === "TIME";
}

/** 表达式默认值按类型族限定（PLAN §5）。合法返回 null。 */
export function validateExpressionDefault(
  field: Field,
  value: string,
): string | null {
  // MySQL 9.7 实测：DATE/TIME 的 CURRENT_* 必须写成 (CURRENT_DATE)/(CURRENT_TIME)，
  // 否则 1064；DATETIME/TIMESTAMP 的 CURRENT_TIMESTAMP 可以不加括号。
  if (field.type === "DATE") {
    return /^CURRENT_DATE$/i.test(value) ? null : "DATE 的表达式默认值只允许 CURRENT_DATE";
  }
  if (field.type === "TIME") {
    return /^CURRENT_TIME$/i.test(value) ? null : "TIME 的表达式默认值只允许 CURRENT_TIME";
  }
  if (field.type === "DATETIME" || field.type === "TIMESTAMP") {
    return /^CURRENT_TIMESTAMP(?:\(([0-6])\))?$/i.test(value)
      ? null
      : `${field.type} 的表达式默认值只允许 CURRENT_TIMESTAMP 或 CURRENT_TIMESTAMP(n)`;
  }
  if (field.type === "BIT") {
    return /^[bB]'[01]'$/.test(value) ? null : "BIT 的表达式默认值只允许 b'0' 或 b'1'";
  }
  return value.toUpperCase() === "NULL" ? null : `${field.type} 的表达式默认值只允许 NULL`;
}

function renderLength(field: Field): string {
  const capability = getTypeCapability(field.type);
  if (!capability) {
    throw new DdlError([`未知类型 ${field.type}`]);
  }
  const rule = capability.length;
  switch (rule.kind) {
    case "none":
      return "";
    case "length":
      return field.len === undefined ? "" : `(${field.len})`;
    case "precision":
      return field.len === undefined ? "" : `(${field.len},${field.scale ?? 0})`;
    case "fsp":
      return field.len === undefined ? "" : `(${field.len})`;
    case "bit":
      return `(${field.len ?? 1})`;
  }
}

/** 逻辑类型 → MySQL 列类型（BOOLEAN 输出 TINYINT，整数不写 display width）。 */
export function renderColumnType(field: Field): string {
  const capability = getTypeCapability(field.type);
  if (!capability) {
    throw new DdlError([`未知类型 ${field.type}`]);
  }
  if (field.type === "BOOLEAN") {
    return "TINYINT";
  }

  let base = field.type;
  if (capability.enumValues) {
    const values = (field.enumValues ?? []).map(quoteSqlString).join(",");
    base = `${base}(${values})`;
  } else {
    base = `${base}${renderLength(field)}`;
  }
  return field.unsigned ? `${base} unsigned` : base;
}

/**
 * 列默认值；无默认值返回 null。字符串/数字/表达式均由 defaultKind 决定，
 * 不根据字面量猜类型。TEXT/BLOB/JSON/GEOMETRY 已在校验层禁止默认值。
 */
export function renderDefaultValue(field: Field): string | null {
  if (field.default === undefined || field.default === null || field.default === "") {
    return null;
  }
  const value = String(field.default);
  switch (field.defaultKind) {
    case "string":
      return quoteSqlString(value);
    case "number":
      return value;
    case "expression":
      if (value.toUpperCase() === "NULL") {
        return "NULL";
      }
      // 实测 MySQL 9.7 只接受带括号的 CURRENT_DATE/CURRENT_TIME 表达式默认值。
      if (field.type === "DATE" || field.type === "TIME") {
        return `(${value})`;
      }
      return value;
  }
}

/** 单列定义（不含 PK/索引子句）。 */
export function renderColumnDefinition(field: Field): string {
  const parts = [quoteIdentifier(field.name), renderColumnType(field)];
  if (field.notNull || field.autoInc) {
    parts.push("NOT NULL");
  }
  const defaultValue = renderDefaultValue(field);
  if (defaultValue !== null) {
    parts.push(`DEFAULT ${defaultValue}`);
  }
  if (field.autoInc) {
    parts.push("AUTO_INCREMENT");
  }
  if (field.comment) {
    parts.push(`COMMENT ${quoteSqlString(field.comment)}`);
  }
  return parts.join(" ");
}
