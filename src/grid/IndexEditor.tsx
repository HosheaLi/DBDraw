import { useState } from "react";

import { requiresIndexPrefix } from "../ddl/types";
import type { Index, IndexType } from "../model/types";
import { useProjectStore } from "../model/store";
import { addIndex, patchIndex, removeIndex } from "../model/tableOps";
import { EditableText } from "./EditableText";
import { validateIndex } from "./fieldRules";

export interface IndexEditorProps {
  tableId: string;
}

const INDEX_TYPES: readonly IndexType[] = ["BTREE", "FULLTEXT", "SPATIAL"];

export function IndexEditor({ tableId }: IndexEditorProps) {
  const project = useProjectStore((state) => state.project);
  const table = project.tables.find((candidate) => candidate.id === tableId);
  if (!table) {
    return null;
  }

  const commitName = (index: Index, next: string): string | null => {
    const latest = useProjectStore
      .getState()
      .project.tables.find((candidate) => candidate.id === tableId);
    if (!latest) {
      return null;
    }
    const issue = validateIndex(latest, { ...index, name: next }).name;
    if (issue) {
      return issue;
    }
    if (index.name !== next) {
      useProjectStore.getState().updateProject((value) =>
        patchIndex(value, tableId, index.id, { name: next }),
      );
    }
    return null;
  };

  const update = (indexId: string, patch: Partial<Omit<Index, "id">>) => {
    useProjectStore
      .getState()
      .updateProject((value) => patchIndex(value, tableId, indexId, patch));
  };

  return (
    <section className="index-editor" aria-label={`${table.name} 索引`}>
      <div className="index-editor-head">
        <h2>索引</h2>
        <button
          type="button"
          disabled={table.fields.length === 0}
          onClick={() => {
            const result = addIndex(useProjectStore.getState().project, tableId);
            if (result.index) {
              useProjectStore.getState().updateProject(() => result.project);
            }
          }}
        >
          + 添加索引
        </button>
      </div>

      {table.indexes.length === 0 && <p className="hint">还没有索引。</p>}

      {table.indexes.map((index) => {
        const issues = validateIndex(table, index);
        const indexType = index.type ?? "BTREE";
        const messages = [
          issues.name,
          issues.columns,
          issues.type,
          issues.unique,
          ...Object.values(issues.prefixes ?? {}),
        ].filter(Boolean);

        return (
          <div key={index.id} className="index-card">
            <div className="index-card-row">
              <EditableText
                value={index.name}
                ariaLabel={`索引 ${index.name} 名称`}
                invalid={Boolean(issues.name)}
                invalidTitle={issues.name}
                validate={(next) => validateIndex(table, { ...index, name: next }).name ?? null}
                onCommit={(next) => commitName(index, next)}
              />
              <select
                aria-label={`索引 ${index.name} 类型`}
                value={indexType}
                onChange={(event) => {
                  const type = event.target.value as IndexType;
                  const columns =
                    type === "BTREE"
                      ? index.columns
                      : index.columns.map((column) => ({ fieldId: column.fieldId }));
                  update(index.id, { type, columns });
                }}
              >
                {INDEX_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              <label
                className={`inline-check${issues.unique ? " invalid-check" : ""}`}
                title={issues.unique}
              >
                <input
                  type="checkbox"
                  aria-label={`索引 ${index.name} 唯一`}
                  aria-invalid={issues.unique ? true : undefined}
                  checked={index.unique}
                  onChange={(event) => update(index.id, { unique: event.target.checked })}
                />
                唯一
              </label>
              <button
                type="button"
                aria-label={`删除索引 ${index.name}`}
                onClick={() =>
                  useProjectStore
                    .getState()
                    .updateProject((value) => removeIndex(value, tableId, index.id))
                }
              >
                删除
              </button>
            </div>

            <div className="index-columns">
              {table.fields.map((field) => {
                const selected = index.columns.find(
                  (column) => column.fieldId === field.id,
                );
                const prefixIssue = issues.prefixes?.[field.id];
                return (
                  <div key={field.id} className="index-column-row">
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        aria-label={`索引 ${index.name} 列 ${field.name}`}
                        checked={Boolean(selected)}
                        onChange={(event) => {
                          const columns = event.target.checked
                            ? [...index.columns, { fieldId: field.id }]
                            : index.columns.filter(
                                (column) => column.fieldId !== field.id,
                              );
                          update(index.id, { columns });
                        }}
                      />
                      {field.name} <span className="muted">{field.type}</span>
                    </label>
                    {selected && requiresIndexPrefix(field.type) && indexType === "BTREE" && (
                      <PrefixInput
                        label={`索引 ${index.name} 列 ${field.name} 前缀`}
                        value={selected.prefixLength}
                        invalid={Boolean(prefixIssue)}
                        title={prefixIssue}
                        onCommit={(prefixLength) => {
                          update(index.id, {
                            columns: index.columns.map((column) =>
                              column.fieldId === field.id
                                ? prefixLength === undefined
                                  ? { fieldId: field.id }
                                  : { fieldId: field.id, prefixLength }
                                : column,
                            ),
                          });
                          return null;
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {messages.length > 0 && (
              <p className="error-text">{messages.join("；")}</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

interface PrefixInputProps {
  label: string;
  value: number | undefined;
  invalid: boolean;
  title?: string;
  onCommit: (value: number | undefined) => string | null;
}

function PrefixInput({ label, value, invalid, title, onCommit }: PrefixInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = draft ?? (value === undefined ? "" : String(value));

  const commit = () => {
    if (draft === null) {
      return;
    }
    if (draft.trim() === "") {
      setDraft(null);
      setError(null);
      onCommit(undefined);
      return;
    }
    if (!/^\d+$/.test(draft.trim())) {
      setError("前缀长度必须是正整数");
      return;
    }
    const parsed = Number.parseInt(draft.trim(), 10);
    if (parsed < 1 || parsed > 255) {
      setError("前缀长度必须在 1..255");
      return;
    }
    setError(null);
    setDraft(null);
    onCommit(parsed);
  };

  const message = error ?? (invalid ? title : undefined);

  return (
    <input
      type="text"
      inputMode="numeric"
      className={`cell-input prefix-input${message ? " invalid" : ""}`}
      aria-label={label}
      aria-invalid={message ? true : undefined}
      title={message}
      placeholder="前缀"
      value={shown}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (next.trim() === "") {
          setError(null);
        } else if (!/^\d+$/.test(next.trim())) {
          setError("前缀长度必须是正整数");
        } else if (Number.parseInt(next.trim(), 10) < 1 || Number.parseInt(next.trim(), 10) > 255) {
          setError("前缀长度必须在 1..255");
        } else {
          setError(null);
        }
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
      }}
    />
  );
}
