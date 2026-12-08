import { useEffect, useRef, useState } from "react";

import type { Table } from "../model/types";
import { filterTables } from "./search";

export interface TableSearchProps {
  tables: readonly Table[];
  onSelect(tableId: string): void;
  onClose(): void;
}

/** Cmd+F 表名搜索浮层：Enter 定位第一项，Esc 关闭。 */
export function TableSearch({ tables, onSelect, onClose }: TableSearchProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const results = filterTables(tables, query);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commit = (tableId: string) => {
    onSelect(tableId);
    onClose();
  };

  return (
    <div className="canvas-search" role="dialog" aria-label="查找表">
      <input
        ref={inputRef}
        type="text"
        value={query}
        placeholder="表名…"
        aria-label="表名搜索"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            const first = results[0];
            if (first) {
              commit(first.id);
            }
          }
        }}
      />
      <ul role="listbox" aria-label="匹配的表">
        {results.map((table) => (
          <li key={table.id}>
            <button type="button" onClick={() => commit(table.id)}>
              <strong>{table.name}</strong>
              <span>
                {table.fields.length} 字段 · {table.indexes.length} 索引
              </span>
            </button>
          </li>
        ))}
        {results.length === 0 ? <li className="canvas-search-empty">没有匹配的表</li> : null}
      </ul>
      <p className="hint">Enter 定位第一项 · Esc 关闭</p>
    </div>
  );
}
