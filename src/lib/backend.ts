import { invoke } from "@tauri-apps/api/core";

import type { Draft, FileMeta, OpenedProject } from "../model/types";

export interface DraftCheck {
  draft: Draft | null;
  currentMeta: FileMeta | null;
}

export interface RestoredDraft {
  token: string | null;
  path: string | null;
  content: string;
  meta: FileMeta | null;
}

export interface ReloadedProject {
  content: string;
  meta: FileMeta;
}

export interface BackendError {
  code: string;
  message: string;
  meta?: FileMeta;
}

export function isBackendError(value: unknown): value is BackendError {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    typeof (value as Record<string, unknown>).code === "string" &&
    "message" in value
  );
}

export function backendErrorMessage(error: unknown): string {
  if (isBackendError(error)) {
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export const backend = {
  openProject(): Promise<OpenedProject | null> {
    return invoke<OpenedProject | null>("open_project_dialog");
  },

  saveProject(
    token: string,
    content: string,
    baseMtimeMs: number | null,
    baseHash: string | null,
  ): Promise<FileMeta> {
    return invoke<FileMeta>("save_project", { token, content, baseMtimeMs, baseHash });
  },

  saveProjectAs(content: string, suggestedName?: string): Promise<OpenedProject> {
    return invoke<OpenedProject>("save_project_as", { content, suggestedName });
  },

  exportSql(content: string, suggestedName?: string): Promise<string> {
    return invoke<string>("export_sql", { content, suggestedName });
  },

  pickJavaDir(): Promise<{ token: string; path: string }> {
    return invoke<{ token: string; path: string }>("pick_java_dir");
  },

  javaExportConflicts(
    token: string,
    packagePath: string,
    fileNames: string[],
  ): Promise<string[]> {
    return invoke<string[]>("java_export_conflicts", {
      token,
      packagePath,
      fileNames,
    });
  },

  exportJava(
    token: string,
    packagePath: string,
    files: { fileName: string; content: string }[],
    overwrite: boolean,
  ): Promise<{ path: string; written: boolean; conflicts: string[] }> {
    return invoke<{ path: string; written: boolean; conflicts: string[] }>("export_java", {
      token,
      packagePath,
      files,
      overwrite,
    });
  },

  reloadProject(token: string): Promise<ReloadedProject> {
    return invoke<ReloadedProject>("reload_project", { token });
  },

  backupMigration(token: string, version: number): Promise<string> {
    return invoke<string>("backup_migration", { token, version });
  },

  writeDraft(
    content: string,
    filePath: string | null,
    baseMtimeMs: number | null,
    baseHash: string | null,
  ): Promise<Draft> {
    return invoke<Draft>("write_draft", { content, filePath, baseMtimeMs, baseHash });
  },

  readDraft(): Promise<Draft | null> {
    return invoke<Draft | null>("read_draft");
  },

  clearDraft(): Promise<void> {
    return invoke<void>("clear_draft");
  },

  checkDraft(): Promise<DraftCheck> {
    return invoke<DraftCheck>("check_draft");
  },

  restoreDraft(): Promise<RestoredDraft | null> {
    return invoke<RestoredDraft | null>("restore_draft");
  },

  getRecentPath(): Promise<string | null> {
    return invoke<string | null>("get_recent_path");
  },

  confirmClose(): Promise<void> {
    return invoke<void>("confirm_close");
  },

  confirmQuit(): Promise<void> {
    return invoke<void>("confirm_quit");
  },
};
