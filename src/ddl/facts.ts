import type { Field, Project } from "../model/types";
import { primaryKeyFields } from "../model/relations";
import { foreignKeyNames, tableDdlPlan } from "./ddl";
import { isTimeType, renderColumnType } from "./sql";

/**
 * 期望 schema 事实：供 scripts/verify-ddl 与 information_schema 比对。
 * 与 DDL 生成共用类型渲染、外键命名与外键索引计划，避免第二套规则。
 */

export interface ColumnFact {
  name: string;
  type: string;
  nullable: "YES" | "NO";
  default: string | null;
  extra: string;
  charset: string | null;
  collation: string | null;
  comment: string;
}

export interface IndexFact {
  name: string;
  unique: boolean;
  type: "BTREE" | "FULLTEXT" | "SPATIAL";
  columns: { name: string; prefix: number | null }[];
}

export interface ForeignKeyFact {
  name: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
  onDelete: string;
  onUpdate: string;
}

export interface TableFact {
  engine: "InnoDB";
  collation: "utf8mb4_0900_ai_ci";
  comment: string;
  columns: ColumnFact[];
  indexes: IndexFact[];
  foreignKeys: ForeignKeyFact[];
}

export type SchemaFacts = Record<string, TableFact>;

const TEXT_TYPES = new Set([
  "CHAR",
  "VARCHAR",
  "TINYTEXT",
  "TEXT",
  "MEDIUMTEXT",
  "LONGTEXT",
  "ENUM",
  "SET",
]);

/** MySQL 会把类型名转小写，但保留 ENUM/SET 值的原始大小写。 */
export function mysqlColumnType(field: Field): string {
  return renderColumnType(field).replace(/^[A-Z0-9]+/, (match) => match.toLowerCase());
}

function describedDefault(field: Field): string | null {
  if (field.default === undefined || field.default === null || field.default === "") {
    return null;
  }
  const value = String(field.default);
  // DECIMAL 默认值由 MySQL 按小数位补齐：0 → 0.00。
  if (field.type === "DECIMAL" && field.defaultKind !== "expression") {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      return numeric.toFixed(field.scale ?? 0);
    }
  }
  if (field.defaultKind === "string") {
    return value;
  }
  if (field.defaultKind === "number") {
    return value;
  }
  if (value.toUpperCase() === "NULL") {
    return null;
  }
  // MySQL 9.7 把 (CURRENT_DATE)/(CURRENT_TIME) 归一为 curdate()/curtime()。
  if (field.type === "DATE") {
    return "curdate()";
  }
  if (field.type === "TIME") {
    return "curtime()";
  }
  const timestamp = /^CURRENT_TIMESTAMP(?:\([0-6]\))?$/i.exec(value);
  return timestamp ? value.toUpperCase() : value;
}

function describedExtra(field: Field): string {
  if (field.autoInc) {
    return "auto_increment";
  }
  if (
    isTimeType(field.type) &&
    field.defaultKind === "expression" &&
    field.default !== undefined &&
    field.default !== null &&
    String(field.default).toUpperCase() !== "NULL"
  ) {
    return "DEFAULT_GENERATED";
  }
  return "";
}

function expectedIndexes(
  project: Project,
  table: Project["tables"][number],
  fkNames: Map<string, string>,
): IndexFact[] {
  const indexes: IndexFact[] = [];
  const pk = primaryKeyFields(table);
  if (pk.length > 0) {
    indexes.push({
      name: "PRIMARY",
      unique: true,
      type: "BTREE",
      columns: pk.map((field) => ({ name: field.name, prefix: null })),
    });
  }

  for (const index of table.indexes) {
    indexes.push({
      name: index.name,
      unique: index.unique,
      type: index.type ?? "BTREE",
      columns: index.columns.map((column) => {
        const field = table.fields.find((candidate) => candidate.id === column.fieldId);
        return {
          name: field?.name ?? "?",
          // MySQL 为 SPATIAL 索引记录内部 32 字节前缀（SRID）。
          prefix: (index.type ?? "BTREE") === "SPATIAL" ? 32 : (column.prefixLength ?? null),
        };
      }),
    });
  }

  const plan = tableDdlPlan(project, table, fkNames);
  for (const extra of plan.extraIndexes) {
    const field = table.fields.find((candidate) => candidate.id === extra.fieldId);
    indexes.push({
      name: extra.name,
      unique: false,
      type: "BTREE",
      columns: [{ name: field?.name ?? "?", prefix: null }],
    });
  }

  return indexes.sort((left, right) => left.name.localeCompare(right.name));
}

function expectedForeignKeys(
  project: Project,
  table: Project["tables"][number],
  fkNames: Map<string, string>,
): ForeignKeyFact[] {
  const byId = new Map(project.tables.map((candidate) => [candidate.id, candidate]));
  return project.relations
    .filter((relation) => relation.childTable === table.id)
    .map((relation) => {
      const childField = table.fields.find(
        (field) => field.id === relation.childField,
      );
      const parent = byId.get(relation.parentTable);
      const parentField = parent?.fields.find(
        (field) => field.id === relation.parentField,
      );
      return {
        name: fkNames.get(relation.id) ?? "",
        columns: [childField?.name ?? "?"],
        refTable: parent?.name ?? "?",
        refColumns: [parentField?.name ?? "?"],
        onDelete: relation.onDelete,
        onUpdate: relation.onUpdate,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function expectedSchemaFacts(project: Project): SchemaFacts {
  const fkNames = foreignKeyNames(project);
  const facts: SchemaFacts = {};

  for (const table of [...project.tables].sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    facts[table.name] = {
      engine: "InnoDB",
      collation: "utf8mb4_0900_ai_ci",
      comment: table.comment,
      columns: table.fields.map((field) => {
        const charset = TEXT_TYPES.has(field.type)
          ? { charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci" }
          : { charset: null, collation: null };
        return {
          name: field.name,
          type: mysqlColumnType(field),
          // MySQL 的 PRIMARY KEY 隐含 NOT NULL，即使模型只勾了主键。
          nullable: field.notNull || field.autoInc || field.pk ? "NO" : "YES",
          default: describedDefault(field),
          extra: describedExtra(field),
          ...charset,
          comment: field.comment ?? "",
        };
      }),
      indexes: expectedIndexes(project, table, fkNames),
      foreignKeys: expectedForeignKeys(project, table, fkNames),
    };
  }

  return facts;
}
