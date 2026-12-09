import { useEffect, useMemo, useState } from "react";

import { backend, backendErrorMessage, isBackendError } from "../lib/backend";
import { useCanvasUiStore } from "../canvas/uiStore";
import { useProjectStore } from "../model/store";
import {
  buildDdl,
  selectExportScope,
  type ExportScope,
} from "./ddl";
import { DdlError } from "./sql";

export interface ExportDialogProps {
  onClose(): void;
  onExported(path: string): void;
}

type ScopeMode = "all" | "current";

export function ExportDialog({ onClose, onExported }: ExportDialogProps) {
  const project = useProjectStore((state) => state.project);
  const selectedTableId = useCanvasUiStore((state) => state.selectedTableId);
  const [scopeMode, setScopeMode] = useState<ScopeMode>("all");
  const [includeParents, setIncludeParents] = useState(true);
  const [targetDatabase, setTargetDatabase] = useState("");
  const [includeDrop, setIncludeDrop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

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

  const selectedTable = project.tables.find((table) => table.id === selectedTableId);

  const scope = useMemo<ExportScope | null>(() => {
    if (project.tables.length === 0) {
      return null;
    }
    if (scopeMode === "current") {
      if (!selectedTableId) {
        return null;
      }
      return selectExportScope(project, selectedTableId, includeParents);
    }
    return selectExportScope(project, null, false);
  }, [project, scopeMode, selectedTableId, includeParents]);

  const built = useMemo(() => {
    if (!scope) {
      return { sql: "", error: "先在画布选中一张表" as string | null };
    }
    try {
      const result = buildDdl(scope.project, {
        targetDatabase: targetDatabase || null,
        includeDrop,
      });
      return { sql: result.sql, error: null as string | null };
    } catch (error) {
      return {
        sql: "",
        error:
          error instanceof DdlError ? error.issues.join("\n") : backendErrorMessage(error),
      };
    }
  }, [scope, targetDatabase, includeDrop]);

  const suggestedName = `${
    scopeMode === "current" && selectedTable ? selectedTable.name : project.name || "schema"
  }.sql`;

  const exportNow = async () => {
    if (built.error || !built.sql) {
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const path = await backend.exportSql(built.sql, suggestedName);
      onExported(path);
      onClose();
    } catch (error) {
      if (isBackendError(error) && error.code === "cancelled") {
        return;
      }
      setFailure(backendErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal export-modal"
        role="dialog"
        aria-modal="true"
        aria-label="导出 SQL"
      >
        <h2>导出 MySQL 9 DDL</h2>

        <div className="export-grid">
          <label>
            <span>范围</span>
            <select
              value={scopeMode}
              onChange={(event) => setScopeMode(event.target.value as ScopeMode)}
            >
              <option value="all">全部表</option>
              <option value="current" disabled={!selectedTable}>
                当前表{selectedTable ? `「${selectedTable.name}」` : "（未选中）"}
              </option>
            </select>
          </label>

          {scopeMode === "current" ? (
            <label className="export-check">
              <input
                type="checkbox"
                checked={includeParents}
                onChange={(event) => setIncludeParents(event.target.checked)}
              />
              包含被引用的父表
            </label>
          ) : (
            <span />
          )}

          <label>
            <span>目标库（可选；DROP 时必填）</span>
            <input
              value={targetDatabase}
              placeholder="例如 dbdraw_test"
              onChange={(event) => setTargetDatabase(event.target.value.trim())}
            />
          </label>

          <label className="export-check">
            <input
              type="checkbox"
              checked={includeDrop}
              onChange={(event) => setIncludeDrop(event.target.checked)}
            />
            包含 DROP TABLE（反向拓扑）
          </label>
        </div>

        <div className="export-summary">
          <p>
            目标库：<strong>{targetDatabase || "未填写"}</strong>
            {targetDatabase ? "（脚本首行 USE）" : "（执行前需先 USE）"}
          </p>
          <p>
            {scope
              ? `${scope.project.tables.length} 张表 · ${scope.project.relations.length} 条外键`
              : "没有可导出的表"}
            {includeDrop ? " · 已开启 DROP" : " · 不包含 DROP"}
          </p>
          {scope && scope.missingParents.length > 0 ? (
            <p className="error-text">
              缺少父表：{scope.missingParents.join("、")}；指向它们的外键不会导出。
            </p>
          ) : null}
          {built.error ? (
            <p className="error-text" role="alert">
              {built.error}
            </p>
          ) : null}
          {failure ? (
            <p className="error-text" role="alert">
              {failure}
            </p>
          ) : null}
        </div>

        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || built.error !== null || built.sql.length === 0}
            onClick={() => void exportNow()}
          >
            导出 .sql…
          </button>
        </div>
      </div>
    </div>
  );
}
