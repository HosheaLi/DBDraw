import { useEffect, useState } from "react";

import {
  addMiddleTable,
  defaultMiddleTableInput,
  describeMiddleTableError,
  middleTableNames,
  type MiddleTableInput,
} from "../model/middleTable";
import { primaryKeyFields } from "../model/relations";
import { useProjectStore } from "../model/store";
import type { Field } from "../model/types";
import { useCanvasUiStore } from "./uiStore";

export interface MiddleTableDialogProps {
  initialInput: MiddleTableInput;
  onClose(): void;
}

function describeType(field: Field): string {
  const base = field.unsigned ? `${field.type} unsigned` : field.type;
  if (field.type === "DECIMAL" && field.len !== undefined) {
    return `${base}(${field.len},${field.scale ?? 0})`;
  }
  if (field.len !== undefined) {
    return `${base}(${field.len})`;
  }
  return base;
}

/** 一键中间表的浮层预览：可改表名/列名，不满足条件时禁用创建。 */
export function MiddleTableDialog({ initialInput, onClose }: MiddleTableDialogProps) {
  const project = useProjectStore((state) => state.project);
  const [input, setInput] = useState<MiddleTableInput>(initialInput);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const error = describeMiddleTableError(project, input);
  const names = middleTableNames(project, input);
  const left = project.tables.find((table) => table.id === input.leftTableId);
  const right = project.tables.find((table) => table.id === input.rightTableId);
  const leftKey = left ? primaryKeyFields(left)[0] : undefined;
  const rightKey = right ? primaryKeyFields(right)[0] : undefined;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const selectSide = (side: "left" | "right", tableId: string) => {
    const leftId = side === "left" ? tableId : input.leftTableId;
    const rightId = side === "right" ? tableId : input.rightTableId;
    const next = defaultMiddleTableInput(project, leftId, rightId);
    if (next) {
      setInput(next);
      setSubmitError(null);
    }
  };

  const create = () => {
    const store = useProjectStore.getState();
    const result = addMiddleTable(store.project, input);
    if (result.error || !result.table) {
      setSubmitError(result.error ?? "创建失败");
      return;
    }
    const table = result.table;
    store.updateProject(() => result.project);
    useCanvasUiStore.getState().selectTable(table.id);
    useCanvasUiStore.getState().setNotice(`已创建中间表「${table.name}」`);
    onClose();
  };

  return (
    <form
      className="middle-table-panel"
      aria-label="一键中间表"
      onSubmit={(event) => {
        event.preventDefault();
        create();
      }}
    >
      <div className="middle-table-head">
        <h2>一键中间表</h2>
        <button type="button" className="middle-table-close" onClick={onClose} aria-label="关闭">
          ×
        </button>
      </div>

      <div className="middle-table-row">
        <label>
          <span>左表</span>
          <select
            value={input.leftTableId}
            onChange={(event) => selectSide("left", event.target.value)}
          >
            {project.tables.map((table) => (
              <option key={table.id} value={table.id}>
                {table.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>右表</span>
          <select
            value={input.rightTableId}
            onChange={(event) => selectSide("right", event.target.value)}
          >
            {project.tables.map((table) => (
              <option key={table.id} value={table.id}>
                {table.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="middle-table-field">
        <span>中间表名</span>
        <input
          value={input.tableName}
          onChange={(event) => setInput({ ...input, tableName: event.target.value })}
          autoFocus
        />
      </label>

      <div className="middle-table-row">
        <label>
          <span>左外键列</span>
          <input
            value={input.leftColumnName}
            onChange={(event) =>
              setInput({ ...input, leftColumnName: event.target.value })
            }
          />
        </label>
        <label>
          <span>右外键列</span>
          <input
            value={input.rightColumnName}
            onChange={(event) =>
              setInput({ ...input, rightColumnName: event.target.value })
            }
          />
        </label>
      </div>

      <dl className="middle-table-preview">
        <dt>列</dt>
        <dd>
          id（INT 自增主键）、{input.leftColumnName}（
          {leftKey ? describeType(leftKey) : "?"}）、{input.rightColumnName}（
          {rightKey ? describeType(rightKey) : "?"}）
        </dd>
        <dt>唯一索引</dt>
        <dd>{names?.uniqueIndexName ?? "?"}</dd>
        <dt>外键</dt>
        <dd>
          {names?.leftForeignKeyName ?? "?"} / {names?.rightForeignKeyName ?? "?"}
          <br />
          ON DELETE CASCADE · ON UPDATE CASCADE
        </dd>
      </dl>

      {error ? (
        <p className="error-text" role="alert">
          {error}
        </p>
      ) : submitError ? (
        <p className="error-text" role="alert">
          {submitError}
        </p>
      ) : null}

      <div className="middle-table-actions">
        <button type="button" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="primary" disabled={error !== null}>
          创建
        </button>
      </div>
    </form>
  );
}
