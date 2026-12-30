"use client";

/**
 * AgentComposer — 首页输入框：选中项以行内 pill 写在消息里的富文本编辑器
 *
 * 照知识库对话的 MentionComposer（components/knowledge，D9 只读，这里是一份复制件）的通用部分：
 * - contenteditable。「/」菜单选中的技能 / MCP、「@」菜单选中的工作区文件 / 分组在光标处变成
 *   原子 pill（contentEditable=false 的 span）：无边框、与正文同字号，整颗删除、不可被部分编辑，
 *   可以出现在文字任意位置、可以多个。技能与 MCP 服务 / 工具都是「图标 + 名字」（青色）：
 *   技能是星花，MCP 是插头。文件是「文件图标 + 文件名」（全站文件只有这一套图，与 ZCode 同一套）、
 *   分组是统一的文件夹图形（蓝色，照 ZCode 的文件类目）。
 * - DOM 即数据源：每次变更序列化出全文，pill 在原位写成引用
 *   （[$名字](skill://…) / [@名字](mcp://…) / [@名字](file://…) / [@名字](folder://…)，
 *   写法照 ZCode，见 lib/mentions.ts）——发出去的就是这份全文，所以对话区里看到的和发出去的一致。
 * - pill 和正文一样可以选中：从 pill 上起拖、从旁边拖过它、Shift+方向键、⌘A 都行。
 *   选中的内容里有 pill 时，复制 / 剪切放到剪贴板的是这段文字（pill 已写成引用）；
 *   粘贴时文字里的引用写法在光标处变回 pill——从输入框或对话区（气泡同样可以选中复制）
 *   复制出来的内容，粘回来还是 pill。做法同 ZCode：它的引用节点按文字实体处理，
 *   随文字一起选中，复制出来是它的 Markdown 写法。
 * - 通过 ref 暴露：focus / clear / getText / isEmpty / insertPick / appendPick / removeSlashTrigger /
 *   restore（没发出去的那一条放回输入框）。
 * - 草稿按会话存（lib/composerDraft，做法照 ZCode）：每次内容变化把全文存进 localStorage，刷新、
 *   切走再回来还在；换了会话（draftKey 变了）输入框就换成那个会话自己的草稿，里面的引用变回 pill。
 *
 * 首页 @ 将工作区与知识库资料保留在各自的行内位置，
 * 没有单行 / 多行布局切换；pill 不设字号（随输入框的 14.5px）。
 *
 * 键位：
 * - 先把 keydown 交给父组件路由给「/」「@」菜单（方向键 / Enter / Esc 选中）；菜单消费后 return。
 * - 未被消费时：Enter 发送、Shift+Enter 换行、Backspace 原子删除紧邻的 pill。
 * - pill 后面自带一颗空格（光标落在它后面）：紧跟在那里再敲空格不再多出一颗。
 * - 输入法组字中（isComposing）不触发发送。
 */

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import {
  hasQuestionText,
  parseMentionText,
  type Mention,
} from "@/lib/mentions";
import { loadDraft, saveDraft } from "@/lib/composerDraft";
import { armFileIconFallback } from "@/components/ui/FileIcon";
import { selectedTextIn, serialize } from "@/components/agent/mentionDom";
import {
  mentionKindLabel,
  mentionPillClass,
  mentionPillInnerHtml,
} from "@/components/agent/mentionPillStyles";

export interface AgentComposerHandle {
  focus: () => void;
  clear: () => void;
  /** 在光标处插入一颗 pill（移除光标前的「/」或「@」触发词）；没有落在编辑器里的光标时追加到末尾 */
  insertPick: (mention: Mention) => void;
  /**
   * 追加一颗 pill 到草稿末尾（不看光标在哪），后面跟一个空格，光标落在空格之后。
   * 从工作区「添加到聊天」、把文件拖进输入框时用——做法同 ZCode 的「添加到聊天」。
   */
  appendPick: (mention: Mention) => void;
  /** 移除光标处的触发词（「/」或「@」，含已输入的过滤字） */
  removeSlashTrigger: () => void;
  /** 编辑器全文（pill 已写成引用） */
  getText: () => string;
  isEmpty: () => boolean;
  /**
   * 把一段文字放回输入框（引用变回 pill）：这一条没发出去时用，文字原样回来。
   * 输入框里已经有别的字（发送之后又打了新的一段）就不动它
   */
  restore: (text: string) => void;
}

export interface AgentComposerState {
  /** 编辑器全文：选中项在原位写成引用 */
  text: string;
  /** 光标处的「/」触发词（null=未触发；""=刚敲下 /；非空=过滤词） */
  slashQuery: string | null;
  /** 光标处的「@」触发词（null=未触发；""=刚敲下 @；非空=过滤词） */
  atQuery: string | null;
  /** 去掉引用后还有没有用户自己打的字：只有选中的项不能发送 */
  hasQuestion: boolean;
}

