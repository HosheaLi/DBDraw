import { useId, useRef, useState, type KeyboardEvent } from "react";

export interface CellNavigation {
  enter: () => void;
  tab: () => void;
}

export interface EditableTextProps {
  value: string;
  ariaLabel: string;
  dataGridCell?: string;
  invalid?: boolean;
  invalidTitle?: string;
  className?: string;
  placeholder?: string;
  inputMode?: "text" | "numeric";
  onCommit: (next: string) => string | null;
  validate?: (next: string) => string | null;
  navigation?: CellNavigation;
  onEscape?: () => void;
}

/**
 * 行内文本单元格：Enter 提交并下移，Tab 提交并右移，Esc 取消。
 * 输入法组合期间不处理 Enter/Tab/Esc（PLAN §4）。
 */
export function EditableText({
  value,
  ariaLabel,
  dataGridCell,
  invalid = false,
  invalidTitle,
  className,
  placeholder,
  inputMode,
  onCommit,
  validate,
  navigation,
  onEscape,
}: EditableTextProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const composingRef = useRef(false);
  const errorId = useId();

  const shown = draft ?? value;

  const commit = (): boolean => {
    if (draft === null) {
      return true;
    }
    if (draft === value) {
      setDraft(null);
      setLocalError(null);
      return true;
    }
    const error = onCommit(draft);
    if (error) {
      setLocalError(error);
      return false;
    }
    setDraft(null);
    setLocalError(null);
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (
      composingRef.current ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (commit()) {
        navigation?.enter();
      }
      return;
    }
    if (event.key === "Tab" && !event.shiftKey) {
      if (navigation) {
        event.preventDefault();
        if (commit()) {
          navigation.tab();
        }
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setDraft(null);
      setLocalError(null);
      onEscape?.();
    }
  };

  const error = localError ?? (invalid ? (invalidTitle ?? "输入无效") : null);

  return (
    <>
      <input
        type="text"
        className={["cell-input", error ? "invalid" : "", className ?? ""].join(" ").trim()}
        value={shown}
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? errorId : undefined}
        aria-describedby={error ? errorId : undefined}
        title={error ?? undefined}
        placeholder={placeholder}
        inputMode={inputMode}
        data-grid-cell={dataGridCell}
        onChange={(event) => {
          setDraft(event.target.value);
          setLocalError(validate ? validate(event.target.value) : null);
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
    </>
  );
}
