import { create } from "zustand";

import { createEmptyProject } from "./factory";
import {
  DEFAULT_HISTORY_OPTIONS,
  EMPTY_HISTORY,
  pushHistory,
  redoHistory,
  undoHistory,
  type History,
} from "./history";
import type { FileMeta, Project } from "./types";

export interface FileSession {
  token: string;
  path: string;
  meta: FileMeta | null;
}

export interface ProjectStore {
  project: Project;
  baseline: Project;
  history: History;
  session: FileSession | null;
  replaceProject(project: Project, session?: FileSession | null, baseline?: Project): void;
  updateProject(recipe: (project: Project) => Project, mergeKey?: string): void;
  undo(): void;
  redo(): void;
  markSaved(meta: FileMeta, session?: FileSession): void;
  setSession(session: FileSession | null): void;
}

const initialProject = createEmptyProject();

export const useProjectStore = create<ProjectStore>()((set, get) => ({
  project: initialProject,
  baseline: initialProject,
  history: EMPTY_HISTORY,
  session: null,

  replaceProject(project, session = null, baseline = project) {
    set({
      project,
      baseline,
      history: EMPTY_HISTORY,
      session,
    });
  },

  updateProject(recipe, mergeKey) {
    const { project, history } = get();
    const next = recipe(project);
    if (next === project) {
      return;
    }
    set({
      project: next,
      history: pushHistory(history, project, DEFAULT_HISTORY_OPTIONS, mergeKey ?? null),
    });
  },

  undo() {
    const { project, history } = get();
    const result = undoHistory(history, project, DEFAULT_HISTORY_OPTIONS);
    if (result) {
      set({ project: result.project, history: result.history });
    }
  },

  redo() {
    const { project, history } = get();
    const result = redoHistory(history, project, DEFAULT_HISTORY_OPTIONS);
    if (result) {
      set({ project: result.project, history: result.history });
    }
  },

  markSaved(meta, session) {
    const current = get();
    set({
      baseline: current.project,
      session: session ?? (current.session ? { ...current.session, meta } : null),
    });
  },

  setSession(session) {
    set({ session });
  },
}));

export function selectDirty(state: ProjectStore): boolean {
  return state.project !== state.baseline;
}
