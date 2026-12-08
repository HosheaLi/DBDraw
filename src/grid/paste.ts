import { getTypeCapability, normalizeFieldForType } from "../ddl/types";
import { createField } from "../model/factory";
import { makeUniqueName } from "../model/identifiers";
import type { DefaultKind, Field, Table } from "../model/types";
import { GRID_COLUMNS, type GridColumnKey } from "./columns";

function parseBoolean(raw: string): boolean | null {
  const value = raw.trim().toLowerCase();
  if (["1", "true", "yes", "y", "是"].includes(value)) {
    return true;
  }
  if (["0", "false", "no", "n", "否"].includes(value)) {
    return false;
  }
  return null;
}

function parseInteger(raw: string): number | null {
  return /^\d+$/.test(raw.trim()) ? Number.parseInt(raw.trim(), 10) : null;
}

function setDefault(value: string, field: Field): Field {
  const capability = getTypeCapability(field.type);
  const kinds = capability?.defaultKinds ?? [];
  if (kinds.length === 0) {
    return field;
  }
  const defaultKind: DefaultKind = kinds.includes(field.defaultKind)
    ? field.defaultKind
    : kinds[0];
  return { ...field, default: value, defaultKind };
}

/**
 * 从当前单元格开始填充 TSV 矩阵（PLAN §4）：
 * 列按网格列对齐，越界忽略；行数超出已有字段时自动补字段。
 */
export interface PasteResult {
  table: Table;
  addedFieldIds: string[];
}

export function applyPaste(
  table: Table,
  startRow: number,
  startColumn: number,
  matrix: readonly (readonly string[])[],
): PasteResult {
  if (matrix.length === 0) {
    return { table, addedFieldIds: [] };
  }

  const fields: Field[] = [...table.fields];
  const addedFieldIds: string[] = [];

  while (fields.length < startRow + matrix.length) {
    const field = createField({
      name: makeUniqueName(
        "column",
        fields.map((candidate) => candidate.name),
      ),
    });
    fields.push(field);
    addedFieldIds.push(field.id);
  }

  const rowFor = (offset: number): number => startRow + offset;

  // 先应用类型，再应用依赖类型能力的长度/默认值等列。
  const typeOffset = 1 - startColumn;
  if (typeOffset >= 0) {
    matrix.forEach((row, rowOffset) => {
      const cell = row[typeOffset];
      if (cell === undefined) {
        return;
      }
      const type = cell.trim().toUpperCase();
      if (getTypeCapability(type)) {
        fields[rowFor(rowOffset)] = normalizeFieldForType(fields[rowFor(rowOffset)], type);
      }
    });
  }

  matrix.forEach((row, rowOffset) => {
    const fieldIndex = rowFor(rowOffset);
    row.forEach((cell, columnOffset) => {
      const column = GRID_COLUMNS[startColumn + columnOffset];
      if (!column) {
        return;
      }
      applyCell(fields, fieldIndex, column.key, cell);
    });
  });

  return { table: { ...table, fields }, addedFieldIds };
}

function applyCell(
  fields: Field[],
  fieldIndex: number,
  key: GridColumnKey,
  raw: string,
): void {
  const field = fields[fieldIndex];
  if (!field) {
    return;
  }

  switch (key) {
    case "name": {
      if (raw.trim().length > 0) {
        fields[fieldIndex] = { ...field, name: raw };
      }
      return;
    }
    case "type": {
      return;
    }
    case "len": {
      const parts = raw.split(/[,:]/);
      const len = parts[0]?.trim() ? parseInteger(parts[0]) : null;
      if (len === null) {
        return;
      }
      const next: Field = { ...field, len };
      const scale = parts[1]?.trim() ? parseInteger(parts[1]) : null;
      if (scale !== null) {
        next.scale = scale;
      }
      fields[fieldIndex] = next;
      return;
    }
    case "unsigned":
    case "notNull":
    case "pk":
    case "autoInc": {
      const value = parseBoolean(raw);
      if (value === null) {
        return;
      }
      const next: Field = { ...field };
      if (key === "unsigned") {
        next.unsigned = value;
      } else if (key === "notNull") {
        next.notNull = value;
      } else if (key === "pk") {
        next.pk = value;
      } else {
        next.autoInc = value;
        if (value) {
          next.notNull = true;
        }
      }
      fields[fieldIndex] = next;
      return;
    }
    case "default": {
      if (raw.length === 0) {
        const next = { ...field };
        delete next.default;
        fields[fieldIndex] = next;
        return;
      }
      fields[fieldIndex] = setDefault(raw, field);
      return;
    }
    case "comment": {
      fields[fieldIndex] = { ...field, comment: raw };
      return;
    }
    case "enumValues":
    case "actions": {
      return;
    }
  }
}
