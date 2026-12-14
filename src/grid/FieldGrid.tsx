import { Fragment, useRef, useState, type ClipboardEvent } from "react";

import { getTypeCapability, supportsAutoInc } from "../ddl/types";
import type { Field, Table } from "../model/types";
import { useProjectStore } from "../model/store";
import { addField, patchFieldIfChanged, removeField, setFieldType } from "../model/tableOps";
import { GRID_COLUMNS } from "./columns";
import { DefaultCell } from "./DefaultCell";
import type { CellNavigation } from "./EditableText";
import { EditableText } from "./EditableText";
import { EnumEditor } from "./EnumEditor";
import { fieldHasIssues, validateField, type FieldIssues } from "./fieldRules";
import { LengthCell } from "./LengthCell";
import { applyPaste } from "./paste";
import { parseTsv } from "./tsv";
import { TypeSelect } from "./TypeSelect";

export interface FieldGridProps {
  tableId: string;
  requestConfirm: (
    message: string,
    confirmLabel?: string,
    cancelLabel?: string,
    tone?: "normal" | "danger",
  ) => Promise<boolean>;
}

const ISSUE_LABELS: Record<keyof FieldIssues, string> = {
  name: "名称",
  type: "类型",
  len: "长度/精度",
  scale: "小数位",
  unsigned: "无符号",
  default: "默认值",
  enumValues: "ENUM/SET 值",
  autoInc: "自增",
  comment: "注释",
};

