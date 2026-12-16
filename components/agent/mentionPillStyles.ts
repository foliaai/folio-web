/**
 * 行内引用 pill 的样式：输入框里（AgentComposer 直接拼 DOM）与对话区里（MentionText）共用同一份，
 * 两处渲染出来才是同一个样子。
 *
 * 结构照 ZCode 的引用：一颗 pill 是一个不拆开的行内弹性盒（inline-flex）——名字前面那一段
 * （文件图标 / 线框图标位）和名字是并排的两项，整颗一起换行：行尾放不下就整颗挪到下一行，
 * 不会图标留在上一行行尾、名字掉到下一行；名字比一整行还长时在 pill 里面折行，图标对着第一行。
 * 最宽撑满它所在的气泡 / 输入框（窄屏不会溢出）。
 * 上下位置：pill 在行里按基线对齐，基线取自名字那一项（第一行的文字基线）——名字和外面的字
 * 严格在同一条基线上；名字前面那一项高度 = 一个行高、顶着上沿，图标在那一行里上下居中，
 * 名字折成多行时它对着第一行。不支持 lh 单位的老内核：那一项不设高度、整体居中（略偏一点）。
 *
 * 技能和 MCP 都是「线框图标 + 名字」、同一个颜色（青色），只靠图标区分：技能 = 星花，MCP 服务 / 工具 = 插头。
 * 文件与分组（「@」选中的工作区文件，或从工作区右键「添加到聊天」进来的）是另一类：文件的名字前面是
 * 文件图标——全站文件只有那一套（components/ui/FileIcon，与 ZCode 同一套图，工作区行、菜单、附件、
 * 知识库里都是它）；文件夹只有统一的一个图形。颜色和字重照 ZCode 的文件类目（sky-600、medium）。
 * pill 和正文一样可以选中、复制（不设 select-none）。
 * 输入框拼 DOM（mentionPillInnerHtml）与气泡渲染（MentionText）用的是同一份 mentionLeading()，
 * 两处的 DOM 一样。文件的图标加载不到要退到通用图标：输入框里是拼出来的 DOM，AgentComposer 建完
 * pill 后调一次 armFileIconFallback；气泡里走 FileIcon 自己的 onError。
 * 类名写在这个 .ts 文件里也会生成 CSS：Tailwind 的 content 扫描包含 components/ 下的 .ts。
 * 所以带数值的类名都要写成字面量：拼出来的类名 Tailwind 扫不到，不会生成。
 */

import type { MentionKind } from "@/lib/mentions";
import { fileIconHtml } from "@/components/ui/FileIcon";
import { FOLDER_ICON_SVG_16 } from "@/components/ui/FolderGlyph";
import { LEADING_CLASS } from "@/components/agent/pillLeading";

/** 引用 pill 里文件图标的大小（照 ZCode：16px 文件图标 + 名字） */
export const MENTION_FILE_ICON_SIZE = "h-4 w-4";

/**
 * pill 本身（四类引用共用）：不拆开的行内弹性盒，在行里按基线对齐（行内弹性盒的默认值）。
 * 基线取自名字那一项（见 MENTION_NAME_CLASS）：名字的第一行和外面的字是同一条基线，
 * 名字前面那一项从 pill 的上沿起排（就是这一行的行框顶边）。
 * mx-0.5 是它两侧各 2px 的留白，所以最宽是「整行减去两侧留白」。
 */
const PILL_BASE = "mx-0.5 inline-flex max-w-[calc(100%-0.25rem)]";

/**
 * pill 里的名字：弹性盒的一项。放得下就和前面那段并排；比一整行还长时在这里面折行
 * （长的文件名没有断点也硬断）。self-baseline：pill 的基线取自它的第一行（折成多行时也是第一行）。
 */
export const MENTION_NAME_CLASS = "min-w-0 break-words self-baseline";

const isFileKind = (kind: MentionKind) => kind === "file" || kind === "folder";

/** 这一类引用 pill 的类名 */
export function mentionPillClass(kind: MentionKind): string {
  return isFileKind(kind)
    ? `${PILL_BASE} font-medium text-sky-600`
    : `${PILL_BASE} text-teal-700`;
}

