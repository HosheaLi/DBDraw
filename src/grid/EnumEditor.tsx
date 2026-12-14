import { useState } from "react";

import { getTypeCapability } from "../ddl/types";
import type { Field } from "../model/types";
import { formatEnumValues, parseEnumValues, validateEnumValues } from "./fieldRules";

export interface EnumEditorProps {
  field: Field;
  onChange: (values: string[]) => void;
  onClose: () => void;
}

/** 行内 ENUM/SET 值列表编辑器：每行一个值。 */
export function EnumEditor({ field, onChange, onClose }: EnumEditorProps) {
  const [text, setText] = useState(formatEnumValues(field.enumValues));
  const [error, setError] = useState<string | null>(null);
  const capability = getTypeCapability(field.type);
  const rule = capability?.enumValues;
  const values = parseEnumValues(text);

  const save = () => {
    const values = parseEnumValues(text);
    const issue = validateEnumValues({ ...field, enumValues: values });
    if (issue) {
      setError(issue);
      return;
    }
    onChange(values);
    onClose();
  };

  return (
    <div className="enum-editor" role="group" aria-label="ENUM/SET 值编辑器">
      <div className="enum-editor-head">
        <strong>{field.name} 的值</strong>
        {rule && (
          <span className="muted">
            每行一个值（值内可含逗号）· 最多 {rule.max} 个 · 单个值 ≤{rule.maxItemLength} 字符
          </span>
        )}
      </div>
      <textarea
        aria-label="ENUM/SET 值（每行一个）"
        value={text}
        rows={6}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      />
      {values.length > 0 && (
        <div className="enum-chips" aria-label="ENUM/SET 值预览">
          {values.map((value, index) => (
            <span className="chip" key={`${value}-${index}`}>
              {value}
            </span>
          ))}
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
      <div className="enum-editor-actions">
        <span className="muted">{parseEnumValues(text).length} 个值</span>
        <button type="button" onClick={onClose}>
          取消
        </button>
        <button type="button" className="btn-primary" onClick={save}>
          保存
        </button>
      </div>
    </div>
  );
}
