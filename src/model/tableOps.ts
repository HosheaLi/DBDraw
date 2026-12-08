import { normalizeFieldForType } from "../ddl/types";
import { createField, createTable, newId, type CreateTableOptions } from "../model/factory";
import { makeUniqueName } from "../model/identifiers";
import type { Field, Index, Project, Relation, Table } from "../model/types";

function replaceTable(
  project: Project,
  tableId: string,
  recipe: (table: Table) => Table,
): Project {
  let changed = false;
  const tables = project.tables.map((table) => {
    if (table.id !== tableId) {
      return table;
    }
    const next = recipe(table);
    if (next !== table) {
      changed = true;
    }
    return next;
  });
  return changed ? { ...project, tables } : project;
}

export function addTable(project: Project, options: CreateTableOptions = {}): Project {
  const name =
    options.name ??
    makeUniqueName("table", project.tables.map((table) => table.name));
  return { ...project, tables: [...project.tables, createTable({ ...options, name })] };
}

export function patchTable(
  project: Project,
  tableId: string,
  patch: Partial<Omit<Table, "id" | "fields" | "indexes">>,
): Project {
  return replaceTable(project, tableId, (table) => ({ ...table, ...patch }));
}

export interface AddFieldResult {
  project: Project;
  field: Field | null;
}

export function addField(
  project: Project,
  tableId: string,
  afterFieldId?: string,
): AddFieldResult {
  const table = project.tables.find((candidate) => candidate.id === tableId);
  if (!table) {
    return { project, field: null };
  }

  const name = makeUniqueName(
    "column",
    table.fields.map((field) => field.name),
  );
  const field = createField({ name });
  const fields = [...table.fields];
  const index = afterFieldId
    ? fields.findIndex((candidate) => candidate.id === afterFieldId) + 1
    : fields.length;
  fields.splice(index, 0, field);

  return {
    project: replaceTable(project, tableId, (current) => ({ ...current, fields })),
    field,
  };
}

export function patchField(
  project: Project,
  tableId: string,
  fieldId: string,
  patch: Partial<Omit<Field, "id">>,
): Project {
  return replaceTable(project, tableId, (table) => {
    let changed = false;
    const fields = table.fields.map((field) => {
      if (field.id !== fieldId) {
        return field;
      }
      changed = true;
      return { ...field, ...patch };
    });
    return changed ? { ...table, fields } : table;
  });
}

/** 仅当补丁确实改变字段时写入，避免 Enter 后 blur 重复产生 undo。 */
export function patchFieldIfChanged(
  project: Project,
  tableId: string,
  fieldId: string,
  patch: Partial<Omit<Field, "id">>,
): Project {
  const table = project.tables.find((candidate) => candidate.id === tableId);
  const field = table?.fields.find((candidate) => candidate.id === fieldId);
  if (!table || !field) {
    return project;
  }
  const record = field as unknown as Record<string, unknown>;
  const changed = Object.entries(patch).some(
    ([key, value]) => record[key] !== value,
  );
  return changed ? patchField(project, tableId, fieldId, patch) : project;
}

export function setFieldType(
  project: Project,
  tableId: string,
  fieldId: string,
  type: string,
): Project {
  return replaceTable(project, tableId, (table) => {
    let changed = false;
    const fields = table.fields.map((field) => {
      if (field.id !== fieldId || field.type === type) {
        return field;
      }
      changed = true;
      return normalizeFieldForType(field, type);
    });
    return changed ? { ...table, fields } : table;
  });
}

export interface AddIndexResult {
  project: Project;
  index: Index | null;
}

export function addIndex(project: Project, tableId: string): AddIndexResult {
  const table = project.tables.find((candidate) => candidate.id === tableId);
  if (!table || table.fields.length === 0) {
    return { project, index: null };
  }

  const base = `idx_${table.name}`.slice(0, 64);
  const name = makeUniqueName(
    base,
    table.indexes.map((index) => index.name),
  );
  const index: Index = {
    id: newId(),
    name,
    columns: [{ fieldId: table.fields[0].id }],
    unique: false,
    type: "BTREE",
  };

  return {
    project: replaceTable(project, tableId, (current) => ({
      ...current,
      indexes: [...current.indexes, index],
    })),
    index,
  };
}

export function patchIndex(
  project: Project,
  tableId: string,
  indexId: string,
  patch: Partial<Omit<Index, "id">>,
): Project {
  return replaceTable(project, tableId, (table) => {
    let changed = false;
    const indexes = table.indexes.map((index) => {
      if (index.id !== indexId) {
        return index;
      }
      changed = true;
      return { ...index, ...patch };
    });
    return changed ? { ...table, indexes } : table;
  });
}

export function removeIndex(project: Project, tableId: string, indexId: string): Project {
  return replaceTable(project, tableId, (table) => ({
    ...table,
    indexes: table.indexes.filter((index) => index.id !== indexId),
  }));
}

/** 删除字段：级联清理索引列（索引列为空则删索引）与引用该字段的关系。 */
export function removeField(project: Project, tableId: string, fieldId: string): Project {
  const doomed = project.relations.filter(
    (relation) => relation.childField === fieldId || relation.parentField === fieldId,
  );
  const next = replaceTable(project, tableId, (table) => ({
    ...table,
    fields: table.fields.filter((field) => field.id !== fieldId),
    indexes: table.indexes
      .map((index) => ({
        ...index,
        columns: index.columns.filter((column) => column.fieldId !== fieldId),
      }))
      .filter((index) => index.columns.length > 0),
  }));

  let result: Project = {
    ...next,
    relations: next.relations.filter((relation) => !doomed.includes(relation)),
  };

  // 删掉的是父表主键：子表里的外键列一并删除，避免留下孤儿列。
  for (const relation of doomed) {
    if (relation.parentField === fieldId) {
      result = removeForeignKeyColumnIfUnused(result, relation);
    }
  }
  return result;
}

/** 外键列已无任何关系引用时删除该列；仍被引用则原样返回。 */
export function removeForeignKeyColumnIfUnused(
  project: Project,
  relation: Relation,
): Project {
  const stillUsed = project.relations.some(
    (candidate) =>
      candidate.childField === relation.childField ||
      candidate.parentField === relation.childField,
  );
  if (stillUsed) {
    return project;
  }
  const child = project.tables.find((table) => table.id === relation.childTable);
  if (!child?.fields.some((field) => field.id === relation.childField)) {
    return project;
  }
  return removeField(project, relation.childTable, relation.childField);
}

/** 删除表：级联删除关系，并删除其他子表中指向该表的外键列。 */
export function removeTable(project: Project, tableId: string): Project {
  const doomed = project.relations.filter(
    (relation) => relation.childTable === tableId || relation.parentTable === tableId,
  );
  let result: Project = {
    ...project,
    tables: project.tables.filter((table) => table.id !== tableId),
    relations: project.relations.filter((relation) => !doomed.includes(relation)),
  };

  for (const relation of doomed) {
    if (relation.parentTable === tableId) {
      result = removeForeignKeyColumnIfUnused(result, relation);
    }
  }
  return result;
}
