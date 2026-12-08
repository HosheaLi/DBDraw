/** 标识符与注释规则（PLAN §4：≤64，大小写不敏感唯一；表注释 ≤2048，列注释 ≤1024）。 */

export const MAX_IDENTIFIER_LENGTH = 64;
export const MAX_TABLE_COMMENT_LENGTH = 2048;
export const MAX_FIELD_COMMENT_LENGTH = 1024;

export function identifierLength(name: string): number {
  return Array.from(name).length;
}

/** 返回错误文案；合法返回 null。 */
export function validateIdentifier(name: string, label = "名称"): string | null {
  if (name.trim().length === 0) {
    return `${label}不能为空`;
  }
  if (name.includes("\u0000")) {
    return `${label}不能包含 NUL`;
  }
  if (identifierLength(name) > MAX_IDENTIFIER_LENGTH) {
    return `${label}不能超过 ${MAX_IDENTIFIER_LENGTH} 个字符`;
  }
  return null;
}

export function validateComment(
  comment: string,
  maxLength: number,
  label = "注释",
): string | null {
  if (comment.length > maxLength) {
    return `${label}不能超过 ${maxLength} 个字符`;
  }
  return null;
}

export interface NamedItem {
  id: string;
  name: string;
}

/**
 * 大小写不敏感查重（macOS lower_case_table_names=2）。
 * 传入 currentId 时忽略自身，用于改名。
 */
export function findDuplicateName(
  items: readonly NamedItem[],
  name: string,
  currentId?: string,
): NamedItem | null {
  const normalized = name.toLowerCase();
  return (
    items.find(
      (item) => item.id !== currentId && item.name.toLowerCase() === normalized,
    ) ?? null
  );
}

export function makeUniqueName(base: string, existing: readonly string[]): string {
  const taken = new Set(existing.map((name) => name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  let index = 1;
  while (taken.has(`${base}_${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base}_${index}`;
}

/** SQL 标识符反引号转义：反引号写成两个反引号。 */
export function quoteIdentifier(name: string): string {
  return `\`${name.split("`").join("``")}\``;
}
