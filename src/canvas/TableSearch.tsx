import { useEffect, useRef, useState } from "react";

import type { Table } from "../model/types";
import { filterTables } from "./search";

export interface TableSearchProps {
  tables: readonly Table[];
  onSelect(tableId: string): void;
  onClose(): void;
}

/** Cmd+F 表名搜索浮层：Enter 定位当前项，↑↓ 切换，Esc 关闭。 */
export function TableSearch({ tables, onSelect, onClose }: TableSearchProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const results = filterTables(tables, query);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [onClose]);

  const commit = (tableId: string) => {
    onSelect(tableId);
    onClose();
  };

  return (
    <div ref={rootRef} className="canvas-search" role="dialog" aria-label="查找表">
      <div className="canvas-search-head">
        <strong>查找表</strong>
        <button
          type="button"
          className="canvas-search-close"
          aria-label="关闭查找"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <input
        ref={inputRef}
        type="text"
        value={query}
        placeholder="表名…"
        aria-label="表名搜索"
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (results.length === 0) {
              return;
            }
            event.preventDefault();
            const delta = event.key === "ArrowDown" ? 1 : -1;
            setActive((current) => (current + delta + results.length) % results.length);
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            const target = results[active] ?? results[0];
            if (target) {
              commit(target.id);
            }
          }
        }}
      />
      <ul aria-label="匹配的表">
        {results.map((table, index) => (
          <li key={table.id}>
            <button
              type="button"
              className={index === active ? "active" : undefined}
              onMouseEnter={() => setActive(index)}
              onClick={() => commit(table.id)}
            >
              <strong>{table.name}</strong>
              <span>
                {table.fields.length} 字段 · {table.indexes.length} 索引
              </span>
            </button>
          </li>
        ))}
        {results.length === 0 ? <li className="canvas-search-empty">没有匹配的表</li> : null}
      </ul>
      <p className="hint">Enter 定位 · ↑↓ 切换 · Esc 关闭</p>
    </div>
  );
}
