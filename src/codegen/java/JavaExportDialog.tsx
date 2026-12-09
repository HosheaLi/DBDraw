import { useEffect, useMemo, useState } from "react";

import { backend, backendErrorMessage, isBackendError } from "../../lib/backend";
import { useProjectStore } from "../../model/store";
import { generateJava, JavaCodegenError, type JavaTemplate } from "./generate";

export interface JavaExportDialogProps {
  onClose(): void;
  onExported(path: string): void;
  requestConfirm: (
    message: string,
    confirmLabel?: string,
    cancelLabel?: string,
  ) => Promise<boolean>;
}

const TEMPLATES: { value: JavaTemplate; label: string }[] = [
  { value: "plain", label: "plain（显式 getter/setter）" },
  { value: "jpa", label: "JPA（jakarta.persistence）" },
  { value: "mybatis-plus", label: "MyBatis-Plus" },
];

export function JavaExportDialog({
  onClose,
  onExported,
  requestConfirm,
}: JavaExportDialogProps) {
  const project = useProjectStore((state) => state.project);
  const [template, setTemplate] = useState<JavaTemplate>("plain");
  const [lombok, setLombok] = useState(false);
  const [packageName, setPackageName] = useState("com.example.dbdraw");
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

  const generated = useMemo(() => {
    try {
      const files = generateJava(project, {
        template,
        lombok: template === "plain" && lombok,
        packageName,
      });
      return { files, error: null as string | null };
    } catch (error) {
      return {
        files: [],
        error:
          error instanceof JavaCodegenError
            ? error.issues.join("\n")
            : backendErrorMessage(error),
      };
    }
  }, [project, template, lombok, packageName]);

  const packagePath = packageName.split(".").join("/");

  const exportNow = async () => {
    if (generated.error !== null || generated.files.length === 0) {
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const target = await backend.pickJavaDir();
      const files = generated.files.map((file) => ({
        fileName: file.fileName,
        content: file.content,
      }));
      const conflicts = await backend.javaExportConflicts(
        target.token,
        packagePath,
        files.map((file) => file.fileName),
      );
      let overwrite = false;
      if (conflicts.length > 0) {
        overwrite = await requestConfirm(
          `目标目录已有 ${conflicts.length} 个同名文件（${conflicts
            .slice(0, 5)
            .join("、")}${conflicts.length > 5 ? "…" : ""}），覆盖？`,
          "覆盖",
        );
        if (!overwrite) {
          return;
        }
      }

      const result = await backend.exportJava(
        target.token,
        packagePath,
        files,
        overwrite,
      );
      if (!result.written) {
        setFailure("导出未写入：目标文件冲突，请重试");
        return;
      }
      onExported(result.path);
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
        aria-label="导出 Java 实体"
      >
        <h2>导出 Java 实体</h2>

        <div className="export-grid">
          <label>
            <span>模板</span>
            <select
              value={template}
              onChange={(event) => setTemplate(event.target.value as JavaTemplate)}
            >
              {TEMPLATES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="export-check">
            <input
              type="checkbox"
              checked={template === "plain" && lombok}
              disabled={template !== "plain"}
              onChange={(event) => setLombok(event.target.checked)}
            />
            plain 使用 Lombok @Data
          </label>

          <label className="export-wide">
            <span>包名</span>
            <input
              value={packageName}
              placeholder="com.example.dbdraw"
              onChange={(event) => setPackageName(event.target.value.trim())}
            />
          </label>
        </div>

        <div className="export-summary">
          <p>
            {generated.files.length} 个类 → <strong>{packagePath || "（空包名）"}</strong>
          </p>
          <p className="muted">
            {generated.files.map((file) => file.className).join("、")}
          </p>
          {generated.error ? (
            <p className="error-text" role="alert">
              {generated.error}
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
            disabled={busy || generated.error !== null || generated.files.length === 0}
            onClick={() => void exportNow()}
          >
            选择目录并导出…
          </button>
        </div>
      </div>
    </div>
  );
}
