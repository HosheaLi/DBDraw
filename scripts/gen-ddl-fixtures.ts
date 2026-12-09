/**
 * 生成 DDL 黄金文件用的模型 fixture（固定 ID，产物入库）。
 * 运行：node scripts/gen-ddl-fixtures.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = join(root, "fixtures", "ddl");
mkdirSync(outputDir, { recursive: true });

const SCHEMA_VERSION = 1;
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
  default?: string | number;
  defaultKind: "string" | "number" | "expression";
  comment: string;
  enumValues?: string[];
}

interface Index {
  id: string;
  name: string;
  columns: { fieldId: string; prefixLength?: number }[];
  unique: boolean;
  type: "BTREE" | "FULLTEXT" | "SPATIAL";
}

interface Table {
  id: string;
  name: string;
  comment: string;
  x: number;
  y: number;
  fields: Field[];
  indexes: Index[];
}

interface Relation {
  id: string;
  childTable: string;
  childField: string;
  parentTable: string;
  parentField: string;
  onDelete: string;
  onUpdate: string;
}

function field(
  name: string,
  type: string,
  patch: Partial<Omit<Field, "id" | "name" | "type">> = {},
): Field {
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

function index(
  name: string,
  columns: { fieldId: string; prefixLength?: number }[],
  patch: Partial<Omit<Index, "id" | "name" | "columns">> = {},
): Index {
  return { id: nextId(), name, columns, unique: false, type: "BTREE", ...patch };
}

function table(
  name: string,
  fields: Field[],
  indexes: Index[] = [],
  comment = "",
): Table {
  return { id: nextId(), name, comment, x: 0, y: 0, fields, indexes };
}

function relation(
  child: Table,
  childField: Field,
  parent: Table,
  parentField: Field,
  onDelete: "RESTRICT" | "CASCADE" | "SET NULL" | "NO ACTION",
  onUpdate: "RESTRICT" | "CASCADE" | "SET NULL" | "NO ACTION",
): Relation {
  return {
    id: nextId(),
    childTable: child.id,
    childField: childField.id,
    parentTable: parent.id,
    parentField: parentField.id,
    onDelete,
    onUpdate,
  };
}

function project(name: string, tables: Table[], relations: Relation[]) {
  return { schemaVersion: SCHEMA_VERSION, name, tables, relations };
}

function write(name: string, value: unknown): void {
  writeFileSync(join(outputDir, name), `${JSON.stringify(value, null, 2)}\n`);
}

// 1) 全类型与默认值
const allTypesVarchar = field("varchar_col", "VARCHAR", {
  len: 255,
  notNull: true,
  default: "O'Reilly\\path",
  defaultKind: "string",
});
const allTypesLongtext = field("longtext_col", "LONGTEXT");
const allTypesText = field("text_col", "TEXT");
const allTypesGeometry = field("geometry_col", "GEOMETRY", { notNull: true });

const allTypes = table(
  "all_types",
  [
    field("id", "INT", {
      pk: true,
      notNull: true,
      autoInc: true,
      unsigned: true,
    }),
    field("boolean_col", "BOOLEAN", {
      notNull: true,
      default: 1,
      defaultKind: "number",
    }),
    field("tinyint_col", "TINYINT", { notNull: true, default: 0, defaultKind: "number" }),
    field("smallint_col", "SMALLINT", {
      unsigned: true,
      default: 10,
      defaultKind: "number",
    }),
    field("mediumint_col", "MEDIUMINT"),
    field("int_col", "INT"),
    field("bigint_col", "BIGINT", {
      unsigned: true,
      default: 0,
      defaultKind: "number",
    }),
    field("decimal_col", "DECIMAL", {
      len: 12,
      scale: 2,
      notNull: true,
      default: 3.14,
      defaultKind: "number",
    }),
    field("float_col", "FLOAT", { default: 1.5, defaultKind: "number" }),
    field("double_col", "DOUBLE"),
    field("bit1_col", "BIT", { default: "b'1'", defaultKind: "expression" }),
    field("bit8_col", "BIT", { len: 8 }),
    field("char_col", "CHAR", { len: 10, default: "x", defaultKind: "string" }),
    allTypesVarchar,
    field("binary_col", "BINARY", { len: 16 }),
    field("varbinary_col", "VARBINARY", { len: 64 }),
    field("tinytext_col", "TINYTEXT"),
    allTypesText,
    field("mediumtext_col", "MEDIUMTEXT"),
    allTypesLongtext,
    field("tinyblob_col", "TINYBLOB"),
    field("blob_col", "BLOB"),
    field("mediumblob_col", "MEDIUMBLOB"),
    field("longblob_col", "LONGBLOB"),
    field("date_col", "DATE", {
      default: "CURRENT_DATE",
      defaultKind: "expression",
    }),
    field("datetime_col", "DATETIME", {
      len: 3,
      default: "CURRENT_TIMESTAMP(3)",
      defaultKind: "expression",
    }),
    field("timestamp_col", "TIMESTAMP", {
      default: "CURRENT_TIMESTAMP",
      defaultKind: "expression",
    }),
    field("time_col", "TIME", { len: 2 }),
    field("year_col", "YEAR", { default: 2024, defaultKind: "number" }),
    field("enum_col", "ENUM", {
      enumValues: ["pending", "done"],
      notNull: true,
      default: "pending",
      defaultKind: "string",
    }),
    field("set_col", "SET", {
      enumValues: ["a", "b"],
      default: "a",
      defaultKind: "string",
    }),
    field("json_col", "JSON"),
    allTypesGeometry,
  ],
  [
    index("uk_all_types_varchar", [{ fieldId: allTypesVarchar.id }], { unique: true }),
    index("ft_all_types_text", [{ fieldId: allTypesText.id }], { type: "FULLTEXT" }),
    index("sp_all_types_geometry", [{ fieldId: allTypesGeometry.id }], {
      type: "SPATIAL",
    }),
    index("idx_all_types_longtext", [
      { fieldId: allTypesLongtext.id, prefixLength: 32 },
    ]),
  ],
  "全类型覆盖",
);

// 2) 关系、拓扑与级联
const usersId = field("id", "INT", {
  pk: true,
  notNull: true,
  autoInc: true,
  unsigned: true,
});
const usersEmail = field("email", "VARCHAR", { len: 128, notNull: true });
const users = table(
  "users",
  [
    usersId,
    field("name", "VARCHAR", { len: 64, notNull: true }),
    usersEmail,
  ],
  [index("uk_users_email", [{ fieldId: usersEmail.id }], { unique: true })],
);

const ordersId = field("id", "BIGINT", {
  pk: true,
  notNull: true,
  autoInc: true,
  unsigned: true,
});
const ordersUser = field("user_id", "INT", { unsigned: true, notNull: true });
const ordersStatus = field("status", "ENUM", {
  enumValues: ["new", "paid"],
  notNull: true,
  default: "new",
  defaultKind: "string",
});
const orders = table(
  "orders",
  [
    ordersId,
    ordersUser,
    ordersStatus,
    field("total", "DECIMAL", {
      len: 10,
      scale: 2,
      notNull: true,
      default: 0,
      defaultKind: "number",
    }),
  ],
  [index("idx_orders_status", [{ fieldId: ordersStatus.id }])],
  "订单",
);

const itemsId = field("id", "INT", { pk: true, notNull: true, autoInc: true });
const itemsOrder = field("order_id", "BIGINT", { unsigned: true, notNull: true });
const items = table(
  "order_items",
  [
    itemsId,
    itemsOrder,
    field("sku", "VARCHAR", { len: 64 }),
    field("qty", "INT", { notNull: true, default: 1, defaultKind: "number" }),
  ],
  [],
);

const categoriesId = field("id", "INT", { pk: true, notNull: true, autoInc: true });
const categoriesParent = field("parent_id", "INT");
const categories = table(
  "categories",
  [categoriesId, categoriesParent, field("name", "VARCHAR", { len: 64, notNull: true })],
  [index("idx_categories_parent", [{ fieldId: categoriesParent.id }])],
);

const tagsId = field("id", "INT", { pk: true, notNull: true, autoInc: true });
const tagsName = field("name", "VARCHAR", { len: 64, notNull: true });
const tags = table(
  "tags",
  [tagsId, tagsName],
  [index("uk_tags_name", [{ fieldId: tagsName.id }], { unique: true })],
);

const relations = [
  relation(orders, ordersUser, users, usersId, "RESTRICT", "RESTRICT"),
  relation(items, itemsOrder, orders, ordersId, "CASCADE", "CASCADE"),
  relation(categories, categoriesParent, categories, categoriesId, "SET NULL", "CASCADE"),
];

write(
  "relations.erd.json",
  project("关系与级联", [orders, items, categories, tags, users], relations),
);

// 3) 中间表
const studentsId = field("id", "INT", {
  pk: true,
  notNull: true,
  autoInc: true,
  unsigned: true,
});
const students = table(
  "students",
  [studentsId, field("name", "VARCHAR", { len: 64, notNull: true })],
);
const coursesId = field("id", "BIGINT", {
  pk: true,
  notNull: true,
  autoInc: true,
});
const courses = table(
  "courses",
  [coursesId, field("title", "VARCHAR", { len: 120, notNull: true })],
);
const enrollmentsId = field("id", "INT", {
  pk: true,
  notNull: true,
  autoInc: true,
});
const enrollmentsStudent = field("students_id", "INT", {
  unsigned: true,
  notNull: true,
});
const enrollmentsCourse = field("courses_id", "BIGINT", { notNull: true });

const enrollments = table(
  "enrollments",
  [enrollmentsId, enrollmentsStudent, enrollmentsCourse],
  [
    index(
      "uk_enrollments_students_courses",
      [{ fieldId: enrollmentsStudent.id }, { fieldId: enrollmentsCourse.id }],
      { unique: true },
    ),
  ],
);

write(
  "middle-table.erd.json",
  project("中间表", [enrollments, students, courses], [
    relation(
      enrollments,
      enrollmentsStudent,
      students,
      studentsId,
      "CASCADE",
      "CASCADE",
    ),
    relation(
      enrollments,
      enrollmentsCourse,
      courses,
      coursesId,
      "CASCADE",
      "CASCADE",
    ),
  ]),
);

// 4) 全类型表单独一条记录，便于 verify 顺序
write("types.erd.json", project("全类型", [allTypes], []));

console.log("fixtures/ddl 已生成");
