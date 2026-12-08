import { useRef, useState, type KeyboardEvent } from "react";

import { getTypeCapability } from "../ddl/types";
import type { Field, Table } from "../model/types";
import type { FieldIssues } from "./fieldRules";
import { validateField } from "./fieldRules";
import type { CellNavigation } from "./EditableText";

function parseNumberText(text: string): number | undefined | null {
  if (text.trim() === "") {
    return undefined;
  }
  return /^\d+$/.test(text.trim()) ? Number.parseInt(text.trim(), 10) : null;
}

export interface LengthCellProps {
  table: Table;
  field: Field;
  row: number;
  issues: FieldIssues;
  navigation: CellNavigation;
  onPatch: (patch: Partial<Omit<Field, "id">>) => void;
}

/** 长度/精度单元格：按类型能力矩阵显示 1 个或 2 个输入。 */
export function LengthCell({
  table,
  field,
  row,
  issues,
  navigation,
  onPatch,
}: LengthCellProps) {
  const capability = getTypeCapability(field.type);
  const rule = capability?.length;
  const [lenDraft, setLenDraft] = useState<string | null>(null);
  const [scaleDraft, setScaleDraft] = useState<string | null>(null);
  const [lenError, setLenError] = useState<string | null>(null);
  const [scaleError, setScaleError] = useState<string | null>(null);
  const composingRef = useRef(false);

  if (!rule || rule.kind === "none") {
    return <span className="cell-placeholder">—</span>;
  }

  const shownLen = lenDraft ?? (field.len === undefined ? "" : String(field.len));
  const shownScale =
    scaleDraft ?? (field.scale === undefined ? "" : String(field.scale));

  const commit = (): boolean => {
    const nextLen = parseNumberText(shownLen);
    const nextScale = parseNumberText(shownScale);
    if (nextLen === null || nextScale === null) {
      const message = "必须是整数";
      if (nextLen === null) {
        setLenError(message);
      }
      if (nextScale === null) {
        setScaleError(message);
      }
      return false;
    }

    const candidate: Field = { ...field, len: nextLen, scale: nextScale };
    const nextIssues = validateField(table, candidate);
    setLenError(nextIssues.len ?? null);
    setScaleError(nextIssues.scale ?? null);
    if (nextIssues.len || nextIssues.scale) {
      return false;
    }

    if (nextLen !== field.len || nextScale !== field.scale) {
      onPatch({ len: nextLen, scale: nextScale });
    }
    setLenDraft(null);
    setScaleDraft(null);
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
      setLenDraft(null);
      setScaleDraft(null);
      setLenError(null);
      setScaleError(null);
    }
  };

  const sharedProps = {
    type: "text" as const,
    inputMode: "numeric" as const,
    className: "cell-input numeric",
    onKeyDown,
    onBlur: () => {
      commit();
    },
    onCompositionStart: () => {
      composingRef.current = true;
    },
    onCompositionEnd: () => {
      composingRef.current = false;
    },
  };

  const lenInvalid = Boolean(lenError ?? issues.len);
  const scaleInvalid = Boolean(scaleError ?? issues.scale);

  if (rule.kind === "precision") {
    return (
      <div className="length-pair">
        <input
          {...sharedProps}
          aria-label={`第 ${row + 1} 行 精度`}
          aria-invalid={lenInvalid ? true : undefined}
          title={lenError ?? issues.len ?? "DECIMAL 精度 1..65"}
          placeholder="精度"
          value={shownLen}
          data-grid-cell={`r${row}c2`}
          onChange={(event) => {
            setLenDraft(event.target.value);
            setLenError(null);
          }}
        />
        <input
          {...sharedProps}
          aria-label={`第 ${row + 1} 行 小数位`}
          aria-invalid={scaleInvalid ? true : undefined}
          title={scaleError ?? issues.scale ?? "DECIMAL 小数位 0..30"}
          placeholder="小数位"
          value={shownScale}
          onChange={(event) => {
            setScaleDraft(event.target.value);
            setScaleError(null);
          }}
        />
      </div>
    );
  }

  const placeholder =
    rule.kind === "fsp" ? "fsp 0..6" : rule.kind === "bit" ? "位数 1..64" : "长度";

  return (
    <input
      {...sharedProps}
      aria-label={`第 ${row + 1} 行 长度`}
      aria-invalid={lenInvalid ? true : undefined}
      title={lenError ?? issues.len ?? placeholder}
      placeholder={placeholder}
      value={shownLen}
      data-grid-cell={`r${row}c2`}
      onChange={(event) => {
        setLenDraft(event.target.value);
        setLenError(null);
      }}
    />
  );
}