interface AgentComposerProps {
  disabled?: boolean;
  /** 空输入框里的占位（可以带只在宽屏显示的片段） */
  placeholder?: ReactNode;
  className?: string;
  /** 内容/光标变化回调（带 signature 去重，不会无脑刷新） */
  onChange: (state: AgentComposerState) => void;
  /** 把原始 keydown 先给父组件（路由「/」「@」菜单）；父组件消费后应 preventDefault */
  onMenuKeyDown?: (e: React.KeyboardEvent) => void;
  /** Enter（非 Shift、非 IME、菜单未消费）触发 */
  onSubmit?: () => void;
  /**
   * 这份输入属于哪个会话的草稿（lib/composerDraft 的键），换了会话输入框就换成那个会话的草稿。
   * null = 会话还没定下来（刷新后正在恢复上次的会话）：这时不恢复、也不存，免得把别的会话的
   * 草稿冲掉；定下来之前已经打的字留着，记到那个会话名下。
   */
  draftKey?: string | null;
}

const NBSP = "\u00A0";

/**
 * 把存着的草稿放回（清空后的）编辑器：引用是 pill，换行是 <br>——与存之前是同一个样子
 * （序列化时 pill 后面自带的那颗空格写成了普通空格，这里引用后面紧跟的第一个空格就是它，
 * 还原成那颗不换行空格；引用后面没有跟着空格的就不补）。
 */
function renderDraft(editor: HTMLElement, text: string): void {
  editor.innerHTML = "";
  const fragment = document.createDocumentFragment();
  const parts = parseMentionText(text);
  parts.forEach((part, i) => {
    if (typeof part === "string") {
      part.split("\n").forEach((line, j) => {
        if (j > 0) fragment.appendChild(document.createElement("br"));
        if (line) fragment.appendChild(document.createTextNode(line));
      });
      return;
    }
    fragment.appendChild(buildPill(part));
    const next = parts[i + 1];
    if (typeof next === "string" && next.startsWith(" ")) {
      fragment.appendChild(document.createTextNode(NBSP));
      parts[i + 1] = next.slice(1);
    }
  });
  editor.appendChild(fragment);
  // 草稿比输入框高时停在末尾：接着打字的位置
  editor.scrollTop = editor.scrollHeight;
}

// 光标前的「/」触发词（「/」前面是开头或空白；删掉它用）
const SLASH_BEFORE_CARET = /(?:^|\s|\u00A0)(\/[^\s/]*)$/;
// 光标前的「@」触发词。照 ZCode 的规则：@ 在开头，或前面是空白 / 汉字 / 中文标点 / 全角字符才触发
// （汉字后面直接打 @ 也弹菜单，不用先空一格）；但前面是汉字、后面又像文件名或域名（带点的词，
// 如 qq.com）时不触发——那是在写邮箱或网址
const AT_BEFORE_CARET = /(^|[\s\u00A0\p{Script=Han}\u3000-\u303f\uff00-\uffef])@([^\s@/$#]*)$/u;
const LOOKS_LIKE_MAIL = /\S\.\S/;
const FILE_EXTENSION = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|md|html?|png|jpe?g)$/i;
const HAN_CHAR = /\p{Script=Han}/u;

/** 光标前是不是「@」触发词；是就返回已输入的过滤字（刚敲下 @ 时是空串），不是返回 null */
function matchAtTrigger(textBefore: string): string | null {
  const m = textBefore.match(AT_BEFORE_CARET);
  if (!m) return null;
  if (HAN_CHAR.test(m[1]) && LOOKS_LIKE_MAIL.test(m[2]) && !FILE_EXTENSION.test(m[2])) return null;
  return m[2];
}

/** 光标前的触发词（「/」或「@」连同已输入的过滤字）；没有返回 null */
function triggerBeforeCaret(textBefore: string): string | null {
  const slash = textBefore.match(SLASH_BEFORE_CARET);
  if (slash) return slash[1];
  const at = textBefore.match(AT_BEFORE_CARET);
  // at[0] 开头带着触发符前面的那一个字符（行首时没有），只取从 @ 开始的部分
  return at && matchAtTrigger(textBefore) !== null ? at[0].slice(at[1].length) : null;
}

function serializeText(editor: HTMLElement | null): string {
  return editor ? serialize(editor).replace(/\u00A0/g, " ") : "";
}

/** 编辑器里收成一点的光标所在文本节点里、光标之前的那段文字；光标不在编辑器的文本节点里返回 null */
function textBeforeCaret(editor: HTMLElement): string | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const node = sel.anchorNode;
  if (!node || !editor.contains(node) || node.nodeType !== Node.TEXT_NODE) return null;
  return (node.textContent ?? "").slice(0, sel.anchorOffset);
}

