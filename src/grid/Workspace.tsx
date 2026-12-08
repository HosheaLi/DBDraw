import { useState } from "react";

import {
  MAX_TABLE_COMMENT_LENGTH,
  validateComment,
} from "../model/identifiers";
import { useProjectStore } from "../model/store";
import { addTable, patchTable } from "../model/tableOps";
import { EditableText } from "./EditableText";
import { validateTableName } from "./fieldRules";
import { FieldGrid } from "./FieldGrid";
import { IndexEditor } from "./IndexEditor";

/** Step 2 工作区：表列表 + 行内字段网格 + 索引编辑器（画布在 Step 3 接入）。 */
export function Workspace() {
  const project = useProjectStore((state) => state.project);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected =
    project.tables.find((table) => table.id === selectedId) ?? project.tables[0] ?? null;

  const commitTableName = (next: string): string | null => {
    const latest = useProjectStore.getState().project;
    const table = latest.tables.find((candidate) => candidate.id === selected?.id);
    if (!table) {
      return null;
    }
    if (table.name === next) {
      return null;
    }
    const issue = validateTableName(latest, table, next);
    if (issue) {
      return issue;
    }
    useProjectStore
      .getState()
      .updateProject((value) => patchTable(value, table.id, { name: next }));
    return null;
  };

  const commitTableComment = (next: string): string | null => {
    if (!selected) {
      return null;
    }
    const issue = validateComment(next, MAX_TABLE_COMMENT_LENGTH, "表注释");
    if (issue) {
      return issue;
    }
    if (selected.comment !== next) {
      useProjectStore
        .getState()
        .updateProject((value) =>
          patchTable(value, selected.id, { comment: next }),
        );
    }
    return null;
  };

  return (
    <main className="workspace">
      <aside className="table-sidebar" aria-label="表列表">
        <div className="sidebar-head">
          <span>表</span>
          <button
            type="button"
            onClick={() => {
              const next = addTable(useProjectStore.getState().project);
              useProjectStore.getState().updateProject(() => next);
              const created = next.tables[next.tables.length - 1];
              if (created) {
                setSelectedId(created.id);
              }
            }}
          >
            + 新建表
          </button>
        </div>
        {project.tables.length === 0 ? (
          <p className="hint">还没有表</p>
        ) : (
          <ul className="table-list">
            {project.tables.map((table) => (
              <li key={table.id}>
                <button
                  type="button"
                  className={table.id === selected?.id ? "active" : undefined}
                  onClick={() => setSelectedId(table.id)}
                >
                  <strong>{table.name}</strong>
                  <span>
                    {table.fields.length} 字段 · {table.indexes.length} 索引
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <section className="table-editor" aria-label="表编辑器">
        {selected ? (
          <>
            <div className="table-editor-head">
              <label className="title-field">
                <span>表名</span>
                <EditableText
                  value={selected.name}
                  ariaLabel="表名"
                  onCommit={commitTableName}
                />
              </label>
              <label className="comment-field">
                <span>表注释</span>
                <EditableText
                  value={selected.comment}
                  ariaLabel="表注释"
                  onCommit={commitTableComment}
                />
              </label>
            </div>
            <FieldGrid key={selected.id} tableId={selected.id} />
            <IndexEditor tableId={selected.id} />
          </>
        ) : (
          <div className="empty-state">
            <p>还没有表。先新建一张表，再添加字段。</p>
            <button
              type="button"
              onClick={() => {
                const next = addTable(useProjectStore.getState().project);
                useProjectStore.getState().updateProject(() => next);
                const created = next.tables[next.tables.length - 1];
                if (created) {
                  setSelectedId(created.id);
                }
              }}
            >
              + 新建表
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
