import { useState } from "react";

import {
  addRelation,
  isReferentialActionAllowed,
  REFERENTIAL_ACTIONS,
  removeRelation,
} from "../model/relations";
import { useProjectStore } from "../model/store";
import type { Relation, Table } from "../model/types";
import { useCanvasUiStore } from "./uiStore";

export interface RelationListProps {
  tableId: string;
  requestConfirm: (
    message: string,
    confirmLabel?: string,
    cancelLabel?: string,
    tone?: "normal" | "danger",
  ) => Promise<boolean>;
}

export function RelationList({ tableId, requestConfirm }: RelationListProps) {
  const project = useProjectStore((state) => state.project);
  const requestFocus = useCanvasUiStore((state) => state.requestFocus);
  const [adding, setAdding] = useState(false);
  const [parentId, setParentId] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const tables = new Map(project.tables.map((table) => [table.id, table]));
  const relations = project.relations.filter(
    (relation) => relation.childTable === tableId || relation.parentTable === tableId,
  );

  const fieldName = (table: Table | undefined, fieldId: string): string =>
    table?.fields.find((field) => field.id === fieldId)?.name ?? "?";

  const updateAction = (
    relationId: string,
    patch: Partial<Pick<Relation, "onDelete" | "onUpdate">>,
  ) => {
    useProjectStore.getState().updateProject((current) => ({
      ...current,
      relations: current.relations.map((relation) =>
        relation.id === relationId ? { ...relation, ...patch } : relation,
      ),
    }));
  };

  const createRelation = () => {
    const result = addRelation(project, tableId, parentId);
    if (result.error) {
      setAddError(result.error);
      return;
    }
    useProjectStore.getState().updateProject(() => result.project);
    setAdding(false);
    setAddError(null);
    setParentId("");
  };

  const remove = async (relation: Relation) => {
    const child = tables.get(relation.childTable);
    const parent = tables.get(relation.parentTable);
    const accepted = await requestConfirm(
      `删除关系「${child?.name ?? "?"}.${fieldName(child, relation.childField)} → ${
        parent?.name ?? "?"
      }.${fieldName(parent, relation.parentField)}」？子表外键列会一并删除。`,
      "删除",
      "取消",
      "danger",
    );
    if (!accepted) {
      return;
    }
    useProjectStore.getState().updateProject((current) => removeRelation(current, relation.id));
  };

  return (
    <section className="index-editor relation-list" aria-label="关系">
      <div className="index-editor-head">
        <h2>关系</h2>
        <span className="muted">{relations.length}</span>
        <button
          type="button"
          onClick={() => {
            setParentId(project.tables[0]?.id ?? "");
            setAddError(null);
            setAdding((current) => !current);
          }}
        >
          + 添加关系
        </button>
      </div>

      {adding ? (
        <form
          className="relation-add"
          onSubmit={(event) => {
            event.preventDefault();
            createRelation();
          }}
        >
          <div className="relation-add-row">
            <span className="muted">父表</span>
            <select
              autoFocus
              aria-label="父表"
              value={parentId}
              onChange={(event) => {
                setParentId(event.target.value);
                setAddError(null);
              }}
            >
              {project.tables.map((table) => (
                <option key={table.id} value={table.id}>
                  {table.name}
                </option>
              ))}
            </select>
          </div>
          {addError ? (
            <p className="error-text" role="alert">
              {addError}
            </p>
          ) : null}
          <div className="relation-add-actions">
            <button type="button" onClick={() => setAdding(false)}>
              取消
            </button>
            <button type="submit" className="btn-primary" disabled={!parentId}>
              创建关系
            </button>
          </div>
        </form>
      ) : null}

      {relations.length === 0 ? (
        <p className="hint">从表节点右侧锚点拖到另一张表建立 1:N：起点为子表、落点为父表。</p>
      ) : (
        <div className="relation-cards">
          {relations.map((relation) => {
            const child = tables.get(relation.childTable);
            const parent = tables.get(relation.parentTable);
            const isChildSide = relation.childTable === tableId;
            const setNullAllowed = isReferentialActionAllowed(project, relation, "SET NULL");
            const optionDisabled = (action: string) =>
              !isReferentialActionAllowed(project, relation, action);

            return (
              <div className="relation-card" key={relation.id}>
                <div className="relation-card-row">
                  <span className="relation-role">{isChildSide ? "子表侧" : "父表侧"}</span>
                  <span className="relation-title">
                    {child?.name ?? "?"}.{fieldName(child, relation.childField)}
                    {" → "}
                    {parent?.name ?? "?"}.{fieldName(parent, relation.parentField)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      requestFocus(isChildSide ? relation.parentTable : relation.childTable)
                    }
                  >
                    定位
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => void remove(relation)}
                  >
                    删除
                  </button>
                </div>

                <div className="relation-actions">
                  <label>
                    <span>ON DELETE</span>
                    <select
                      value={relation.onDelete}
                      onChange={(event) =>
                        updateAction(relation.id, {
                          onDelete: event.target.value as Relation["onDelete"],
                        })
                      }
                    >
                      {REFERENTIAL_ACTIONS.map((action) => (
                        <option key={action} value={action} disabled={optionDisabled(action)}>
                          {action}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>ON UPDATE</span>
                    <select
                      value={relation.onUpdate}
                      onChange={(event) =>
                        updateAction(relation.id, {
                          onUpdate: event.target.value as Relation["onUpdate"],
                        })
                      }
                    >
                      {REFERENTIAL_ACTIONS.map((action) => (
                        <option key={action} value={action} disabled={optionDisabled(action)}>
                          {action}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {relation.onDelete === "SET NULL" && !setNullAllowed ? (
                  <p className="error-text">SET NULL 需要外键列可空</p>
                ) : null}
                {relation.onUpdate === "SET NULL" && !setNullAllowed ? (
                  <p className="error-text">SET NULL 需要外键列可空</p>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
