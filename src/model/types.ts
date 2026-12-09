export const CURRENT_SCHEMA_VERSION = 1 as const;

export type SchemaVersion = typeof CURRENT_SCHEMA_VERSION;

export type DefaultKind = "string" | "number" | "expression";

export type ReferentialAction = "RESTRICT" | "CASCADE" | "SET NULL" | "NO ACTION";

export type IndexType = "BTREE" | "FULLTEXT" | "SPATIAL";

export interface Field {
  id: string;
  name: string;
  type: string;
  len?: number;
  scale?: number;
  unsigned?: boolean;
  notNull: boolean;
  pk: boolean;
  autoInc: boolean;
  default?: string | number | null;
  defaultKind: DefaultKind;
  comment?: string;
  enumValues?: string[];
}

export interface IndexColumn {
  fieldId: string;
  prefixLength?: number;
}

export interface Index {
  id: string;
  name: string;
  columns: IndexColumn[];
  unique: boolean;
  type?: IndexType;
}

export interface Table {
  id: string;
  name: string;
  comment: string;
  x: number;
  y: number;
  fields: Field[];
  indexes: Index[];
}

export interface Relation {
  id: string;
  childTable: string;
  childField: string;
  parentTable: string;
  parentField: string;
  onDelete: ReferentialAction;
  onUpdate: ReferentialAction;
}

export interface Project {
  schemaVersion: SchemaVersion;
  name: string;
  tables: Table[];
  relations: Relation[];
}

export interface FileMeta {
  mtimeMs: number;
  size: number;
  hash: string;
}

export interface OpenedProject {
  token: string;
  path: string;
  content: string;
  meta: FileMeta;
}

export interface Draft {
  filePath: string | null;
  baseMtimeMs: number | null;
  baseHash: string | null;
  contentHash: string;
  content: string;
  updatedAtMs: number;
}
