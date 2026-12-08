import type { Project } from "./types";

export interface HistoryOptions {
  maxEntries: number;
  maxBytes: number;
  estimateBytes?: (project: Project) => number;
}

export const DEFAULT_HISTORY_OPTIONS: HistoryOptions = {
  maxEntries: 100,
  maxBytes: 32 * 1024 * 1024,
};

export interface History {
  past: Project[];
  future: Project[];
  lastMergeKey: string | null;
}

export const EMPTY_HISTORY: History = {
  past: [],
  future: [],
  lastMergeKey: null,
};

export function estimateProjectBytes(project: Project): number {
  return new TextEncoder().encode(JSON.stringify(project)).length;
}

function optionsFor(options: HistoryOptions): Required<HistoryOptions> {
  return {
    maxEntries: options.maxEntries,
    maxBytes: options.maxBytes,
    estimateBytes: options.estimateBytes ?? estimateProjectBytes,
  };
}

function totalBytes(projects: Project[], estimateBytes: (project: Project) => number): number {
  return projects.reduce((total, project) => total + estimateBytes(project), 0);
}

function trimPast(past: Project[], options: Required<HistoryOptions>): Project[] {
  let result = past;
  let bytes = totalBytes(result, options.estimateBytes);

  while (
    result.length > 0 &&
    (result.length > options.maxEntries || (bytes > options.maxBytes && result.length > 1))
  ) {
    bytes -= options.estimateBytes(result[0]);
    result = result.slice(1);
  }

  return result;
}

/**
 * 记录一次可撤销变更。相同 mergeKey 的连续变更合并成一条历史。
 */
export function pushHistory(
  history: History,
  current: Project,
  options: HistoryOptions,
  mergeKey: string | null = null,
): History {
  const resolved = optionsFor(options);

  if (mergeKey !== null && mergeKey === history.lastMergeKey && history.past.length > 0) {
    return { ...history, lastMergeKey: mergeKey };
  }

  const past = trimPast([...history.past, current], resolved);
  return { past, future: [], lastMergeKey: mergeKey };
}

export interface StepResult {
  project: Project;
  history: History;
}

export function undoHistory(
  history: History,
  current: Project,
  options: HistoryOptions,
): StepResult | null {
  if (history.past.length === 0) {
    return null;
  }

  const resolved = optionsFor(options);
  const previous = history.past[history.past.length - 1];
  const future = [current, ...history.future].slice(0, resolved.maxEntries);

  return {
    project: previous,
    history: {
      past: history.past.slice(0, -1),
      future,
      lastMergeKey: null,
    },
  };
}

export function redoHistory(
  history: History,
  current: Project,
  options: HistoryOptions,
): StepResult | null {
  if (history.future.length === 0) {
    return null;
  }

  const resolved = optionsFor(options);
  const next = history.future[0];
  const past = trimPast([...history.past, current], resolved);

  return {
    project: next,
    history: {
      past,
      future: history.future.slice(1),
      lastMergeKey: null,
    },
  };
}
