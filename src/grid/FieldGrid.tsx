import { Fragment, useRef, useState, type ClipboardEvent } from "react";

import { getTypeCapability, supportsAutoInc } from "../ddl/types";
import type { Field, Table } from "../model/types";
import { useProjectStore } from "../model/store";
import { addField, patchFieldIfChanged, setFieldType } from "../model/tableOps";
import { GRID_COLUMNS } from "./columns";
import { DefaultCell } from "./DefaultCell";
import type { CellNavigation } from "./EditableText";
import { EditableText } from "./EditableText";
import { EnumEditor } from "./EnumEditor";
import { fieldHasIssues, validateField } from "./fieldRules";
import { LengthCell } from "./LengthCell";
import { applyPaste } from "./paste";
import { parseTsv } from "./tsv";
import { TypeSelect } from "./TypeSelect";

export interface FieldGridProps {
  tableId: string;
}

export function FieldGrid({ tableId }: FieldGridProps) {
  const project = useProjectStore((state) => state.project);
  const table = project.tables.find((candidate) => candidate.id === tableId);
  const [enumFieldId, setEnumFieldId] = useState<string | null>(null);
  const gridRef = useRef<HTMLTableElement>(null);

  if (!table) {
    return null;
  }

  const currentProject = () => useProjectStore.getState().project;
  const currentTable = (): Table | undefined =>
    currentProject().tables.find((candidate) => candidate.id === tableId);

  const focusCell = (row: number, col: number) => {
    window.setTimeout(() => {
      const element = gridRef.current?.querySelector<HTMLElement>(
        `[data-grid-cell="r${row}c${col}"]`,
      );
      if (!element) {
        return;
      }
      element.focus();
      if (element instanceof HTMLInputElement) {
        element.select();
      }
    }, 0);
  };

  const navigationFor = (row: number, col: number): CellNavigation => ({
    enter: () => {
      const latest = currentTable();
      if (!latest) {
        return;
      }
      if (row < latest.fields.length - 1) {
        focusCell(row + 1, col);
        return;
      }
      const result = addField(
        currentProject(),
        tableId,
        latest.fields[latest.fields.length - 1]?.id,
      );
      if (result.field) {
        useProjectStore.getState().updateProject(() => result.project);
        focusCell(latest.fields.length, 0);
      }
    },
    tab: () => {
      const latest = currentTable();
      if (!latest) {
        return;
      }
      if (col < GRID_COLUMNS.length - 1) {
        focusCell(row, col + 1);
      } else if (row < latest.fields.length - 1) {
        focusCell(row + 1, 0);
      }
    },
  });

  const commitName = (fieldId: string, next: string): string | null => {
    const latest = currentTable();
    const field = latest?.fields.find((candidate) => candidate.id === fieldId);
    if (!latest || !field) {
      return null;
    }
    if (field.name === next) {
      return null;
    }
    const issues = validateField(latest, { ...field, name: next });
    if (issues.name) {
      return issues.name;
    }
    useProjectStore
      .getState()
      .updateProject((value) => patchFieldIfChanged(value, tableId, fieldId, { name: next }));
    return null;
  };

  const commitType = (fieldId: string, next: string): string | null => {
    const latest = currentTable();
    const field = latest?.fields.find((candidate) => candidate.id === fieldId);
    if (!latest || !field) {
      return null;
    }
    if (field.type === next) {
      return null;
    }
    if (!getTypeCapability(next)) {
      return `未知类型 ${next}`;
    }
    useProjectStore
      .getState()
      .updateProject((value) => setFieldType(value, tableId, fieldId, next));
    return null;
  };

  const patchField = (fieldId: string, patch: Partial<Omit<Field, "id">>) => {
    useProjectStore
      .getState()
      .updateProject((value) => patchFieldIfChanged(value, tableId, fieldId, patch));
  };

  const onPaste = (event: ClipboardEvent<HTMLTableElement>) => {
    const target = event.target as HTMLElement | null;
    const cell = target?.closest<HTMLElement>("[data-grid-cell]");
    const key = cell?.dataset.gridCell ?? "";
    const match = /^r(\d+)c(\d+)$/.exec(key);
    if (!match) {
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (!text) {
      return;
    }
    const matrix = parseTsv(text);
    if (matrix.length === 0) {
      return;
    }
    event.preventDefault();

    const latest = currentTable();
    if (!latest) {
      return;
    }
    const pasted = applyPaste(latest, Number(match[1]), Number(match[2]), matrix);
    useProjectStore.getState().updateProject((value) => ({
      ...value,
      tables: value.tables.map((candidate) =>
        candidate.id === tableId ? pasted.table : candidate,
      ),
    }));
  };

  return (
    <section className="field-grid-section" aria-label={`${table.name} 字段`}>
      <table className="field-grid" ref={gridRef} onPaste={onPaste}>
        <colgroup>
          {GRID_COLUMNS.map((column) => (
            <col key={column.key} style={{ width: column.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {GRID_COLUMNS.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.fields.map((field, row) => {
            const issues = validateField(table, field);
            const invalid = fieldHasIssues(issues);
            const capability = getTypeCapability(field.type);
            const navigation = navigationFor(row, 0);
            const rowNavigation = (col: number): CellNavigation => navigationFor(row, col);

            return (
              <Fragment key={field.id}>
                <tr className={invalid ? "field-row invalid" : "field-row"}>
                  <td>
                    <EditableText
                      value={field.name}
                      ariaLabel={`第 ${row + 1} 行 名称`}
                      dataGridCell={`r${row}c0`}
                      invalid={Boolean(issues.name)}
                      invalidTitle={issues.name}
                      onCommit={(next) => commitName(field.id, next)}
                      navigation={navigation}
                    />
                  </td>
                  <td>
                    <TypeSelect
                      value={field.type}
                      ariaLabel={`第 ${row + 1} 行 类型`}
                      dataGridCell={`r${row}c1`}
                      invalid={Boolean(issues.type)}
                      invalidTitle={issues.type}
                      onCommit={(next) => commitType(field.id, next)}
                      navigation={rowNavigation(1)}
                    />
                  </td>
                  <td>
                    <LengthCell
                      table={table}
                      field={field}
                      row={row}
                      issues={issues}
                      navigation={rowNavigation(2)}
                      onPatch={(patch) => patchField(field.id, patch)}
                    />
                  </td>
                  <td>
                    <ToggleCell
                      label={`第 ${row + 1} 行 无符号`}
                      checked={Boolean(field.unsigned)}
                      disabled={!capability?.unsigned}
                      invalid={Boolean(issues.unsigned)}
                      title={issues.unsigned}
                      dataGridCell={`r${row}c3`}
                      onChange={(checked) => patchField(field.id, { unsigned: checked })}
                    />
                  </td>
                  <td>
                    <ToggleCell
                      label={`第 ${row + 1} 行 非空`}
                      checked={field.notNull}
                      invalid={false}
                      dataGridCell={`r${row}c4`}
                      onChange={(checked) => patchField(field.id, { notNull: checked })}
                    />
                  </td>
                  <td>
                    <ToggleCell
                      label={`第 ${row + 1} 行 主键`}
                      checked={field.pk}
                      invalid={false}
                      dataGridCell={`r${row}c5`}
                      onChange={(checked) => patchField(field.id, { pk: checked })}
                    />
                  </td>
                  <td>
                    <ToggleCell
                      label={`第 ${row + 1} 行 自增`}
                      checked={field.autoInc}
                      disabled={!supportsAutoInc(field.type)}
                      invalid={Boolean(issues.autoInc)}
                      title={issues.autoInc}
                      dataGridCell={`r${row}c6`}
                      onChange={(checked) =>
                        patchField(
                          field.id,
                          checked ? { autoInc: true, notNull: true } : { autoInc: false },
                        )
                      }
                    />
                  </td>
                  <td>
                    <DefaultCell
                      table={table}
                      field={field}
                      row={row}
                      issues={issues}
                      navigation={rowNavigation(7)}
                      onPatch={(patch) => patchField(field.id, patch)}
                    />
                  </td>
                  <td>
                    {capability?.enumValues ? (
                      <button
                        type="button"
                        className={`cell-button${issues.enumValues ? " invalid" : ""}`}
                        aria-label={`第 ${row + 1} 行 ENUM/SET 值`}
                        title={issues.enumValues ?? "编辑值列表"}
                        data-grid-cell={`r${row}c8`}
                        onClick={() =>
                          setEnumFieldId((current) =>
                            current === field.id ? null : field.id,
                          )
                        }
                      >
                        编辑 ({field.enumValues?.length ?? 0})
                      </button>
                    ) : (
                      <span className="cell-placeholder">—</span>
                    )}
                  </td>
                  <td>
                    <EditableText
                      value={field.comment ?? ""}
                      ariaLabel={`第 ${row + 1} 行 注释`}
                      dataGridCell={`r${row}c9`}
                      invalid={Boolean(issues.comment)}
                      invalidTitle={issues.comment}
                      onCommit={(next) => {
                        const latest = currentTable();
                        const current = latest?.fields.find(
                          (candidate) => candidate.id === field.id,
                        );
                        if (!latest || !current) {
                          return null;
                        }
                        const nextIssues = validateField(latest, {
                          ...current,
                          comment: next,
                        });
                        if (nextIssues.comment) {
                          return nextIssues.comment;
                        }
                        patchField(field.id, { comment: next });
                        return null;
                      }}
                      navigation={rowNavigation(9)}
                    />
                  </td>
                </tr>
                {enumFieldId === field.id && (
                  <tr className="enum-row">
                    <td colSpan={GRID_COLUMNS.length}>
                      <EnumEditor
                        field={field}
                        onChange={(values) => patchField(field.id, { enumValues: values })}
                        onClose={() => setEnumFieldId(null)}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      {table.fields.length === 0 && (
        <p className="hint">还没有字段，先添加一个字段。</p>
      )}

      <div className="field-grid-actions">
        <button
          type="button"
          onClick={() => {
            const result = addField(currentProject(), tableId);
            if (result.field) {
              useProjectStore.getState().updateProject(() => result.project);
            }
          }}
        >
          + 添加字段
        </button>
        {table.fields.some((field) => fieldHasIssues(validateField(table, field))) && (
          <span className="error-text">有字段未通过校验（红框）</span>
        )}
      </div>
    </section>
  );
}

interface ToggleCellProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  invalid: boolean;
  title?: string;
  dataGridCell: string;
  onChange: (checked: boolean) => void;
}

function ToggleCell({
  label,
  checked,
  disabled = false,
  invalid,
  title,
  dataGridCell,
  onChange,
}: ToggleCellProps) {
  return (
    <label
      className={`toggle-cell${invalid ? " invalid" : ""}`}
      title={title ?? label}
    >
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        data-grid-cell={dataGridCell}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
