/**
 * 消息里的引用：技能 / MCP / 工作区文件——拼装与解析（纯函数，不依赖 React）。
 *
 * 写法照 ZCode——选中项以 Markdown 链接写进用户消息。首页对话在用；知识库对话不提供
 * 技能与 MCP，它的 @ 文件是另一套（components/knowledge 的 MentionComposer），不走这里。
 * 和后端是同一套规则：技能 / MCP 见 folio-agent-server 的 src/skills/mentions.py，
 * 文件 / 分组见 src/service/workspace/file_mentions.py。
 *
 *   技能        [$显示名](skill://<技能名>)
 *   MCP 服务    [@显示名](mcp://<服务>)
 *   MCP 工具    [@显示名/工具](mcp://<服务>/<工具>)
 *   工作区文件  [@文件名](file://<文件 ID>)
 *   工作区分组  [@组名](folder://<upload|agent>)
 *   知识资料    [@名称](kb://<库ID>[/file/<文件ID> 或 /folder/<目录ID>])
 *
 * - 显示名只给人看，以链接里的标识为准；标识不合法的引用当普通文字；
 * - 文件与分组的显示名里可以有方括号：写进链接时 \ [ ] 转义，读出来时还原
 *   （文件名里常有方括号）。技能 / MCP 的显示名沿用老规则，] 与换行换成空格；
 * - 输入框里引用显示成行内 pill，对话区里把文字按引用切开、显示成同样的 pill
 *   （AgentComposer / MentionText），实时消息与回放同一处渲染；
 * - 会话标题取去掉引用后的问题文字。
 */

export type KnowledgeKind = "kb" | "kb_folder" | "kb_file";
export type MentionKind = "skill" | "mcp" | "mcp_tool" | "file" | "folder" | KnowledgeKind;

export interface Mention {
  kind: MentionKind;
  /** 给人看的名字（不含开头的 $ / @；文件 / 分组已还原转义） */
  label: string;
  /** 技能名、MCP 服务标识、工作区文件 ID 或分组标识 */
  name: string;
  /** MCP 工具的原始工具名（只有 kind="mcp_tool" 时有） */
  tool?: string;
}

// 引用的写法：[$名字](skill://标识) / [@名字](mcp://标识) / [@名字](file://标识) / [@名字](folder://标识)。
// 显示名里的 \ 加一个字符是转义（不这样写就不能有 ] 和换行）；链接里不能有 )、\ 和空白
const MENTION_RE = /\[(\$|@)((?:\\.|[^\\\]\n])+)\]\(((?:skill|mcp|file|folder|kb):\/\/[^)\\\s]+)\)/g;
const KB_TARGET_RE = /^kb:\/\/([A-Za-z0-9_-]{1,64}(?:\/(file|folder)\/[A-Za-z0-9_-]{1,64})?)$/;
// 技能名（与 skill-server 的校验一致）
const SKILL_TARGET_RE = /^skill:\/\/([a-z][a-z0-9_-]{0,63})$/;
// MCP 服务标识与工具名（与外部工具全名 mcp_<服务>__<工具> 的各段同一条规则）
const MCP_SERVICE_RE = /^mcp:\/\/([a-z][a-z0-9_-]{0,39})$/;
const MCP_TOOL_RE = /^mcp:\/\/([a-z][a-z0-9_-]{0,39})\/([A-Za-z0-9_-]{1,64})$/;
// 工作区文件 ID（与 agent-server 的文件 ID 同一条规则）
const FILE_TARGET_RE = /^file:\/\/([A-Za-z0-9_-]{1,64})$/;
// 工作区分组：上传文件 / agent 执行产物
const FOLDER_TARGET_RE = /^folder:\/\/(upload|agent)$/;

/** 技能 / MCP 的显示名：] 与换行会拆散链接写法，换成空格 */
function mentionLabel(label: string): string {
  return label.replace(/[\]\n\r]/g, " ").trim();
}

/** 文件 / 分组的显示名：换行换成空格，\ [ ] 转义 */
function escapeMentionLabel(label: string): string {
  return label.replace(/[\r\n]+/g, " ").replace(/([\\[\]])/g, "\\$1").trim();
}

