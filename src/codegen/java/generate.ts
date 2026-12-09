import { renderColumnType } from "../../ddl/sql";
import { getTypeCapability } from "../../ddl/types";
import type { Field, Project, Table } from "../../model/types";
import {
  fieldNameFor,
  isValidPackageName,
  javaTypeFor,
  planClassNames,
} from "./naming";

export type JavaTemplate = "plain" | "jpa" | "mybatis-plus";

export interface JavaOptions {
  template: JavaTemplate;
  lombok: boolean;
  packageName: string;
}

export interface GeneratedJavaFile {
  className: string;
  fileName: string;
  relativePath: string;
  content: string;
}

export class JavaCodegenError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`无法生成 Java 实体：${issues.length} 个问题`);
    this.name = "JavaCodegenError";
    this.issues = issues;
  }
}

const JPA_COLUMN_DEFINITION_TYPES = new Set([
  "TINYTEXT",
  "TEXT",
  "MEDIUMTEXT",
  "LONGTEXT",
  "JSON",
  "ENUM",
  "SET",
  "GEOMETRY",
]);

const JPA_LENGTH_TYPES = new Set(["CHAR", "VARCHAR", "BINARY", "VARBINARY"]);
const BLOB_TYPES = new Set(["TINYBLOB", "BLOB", "MEDIUMBLOB", "LONGBLOB"]);

function quoteJava(value: string): string {
  return `"${value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")}"`;
}

/** Javadoc 转义（PLAN §5.2）：星号斜杠、行首 @、尖括号与 &。 */
export function escapeJavadoc(comment: string, maxLength = 1000): string {
  // 先截断再转义，避免把 &amp; 之类的实体截成半截。
  const limited = comment.length > maxLength ? `${comment.slice(0, maxLength)}…` : comment;
  return limited
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\//g, "*&#47;")
    .split("\n")
    .map((line) => line.replace(/^(\s*)@/, "$1&#64;"))
    .join("\n");
}

function javadocLines(comment: string | undefined, indent = ""): string[] {
  if (!comment) {
    return [];
  }
  const escaped = escapeJavadoc(comment);
  return [
    `${indent}/**`,
    ...escaped.split("\n").map((line) => `${indent} * ${line}`),
    `${indent} */`,
  ];
}

function accessorLines(fieldName: string, javaType: string): string[] {
  const property = `${fieldName[0].toUpperCase()}${fieldName.slice(1)}`;
  return [
    `    public ${javaType} get${property}() {`,
    `        return ${fieldName};`,
    "    }",
    "",
    `    public void set${property}(${javaType} ${fieldName}) {`,
    `        this.${fieldName} = ${fieldName};`,
    "    }",
  ];
}

function collectJavaTypeImports(javaType: string, imports: Set<string>): void {
  if (javaType === "BigDecimal") {
    imports.add("java.math.BigDecimal");
  } else if (javaType === "BigInteger") {
    imports.add("java.math.BigInteger");
  } else if (javaType === "LocalDate") {
    imports.add("java.time.LocalDate");
  } else if (javaType === "LocalDateTime") {
    imports.add("java.time.LocalDateTime");
  } else if (javaType === "LocalTime") {
    imports.add("java.time.LocalTime");
  } else if (javaType === "Year") {
    imports.add("java.time.Year");
  }
}

function jpaColumnAnnotation(field: Field): string {
  const parts = [`name = ${quoteJava(field.name)}`];
  const notNull = field.notNull || field.autoInc || field.pk;
  parts.push(`nullable = ${notNull ? "false" : "true"}`);
  if (field.len !== undefined && JPA_LENGTH_TYPES.has(field.type)) {
    parts.push(`length = ${field.len}`);
  }
  if (field.type === "DECIMAL" && field.len !== undefined) {
    parts.push(`precision = ${field.len}`, `scale = ${field.scale ?? 0}`);
  }
  if (JPA_COLUMN_DEFINITION_TYPES.has(field.type)) {
    parts.push(`columnDefinition = ${quoteJava(renderColumnType(field))}`);
  }
  return `    @Column(${parts.join(", ")})`;
}

function fieldBlock(
  field: Field,
  fieldName: string,
  javaType: string,
  options: JavaOptions,
): string[] {
  const lines: string[] = [];
  const doc = javadocLines(field.comment, "    ");
  lines.push(...doc);

  if (options.template === "jpa") {
    if (field.pk) {
      lines.push("    @Id");
    }
    if (field.autoInc) {
      lines.push("    @GeneratedValue(strategy = GenerationType.IDENTITY)");
    }
    if (BLOB_TYPES.has(field.type)) {
      lines.push("    @Lob");
    }
    lines.push(jpaColumnAnnotation(field));
  } else if (options.template === "mybatis-plus") {
    if (field.pk) {
      lines.push(
        field.autoInc
          ? `    @TableId(value = ${quoteJava(field.name)}, type = IdType.AUTO)`
          : `    @TableId(value = ${quoteJava(field.name)})`,
      );
    } else {
      lines.push(`    @TableField(${quoteJava(field.name)})`);
    }
  }

  lines.push(`    private ${javaType} ${fieldName};`);
  return lines;
}