export function FieldGrid({ tableId, requestConfirm }: FieldGridProps) {
  const project = useProjectStore((state) => state.project);
  const table = project.tables.find((candidate) => candidate.id === tableId);
  const [enumFieldId, setEnumFieldId] = useState<string | null>(null);
  const [pasteVersion, setPasteVersion] = useState(0);
  const gridRef = useRef<HTMLTableElement>(null);

  if (!table) {
    return null;
  }

  const currentProject = () => useProjectStore.getState().project;
  const currentTable = (): Table | undefined =>
    currentProject().tables.find((candidate) => candidate.id === tableId);

  const cellElement = (row: number, col: number): HTMLElement | null =>
    gridRef.current?.querySelector<HTMLElement>(`[data-grid-cell="r${row}c${col}"]`) ?? null;

  const isUsable = (element: HTMLElement | null): element is HTMLElement =>
    Boolean(
      element &&
      !(element instanceof HTMLInputElement && element.disabled) &&
      !(element instanceof HTMLSelectElement && element.disabled),
    );

  const focusCell = (row: number, col: number) => {
    window.setTimeout(() => {
      const element = cellElement(row, col);
      if (!isUsable(element)) {
        return;
      }
      element.focus();
      if (element instanceof HTMLInputElement && element.type === "text") {
        element.select();
      }
    }, 0);
  };

  /** 从 (row, col) 起向右/向下找第一个可聚焦单元格。 */
  const findForward = (row: number, col: number): { row: number; col: number } | null => {
    const rowCount = currentTable()?.fields.length ?? 0;
    for (let currentRow = row; currentRow < rowCount; currentRow += 1) {
      const start = currentRow === row ? col : 0;
      for (let currentCol = start; currentCol < GRID_COLUMNS.length; currentCol += 1) {
        if (isUsable(cellElement(currentRow, currentCol))) {
          return { row: currentRow, col: currentCol };
        }
      }
    }
    return null;
  };

  const findInColumn = (row: number, col: number): { row: number; col: number } | null => {
    const rowCount = currentTable()?.fields.length ?? 0;
    for (let currentRow = row; currentRow < rowCount; currentRow += 1) {
      if (isUsable(cellElement(currentRow, col))) {
        return { row: currentRow, col };
      }
    }
    return null;
  };

  const navigationFor = (row: number, col: number): CellNavigation => ({
    enter: () => {
      const latest = currentTable();
      if (!latest) {
        return;
      }
      if (row < latest.fields.length - 1) {
        const target = findInColumn(row + 1, col) ?? findForward(row + 1, 0);
        if (target) {
          focusCell(target.row, target.col);
        }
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
      const target = findForward(row, col + 1) ?? findForward(row + 1, 0);
      if (target) {
        focusCell(target.row, target.col);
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

  const applyPastedText = (text: string, row: number, col: number) => {
    const matrix = parseTsv(text);
    if (matrix.length === 0) {
      return;
    }
    const latest = currentTable();
    if (!latest) {
      return;
    }
    const pasted = applyPaste(latest, row, col, matrix);
    useProjectStore.getState().updateProject((value) => ({
      ...value,
      tables: value.tables.map((candidate) =>
        candidate.id === tableId ? pasted.table : candidate,
      ),
    }));
    // 粘贴后整表重挂载，丢弃各单元格的局部草稿，避免显示空白/旧值。
    setPasteVersion((version) => version + 1);
  };

  const handlePaste = (event: ClipboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) {
      return;
    }
    const target = event.target as HTMLElement | null;
    const cell = target?.closest<HTMLElement>("[data-grid-cell]");
    const key = cell?.dataset.gridCell ?? "";
    const match = /^r(\d+)c(\d+)$/.exec(key);
    if (!match) {
      return;
    }

    const clipboard = event.clipboardData;
    const text = clipboard?.getData("text/plain") || clipboard?.getData("text") || "";
    const row = Number(match[1]);
    const col = Number(match[2]);

    if (text) {
      event.preventDefault();
      event.stopPropagation();
      applyPastedText(text, row, col);
      return;
    }

    const item = clipboard
      ? Array.from(clipboard.items).find((candidate) => candidate.kind === "string")
      : undefined;
    if (item) {
      event.preventDefault();
      event.stopPropagation();
      item.getAsString((value) => {
        if (value) {
          applyPastedText(value, row, col);
        }
      });
    }
  };

  const deleteField = async (field: Field, row: number) => {
    const accepted = await requestConfirm(
      `删除第 ${row + 1} 行字段「${field.name}」？该字段的索引列与相关关系会一并删除。`,
      "删除",
      "取消",
      "danger",
    );
    if (!accepted) {
      return;
    }
    useProjectStore.getState().updateProject((value) => removeField(value, tableId, field.id));
  };

  const fieldIssues = table.fields.map((field) => validateField(table, field));
  const primaryKeyCount = table.fields.filter((field) => field.pk).length;
  const problems = table.fields.flatMap((_field, row) =>
    Object.entries(fieldIssues[row] ?? {}).map(([key, message]) => ({
      row,
      message: `第 ${row + 1} 行 · ${ISSUE_LABELS[key as keyof FieldIssues]}：${message}`,
    })),
  );

  return (
    <section
      className="field-grid-section"
      aria-label={`${table.name} 字段`}
      onPasteCapture={handlePaste}
      onPaste={handlePaste}
    >
      <div className="grid-scroll">
        <table className="field-grid" ref={gridRef} key={pasteVersion}>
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
              const issues = fieldIssues[row];
              const invalid = fieldHasIssues(issues);
              const capability = getTypeCapability(field.type);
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
                        validate={(next) =>
                          validateField(table, { ...field, name: next }).name ?? null
                        }
                        onCommit={(next) => commitName(field.id, next)}
                        navigation={rowNavigation(0)}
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
                            setEnumFieldId((current) => (current === field.id ? null : field.id))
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
                        validate={(next) =>
                          validateField(table, { ...field, comment: next }).comment ?? null
                        }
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
                    <td>
                      <button
                        type="button"
                        className="row-delete"
                        aria-label={`删除第 ${row + 1} 行字段`}
                        title={`删除字段「${field.name}」`}
                        onClick={() => void deleteField(field, row)}
                      >
                        ×
                      </button>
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
      </div>

      {table.fields.length === 0 && <p className="hint">还没有字段，先添加一个字段。</p>}

      {problems.length > 0 && (
        <div className="validation-summary" role="status" aria-label="校验问题" tabIndex={-1}>
          <strong>校验未通过</strong>
          <ul>
            {problems.map((problem, index) => (
              <li key={`${problem.message}-${index}`}>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => focusCell(problem.row, 0)}
                >
                  {problem.message}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="field-grid-actions">
        <button
          type="button"
          onClick={() => {
            const row = currentTable()?.fields.length ?? 0;
            const result = addField(currentProject(), tableId);
            if (result.field) {
              useProjectStore.getState().updateProject(() => result.project);
              focusCell(row, 0);
            }
          }}
        >
          + 添加字段
        </button>
        {primaryKeyCount > 1 && (
          <span className="muted">复合主键：{primaryKeyCount} 列；建关系要求父表使用单列主键</span>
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
    <label className={`toggle-cell${invalid ? " invalid" : ""}`} title={title ?? label}>
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        data-grid-cell={dataGridCell}
        onChange={(event) => onChange(event.target.checked)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onChange(!checked);
          }
        }}
      />
    </label>
  );
}