/** 还原显示名里的转义 */
function unescapeMentionLabel(label: string): string {
  return label.replace(/\\(.)/g, "$1").trim();
}

/** 技能引用：显示名就是技能名 */
export function buildSkillMention(name: string): string {
  return `[$${name}](skill://${name})`;
}

/** MCP 引用：整个服务不带 tool，单个工具带原始工具名 */
export function buildMcpMention(label: string, server: string, tool?: string): string {
  return `[@${mentionLabel(label)}](mcp://${tool ? `${server}/${tool}` : server})`;
}

/** 工作区文件引用：显示名是文件名，标识是文件 ID（工作区没有路径，文件的身份就是 ID） */
export function buildFileMention(label: string, fileId: string): string {
  return `[@${escapeMentionLabel(label)}](file://${fileId})`;
}

/** 工作区分组引用：标识是分组（upload / agent） */
export function buildFolderMention(label: string, folder: string): string {
  return `[@${escapeMentionLabel(label)}](folder://${folder})`;
}

/** 把一处匹配解成引用；标识不合法返回 null（当普通文字） */
function parseMention(sign: string, label: string, target: string): Mention | null {
  if (sign === "$") {
    const skill = SKILL_TARGET_RE.exec(target);
    return skill ? { kind: "skill", label: label.trim(), name: skill[1] } : null;
  }
  const kb = KB_TARGET_RE.exec(target);
  if (kb) return {
    kind: kb[2] === "file" ? "kb_file" : kb[2] === "folder" ? "kb_folder" : "kb",
    name: kb[1], label: unescapeMentionLabel(label),
  };
  const service = MCP_SERVICE_RE.exec(target);
  if (service) return { kind: "mcp", label: label.trim(), name: service[1] };
  const tool = MCP_TOOL_RE.exec(target);
  if (tool) return { kind: "mcp_tool", label: label.trim(), name: tool[1], tool: tool[2] };
  const file = FILE_TARGET_RE.exec(target);
  if (file) return { kind: "file", label: unescapeMentionLabel(label), name: file[1] };
  const folder = FOLDER_TARGET_RE.exec(target);
  return folder ? { kind: "folder", label: unescapeMentionLabel(label), name: folder[1] } : null;
}

/** 引用写回文字（输入框里的 pill 序列化时用） */
export function mentionToText(mention: Mention): string {
  if (mention.kind.startsWith("kb")) return `[@${escapeMentionLabel(mention.label)}](kb://${mention.name})`;
  if (mention.kind === "skill") return buildSkillMention(mention.label);
  if (mention.kind === "file") return buildFileMention(mention.label, mention.name);
  if (mention.kind === "folder") return buildFolderMention(mention.label, mention.name);
  return buildMcpMention(mention.label, mention.name, mention.tool);
}

export type MentionPart = string | Mention;

export function knowledgeMentions(text: string): Mention[] {
  return parseMentionText(text).filter((part): part is Mention => typeof part !== "string" && part.kind.startsWith("kb"));
}

export function displayMentions(text: string): string {
  return parseMentionText(text).map((part) => typeof part === "string" ? part :
    `${part.kind === "skill" ? "$" : "@"}${part.label}`).join("");
}

/** 把消息文字切成「文字 + 引用」，保持原顺序；标识不合法的引用留在文字里 */
export function parseMentionText(text: string): MentionPart[] {
  if (!text) return [];
  const parts: MentionPart[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(MENTION_RE)) {
    const mention = parseMention(match[1], match[2], match[3]);
    if (!mention) continue;
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    parts.push(mention);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

/** 去掉引用，只留用户自己打的字（引用前后的文字与空白原样保留） */
export function stripMentions(text: string): string {
  return text.replace(MENTION_RE, "");
}

/** 去掉引用后还有没有用户自己打的字：只有选中的项不能发送 */
export function hasQuestionText(text: string): boolean {
  return stripMentions(text).trim() !== "";
}

/** 会话标题：去掉引用，连续空白压成一个空格 */
export function titleOfQuestion(text: string): string {
  return stripMentions(text).replace(/\s+/g, " ").trim();
}