function generateClass(
  table: Table,
  className: string,
  options: JavaOptions,
): GeneratedJavaFile {
  const imports = new Set<string>();
  const classAnnotations: string[] = [];

  if (options.template === "jpa") {
    imports.add("jakarta.persistence.Column");
    imports.add("jakarta.persistence.Entity");
    imports.add("jakarta.persistence.Table");
    classAnnotations.push("@Entity", `@Table(name = ${quoteJava(table.name)})`);
    if (table.fields.some((field) => field.autoInc)) {
      imports.add("jakarta.persistence.GeneratedValue");
      imports.add("jakarta.persistence.GenerationType");
    }
    if (table.fields.some((field) => field.pk)) {
      imports.add("jakarta.persistence.Id");
    }
    if (table.fields.some((field) => BLOB_TYPES.has(field.type))) {
      imports.add("jakarta.persistence.Lob");
    }
  } else if (options.template === "mybatis-plus") {
    imports.add("com.baomidou.mybatisplus.annotation.TableField");
    imports.add("com.baomidou.mybatisplus.annotation.TableName");
    if (table.fields.some((field) => field.pk)) {
      imports.add("com.baomidou.mybatisplus.annotation.TableId");
    }
    for (const field of table.fields) {
      if (field.autoInc) {
        imports.add("com.baomidou.mybatisplus.annotation.IdType");
      }
    }
    classAnnotations.push(`@TableName(${quoteJava(table.name)})`);
  } else if (options.lombok) {
    imports.add("lombok.Data");
    classAnnotations.push("@Data");
  }

  const fieldPlans = table.fields.map((field) => {
    const javaType = javaTypeFor(field);
    collectJavaTypeImports(javaType, imports);
    return { field, fieldName: fieldNameFor(field.name), javaType };
  });

  const body: string[] = [];
  for (const plan of fieldPlans) {
    if (body.length > 0) {
      body.push("");
    }
    body.push(...fieldBlock(plan.field, plan.fieldName, plan.javaType, options));
    if (options.template !== "plain" || !options.lombok) {
      body.push("", ...accessorLines(plan.fieldName, plan.javaType));
    }
  }

  const lines: string[] = [`package ${options.packageName};`, ""];
  if (imports.size > 0) {
    lines.push(...[...imports].sort().map((item) => `import ${item};`), "");
  }
  lines.push(...javadocLines(table.comment), ...classAnnotations);
  lines.push(`public class ${className} {`, ...body, "}");

  const packagePath = options.packageName.split(".").join("/");
  return {
    className,
    fileName: `${className}.java`,
    relativePath: `${packagePath}/${className}.java`,
    content: `${lines.join("\n")}\n`,
  };
}

function collectIssues(project: Project, options: JavaOptions): string[] {
  const issues: string[] = [];
  const packageIssue = isValidPackageName(options.packageName);
  if (packageIssue) {
    issues.push(packageIssue);
  }
  if (project.tables.length === 0) {
    issues.push("项目没有表");
  }

  for (const table of project.tables) {
    const seen = new Map<string, Field>();
    for (const field of table.fields) {
      if (!getTypeCapability(field.type)) {
        issues.push(`表「${table.name}」列「${field.name}」类型 ${field.type} 未知`);
        continue;
      }
      const fieldName = fieldNameFor(field.name);
      const duplicate = seen.get(fieldName);
      if (duplicate) {
        issues.push(
          `表「${table.name}」列「${duplicate.name}」与「${field.name}」清洗后都是 ${fieldName}`,
        );
      } else {
        seen.set(fieldName, field);
      }
    }
  }

  return issues;
}

/** 生成全部表的 Java 实体；任何非法命名在写文件前抛错。 */
export function generateJava(
  project: Project,
  options: JavaOptions,
): GeneratedJavaFile[] {
  const issues = collectIssues(project, options);
  if (issues.length > 0) {
    throw new JavaCodegenError(issues);
  }

  const classNames = planClassNames(project.tables);
  return project.tables
    .map((table) => {
      const plan = classNames.find((candidate) => candidate.tableId === table.id);
      return generateClass(table, plan?.className ?? "Table", options);
    })
    .sort((left, right) => left.className.localeCompare(right.className));
}

export function packagePathOf(packageName: string): string[] {
  return packageName.split(".");
}
