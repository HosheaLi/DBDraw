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

/** 生成大小写不敏感唯一的 SQL 名；冲突时追加 `_2`、`_3`… */
export function makeUniqueSqlName(base: string, taken: Set<string>): string {
  let candidate = shortenIdentifier(base);
  let index = 2;
  while (taken.has(candidate.toLowerCase())) {
    candidate = shortenIdentifier(`${base}_${index}`);
    index += 1;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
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
