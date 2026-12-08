import Ajv from "ajv";

import schema from "../../fixtures/schema/v0.json";
import { migrateProject, ProjectParseError } from "./migrate";
import type { Project } from "./types";

export { ProjectParseError } from "./migrate";

export const MAX_PROJECT_BYTES = 32 * 1024 * 1024;

const ajv = new Ajv({ allErrors: true, strict: false });
const validateSchema = ajv.compile(schema);

function collectIds(project: Project): string[] {
  const issues: string[] = [];
  const seen = new Map<string, string>();

  const add = (id: string, path: string) => {
    const previous = seen.get(id);
    if (previous) {
      issues.push(`重复 ID ${id}：${previous} 与 ${path}`);
      return;
    }
    seen.set(id, path);
  };

  project.tables.forEach((table, tableIndex) => {
    add(table.id, `tables[${tableIndex}].id`);
    table.fields.forEach((field, fieldIndex) => {
      add(field.id, `tables[${tableIndex}].fields[${fieldIndex}].id`);
    });
    table.indexes.forEach((index, indexIndex) => {
      add(index.id, `tables[${tableIndex}].indexes[${indexIndex}].id`);
    });
  });

  project.relations.forEach((relation, relationIndex) => {
    add(relation.id, `relations[${relationIndex}].id`);
  });

  return issues;
}

function checkReferences(project: Project): string[] {
  const issues: string[] = [];
  const tables = new Map(project.tables.map((table) => [table.id, table]));

  project.tables.forEach((table, tableIndex) => {
    const fieldIds = new Set(table.fields.map((field) => field.id));
    table.indexes.forEach((index, indexIndex) => {
      index.columns.forEach((column, columnIndex) => {
        if (!fieldIds.has(column.fieldId)) {
          issues.push(
            `tables[${tableIndex}].indexes[${indexIndex}].columns[${columnIndex}] 引用了不存在的字段 ${column.fieldId}`,
          );
        }
      });
    });
  });

  project.relations.forEach((relation, relationIndex) => {
    const childTable = tables.get(relation.childTable);
    const parentTable = tables.get(relation.parentTable);
    if (!childTable) {
      issues.push(`relations[${relationIndex}].childTable 引用了不存在的表 ${relation.childTable}`);
    }
    if (!parentTable) {
      issues.push(`relations[${relationIndex}].parentTable 引用了不存在的表 ${relation.parentTable}`);
    }
    if (childTable && !childTable.fields.some((field) => field.id === relation.childField)) {
      issues.push(
        `relations[${relationIndex}].childField 不属于子表 ${relation.childTable}`,
      );
    }
    if (parentTable && !parentTable.fields.some((field) => field.id === relation.parentField)) {
      issues.push(
        `relations[${relationIndex}].parentField 不属于父表 ${relation.parentTable}`,
      );
    }
  });

  return issues;
}

export function validateProject(project: Project): Project {
  if (!validateSchema(project)) {
    const issues = (validateSchema.errors ?? []).map(
      (error) => `${error.instancePath || "/"} ${error.message ?? "不符合 schema"}`,
    );
    throw new ProjectParseError("invalid_shape", "项目结构不符合 v0 schema", issues);
  }

  const duplicateIssues = collectIds(project);
  if (duplicateIssues.length > 0) {
    throw new ProjectParseError("duplicate_id", "项目包含重复 ID", duplicateIssues);
  }

  const referenceIssues = checkReferences(project);
  if (referenceIssues.length > 0) {
    throw new ProjectParseError("broken_reference", "项目包含断开的引用", referenceIssues);
  }

  return project;
}

export interface ParseProjectOptions {
  maxBytes?: number;
}

export function parseProject(text: string, options: ParseProjectOptions = {}): Project {
  const maxBytes = options.maxBytes ?? MAX_PROJECT_BYTES;
  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new ProjectParseError("too_large", `项目文件超过 ${maxBytes} 字节上限`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new ProjectParseError("invalid_json", `项目不是合法 JSON：${message}`);
  }

  return validateProject(migrateProject(raw));
}
