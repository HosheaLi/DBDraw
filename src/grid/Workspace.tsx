import { useEffect } from "react";

import { Canvas } from "../canvas/Canvas";
import { RelationList } from "../canvas/RelationList";
import { useCanvasUiStore } from "../canvas/uiStore";
import { MAX_TABLE_COMMENT_LENGTH, validateComment } from "../model/identifiers";
import { useProjectStore } from "../model/store";
import { patchTable, removeTable } from "../model/tableOps";
import { EditableText } from "./EditableText";
import { validateTableName } from "./fieldRules";
import { FieldGrid } from "./FieldGrid";
import { IndexEditor } from "./IndexEditor";

export interface WorkspaceProps {
  requestConfirm: (
    message: string,
    confirmLabel?: string,
    cancelLabel?: string,
    tone?: "normal" | "danger",
  ) => Promise<boolean>;
}

/** Step 3 工作区：画布 + 选中表的字段/索引/关系检查器。 */
export function Workspace({ requestConfirm }: WorkspaceProps) {
  const project = useProjectStore((state) => state.project);
  const selectedTableId = useCanvasUiStore((state) => state.selectedTableId);
  const selectTable = useCanvasUiStore((state) => state.selectTable);

  const selected = project.tables.find((table) => table.id === selectedTableId) ?? null;

  useEffect(() => {
    if (selectedTableId && !selected) {
      selectTable(null);
    }
  }, [selected, selectedTableId, selectTable]);

  useEffect(() => {
    const focusName = () => {
      window.setTimeout(() => {
        const input = document.querySelector<HTMLInputElement>(".title-field .cell-input");
        input?.focus();
        input?.select();
      }, 0);
    };
    window.addEventListener("dbdraw:focus-table-name", focusName);
    return () => window.removeEventListener("dbdraw:focus-table-name", focusName);
  }, []);

  const commitTableName = (next: string): string | null => {
    if (!selected) {
      return null;
    }
    const latest = useProjectStore.getState().project;
    const table = latest.tables.find((candidate) => candidate.id === selected.id);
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
        .updateProject((value) => patchTable(value, selected.id, { comment: next }));
    }
    return null;
  };

  const deleteTable = async () => {
    if (!selected) {
      return;
    }
    const accepted = await requestConfirm(
      `删除表「${selected.name}」？相关关系、以及子表中指向它的外键列会一并删除。`,
      "删除",
      "取消",
      "danger",
    );
    if (!accepted) {
      return;
    }
    useProjectStore.getState().updateProject((value) => removeTable(value, selected.id));
    selectTable(null);
  };

  return (
    <main className="workspace">
      <section className="canvas-pane" aria-label="画布">
        <Canvas />
      </section>

      <aside className={`inspector${selected ? "" : " empty"}`} aria-label="表编辑器">
        {selected ? (
          <>
            <div className="table-editor-head">
              <label className="title-field">
                <span>表名</span>
                <EditableText
                  value={selected.name}
                  ariaLabel="表名"
                  validate={(next) => validateTableName(project, selected, next)}
                  onCommit={commitTableName}
                />
              </label>
              <label className="comment-field">
                <span>表注释</span>
                <EditableText
                  value={selected.comment}
                  ariaLabel="表注释"
                  validate={(next) => validateComment(next, MAX_TABLE_COMMENT_LENGTH, "表注释")}
                  onCommit={commitTableComment}
                />
              </label>
              <button
                type="button"
                className="danger-button table-delete"
                onClick={() => void deleteTable()}
              >
                删除表
              </button>
            </div>
            <FieldGrid key={selected.id} tableId={selected.id} requestConfirm={requestConfirm} />
            <IndexEditor tableId={selected.id} />
            <RelationList tableId={selected.id} requestConfirm={requestConfirm} />
          </>
        ) : (
          <div className="empty-state">
            <p>点击画布中的表编辑字段；或点画布左上角「+ 新建表」。</p>
            <p className="hint">从表节点右侧锚点拖到另一张表可建立 1:N，起点是子表、落点是父表。</p>
          </div>
        )}
      </aside>
    </main>
  );
}