/** 基于当前光标算出 `/` 触发词（可在任意位置，不限行首） */
function computeSlashQuery(editor: HTMLElement): string | null {
  const before = textBeforeCaret(editor);
  if (before === null) return null;
  const slash = before.match(SLASH_BEFORE_CARET);
  return slash ? slash[1].slice(1) : null;
}

/** 基于当前光标算出 `@` 触发词（规则见 AT_BEFORE_CARET） */
function computeAtQuery(editor: HTMLElement): string | null {
  const before = textBeforeCaret(editor);
  return before === null ? null : matchAtTrigger(before);
}

/** 从光标处删除触发词（「/」或「@」，含已输入的过滤关键字） */
function removeSlashTriggerAtCursor(editor: HTMLElement): boolean {
  const before = textBeforeCaret(editor);
  const trigger = before === null ? null : triggerBeforeCaret(before);
  if (trigger === null) return false;
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  if (!sel || !node) return false;
  const offset = sel.anchorOffset;
  const del = document.createRange();
  del.setStart(node, offset - trigger.length);
  del.setEnd(node, offset);
  del.deleteContents();
  return true;
}

function placeCursorAfter(node: Node): void {
  const sel = window.getSelection();
  if (!sel) return;
  // 光标留在可编辑的空格文本内。停在父节点边界会让 Chromium 把拼音首字母单独上屏。
  if (node instanceof Text) sel.collapse(node, node.length);
  else sel.collapse(...positionAfterNode(node));
}

/** 这个位置所在的 pill（不在 pill 里返回 null） */
function pillAround(node: Node): HTMLElement | null {
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  return el?.closest<HTMLElement>("[data-mention-kind]") ?? null;
}

/** pill 旁边的选区落点：before 为真取它前面，否则取它后面 */
function edgeBesidePill(pill: HTMLElement, before: boolean): [Node, number] {
  const r = document.createRange();
  if (before) r.setStartBefore(pill);
  else r.setStartAfter(pill);
  return [r.startContainer, r.startOffset];
}

/** 指针落在 pill 的哪一边：前半取它前面，后半取它后面 */
function edgeBesidePillAt(pill: HTMLElement, x: number): [Node, number] {
  const box = pill.getBoundingClientRect();
  return edgeBesidePill(pill, x < box.left + box.width / 2);
}

/** 指针压着的那颗 pill（没压在编辑器里的 pill 上返回 null） */
function pillAtPoint(editor: HTMLElement, x: number, y: number): HTMLElement | null {
  const pill = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-mention-kind]");
  return pill && editor.contains(pill) ? pill : null;
}

/** 紧挨着这个节点后面的选区落点 */
function positionAfterNode(node: Node): [Node, number] {
  const r = document.createRange();
  r.setStartAfter(node);
  return [r.startContainer, r.startOffset];
}

/**
 * 选区的端点落在 pill 里面时挪到 pill 旁边。
 * pill 里虽然不可编辑，浏览器照样允许把光标点进它的文字里（contentEditable=false 拦不住）。留在这儿的后果：
 * 接着打的字被吞掉、粘贴的内容被塞进 pill 里面把它拆坏；拖选停在 pill 中间时选区也只盖住半颗。
 * 端点在 pill 前一半的文字里就放它前面，后一半放后面。
 *
 * 带上指针位置时（松开鼠标那一刻）还管一件事：从文字往 pill 上拖，选区会被挡在 pill 边上进不去。
 * 这时终点按指针落在 pill 的前半 / 后半算——前半 = 不含这颗 pill，后半 = 含。
 */
