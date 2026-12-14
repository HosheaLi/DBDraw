/** 判断键盘事件来源是否为可编辑控件；用于命令快捷键不抢输入。 */
export function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.tagName !== "string") {
    return false;
  }
  if (element.isContentEditable) {
    return true;
  }
  const tag = element.tagName.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** 保存/关闭前把当前单元格草稿同步提交，避免保存到旧值。 */
export function flushActiveEditable(): void {
  const active = document.activeElement as HTMLElement | null;
  if (active && isEditableTarget(active)) {
    active.blur();
  }
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
