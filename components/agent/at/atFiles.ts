/**
 * 「@」可选的内容：会话工作区里的文件与分组（纯函数，不依赖 React）。
 *
 * - 文件：工作区里的每个文件一行，选中后以 [@文件名](file://文件ID) 写进消息；
 * - 分组：工作区按来源分的两组（上传文件 / agent 执行产物），选中后以 [@组名](folder://组) 写进消息，
 *   服务端展开成组内全部文件。工作区没有自建的目录，这两个分组就是它的「文件夹」；
 * - 解析中 / 解析失败的文件也列出来但不可选（让人知道它在，只是还不能用）。
 *
 * 同一份数据同时喂给「@」菜单（AtFileMenu）和加号菜单的「文件」区。
 */

import { buildFileMention, buildFolderMention, type Mention } from "@/lib/mentions";
import type { AgentWorkspaceFile } from "@/lib/api/agent-chat";

export type WorkspaceGroupKey = "upload" | "agent";

/** 工作区的两个分组：标识 = 文件表里的 origin，也是引用里 folder:// 后面那一段 */
export const WORKSPACE_GROUPS: ReadonlyArray<{ key: WorkspaceGroupKey; label: string }> = [
  { key: "upload", label: "上传文件" },
  { key: "agent", label: "agent 执行产物" },
];

export function groupOf(file: AgentWorkspaceFile): WorkspaceGroupKey {
  return file.origin === "agent" ? "agent" : "upload";
}

export type AtFileItem = { type: "file"; key: string; file: AgentWorkspaceFile };
export type AtGroupItem = {
  type: "folder";
  key: string;
  group: WorkspaceGroupKey;
  label: string;
  count: number;
};
export type AtItem = AtFileItem | AtGroupItem;

/** 文件的解析状态在行上显示的字；正常（已就绪）时没有 */
export function fileStateLabel(file: AgentWorkspaceFile): string | undefined {
  if (file.parse_status === "pending" || file.parse_status === "parsing") return "解析中";
  if (file.parse_status === "failed") return "解析失败";
  return undefined;
}

/** 这个文件现在能不能引用；不能时返回原因 */
export function unavailableReason(file: AgentWorkspaceFile): string | undefined {
  const state = fileStateLabel(file);
  if (state === "解析中") return "解析中，完成后可引用";
  if (state === "解析失败") return "解析失败，不能引用";
  return undefined;
}

/** 选中一项后写进消息的引用 */
export function atMentionOf(item: AtItem): Mention | null {
  if (item.type === "file") {
    return { kind: "file", label: item.file.name, name: item.file.file_id };
  }
  return { kind: "folder", label: item.label, name: item.group };
}

/** 选中一项后写进消息的引用文字（拖拽时放进 text/plain 用） */
export function atMentionTextOf(item: AtItem): string {
  if (item.type === "file") return buildFileMention(item.file.name, item.file.file_id);
  return buildFolderMention(item.label, item.group);
}

/** 名字对过滤词的命中程度：开头命中最好，其次是包含，不命中返回 null */
function rank(name: string, q: string): number | null {
  const lower = name.toLowerCase();
  if (!q) return 0;
  if (lower.startsWith(q)) return 1;
  const at = lower.indexOf(q);
  return at >= 0 ? 2 : null;
}

/**
 * 工作区文件 → 「@」菜单的清单：文件在前、分组在后，各自保持工作区的顺序；
 * 有过滤词时按名字筛（开头命中排在包含前面）。没有文件的分组不出。
 */
export function buildAtItems(files: readonly AgentWorkspaceFile[] | null, query: string): AtItem[] {
  const q = query.trim().toLowerCase();
  if (!files) return [];
  const fileItems: AtFileItem[] = files
    .map((file) => {
      const r = rank(file.name, q);
      return r === null ? null : { r, item: { type: "file" as const, key: `file:${file.file_id}`, file } };
    })
    .filter((x): x is { r: number; item: AtFileItem } => x !== null)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.item);
  const groupItems: AtGroupItem[] = WORKSPACE_GROUPS.map((group) => ({
    type: "folder" as const,
    key: `folder:${group.key}`,
    group: group.key,
    label: group.label,
    count: files.filter((f) => groupOf(f) === group.key).length,
  }))
    .filter((group) => group.count > 0 && rank(group.label, q) !== null);
  return [...fileItems, ...groupItems];
}

/** 加号菜单「文件」区最多列几项（「@」菜单里才是全部） */
export const PLUS_MENU_FILE_LIMIT = 10;
