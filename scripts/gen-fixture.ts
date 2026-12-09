/**
 * 生成 100 表性能 fixture（固定种子，产物入库）。
 * 运行：node scripts/gen-fixture.ts（Node 26 原生剥离 TS 类型）
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SEED = 20261208;
const TABLE_COUNT = 100;
const RELATION_TARGET = 70;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(SEED);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)];

let counter = 1;
function nextId(): string {
  const n = counter++;
  const hex = n.toString(16);
  return `${hex.padStart(8, "0")}-0000-4000-8000-${hex.padStart(12, "0")}`;
}

interface Field {
  id: string;
  name: string;
  type: string;
  len?: number;
  scale?: number;
  unsigned?: boolean;
  notNull: boolean;
  pk: boolean;
  autoInc: boolean;
  defaultKind: "string" | "number" | "expression";
  comment?: string;
}

interface Table {
  id: string;
  name: string;
  comment: string;
  x: number;
  y: number;
  fields: Field[];
  indexes: never[];
}

interface Relation {
  id: string;
  childTable: string;
  childField: string;
  parentTable: string;
  parentField: string;
  onDelete: "RESTRICT" | "CASCADE" | "SET NULL" | "NO ACTION";
  onUpdate: "RESTRICT" | "CASCADE" | "SET NULL" | "NO ACTION";
}

function column(
  name: string,
  type: string,
  options: Partial<Field> = {},
): Field {
  return {
    id: nextId(),
    name,
    type,
    notNull: false,
    pk: false,
    autoInc: false,
    defaultKind: "string",
    ...options,
  };
}

const EXTRA_COLUMNS = [
  () => column("name", "VARCHAR", { len: 120, notNull: true, comment: "名称" }),
  () => column("code", "CHAR", { len: 16, notNull: true, comment: "编码" }),
  () => column("amount", "DECIMAL", { len: 14, scale: 2, comment: "金额" }),
  () => column("quantity", "INT", { unsigned: true, notNull: true }),
  () => column("enabled", "BOOLEAN", { notNull: true }),
  () => column("created_at", "DATETIME", { notNull: true }),
  () => column("updated_at", "TIMESTAMP", { notNull: true }),
  () => column("starts_on", "DATE"),
  () => column("ratio", "DOUBLE"),
  () => column("payload", "JSON"),
  () => column("note", "TEXT"),
  () => column("big_value", "BIGINT", { unsigned: true }),
] as const;

function buildTable(index: number): Table {
  const id = nextId();
  const columns: Field[] = [
    column("id", "INT", {
      unsigned: true,
      notNull: true,
      pk: true,
      autoInc: true,
      comment: "主键",
    }),
  ];
  const used = new Set(["id"]);
  const extraCount = 3 + Math.floor(random() * 4);
  for (let attempt = 0; columns.length < extraCount + 1 && attempt < 30; attempt += 1) {
    const candidate = pick(EXTRA_COLUMNS)();
    if (used.has(candidate.name)) {
      continue;
    }
    used.add(candidate.name);
    columns.push(candidate);
  }
  return {
    id,
    name: `table_${String(index + 1).padStart(3, "0")}`,
    comment: `性能 fixture 表 ${index + 1}`,
    x: (index % 10) * 320,
    y: Math.floor(index / 10) * 300,
    fields: columns,
    indexes: [],
  };
}

function build(): { project: unknown; relationCount: number } {
  const tables: Table[] = Array.from({ length: TABLE_COUNT }, (_, index) =>
    buildTable(index),
  );
  const relations: Relation[] = [];
  const seen = new Set<string>();

  const addRelation = (child: Table, parent: Table, action: Relation["onDelete"]) => {
    const key = `${child.id}->${parent.id}`;
    if (seen.has(key)) {
      return false;
    }
    const parentKey = parent.fields.find((field) => field.pk);
    if (!parentKey) {
      return false;
    }
    const columnName = `${parent.name}_id`.slice(0, 64);
    if (child.fields.some((field) => field.name.toLowerCase() === columnName.toLowerCase())) {
      return false;
    }
    const foreignKey = column(columnName, parentKey.type, {
      unsigned: parentKey.unsigned ?? false,
      notNull: action !== "SET NULL",
      comment: `外键 → ${parent.name}.${parentKey.name}`,
    });
    child.fields.push(foreignKey);
    relations.push({
      id: nextId(),
      childTable: child.id,
      childField: foreignKey.id,
      parentTable: parent.id,
      parentField: parentKey.id,
      onDelete: action,
      onUpdate: "RESTRICT",
    });
    seen.add(key);
    return true;
  };

  // 主干关系：靠后的表引用靠前的表，保证无环。
  for (let index = 1; index < TABLE_COUNT && relations.length < RELATION_TARGET; index += 1) {
    const child = tables[index];
    const parentIndex = Math.floor(random() * index);
    addRelation(child, tables[parentIndex], pick(["RESTRICT", "CASCADE", "NO ACTION"]));
    if (index > 3 && relations.length < RELATION_TARGET && random() < 0.55) {
      const second = Math.floor(random() * index);
      if (second !== parentIndex) {
        addRelation(child, tables[second], "RESTRICT");
      }
    }
  }

  // 自引用：3 张表各加一条 fk，验证画布自环不崩。
  for (const index of [2, 17, 42]) {
    const table = tables[index];
    const key = `${table.name}_parent_id`;
    if (!table.fields.some((field) => field.name === key)) {
      table.fields.push(
        column(key, "INT", { unsigned: true, comment: `自引用 → ${table.name}.id` }),
      );
      relations.push({
        id: nextId(),
        childTable: table.id,
        childField: table.fields[table.fields.length - 1].id,
        parentTable: table.id,
        parentField: table.fields[0].id,
        onDelete: "RESTRICT",
        onUpdate: "RESTRICT",
      });
    }
  }

  return {
    project: { schemaVersion: 1, name: "100 表性能 fixture", tables, relations },
    relationCount: relations.length,
  };
}

const { project, relationCount } = build();
const output = fileURLToPath(new URL("../fixtures/100tables.erd.json", import.meta.url));
writeFileSync(output, `${JSON.stringify(project, null, 2)}\n`, "utf8");
const tableCount = (project as { tables: unknown[] }).tables.length;
console.log(`已生成 ${output}`);
console.log(`表 ${tableCount} · 关系 ${relationCount}`);
