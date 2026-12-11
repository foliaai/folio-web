/**
 * 引用 pill 的 DOM 读写：输入框（AgentComposer）与对话区气泡（MentionText）共用。
 *
 * pill 在 DOM 上是一个带 data-mention-* 的 span；写成文字时在原位换成引用
 * （[$名字](skill://…) / [@名字](mcp://…)），与发出去的消息是同一份。所以选中一段带 pill 的
 * 内容复制时，剪贴板里放的就是这段文字；粘回输入框时引用写法再变回 pill。
 */

import { mentionToText, type Mention, type MentionKind } from "@/lib/mentions";

/** 读取 pill 上记着的引用；不是 pill（或数据不全）返回 null */
export function mentionOf(el: HTMLElement): Mention | null {
  const kind = el.dataset.mentionKind as MentionKind | undefined;
  const name = el.dataset.mentionName ?? "";
  if (!kind || !name) return null;
  const label = el.dataset.mentionLabel ?? "";
  if (kind === "mcp_tool") {
    const tool = el.dataset.mentionTool ?? "";
    return tool ? { kind, label, name, tool } : null;
  }
  return { kind, label, name };
}

/** 递归把一段 DOM 写成文字：pill 在原位换成引用，<br> 写成换行 */
export function serialize(root: Node): string {
  let text = "";
  root.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? "";
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const mention = mentionOf(el);
    if (mention) {
      text += mentionToText(mention);
      return;
    }
    if (el.tagName === "BR") {
      text += "\n";
      return;
    }
    // 兜底：浏览器自动包裹的块级元素，按换行边界处理后递归
    if (el.tagName === "DIV" && text && !text.endsWith("\n")) {
      text += "\n";
    }
    text += serialize(el);
  });
  return text;
}

/**
 * 选区与 root 相交的那一段，写成文字（pill 换成引用）。
 * 没有选中内容、没交上、或选中的文字里没有 pill 时返回 null——这几种交给浏览器默认复制。
 * 按相交部分算：三击选中整段时选区的起点落在块级容器上，并不在 root 里面。
 */
export function selectedTextIn(root: Node): string | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  const scope = document.createRange();
  scope.selectNodeContents(root);
  // 起点取两者里靠后的，终点取靠前的；选区整个落在 root 外面时两头一交叉就缩成一点
  const startsBefore = range.compareBoundaryPoints(Range.START_TO_START, scope) < 0;
  const endsAfter = range.compareBoundaryPoints(Range.END_TO_END, scope) > 0;
  const clipped = document.createRange();
  clipped.setStart(
    startsBefore ? scope.startContainer : range.startContainer,
    startsBefore ? scope.startOffset : range.startOffset,
  );
  clipped.setEnd(
    endsAfter ? scope.endContainer : range.endContainer,
    endsAfter ? scope.endOffset : range.endOffset,
  );
  if (clipped.collapsed) return null;
  const fragment = clipped.cloneContents();
  if (!fragment.querySelector("[data-mention-kind]")) return null;
  return serialize(fragment);
}
