import type { Table } from "../model/types";

/** 表名搜索：大小写不敏感包含匹配；空查询返回全部。 */
export function filterTables(tables: readonly Table[], query: string): Table[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return [...tables];
  }
  return tables.filter((table) => table.name.toLowerCase().includes(normalized));
}