function snapSelectionBesidePills(editor: HTMLElement, x?: number, y?: number): void {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = sel;
  if (!anchorNode || !focusNode) return;
  if (!editor.contains(anchorNode) && !editor.contains(focusNode)) return;

  // 端点在 pill 里才动：pill 前一半的文字里放前面，后一半放后面。其余位置原样保留——
  // 「文本节点 + 末尾下标」是打字时光标的常态写法，「/」触发词的识别靠它，不能换算成别的写法
  const besidePill = (node: Node, offset: number): [Node, number] | null => {
    const pill = editor.contains(node) ? pillAround(node) : null;
    return pill ? edgeBesidePill(pill, offset <= (node.textContent ?? "").length / 2) : null;
  };
  const anchor = besidePill(anchorNode, anchorOffset);
  const focus = besidePill(focusNode, focusOffset);

  let snapped = false;
  if (x !== undefined && y !== undefined && !sel.isCollapsed) {
    const hovered = pillAtPoint(editor, x, y);
    if (hovered) {
      // 终点现在的位置。文本节点末尾换算成父节点里的位置（同一个位置的另一种写法），
      // 才认得出「终点正停在这颗 pill 的边上」
      const at =
        focus ??
        (focusNode.nodeType === Node.TEXT_NODE && focusOffset === (focusNode.textContent ?? "").length
          ? positionAfterNode(focusNode)
          : [focusNode, focusOffset]);
      const want = edgeBesidePillAt(hovered, x);
      const onItsEdge = [true, false].some((before) => {
        const [node, offset] = edgeBesidePill(hovered, before);
        return node === at[0] && offset === at[1];
      });
      if (onItsEdge && (want[0] !== at[0] || want[1] !== at[1])) {
        sel.extend(want[0], want[1]);
        snapped = true;
      }
    }
  }
  if (snapped || (!anchor && !focus)) return;
  sel.setBaseAndExtent(
    anchor?.[0] ?? anchorNode,
    anchor?.[1] ?? anchorOffset,
    focus?.[0] ?? focusNode,
    focus?.[1] ?? focusOffset,
  );
}

/**
 * 指针处的选区落点（限在编辑器里）。指针压在 pill 上时取 pill 旁边的位置——浏览器对这种地方
 * 算出来的光标位不可靠；指针在编辑器外面时按左右算到头或尾。
 */
function pointInEditor(editor: HTMLElement, x: number, y: number): [Node, number] {
  const pill = pillAtPoint(editor, x, y);
  if (pill) return edgeBesidePillAt(pill, x);
  const caret = document.caretRangeFromPoint?.(x, y);
  if (caret && editor.contains(caret.startContainer)) {
    return [caret.startContainer, caret.startOffset];
  }
  const box = editor.getBoundingClientRect();
  return [editor, x < box.left + box.width / 2 ? 0 : editor.childNodes.length];
}

/**
 * 编辑器里的选区；不在编辑器里返回 null。收成一点的光标落在 pill 里面时先挪到 pill 旁边——
 * 光标刚点进 pill、还没等到 selectionchange 把它弹出去时就打字 / 粘贴，内容会被塞进 pill 里面。
 */
function selectionIn(editor: HTMLElement): Range | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.startContainer)) return null;
  const pill = sel.isCollapsed ? pillAround(range.startContainer) : null;
  if (pill) {
    const [node, offset] = edgeBesidePill(
      pill,
      range.startOffset <= (range.startContainer.textContent ?? "").length / 2,
    );
    range.setStart(node, offset);
    range.collapse(true);
  }
  return range;
}

/**
 * 引用 pill：图标 + 名字（技能星花、MCP 插头、文件图标、统一的文件夹图形）；
 * 里面不可编辑，只能整颗删除。是一颗不拆开的行内弹性盒（见 mentionPillStyles）。
 * 样式、结构与对话区里的 MentionText 是同一份（mentionPillStyles）。
 */
function buildPill(mention: Mention): HTMLSpanElement {
  const span = document.createElement("span");
  span.dataset.mentionKind = mention.kind;
  span.dataset.mentionName = mention.name;
  if (mention.tool) span.dataset.mentionTool = mention.tool;
  span.dataset.mentionLabel = mention.label;
  span.contentEditable = "false";
  span.className = mentionPillClass(mention.kind);
  span.setAttribute("aria-label", `${mentionKindLabel(mention.kind)}：${mention.label}`);
  // 里面的内容与气泡里的 pill 出自同一份（mentionLeading），两处的 DOM 一样
  span.innerHTML = mentionPillInnerHtml(mention.kind, mention.label);
  // 文件的图标是拼出来的 <img>：加载不到时退到通用图标（气泡里走 FileIcon 自己的 onError）
  armFileIconFallback(span.querySelector("img"));
  return span;
}

const isPill = (n: Node | null): n is HTMLElement =>
  !!n && n.nodeType === Node.ELEMENT_NODE && !!(n as HTMLElement).dataset.mentionKind;

/** 插入 pill 时带在它后面的那颗空格（不换行空格）：光标落在它后面，接着打的字才不会挤进 pill 里 */
const isSpacer = (n: Node | null): n is Text =>
  !!n && n.nodeType === Node.TEXT_NODE && n.textContent === NBSP;

/** 删掉一颗 pill，连同带在它后面的那颗空格 */
function removePill(pill: HTMLElement): void {
  const next = pill.nextSibling;
  if (isSpacer(next)) next.parentNode?.removeChild(next);
  pill.remove();
}

