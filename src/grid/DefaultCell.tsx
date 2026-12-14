import { useId, useRef, useState, type KeyboardEvent } from "react";

import { getTypeCapability } from "../ddl/types";
import type { DefaultKind, Field, Table } from "../model/types";
import { validateField, type FieldIssues } from "./fieldRules";
import type { CellNavigation } from "./EditableText";

const KIND_LABELS: Record<DefaultKind, string> = {
  string: "字符串",
  number: "数字",
  expression: "表达式",
};

export interface DefaultCellProps {
  table: Table;
  field: Field;
  row: number;
  issues: FieldIssues;
  navigation: CellNavigation;
  onPatch: (patch: Partial<Omit<Field, "id">>) => void;
}

export function DefaultCell({ table, field, row, issues, navigation, onPatch }: DefaultCellProps) {
  const capability = getTypeCapability(field.type);
  const kinds = capability?.defaultKinds ?? [];
  const [draft, setDraft] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const composingRef = useRef(false);
  const errorId = useId();

  const disabled = kinds.length === 0;
  const shown =
    draft ?? (field.default === undefined || field.default === null ? "" : String(field.default));
  const error = localError ?? issues.default ?? null;

  const checkDraft = (text: string): string | null => {
    const candidate: Field = {
      ...field,
      default: text.length === 0 ? undefined : text,
    };
    const issue = validateField(table, candidate).default ?? null;
    setLocalError(issue);
    return issue;
  };

  const commit = (): boolean => {
    const next = shown.length === 0 ? undefined : shown;
    if (checkDraft(shown)) {
      return false;
    }
    if (next !== field.default) {
      onPatch({ default: next });
    }
    setDraft(null);
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (composingRef.current || event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (commit()) {
        navigation.enter();
      }
    } else if (event.key === "Tab" && !event.shiftKey) {
      event.preventDefault();
      if (commit()) {
        navigation.tab();
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setDraft(null);
      setLocalError(null);
    }
  };

  return (
    <div className="default-cell">
      <input
        type="text"
        className={`cell-input${error ? " invalid" : ""}`}
        value={disabled ? "" : shown}
        aria-label={`第 ${row + 1} 行 默认值`}
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? errorId : undefined}
        aria-describedby={error ? errorId : undefined}
        title={error ?? (disabled ? "该类型不允许默认值" : "默认值")}
        placeholder={disabled ? "不允许" : "默认值"}
        disabled={disabled}
        data-grid-cell={`r${row}c7`}
        onChange={(event) => {
          setDraft(event.target.value);
          checkDraft(event.target.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          commit();
        }}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
        }}
      />
      {error ? (
        <span id={errorId} className="sr-only">
          {error}
        </span>
      ) : null}
      <select
        className="kind-select"
        aria-label={`第 ${row + 1} 行 默认值类型`}
        value={field.defaultKind}
        disabled={disabled}
        onChange={(event) => {
          onPatch({ defaultKind: event.target.value as DefaultKind });
        }}
      >
        {kinds.map((kind) => (
          <option key={kind} value={kind}>
            {KIND_LABELS[kind]}
          </option>
        ))}
      </select>
    </div>
  );
}
