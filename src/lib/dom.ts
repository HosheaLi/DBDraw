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
