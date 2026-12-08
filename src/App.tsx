import { useCallback, useEffect, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { backend, backendErrorMessage, isBackendError } from "./lib/backend";
import { createEmptyProject } from "./model/factory";
import { serializeProject } from "./model/serialize";
import { shouldOfferDraft } from "./model/session";
import { selectDirty, useProjectStore } from "./model/store";
import { parseProject, ProjectParseError } from "./model/validation";
import "./App.css";

interface ConfirmState {
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  resolve: (accepted: boolean) => void;
}

export default function App() {
  const project = useProjectStore((state) => state.project);
  const session = useProjectStore((state) => state.session);
  const dirty = useProjectStore(selectDirty);
  const [status, setStatus] = useState("就绪");
  const [busy, setBusy] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [errorDialog, setErrorDialog] = useState<string | null>(null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const exitingRef = useRef(false);
  const confirmRef = useRef<ConfirmState | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const requestConfirm = useCallback(
    (message: string, confirmLabel = "确定", cancelLabel = "取消"): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        const next = { message, confirmLabel, cancelLabel, resolve };
        confirmRef.current = next;
        setConfirmState(next);
      }),
    [],
  );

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
    const buttons = Array.from(modalRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    buttons[buttons.length - 1]?.focus();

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
    if (dirtyRef.current && !(await requestConfirm("当前项目有未保存修改，新建将丢弃这些修改。继续？", "新建"))) {
      return;
    }
    useProjectStore.getState().replaceProject(createEmptyProject(), null);
    void backend.clearDraft().catch(() => undefined);
    setStatus("已新建项目");
  }, [requestConfirm]);

  const openProject = useCallback(async () => {
    if (dirtyRef.current && !(await requestConfirm("当前项目有未保存修改，打开新文件将丢弃这些修改。继续？", "打开"))) {
      return;
    }
    setBusy(true);
    try {
      const opened = await backend.openProject();
      if (!opened) {
        setStatus("已取消打开");
        return;
      }
      const parsed = parseProject(opened.content);
      useProjectStore
        .getState()
        .replaceProject(parsed, { token: opened.token, path: opened.path, meta: opened.meta });
      await backend.clearDraft();
      setStatus(`已打开 ${opened.path}`);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }, [requestConfirm, showError]);

  const persist = useCallback(
    async (force: boolean, saveAs = false): Promise<boolean> => {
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
          const reload = await requestConfirm(
            "磁盘文件已被外部修改。重新加载磁盘内容会丢弃当前修改；取消后可继续选择覆盖或另存。",
            "重新加载",
            "继续",
          );
          if (reload) {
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
          const overwrite = await requestConfirm(
            "是否覆盖磁盘文件？取消将改为另存为。",
            "覆盖",
            "另存为",
          );
          return persist(true, !overwrite);
        }
        showError(error);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [requestConfirm, showError],
  );

  const restoreDraft = useCallback(async () => {
    try {
      const restored = await backend.restoreDraft();
      if (!restored) {
        setDraftPrompt(false);
        return;
      }
      const parsed = parseProject(restored.content);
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
      if (dirtyRef.current && !(await requestConfirm("有未保存修改，确定退出？", "退出"))) {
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
  }, [requestConfirm]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey) {
        return;
      }
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        void persist(false, event.shiftKey);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [persist]);

  return (
    <div className="app">
      <header className="toolbar">
        <span className="brand">DBDraw</span>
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
        <span className="spacer" />
        <span className="path" title={session?.path ?? ""}>
          {session?.path ?? "未命名"} {dirty ? "•" : ""}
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

      <main className="workspace">
        <h1>{project.name}</h1>
        <p className="meta">
          {project.tables.length} 张表 · {project.relations.length} 条关系
        </p>
        {project.tables.length === 0 ? (
          <p className="hint">Step 1：模型、撤销与文件会话已就绪，画布与表格编辑将在后续接入。</p>
        ) : (
          <ul className="table-list">
            {project.tables.map((table) => (
              <li key={table.id}>
                <strong>{table.name}</strong>
                <span>
                  {table.fields.length} 字段 · {table.indexes.length} 索引
                </span>
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer className="statusbar">{status}</footer>

      {errorDialog && (
        <div className="modal-backdrop" role="presentation">
          <div className="modal" role="alertdialog" aria-modal="true" aria-label="错误">
            <p>{errorDialog}</p>
            <div className="modal-actions">
              <button type="button" className="primary" onClick={() => setErrorDialog(null)}>
                确定
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmState && (
        <div className="modal-backdrop" role="presentation">
          <div ref={modalRef} className="modal" role="alertdialog" aria-modal="true" aria-label="确认">
            <p>{confirmState.message}</p>
            <div className="modal-actions">
              <button type="button" onClick={() => settleConfirm(false)}>
                {confirmState.cancelLabel}
              </button>
              <button type="button" className="primary" onClick={() => settleConfirm(true)}>
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
