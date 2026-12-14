import { useCallback, useEffect, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { useCanvasUiStore } from "./canvas/uiStore";
import { flushActiveEditable, isEditableTarget } from "./lib/dom";
import { useDialogFocus } from "./lib/dialog";
import { backend, backendErrorMessage, isBackendError } from "./lib/backend";
import { ExportDialog } from "./ddl/ExportDialog";
import { JavaExportDialog } from "./codegen/java/JavaExportDialog";
import { Workspace } from "./grid/Workspace";
import { createEmptyProject } from "./model/factory";
import { serializeProject } from "./model/serialize";
import { readSchemaVersion } from "./model/migrate";
import { CURRENT_SCHEMA_VERSION } from "./model/types";
import { shouldOfferDraft } from "./model/session";
import { selectDirty, useProjectStore } from "./model/store";
import { parseProject, ProjectParseError } from "./model/validation";
import "./App.css";

interface ConfirmState {
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: "normal" | "danger";
  resolve: (accepted: boolean) => void;
}

interface ChoiceOption {
  value: string;
  label: string;
  tone?: "normal" | "danger" | "primary";
}

interface ChoiceState {
  message: string;
  options: ChoiceOption[];
  resolve: (value: string | null) => void;
}

function ErrorDialog({ message, onClose }: { message: string; onClose: () => void }) {
  const ref = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div className="modal-backdrop" role="presentation">
      <div
        ref={ref}
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="error-dialog-text"
        tabIndex={-1}
      >
        <p id="error-dialog-text">{message}</p>
        <div className="modal-actions">
          <button type="button" className="primary" onClick={onClose}>
            确定
          </button>
        </div>
      </div>
    </div>
  );
}