/**
 * 内容全删之后浏览器会在编辑器里留一个空的换行占位。接着打字它自己会消失，
 * 但直接往里放 pill（追加到末尾、光标在编辑器的开头）时 pill 会落到第二行——先把它清掉。
 */
function dropPlaceholderBreaks(editor: HTMLElement): void {
  if (editor.querySelector("[data-mention-kind]") || (editor.textContent ?? "").trim()) return;
  editor.querySelectorAll("br").forEach((br) => br.remove());
}

/** 编辑操作会在文本节点之间留下空的文本节点：找「前一个节点」时跳过它们 */
function skipEmptyText(n: Node | null): Node | null {
  let prev = n;
  while (prev && prev.nodeType === Node.TEXT_NODE && prev.textContent === "") prev = prev.previousSibling;
  return prev;
}

/**
 * 编辑器里真正的最后一项（跳过末尾空的文本节点）。在光标处插过 pill 之后，浏览器会在末尾留一个
 * 空的文本节点；按它判断「前面的字有没有空格」会判错——pill 自带的空格后面再补一个，两颗 pill
 * 之间就成了两个空格（先在输入框里选了一颗，再从工作区「添加到聊天」时就是这样）。
 */
function lastContentNode(editor: HTMLElement): Node | null {
  return skipEmptyText(editor.lastChild);
}

/** 这个节点前面紧挨着的是一颗 pill，或 pill 带出来的那颗空格 */
function followsPill(node: Node): boolean {
  const prev = skipEmptyText(node.previousSibling);
  if (!prev) return false;
  if (isPill(prev)) return true;
  return isSpacer(prev) && isPill(skipEmptyText(prev.previousSibling));
}

/**
 * 光标是不是正好落在某颗 pill 后面那颗空格的后面（pill 和光标之间只有它）。
 * 选完 pill 习惯性地再敲一个空格时据此拦下：pill 已经自带一颗，不然 pill 和后面的字之间是两个空格。
 */
function caretAfterPillSpacer(): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
  const node = sel.anchorNode;
  if (!node) return false;
  let candidate: Node | null;
  if (node.nodeType === Node.TEXT_NODE) {
    const content = node.textContent ?? "";
    const atEnd = sel.anchorOffset === content.length;
    const atStart = sel.anchorOffset === 0;
    // 光标在字的中间：不在那颗空格旁边
    if (!atEnd && !atStart) return false;
    // 光标在一个有内容的节点的末尾：这个节点得就是那颗空格；
    // 光标在空节点里、或在有字的节点的开头：看它前面那颗空格
    candidate = atEnd && content.length > 0 ? node : skipEmptyText(node.previousSibling);
  } else {
    candidate = skipEmptyText(node.childNodes[sel.anchorOffset - 1] ?? null);
  }
  return isSpacer(candidate) && isPill(skipEmptyText(candidate.previousSibling));
}

