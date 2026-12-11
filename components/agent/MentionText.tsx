"use client";

/**
 * 把消息文字里的引用显示成行内 pill（写法见 lib/mentions.ts）。
 *
 * 用户气泡用它：选中项写进消息后（技能 [$名字](skill://…)、MCP [@名字](mcp://…)、
 * 工作区文件 [@文件名](file://…)、分组 [@组名](folder://…)），对话区里看得到的是「图标 + 名字」
 * （技能星花、MCP 插头、文件图标、统一的文件夹图形），与输入框里的 pill 同一个样子。
 * 实时消息与回放走的是
 * 同一份文字、同一个组件，所以回放一致。标识不合法的引用当普通文字原样显示。
 *
 * pill 和正文一样可以选中。把 copyWithMentions / selectWholeOnTripleClick 挂在气泡的容器上：
 * 选中的内容里有 pill 时，复制出来的是消息文字（引用写法原样，与「复制问题」按钮同一种），
 * 粘回输入框还是 pill；三击选中整条消息。
 */

import { useMemo, type ClipboardEvent, type MouseEvent } from "react";
import { parseMentionText, type Mention } from "@/lib/mentions";
import { FileIcon } from "@/components/ui/FileIcon";
import { selectedTextIn } from "./mentionDom";
import {
  MENTION_FILE_ICON_SIZE,
  MENTION_NAME_CLASS,
  mentionKindLabel,
  mentionLeading,
  mentionPillClass,
} from "./mentionPillStyles";

/**
 * 挂在气泡容器上的 onCopy：选中的内容里有 pill 时才接管，没有 pill 时交给浏览器默认复制。
 * 复制事件从选区起点所在的元素开始冒泡，所以要挂在块级容器上——三击选中整段时起点落在容器
 * 本身，挂在更里层的元素上接不到。
 */
export function copyWithMentions(e: ClipboardEvent<HTMLElement>) {
  const selected = selectedTextIn(e.currentTarget);
  if (selected === null) return;
  e.clipboardData.setData("text/plain", selected);
  e.preventDefault();
}

/**
 * 挂在气泡容器上的 onMouseDown，只管三击：浏览器的三击选区会被 pill 截断（只选中 pill 之间的
 * 一段），消息里有 pill 时改成选中整条消息。没有 pill 时不管，仍是浏览器的行为。
 */
export function selectWholeOnTripleClick(e: MouseEvent<HTMLElement>) {
  if (e.detail !== 3 || !e.currentTarget.querySelector("[data-mention-kind]")) return;
  e.preventDefault();
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(e.currentTarget);
  sel.removeAllRanges();
  sel.addRange(range);
}
function MentionPill({ mention }: { mention: Mention }) {
  // 名字前面那一项与输入框里的 pill 出自同一份（mentionLeading），两处的 DOM 一样
  const leading = mentionLeading(mention.kind, mention.label);
  return (
    <span
      className={mentionPillClass(mention.kind)}
      /* 与输入框里的 pill 同一套标记：选区写成文字时据此写回引用 */
      data-mention-kind={mention.kind}
      data-mention-name={mention.name}
      data-mention-tool={mention.tool}
      data-mention-label={mention.label}
      title={`${mentionKindLabel(mention.kind)}：${mention.label}`}
    >
      {leading.type === "file-icon" ? (
        <span className={leading.className}>
          <FileIcon name={leading.fileName} className={MENTION_FILE_ICON_SIZE} />
        </span>
      ) : (
        <span className={leading.className} dangerouslySetInnerHTML={{ __html: leading.html }} />
      )}
      <span className={MENTION_NAME_CLASS}>{mention.label}</span>
    </span>
  );
}

export function MentionText({ text }: { text: string }) {
  const parts = useMemo(() => parseMentionText(text), [text]);
  return (
    <>
      {parts.map((part, index) =>
        typeof part === "string" ? part : <MentionPill key={index} mention={part} />,
      )}
    </>
  );
}
