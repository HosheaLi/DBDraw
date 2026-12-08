import type { DefaultKind, Field, Project, Table } from "./types";
import { CURRENT_SCHEMA_VERSION } from "./types";

export function newId(): string {
  return crypto.randomUUID();
}

export function createEmptyProject(name = "未命名项目"): Project {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    name,
    tables: [],
    relations: [],
  };
}

export interface CreateTableOptions {
  name?: string;
  comment?: string;
  x?: number;
  y?: number;
}

export function createTable(options: CreateTableOptions = {}): Table {
  return {
    id: newId(),
    name: options.name ?? "new_table",
    comment: options.comment ?? "",
    x: options.x ?? 0,
    y: options.y ?? 0,
    fields: [],
    indexes: [],
  };
}

export interface CreateFieldOptions {
  name?: string;
  type?: string;
  notNull?: boolean;
  pk?: boolean;
  autoInc?: boolean;
  defaultKind?: DefaultKind;
  comment?: string;
}

export function createField(options: CreateFieldOptions = {}): Field {
  return {
    id: newId(),
    name: options.name ?? "new_column",
    type: options.type ?? "INT",
    notNull: options.notNull ?? false,
    pk: options.pk ?? false,
    autoInc: options.autoInc ?? false,
    defaultKind: options.defaultKind ?? "string",
    comment: options.comment ?? "",
  };
}
