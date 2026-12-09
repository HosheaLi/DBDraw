/**
 * 生成 Java 代码快照用的命名边界 fixture（固定 ID，产物入库）。
 * 运行：node scripts/gen-java-fixtures.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = join(root, "fixtures", "codegen");
mkdirSync(outputDir, { recursive: true });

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
  defaultKind: string;
  comment: string;
  enumValues?: string[];
}

function field(name: string, type: string, patch: Partial<Omit<Field, "id" | "name" | "type">> = {}): Field {
  return {
    id: nextId(),
    name,
    type,
    notNull: false,
    pk: false,
    autoInc: false,
    defaultKind: "string",
    comment: "",
    ...patch,
  };
}

function table(name: string, fields: Field[], comment = "") {
  return { id: nextId(), name, comment, x: 0, y: 0, fields, indexes: [] };
}

const id = () => field("id", "INT", { pk: true, notNull: true, autoInc: true });

const naming = table(
  "naming_edges",
  [
    id(),
    field("class", "VARCHAR", { len: 20, comment: "关键字 */ <T> &" }),
    field("2fa", "BOOLEAN", { notNull: true }),
    field("getClass", "VARCHAR", { len: 64 }),
    field("serialVersionUID", "BIGINT"),
    field("user_id", "INT"),
    field("订单", "VARCHAR", { len: 10 }),
    field("record", "VARCHAR", { len: 5 }),
  ],
  "命名边界 */ <T> &\n@param 不是标签",
);

const userProfile = table("user_profile", [id()]);
const userProfileCaps = table("UserProfile", [id()]);
const order = table("order", [id(), field("record", "VARCHAR", { len: 10 })]);

const project = {
  schemaVersion: 1,
  name: "Java 命名边界",
  tables: [naming, userProfile, userProfileCaps, order],
  relations: [],
};

writeFileSync(
  join(outputDir, "naming.erd.json"),
  `${JSON.stringify(project, null, 2)}\n`,
);
console.log("fixtures/codegen 已生成");
