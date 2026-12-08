import { create } from "zustand";

/**
 * 画布 UI 状态：折叠、选中、提示。按 PLAN §4，折叠只进 UI 状态，
 * 不写模型、不产生 undo。
 */
export interface FocusRequest {
  tableId: string;
  token: number;
}

export interface CanvasUiState {
  selectedTableId: string | null;
  collapsed: Record<string, boolean>;
  notice: string | null;
  focusRequest: FocusRequest | null;
  selectTable(tableId: string | null): void;
  toggleCollapsed(tableId: string): void;
  setNotice(notice: string | null): void;
  requestFocus(tableId: string): void;
}

export const useCanvasUiStore = create<CanvasUiState>()((set) => ({
  selectedTableId: null,
  collapsed: {},
  notice: null,
  focusRequest: null,

  selectTable(tableId) {
    set({ selectedTableId: tableId });
  },

  toggleCollapsed(tableId) {
    set((state) => ({
      collapsed: { ...state.collapsed, [tableId]: !state.collapsed[tableId] },
    }));
  },

  setNotice(notice) {
    set({ notice });
  },

  requestFocus(tableId) {
    set((state) => ({
      selectedTableId: tableId,
      focusRequest: { tableId, token: (state.focusRequest?.token ?? 0) + 1 },
    }));
  },
}));
