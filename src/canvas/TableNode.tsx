import { Handle, Position, type NodeProps } from "@xyflow/react";

import {
  formatFieldType,
  RELATION_BOTTOM_HANDLE_ID,
  RELATION_SOURCE_HANDLE_ID,
  RELATION_TARGET_HANDLE_ID,
  type TableFlowNode,
} from "./nodes";
import { useCanvasUiStore } from "./uiStore";

export function TableNode({ id, data }: NodeProps<TableFlowNode>) {
  const toggleCollapsed = useCanvasUiStore((state) => state.toggleCollapsed);
  const selectTable = useCanvasUiStore((state) => state.selectTable);
  const { table, collapsed, selected, fkFieldIds } = data;
  const foreignKeys = new Set(fkFieldIds);

  return (
    <div
      className={`table-node${selected ? " selected" : ""}${collapsed ? " collapsed" : ""}`}
      data-testid={`table-node-${table.id}`}
      role="group"
      tabIndex={0}
      aria-label={`表 ${table.name}，按 Enter 选中`}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectTable(id);
        }
      }}
    >
      <div className="table-node-head" title={table.comment || undefined}>
        <span className="table-node-name">{table.name}</span>
        <button
          type="button"
          className="table-node-toggle nodrag"
          aria-label={collapsed ? "展开表" : "折叠表"}
          aria-expanded={!collapsed}
          onClick={(event) => {
            event.stopPropagation();
            toggleCollapsed(id);
          }}
        >
          {collapsed ? "▸" : "▾"}
        </button>
      </div>

      {collapsed ? (
        <div className="table-node-summary">{table.fields.length} 字段</div>
      ) : table.fields.length === 0 ? (
        <div className="table-node-summary">还没有字段</div>
      ) : (
        <ul className="table-node-fields">
          {table.fields.map((field) => (
            <li key={field.id}>
              <span className="table-node-field-name">{field.name}</span>
              <span className="table-node-field-type">{formatFieldType(field)}</span>
              <span className="table-node-field-badges">
                {field.pk ? <em title="主键">PK</em> : null}
                {field.autoInc ? <em title="自增">AI</em> : null}
                {foreignKeys.has(field.id) ? <em title="外键">FK</em> : null}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Handle
        type="target"
        position={Position.Top}
        id={RELATION_TARGET_HANDLE_ID}
        className="table-node-anchor table-node-anchor-top"
        isConnectable={false}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id={RELATION_BOTTOM_HANDLE_ID}
        className="table-node-anchor table-node-anchor-bottom"
        isConnectable={false}
      />
      <Handle
        type="source"
        position={Position.Right}
        id={RELATION_SOURCE_HANDLE_ID}
        className="table-node-handle"
        title="拖到另一张表建立 1:N（起点为子表）"
      />
    </div>
  );
}