export const AgentComposer = forwardRef<AgentComposerHandle, AgentComposerProps>(
  function AgentComposer(
    { disabled, placeholder, className, onChange, onMenuKeyDown, onSubmit, draftKey },
    ref,
  ) {
    const editorRef = useRef<HTMLDivElement>(null);
    const [isEmpty, setIsEmpty] = useState(true);
    // 去重：只有全文 / 触发词真正变化才回调父组件
    const lastSigRef = useRef("");
    // 保存最新的 onChange，避免 selectionchange 监听里闭包过期
    const onChangeRef = useRef(onChange);
    useEffect(() => {
      onChangeRef.current = onChange;
    }, [onChange]);
    // 现在的输入记在哪个会话的草稿名下（null = 会话还没定下来，不存）
    const draftKeyRef = useRef<string | null>(null);

    const emit = useCallback(() => {
      const editor = editorRef.current;
      if (!editor) return;
      const text = serializeText(editor);
      const slashQuery = computeSlashQuery(editor);
      const atQuery = slashQuery === null ? computeAtQuery(editor) : null;
      setIsEmpty(text.trim() === "");
      const sig = JSON.stringify({ t: text, s: slashQuery, a: atQuery });
      if (sig === lastSigRef.current) return;
      lastSigRef.current = sig;
      saveDraft(draftKeyRef.current, text);
      onChangeRef.current({ text, slashQuery, atQuery, hasQuestion: hasQuestionText(text) });
    }, []);

    // 草稿跟着会话走：挂载、换了会话（draftKey 变了）时把那个会话的草稿放回输入框。
    // 上一个会话的文字不用在这里存——每次变更时已经存回它名下了，存着的和输入框里的始终一致
    useLayoutEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      const prevKey = draftKeyRef.current;
      draftKeyRef.current = draftKey ?? null;
      if (!draftKey) {
        // 离开了原来的会话、新的还没定下来：输入框清空，里面的字已经存在它名下；
        // 这之后打的字归接下来的那个会话
        if (prevKey && serializeText(editor)) {
          editor.innerHTML = "";
          lastSigRef.current = "";
          emit();
        }
        return;
      }
      // 会话还没定下来的那一小会儿用户已经打了字：留着它，记到这个会话名下
      if (!prevKey && serializeText(editor)) {
        saveDraft(draftKey, serializeText(editor));
        return;
      }
      renderDraft(editor, loadDraft(draftKey));
      lastSigRef.current = "";
      emit();
    }, [draftKey, emit]);

    // 监听全局 selectionchange：光标移动时重算触发词（带去重，不会抖动）
    useEffect(() => {
      const handler = () => {
        const editor = editorRef.current;
        if (!editor) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        if (!editor.contains(sel.anchorNode)) return;
        // 光标落进 pill 里就弹到旁边；拖选过程中（选区是一段）不动，免得和浏览器自己的拖选互相拉扯
        if (sel.isCollapsed) snapSelectionBesidePills(editor);
        emit();
      };
      document.addEventListener("selectionchange", handler);
      return () => document.removeEventListener("selectionchange", handler);
    }, [emit]);

    // 松开鼠标：拖选停在 pill 上时，终点按指针位置算整颗含不含（见 snapSelectionBesidePills）
    useEffect(() => {
      const onMouseUp = (e: MouseEvent) => {
        if (editorRef.current) snapSelectionBesidePills(editorRef.current, e.clientX, e.clientY);
      };
      document.addEventListener("mouseup", onMouseUp);
      return () => document.removeEventListener("mouseup", onMouseUp);
    }, []);

    // 在光标处插入 pill（移除光标前的「/」或「@」触发词），后面跟一个空格，光标落在空格之后
    const insertPick = useCallback(
      (mention: Mention) => {
        const editor = editorRef.current;
        if (!editor) return;
        editor.focus();
        dropPlaceholderBreaks(editor);
        const pill = buildPill(mention);
        const space = document.createTextNode(NBSP);
        const range = selectionIn(editor);

        if (!range) {
          // 没有落在编辑器里的光标：追加到末尾，和前面的字之间补一个空格
          const last = lastContentNode(editor);
          if (last && last.nodeType === Node.TEXT_NODE && !/\s$/.test(last.textContent ?? "")) {
            editor.appendChild(document.createTextNode(NBSP));
          }
          editor.appendChild(pill);
          editor.appendChild(space);
        } else {
          const node = range.startContainer;
          const offset = range.startOffset;
          if (node.nodeType === Node.TEXT_NODE) {
            const trigger = triggerBeforeCaret((node.textContent ?? "").slice(0, offset));
            let start = offset - (trigger?.length ?? 0);
            const del = document.createRange();
            del.setStart(node, start);
            del.setEnd(node, offset);
            del.deleteContents();
            // 触发词前面只剩空白，再前面是一颗 pill（「@A␣ @B」选完 B）：换行留着，空格收成一颗——
            // 这个节点直接跟在 pill 后面时它就是 pill 自带的那颗空格，要留着；
            // 隔着那颗空格时前面已经有了，多出来的去掉
            const before = (node.textContent ?? "").slice(0, start);
            if (start > 0 && !before.trim() && followsPill(node)) {
              const head =
                before.replace(/[ \u00A0]+/g, "") +
                (isPill(skipEmptyText(node.previousSibling)) ? NBSP : "");
              if (head !== before) {
                node.textContent = head + (node.textContent ?? "").slice(start);
                start = head.length;
              }
            }
            range.setStart(node, start);
            range.collapse(true);
          }
          // pill 和空格放进同一个片段一次插入：分成两次 insertNode 会在文本节点里
          // 多切出一个空文本节点，夹在 pill 与空格之间
          const fragment = document.createDocumentFragment();
          fragment.appendChild(pill);
          fragment.appendChild(space);
          range.deleteContents();
          range.insertNode(fragment);
        }
        placeCursorAfter(space);
        lastSigRef.current = "";
        emit();
      },
      [emit],
    );

    /**
     * 追加到草稿末尾：不看光标在哪（从工作区点「添加到聊天」时焦点在面板里）。
     * 和前面的字之间不是空格就补一个，pill 后面跟一个空格，光标落在空格之后。
     */
    const appendPick = useCallback(
      (mention: Mention) => {
        const editor = editorRef.current;
        if (!editor) return;
        editor.focus();
        dropPlaceholderBreaks(editor);
        // 来点这里之前正在输入框里打着「/」或「@」：焦点回来时光标还停在它后面，把这半个触发词清掉
        removeSlashTriggerAtCursor(editor);
        const last = lastContentNode(editor);
        if (last && last.nodeType === Node.TEXT_NODE && !/\s$/.test(last.textContent ?? "")) {
          editor.appendChild(document.createTextNode(NBSP));
        }
        const pill = buildPill(mention);
        const space = document.createTextNode(NBSP);
        // pill 和空格放进同一个片段一次插入（理由同 insertPick）
        const fragment = document.createDocumentFragment();
        fragment.appendChild(pill);
        fragment.appendChild(space);
        editor.appendChild(fragment);
        placeCursorAfter(space);
        lastSigRef.current = "";
        emit();
      },
      [emit],
    );

    const removeSlashTrigger = useCallback(() => {
      const editor = editorRef.current;
      if (!editor) return;
      if (!removeSlashTriggerAtCursor(editor)) return;
      lastSigRef.current = "";
      editor.focus();
      emit();
    }, [emit]);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => editorRef.current?.focus(),
        clear: () => {
          if (editorRef.current) editorRef.current.innerHTML = "";
          lastSigRef.current = "";
          setIsEmpty(true);
          emit();
        },
        insertPick,
        appendPick,
        removeSlashTrigger,
        getText: () => serializeText(editorRef.current),
        isEmpty: () => serializeText(editorRef.current).trim() === "",
        restore: (text: string) => {
          const editor = editorRef.current;
          if (!editor || serializeText(editor).trim()) return;
          renderDraft(editor, text);
          lastSigRef.current = "";
          emit();
        },
      }),
      [emit, insertPick, appendPick, removeSlashTrigger],
    );

    // 退格：原子删除紧邻光标左侧的 pill
    const tryDeleteAdjacentPill = useCallback((): boolean => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
      const node = sel.anchorNode;
      const offset = sel.anchorOffset;
      if (!node) return false;

      // 光标前面（跳过那颗空格）是不是 pill
      const pillBefore = (prev: Node | null): HTMLElement | null => {
        const before = skipEmptyText(prev);
        const node = isSpacer(before) ? skipEmptyText(before.previousSibling) : before;
        return isPill(node) ? node : null;
      };

      let target: HTMLElement | null = null;
      if (node.nodeType === Node.TEXT_NODE) {
        const content = node.textContent ?? "";
        // 光标在 pill 后的空白里面（光标与 pill 之间只隔着空白时不算一步）：一次 Backspace 删除 pill，
        // 连同它与光标之间的空格（换行不动），不留一颗悬空的空格；保留这个文本节点
        if (offset > 0 && !content.slice(0, offset).trim() && isPill(skipEmptyText(node.previousSibling))) {
          (skipEmptyText(node.previousSibling) as HTMLElement).remove();
          const head = content.slice(0, offset).replace(/[ \u00A0]+$/, "");
          node.textContent = head + content.slice(offset);
          sel.collapse(node, head.length);
          emit();
          return true;
        }
        if (offset === 0) target = pillBefore(node.previousSibling);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        target = pillBefore(el.childNodes[offset - 1] ?? null);
      }
      if (!target) return false;
      removePill(target);
      emit();
      return true;
    }, [emit]);

    // 鼠标按在 pill 上：光标落点和拖选自己来（交给浏览器的话，光标会被点进 pill 的文字里）。
    // 按下处落在 pill 的前半，起点放它前面；后半放后面。之后拖动就是把选区从那里拉到指针处，
    // 所以 pill 和别的文字一样可以拖选；Shift+按下是把现有选区拉到 pill 旁边
    const handleEditorMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
      const editor = editorRef.current;
      if (!editor) return;
      const sel = window.getSelection();
      if (!sel) return;
      // 三击：输入框里有 pill 时改成全选。浏览器的三击选区会被 pill 截断（只选中 pill 之间的一段）；
      // 没有 pill 时不管，仍是浏览器自己的行为
      if (e.detail >= 3 && editor.querySelector("[data-mention-kind]")) {
        e.preventDefault();
        editor.focus();
        const all = document.createRange();
        all.selectNodeContents(editor);
        sel.removeAllRanges();
        sel.addRange(all);
        return;
      }
      const pill = (e.target as HTMLElement).closest<HTMLElement>("[data-mention-kind]");
      if (e.button !== 0 || !pill || !editor.contains(pill)) return;
      e.preventDefault();
      editor.focus();
      const [node, offset] = edgeBesidePillAt(pill, e.clientX);
      if (e.shiftKey && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
        sel.extend(node, offset);
        return;
      }
      sel.collapse(node, offset);
      const move = (ev: MouseEvent) => {
        const [toNode, toOffset] = pointInEditor(editor, ev.clientX, ev.clientY);
        sel.setBaseAndExtent(node, offset, toNode, toOffset);
      };
      document.addEventListener("mousemove", move);
      document.addEventListener(
        "mouseup",
        () => document.removeEventListener("mousemove", move),
        { once: true },
      );
    }, []);

    // 选中的内容里有 pill 时不让拖动：浏览器自己的拖动带不走引用——拖到别处只剩名字，
    // 拖回输入框 pill 也没了。要挪位置用剪切 / 粘贴
    const handleDragStart = useCallback((e: React.DragEvent) => {
      const editor = editorRef.current;
      if (editor && selectedTextIn(editor) !== null) e.preventDefault();
    }, []);

    // 复制 / 剪切：选中的内容里有 pill 时，剪贴板里放的是这段文字（pill 在原位写成引用），
    // 粘回来还是 pill（见 handlePaste）；选中的内容里没有 pill 时交给浏览器默认行为
    const handleCopy = useCallback(
      (e: React.ClipboardEvent, cut: boolean) => {
        const editor = editorRef.current;
        if (!editor) return;
        const text = selectedTextIn(editor);
        if (text === null) return;
        e.clipboardData.setData("text/plain", text);
        e.preventDefault();
        if (!cut) return;
        // 剪切：把选中的内容从编辑器里删掉（选区随之收成一点）
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) sel.getRangeAt(0).deleteContents();
        emit();
      },
      [emit],
    );

    // 粘贴：只取纯文本，避免引入嵌套块级元素。文字里带着引用写法
    // （[$名](skill://…) / [@名](mcp://…) / [@名](file://…) / [@名](folder://…)——从输入框或
    // 对话区复制出来的）时，引用在光标处变回 pill
    const handlePaste = useCallback(
      (e: React.ClipboardEvent) => {
        e.preventDefault();
        const editor = editorRef.current;
        if (!editor) return;
        // 文本走 execCommand、插在浏览器自己的光标处：光标刚点进 pill 时先弹出来
        selectionIn(editor);
        for (const part of parseMentionText(e.clipboardData.getData("text/plain"))) {
          if (typeof part === "string") {
            document.execCommand("insertText", false, part);
            continue;
          }
          const range = selectionIn(editor);
          if (!range) break;
          range.deleteContents();
          const pill = buildPill(part);
          range.insertNode(pill);
          placeCursorAfter(pill);
        }
        emit();
      },
      [emit],
    );

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent) => {
        // 0) 输入法组字中：方向键 / Enter 是在选词，既不路由菜单也不发送。
        //    Safari 上确认组词的那次回车 isComposing 已经是 false，但 keyCode 仍是 229
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        // 1) 先给父组件路由「/」「@」菜单（方向键 / Enter / Esc 选中）
        onMenuKeyDown?.(e);
        if (e.defaultPrevented) return;
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          onSubmit?.();
          return;
        }
        if (e.key === "Enter" && e.shiftKey) {
          e.preventDefault();
          document.execCommand("insertLineBreak");
          emit();
          return;
        }
        if (e.key === "Backspace" && tryDeleteAdjacentPill()) {
          e.preventDefault();
          return;
        }
        // pill 后面已经带了一颗空格：紧跟在那里再敲空格不再多出一颗
        if (e.key === " " && caretAfterPillSpacer()) e.preventDefault();
      },
      [onMenuKeyDown, onSubmit, emit, tryDeleteAdjacentPill],
    );

    return (
      <div className={cn("relative w-full", className)}>
        <div
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-label="输入问题"
          contentEditable={!disabled}
          suppressContentEditableWarning
          onInput={emit}
          onMouseDown={handleEditorMouseDown}
          onKeyDown={handleKeyDown}
          onCopy={(e) => handleCopy(e, false)}
          onCut={(e) => handleCopy(e, true)}
          onPaste={handlePaste}
          onDragStart={handleDragStart}
          className={cn(
            "block max-h-[200px] min-h-[1.625em] w-full overflow-y-auto whitespace-pre-wrap break-words px-4 pb-1 pt-3.5 text-[14.5px] leading-relaxed text-foreground outline-none",
            disabled && "cursor-not-allowed text-muted-faint",
          )}
        />
        {isEmpty && placeholder ? (
          <div className="pointer-events-none absolute inset-0 select-none truncate px-4 pb-1 pt-3.5 text-[14.5px] leading-relaxed text-muted-faint">
            {placeholder}
          </div>
        ) : null}
      </div>
    );
  },
);
