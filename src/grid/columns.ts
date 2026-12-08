export type GridColumnKey =
  | "name"
  | "type"
  | "len"
  | "unsigned"
  | "notNull"
  | "pk"
  | "autoInc"
  | "default"
  | "enumValues"
  | "comment"
  | "actions";

export interface GridColumn {
  key: GridColumnKey;
  label: string;
  width: number;
}

/** 列顺序也是 TSV 粘贴的列对齐顺序。 */
export const GRID_COLUMNS: readonly GridColumn[] = [
  { key: "name", label: "名称", width: 150 },
  { key: "type", label: "类型", width: 130 },
  { key: "len", label: "长度/精度", width: 110 },
  { key: "unsigned", label: "无符号", width: 62 },
  { key: "notNull", label: "非空", width: 52 },
  { key: "pk", label: "主键", width: 52 },
  { key: "autoInc", label: "自增", width: 52 },
  { key: "default", label: "默认值", width: 140 },
  { key: "enumValues", label: "ENUM/SET 值", width: 92 },
  { key: "comment", label: "注释", width: 160 },
  { key: "actions", label: "操作", width: 58 },
];

export function columnIndexOf(key: GridColumnKey): number {
  return GRID_COLUMNS.findIndex((column) => column.key === key);
}