function HelpDialog({ onClose }: { onClose: () => void }) {
  const ref = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div className="modal-backdrop" role="presentation">
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-dialog-title"
        tabIndex={-1}
      >
        <h2 id="help-dialog-title">键盘快捷键</h2>
        <ul className="help-list">
          <li>
            <kbd>⌘N</kbd> 新建项目
          </li>
          <li>
            <kbd>⌘O</kbd> 打开项目
          </li>
          <li>
            <kbd>⌘S</kbd> 保存
          </li>
          <li>
            <kbd>⇧⌘S</kbd> 另存为
          </li>
          <li>
            <kbd>⌘F</kbd> 查找表
          </li>
          <li>
            <kbd>⌘Z</kbd> 撤销 / <kbd>⇧⌘Z</kbd> 重做
          </li>
          <li>
            <kbd>Esc</kbd> 取消当前编辑或关闭浮层
          </li>
        </ul>
        <div className="modal-actions">
          <button type="button" className="primary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

function ChoiceDialog({
  state,
  onSettle,
}: {
  state: ChoiceState;
  onSettle: (value: string | null) => void;
}) {
  const ref = useDialogFocus<HTMLDivElement>(() => onSettle(null));
  return (
    <div className="modal-backdrop" role="presentation">
      <div
        ref={ref}
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="choice-dialog-text"
        tabIndex={-1}
      >
        <p id="choice-dialog-text">{state.message}</p>
        <div className="modal-actions">
          {state.options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={
                option.tone === "primary"
                  ? "primary"
                  : option.tone === "danger"
                    ? "danger"
                    : undefined
              }
              onClick={() => onSettle(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const project = useProjectStore((state) => state.project);
  const session = useProjectStore((state) => state.session);
  const dirty = useProjectStore(selectDirty);
  const canUndo = useProjectStore((state) => state.history.past.length > 0);
  const canRedo = useProjectStore((state) => state.history.future.length > 0);
  const [status, setStatus] = useState("就绪");
  const [busy, setBusy] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [choiceState, setChoiceState] = useState<ChoiceState | null>(null);
  const [errorDialog, setErrorDialog] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [javaExportOpen, setJavaExportOpen] = useState(false);
  const exitingRef = useRef(false);
  const confirmRef = useRef<ConfirmState | null>(null);
  const choiceRef = useRef<ChoiceState | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const hasUnsavedChanges = useCallback(() => {
    flushActiveEditable();
    return selectDirty(useProjectStore.getState());
  }, []);

  const requestConfirm = useCallback(
    (
      message: string,
      confirmLabel = "确定",
      cancelLabel = "取消",
      tone: "normal" | "danger" = "normal",
    ): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        const next = { message, confirmLabel, cancelLabel, tone, resolve };
        confirmRef.current = next;
        setConfirmState(next);
      }),
    [],
  );

  const requestChoice = useCallback(
    (message: string, options: ChoiceOption[]): Promise<string | null> =>
      new Promise<string | null>((resolve) => {
        const next = { message, options, resolve };
        choiceRef.current = next;
        setChoiceState(next);
      }),
    [],
  );

  const settleChoice = useCallback((value: string | null) => {
    const current = choiceRef.current;
    choiceRef.current = null;
    setChoiceState(null);
    current?.resolve(value);
  }, []);

  const settleConfirm = useCallback((accepted: boolean) => {
    const current = confirmRef.current;
    confirmRef.current = null;
    setConfirmState(null);
    current?.resolve(accepted);
  }, []);

  useEffect(() => {
    if (!confirmState) {
      return;
    }
    const buttons = Array.from(
      modalRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    const initial = confirmState.tone === "danger" ? buttons[0] : buttons[buttons.length - 1];
    initial?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        settleConfirm(false);
        return;
      }
      if (event.key !== "Tab" || buttons.length === 0) {
        return;
      }
      event.preventDefault();
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.shiftKey
        ? (index - 1 + buttons.length) % buttons.length
        : (index + 1) % buttons.length;
      buttons[next].focus();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmState, settleConfirm]);

  const showError = useCallback((error: unknown) => {
    if (isBackendError(error) && error.code === "cancelled") {
      return;
    }
    const message =
      error instanceof ProjectParseError
        ? [error.message, ...error.issues].join("\n")
        : backendErrorMessage(error);
    setStatus(message);
    setErrorDialog(message);
  }, []);

  const newProject = useCallback(async () => {
    if (
      hasUnsavedChanges() &&
      !(await requestConfirm(
        "当前项目有未保存修改，新建将丢弃这些修改。继续？",
        "新建",
        "取消",
        "danger",
      ))
    ) {
      return;
    }
    useProjectStore.getState().replaceProject(createEmptyProject(), null);
    useCanvasUiStore.getState().selectTable(null);
    void backend.clearDraft().catch(() => undefined);
    setStatus("已新建项目");
  }, [requestConfirm]);

  const openProject = useCallback(async () => {
    if (
      hasUnsavedChanges() &&
      !(await requestConfirm(
        "当前项目有未保存修改，打开新文件将丢弃这些修改。继续？",
        "打开",
        "取消",
        "danger",
      ))
    ) {
      return;
    }
    setBusy(true);
    try {
      const opened = await backend.openProject();
      if (!opened) {
        setStatus("已取消打开");
        return;
      }
      const startedAt = performance.now();
      const sourceVersion = readSchemaVersion(opened.content);
      if (sourceVersion !== null && sourceVersion < CURRENT_SCHEMA_VERSION) {
        await backend.backupMigration(opened.token, sourceVersion);
      }
      const parsed = parseProject(opened.content);
      const parseMs = performance.now() - startedAt;
      useProjectStore
        .getState()
        .replaceProject(parsed, { token: opened.token, path: opened.path, meta: opened.meta });
      useCanvasUiStore.getState().selectTable(null);
      await backend.clearDraft();
      if (import.meta.env.DEV) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setStatus(
              `已打开 ${opened.path}（解析 ${parseMs.toFixed(0)}ms · 到首帧 ${(
                performance.now() - startedAt
              ).toFixed(0)}ms）`,
            );
          });
        });
      } else {
        setStatus(`已打开 ${opened.path}`);
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }, [hasUnsavedChanges, requestConfirm, showError]);

  const persist = useCallback(
    async (force: boolean, saveAs = false): Promise<boolean> => {
      flushActiveEditable();
      const state = useProjectStore.getState();
      const content = serializeProject(state.project);
      setBusy(true);
      try {
        if (state.session && !saveAs) {
          const base = force ? null : state.session.meta;
          const meta = await backend.saveProject(
            state.session.token,
            content,
            base?.mtimeMs ?? null,
            base?.hash ?? null,
          );
          useProjectStore.getState().markSaved(meta);
          await backend.clearDraft();
          setStatus("已保存");
          return true;
        }

        const opened = await backend.saveProjectAs(
          content,
          `${state.project.name || "untitled"}.erd.json`,
        );
        const parsed = parseProject(opened.content);
        useProjectStore
          .getState()
          .replaceProject(parsed, { token: opened.token, path: opened.path, meta: opened.meta });
        await backend.clearDraft();
        setStatus(`已保存到 ${opened.path}`);
        return true;
      } catch (error) {
        if (isBackendError(error) && error.code === "cancelled") {
          setStatus("已取消保存");
          return false;
        }
        if (isBackendError(error) && error.code === "conflict" && !force && state.session) {
          const choice = await requestChoice(
            "磁盘文件已被外部修改。重新加载会丢弃当前修改；覆盖会写入磁盘；另存为保留当前内容。",
            [
              { value: "cancel", label: "取消" },
              { value: "reload", label: "重新加载", tone: "danger" },
              { value: "overwrite", label: "覆盖", tone: "danger" },
              { value: "save-as", label: "另存为", tone: "primary" },
            ],
          );
          if (!choice || choice === "cancel") {
            return false;
          }
          if (choice === "reload") {
            try {
              const reloaded = await backend.reloadProject(state.session.token);
              const parsed = parseProject(reloaded.content);
              useProjectStore
                .getState()
                .replaceProject(parsed, { ...state.session, meta: reloaded.meta });
              setStatus("已重新加载磁盘内容");
              return true;
            } catch (reloadError) {
              showError(reloadError);
              return false;
            }
          }
          return persist(true, choice === "save-as");
        }
        showError(error);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [requestChoice, showError],
  );

  const restoreDraft = useCallback(async () => {
    try {
      const restored = await backend.restoreDraft();
      if (!restored) {
        setDraftPrompt(false);
        return;
      }
      const parsed = parseProject(restored.content);
      const draftVersion = readSchemaVersion(restored.content);
      if (restored.token && draftVersion !== null && draftVersion < CURRENT_SCHEMA_VERSION) {
        // 原文件可能已删除；备份失败不应阻断草稿恢复。
        await backend.backupMigration(restored.token, draftVersion).catch(() => undefined);
      }
      const restoredSession =
        restored.token && restored.path
          ? { token: restored.token, path: restored.path, meta: restored.meta }
          : null;

      let baseline = createEmptyProject("草稿基准");
      if (restoredSession) {
        try {
          const reloaded = await backend.reloadProject(restoredSession.token);
          baseline = parseProject(reloaded.content);
        } catch {
          baseline = createEmptyProject("磁盘文件不可用");
        }
      }

      useProjectStore.getState().replaceProject(parsed, restoredSession, baseline);
      setDraftPrompt(false);
      setStatus("已恢复草稿（尚未保存）");
    } catch (error) {
      showError(error);
    }
  }, [showError]);

  const discardDraft = useCallback(async () => {
    try {
      await backend.clearDraft();
      setStatus("已丢弃草稿");
    } catch (error) {
      showError(error);
    } finally {
      setDraftPrompt(false);
    }
  }, [showError]);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const timer = window.setTimeout(() => {
      const state = useProjectStore.getState();
      if (state.project === state.baseline) {
        return;
      }
      void backend
        .writeDraft(
          serializeProject(state.project),
          state.session?.path ?? null,
          state.session?.meta?.mtimeMs ?? null,
          state.session?.meta?.hash ?? null,
        )
        .catch(() => undefined);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [project, session, dirty]);

  useEffect(() => {
    let disposed = false;
    let unlisteners: UnlistenFn[] = [];

    const confirmExit = async (quit: boolean) => {
      if (exitingRef.current) {
        return;
      }
      exitingRef.current = true;
      if (
        hasUnsavedChanges() &&
        !(await requestConfirm("有未保存修改，确定退出？", "退出", "取消", "danger"))
      ) {
        exitingRef.current = false;
        return;
      }
      try {
        if (quit) {
          await backend.confirmQuit();
        } else {
          await backend.confirmClose();
        }
      } catch {
        exitingRef.current = false;
      }
    };

    void Promise.all([
      listen("close-requested", () => void confirmExit(false)),
      listen("quit-requested", () => void confirmExit(true)),
    ])
      .then((listeners) => {
        if (disposed) {
          listeners.forEach((unlisten) => unlisten());
        } else {
          unlisteners = listeners;
        }
      })
      .catch(() => undefined);

    void backend
      .checkDraft()
      .then(({ draft, currentMeta }) => {
        if (!disposed && shouldOfferDraft(draft, currentMeta)) {
          setDraftPrompt(true);
        }
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [hasUnsavedChanges, requestConfirm]);

  useEffect(() => {
    const title = `${project.name || "未命名项目"}${dirty ? " — 已编辑" : ""}`;
    document.title = title;
    try {
      void getCurrentWindow()
        .setTitle(title)
        .catch(() => undefined);
    } catch {
      // 浏览器/测试环境没有 Tauri 窗口 API。
    }
  }, [project.name, dirty]);

  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    void listen<string>("menu-command", (event) => {
      switch (event.payload) {
        case "new":
          void newProject();
          break;
        case "open":
          void openProject();
          break;
        case "save":
          void persist(false);
          break;
        case "save-as":
          void persist(false, true);
          break;
        case "export-sql":
          setExportOpen(true);
          break;
        case "export-java":
          setJavaExportOpen(true);
          break;
        case "fit":
          window.dispatchEvent(new CustomEvent("dbdraw:fit"));
          break;
        case "help":
          setHelpOpen(true);
          break;
      }
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [newProject, openProject, persist]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "n") {
        event.preventDefault();
        void newProject();
        return;
      }
      if (key === "o") {
        event.preventDefault();
        void openProject();
        return;
      }
      if (key === "s") {
        event.preventDefault();
        void persist(false, event.shiftKey);
        return;
      }
      // 输入框内交给浏览器原生撤销，不抢 Cmd+Z。
      if (isEditableTarget(event.target)) {
        return;
      }
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          useProjectStore.getState().redo();
        } else {
          useProjectStore.getState().undo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [newProject, openProject, persist]);

  return (
    <div className="app">
      <header className="toolbar">
        <button type="button" onClick={() => void newProject()} disabled={busy}>
          新建
        </button>
        <button type="button" onClick={() => void openProject()} disabled={busy}>
          打开…
        </button>
        <button type="button" onClick={() => void persist(false)} disabled={busy}>
          保存
        </button>
        <button type="button" onClick={() => void persist(false, true)} disabled={busy}>
          另存为…
        </button>
        <button type="button" onClick={() => setExportOpen(true)} disabled={busy}>
          导出 SQL…
        </button>
        <button type="button" onClick={() => setJavaExportOpen(true)} disabled={busy}>
          导出 Java…
        </button>
        <button type="button" onClick={() => useProjectStore.getState().undo()} disabled={!canUndo}>
          撤销
        </button>
        <button type="button" onClick={() => useProjectStore.getState().redo()} disabled={!canRedo}>
          重做
        </button>
        <span className="spacer" />
        <span className="path" title={`${session?.path ?? "未命名"}${dirty ? "（未保存）" : ""}`}>
          {session?.path ?? "未命名"}
          {dirty ? " · 未保存" : ""}
        </span>
      </header>

      {draftPrompt && (
        <div className="banner">
          <span>检测到比当前文件更新的草稿，是否恢复？</span>
          <button type="button" onClick={() => void restoreDraft()}>
            恢复
          </button>
          <button type="button" onClick={() => void discardDraft()}>
            丢弃
          </button>
        </div>
      )}

      <Workspace requestConfirm={requestConfirm} />

      <footer className="statusbar" role="status" aria-live="polite" title={status}>
        {status}
      </footer>

      {errorDialog ? (
        <ErrorDialog message={errorDialog} onClose={() => setErrorDialog(null)} />
      ) : null}

      {exportOpen ? (
        <ExportDialog
          onClose={() => setExportOpen(false)}
          onExported={(path) => setStatus(`已导出 ${path}`)}
        />
      ) : null}

      {javaExportOpen ? (
        <JavaExportDialog
          onClose={() => setJavaExportOpen(false)}
          onExported={(path) => setStatus(`已导出 Java 到 ${path}`)}
        />
      ) : null}

      {confirmState && (
        <div className="modal-backdrop" role="presentation">
          <div
            ref={modalRef}
            className="modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-text"
          >
            <p id="confirm-dialog-text">{confirmState.message}</p>
            <div className="modal-actions">
              <button type="button" onClick={() => settleConfirm(false)}>
                {confirmState.cancelLabel}
              </button>
              <button
                type="button"
                className={confirmState.tone === "danger" ? "danger" : "primary"}
                onClick={() => settleConfirm(true)}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {choiceState ? <ChoiceDialog state={choiceState} onSettle={settleChoice} /> : null}

      {helpOpen ? <HelpDialog onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}
