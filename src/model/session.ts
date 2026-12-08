import type { Draft, FileMeta } from "./types";

export function shouldOfferDraft(draft: Draft | null, current: FileMeta | null): boolean {
  if (!draft || draft.content.trim().length === 0) {
    return false;
  }

  if (!current) {
    return draft.baseMtimeMs === null && draft.baseHash === null;
  }

  if (draft.baseMtimeMs !== current.mtimeMs || draft.baseHash !== current.hash) {
    return false;
  }

  if (draft.contentHash === current.hash) {
    return false;
  }

  return draft.updatedAtMs > current.mtimeMs;
}
