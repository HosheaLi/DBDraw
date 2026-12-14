import { useMemo, useState } from "react";

import { backend, backendErrorMessage, isBackendError } from "../../lib/backend";
import { useDialogFocus } from "../../lib/dialog";
import { useProjectStore } from "../../model/store";
import { generateJava, JavaCodegenError, type JavaTemplate } from "./generate";

export interface JavaExportDialogProps {
  onClose(): void;
  onExported(path: string): void;
}

interface PendingExport {
  token: string;
  packagePath: string;
  files: { fileName: string; content: string }[];
  conflicts: string[];
}

const TEMPLATES: { value: JavaTemplate; label: string }[] = [
  { value: "plain", label: "plain（显式 getter/setter）" },
  { value: "jpa", label: "JPA（jakarta.persistence）" },
  { value: "mybatis-plus", label: "MyBatis-Plus" },
];

export function JavaExportDialog({ onClose, onExported }: JavaExportDialogProps) {
  const project = useProjectStore((state) => state.project);
  const [template, setTemplate] = useState<JavaTemplate>("plain");
  const [lombok, setLombok] = useState(false);
  const [packageName, setPackageName] = useState("com.example.dbdraw");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingExport | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose);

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
          error instanceof JavaCodegenError ? error.issues.join("\n") : backendErrorMessage(error),
      };
    }
  }, [project, template, lombok, packageName]);

  const packagePath = packageName.split(".").join("/");

  const runExport = async (
    token: string,
    targetPackage: string,
    files: { fileName: string; content: string }[],
    overwrite: boolean,
  ) => {
    setBusy(true);
    setFailure(null);
    try {
      const result = await backend.exportJava(token, targetPackage, files, overwrite);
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
      if (conflicts.length > 0) {
        setPending({
          token: target.token,
          packagePath,
          files,
          conflicts,
        });
        return;
      }
      setBusy(false);
      await runExport(target.token, packagePath, files, false);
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
        ref={dialogRef}
        className="modal export-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-java-title"
        tabIndex={-1}
      >
        <h2 id="export-java-title">导出 Java 实体</h2>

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
          <p className="muted">{generated.files.map((file) => file.className).join("、")}</p>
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

        {pending ? (
          <div className="dialog-confirm" role="alertdialog" aria-label="覆盖确认">
            <p>
              目标目录已有 {pending.conflicts.length} 个同名文件（
              {pending.conflicts.slice(0, 5).join("、")}
              {pending.conflicts.length > 5 ? "…" : ""}），覆盖？
            </p>
            <div className="dialog-confirm-actions">
              <button type="button" onClick={() => setPending(null)}>
                取消
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  const current = pending;
                  setPending(null);
                  void runExport(current.token, current.packagePath, current.files, true);
                }}
              >
                覆盖并导出
              </button>
            </div>
          </div>
        ) : null}

        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            disabled={
              busy || pending !== null || generated.error !== null || generated.files.length === 0
            }
            onClick={() => void exportNow()}
          >
            选择目录并导出…
          </button>
        </div>
      </div>
    </div>
  );
}