/**
 * 图标位（含它与名字之间的空隙）。星花几乎占满，插头只占中间一半，各让各的，
 * 从图标的可见边缘到名字都是约 4.2px。
 * 文件夹图形是 16px（在 24 格里占 20 格宽，方格右侧留白约 1.3px），右边距按它让。
 * 文件不走这里：它的名字前面是文件图标（见 mentionLeading）。
 */
function iconLeadingClass(kind: MentionKind): string {
  if (kind === "skill") return `${LEADING_CLASS} mr-[0.24em]`;
  if (kind === "folder") return `${LEADING_CLASS} mr-[0.198em]`;
  return `${LEADING_CLASS} mr-[0.09em]`;
}

const ICON_SVG_OPEN =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" ' +
  'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" ' +
  'aria-hidden="true">';

// lucide 的 Plug 图标（与「/」菜单里 MCP 行的图标是同一个），1em × 1em
const PLUG_ICON_SVG =
  ICON_SVG_OPEN +
  '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/>' +
  '<path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>';

// lucide 的 Sparkles 图标（与「/」菜单里技能行的图标是同一个），1em × 1em
const SPARKLES_ICON_SVG =
  ICON_SVG_OPEN +
  '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>' +
  '<path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/></svg>';

function mentionIconSvg(kind: MentionKind): string {
  if (kind === "skill") return SPARKLES_ICON_SVG;
  if (kind === "kb") return ICON_SVG_OPEN + '<path d="M4 4v16M9 4v16M14 4v16M17 5l4 14"/></svg>';
  // 文件夹和文件同属一类，图形与文件图标一样大（16px）；右边距按 16px 的方格让（见 iconLeadingClass）
  if (kind === "folder" || kind === "kb_folder") return FOLDER_ICON_SVG_16;
  return PLUG_ICON_SVG;
}

/** pill 里排在名字前面那一项 */
export type MentionLeading =
  /** 文件：文件图标（按文件名取图，尺寸见 MENTION_FILE_ICON_SIZE） */
  | { type: "file-icon"; className: string; fileName: string }
  /** 技能 / MCP / 文件夹：图标位 + 线框图标 */
  | { type: "line-icon"; className: string; html: string };

/**
 * pill 里排在名字前面那一项（输入框拼 DOM 与气泡渲染共用）：上下位置都用 LEADING_CLASS。
 * 文件图标与名字之间隔 4px（ZCode 的引用是 gap-1）；线框图标按各自的留白另算。
 * 名字那一项见 MENTION_NAME_CLASS。
 */
export function mentionLeading(kind: MentionKind, label: string): MentionLeading {
  if (kind === "file" || kind === "kb_file") return { type: "file-icon", className: `${LEADING_CLASS} mr-1`, fileName: label };
  return { type: "line-icon", className: iconLeadingClass(kind), html: mentionIconSvg(kind) };
}

/** 转义 HTML 特殊字符（名字要写进 innerHTML） */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * pill 里面的全部内容（名字前面那一项 + 名字）的 HTML：输入框拼 DOM 用。
 * 文件的图标要有兜底，建完 pill 后调 armFileIconFallback（见 AgentComposer 的 buildPill）。
 */
export function mentionPillInnerHtml(kind: MentionKind, label: string): string {
  const leading = mentionLeading(kind, label);
  const icon =
    leading.type === "file-icon"
      ? fileIconHtml(leading.fileName, MENTION_FILE_ICON_SIZE)
      : leading.html;
  return (
    `<span class="${leading.className}">${icon}</span>` +
    `<span class="${MENTION_NAME_CLASS}">${escapeHtml(label)}</span>`
  );
}

/** 这颗 pill 的种类名（aria-label / title 用） */
export function mentionKindLabel(kind: MentionKind): string {
  if (kind === "kb") return "知识库";
  if (kind === "kb_folder") return "知识库文件夹";
  if (kind === "kb_file") return "知识库文件";
  if (kind === "skill") return "技能";
  if (kind === "mcp") return "MCP 服务";
  if (kind === "mcp_tool") return "MCP 工具";
  return kind === "folder" ? "文件夹" : "文件";
}
