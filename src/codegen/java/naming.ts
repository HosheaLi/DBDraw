import { getTypeCapability } from "../../ddl/types";
import type { Field } from "../../model/types";

/** Java 实体命名（PLAN §5.2）：清洗、关键字、冲突。 */

const JAVA_KEYWORDS = new Set([
  "abstract",
  "assert",
  "boolean",
  "break",
  "byte",
  "case",
  "catch",
  "char",
  "class",
  "const",
  "continue",
  "default",
  "do",
  "double",
  "else",
  "enum",
  "extends",
  "final",
  "finally",
  "float",
  "for",
  "goto",
  "if",
  "implements",
  "import",
  "instanceof",
  "int",
  "interface",
  "long",
  "native",
  "new",
  "package",
  "private",
  "protected",
  "public",
  "return",
  "short",
  "static",
  "strictfp",
  "super",
  "switch",
  "synchronized",
  "this",
  "throw",
  "throws",
  "transient",
  "try",
  "void",
  "volatile",
  "while",
  "true",
  "false",
  "null",
  "_",
  "record",
  "sealed",
  "permits",
  "var",
  "yield",
]);

export function isJavaKeyword(name: string): boolean {
  return JAVA_KEYWORDS.has(name);
}

function words(name: string): string[] {
  return name
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function capitalize(word: string): string {
  return word.length === 0 ? word : `${word[0].toUpperCase()}${word.slice(1)}`;
}

function lowerFirst(word: string): string {
  return word.length === 0 ? word : `${word[0].toLowerCase()}${word.slice(1)}`;
}

export function classNameFor(tableName: string): string {
  const name = words(tableName).map(capitalize).join("") || "Table";
  let result = /^\d/.test(name) ? `_${name}` : name;
  if (isJavaKeyword(result)) {
    result = `${result}_`;
  }
  return result;
}

/** 列名 → lowerCamel；数字开头加 _，关键字/保留名追加 _。 */
export function fieldNameFor(columnName: string): string {
  const parts = words(columnName);
  const name = parts.length === 0 ? "field" : parts.map((part, index) => (index === 0 ? lowerFirst(part) : capitalize(part))).join("");
  let result = /^\d/.test(name) ? `_${name}` : name;
  if (isJavaKeyword(result)) {
    result = `${result}_`;
  }
  if (result === "getClass" || result === "serialVersionUID") {
    result = `${result}_`;
  }
  return result;
}

export interface ClassNamePlan {
  className: string;
  tableId: string;
}

/** 表 → 类名；大小写不敏感冲突时追加 `_2`、`_3`。 */
export function planClassNames(
  tables: readonly { id: string; name: string }[],
): ClassNamePlan[] {
  const taken = new Set<string>();
  return tables.map((table) => {
    const base = classNameFor(table.name);
    let candidate = base;
    let index = 2;
    while (taken.has(candidate.toLowerCase())) {
      candidate = `${base}_${index}`;
      index += 1;
    }
    taken.add(candidate.toLowerCase());
    return { className: candidate, tableId: table.id };
  });
}

/** Java 标识符白名单；用于包名与字段/类名最终校验。 */
export const JAVA_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function isValidPackageName(packageName: string): string | null {
  if (packageName.length === 0) {
    return "包名不能为空";
  }
  if (packageName.includes("..")) {
    return "包名不能包含空段";
  }
  for (const segment of packageName.split(".")) {
    if (!JAVA_IDENTIFIER.test(segment)) {
      return `包名段「${segment}」不是合法 Java 标识符`;
    }
    if (isJavaKeyword(segment)) {
      return `包名段「${segment}」是 Java 关键字`;
    }
  }
  return null;
}

/**
 * Java 类型映射（PLAN §5.2）。不直接复用类型矩阵里的展示文案
 * （BIT 的展示文案含说明），按字段能力单独映射。
 */
export function javaTypeFor(field: Field): string {
  const capability = getTypeCapability(field.type);
  if (!capability) {
    return "Object";
  }
  switch (field.type) {
    case "BOOLEAN":
      return "Boolean";
    case "TINYINT":
    case "SMALLINT":
    case "MEDIUMINT":
      return "Integer";
    case "INT":
      return field.unsigned ? "Long" : "Integer";
    case "BIGINT":
      return field.unsigned ? "BigInteger" : "Long";
    case "DECIMAL":
      return "BigDecimal";
    case "FLOAT":
      return "Float";
    case "DOUBLE":
      return "Double";
    case "BIT":
      return (field.len ?? 1) === 1 ? "Boolean" : "byte[]";
    case "CHAR":
    case "VARCHAR":
    case "TINYTEXT":
    case "TEXT":
    case "MEDIUMTEXT":
    case "LONGTEXT":
    case "ENUM":
    case "SET":
    case "JSON":
      return "String";
    case "BINARY":
    case "VARBINARY":
    case "TINYBLOB":
    case "BLOB":
    case "MEDIUMBLOB":
    case "LONGBLOB":
    case "GEOMETRY":
      return "byte[]";
    case "DATE":
      return "LocalDate";
    case "DATETIME":
    case "TIMESTAMP":
      return "LocalDateTime";
    case "TIME":
      return "LocalTime";
    case "YEAR":
      return "Year";
    default:
      return "Object";
  }
}
