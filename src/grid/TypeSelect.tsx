import { useId, useRef, useState, type KeyboardEvent } from "react";

import { TYPE_NAMES } from "../ddl/types";
import type { CellNavigation } from "./EditableText";

export interface TypeSelectProps {
  value: string;
  ariaLabel: string;
  dataGridCell?: string;
  invalid?: boolean;
  invalidTitle?: string;
  onCommit: (nextType: string) => string | null;
  navigation?: CellNavigation;
}

/** 可输入过滤的类型下拉；键盘上下选择、Enter 提交并下移。 */
export function TypeSelect({
  value,
  ariaLabel,
  dataGridCell,
  invalid = false,
  invalidTitle,
  onCommit,
  navigation,
}: TypeSelectProps) {
  const listId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const composingRef = useRef(false);

  const shown = draft ?? value;
  const filtered = TYPE_NAMES.filter((type) => type.includes(filter.trim().toUpperCase()));
  const error = localError ?? (invalid ? (invalidTitle ?? "类型无效") : null);

  const commitType = (raw: string): boolean => {
    const next = raw.trim().toUpperCase();
    if (!TYPE_NAMES.includes(next)) {
      setLocalError(`未知类型 ${raw}`);
      return false;
    }
    if (next !== value) {
      const issue = onCommit(next);
      if (issue) {
        setLocalError(issue);
        return false;
      }
    }
    setDraft(null);
    setLocalError(null);
    setOpen(false);
    return true;
  };

  const selectActive = (): boolean => {
    const option = filtered[active] ?? filtered[0];
    return option ? commitType(option) : commitType(shown);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (
      composingRef.current ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (open && filtered.length > 0) {
        event.preventDefault();
        const delta = event.key === "ArrowDown" ? 1 : -1;
        setActive((current) => (current + delta + filtered.length) % filtered.length);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (open) {
        // 下拉框打开时 Enter 只确认选择，不移动/新增行。
        selectActive();
        return;
      }
      if (commitType(shown)) {
        navigation?.enter();
      }
      return;
    }
    if (event.key === "Tab" && !event.shiftKey) {
      if (!navigation) {
        return;
      }
      event.preventDefault();
      if (commitType(shown)) {
        navigation.tab();
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setDraft(null);
      setLocalError(null);
      setOpen(false);
    }
  };

  return (
    <div className="type-select">
      <input
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && filtered[active] ? `${listId}-${filtered[active]}` : undefined
        }
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? errorId : undefined}
        aria-describedby={error ? errorId : undefined}
        title={error ?? undefined}
        className={`cell-input${error ? " invalid" : ""}`}
        value={shown}
        data-grid-cell={dataGridCell}
        onChange={(event) => {
          setDraft(event.target.value);
          setFilter(event.target.value);
          setOpen(true);
          setActive(0);
          setLocalError(null);
        }}
        onFocus={() => {
          setFilter("");
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setOpen(false);
          if (draft !== null) {
            commitType(draft);
          }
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
      {open && filtered.length > 0 && (
        <ul className="type-options" role="listbox" id={listId}>
          {filtered.map((type, index) => (
            <li
              key={type}
              id={`${listId}-${type}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? "active" : undefined}
              onMouseDown={(event) => {
                event.preventDefault();
                if (commitType(type)) {
                  setOpen(false);
                }
              }}
              onMouseEnter={() => setActive(index)}
            >
              {type}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
