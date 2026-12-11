/**
 * 首页输入框「/」菜单的纯函数与类型（不依赖 React，便于单独核对）。
 *
 * 触发规则沿用知识库对话的 MentionComposer.computeSlashQuery：
 * 「/」在开头或空白之后，光标前是不含空白和「/」的连续字符；可在任意位置触发。
 * 触发词的识别与删除在输入框里（components/agent/composer/AgentComposer.tsx），
 * 这里只管菜单的数据：清单项、过滤、以及选中后变成哪一条引用。
 *
 * MCP 在菜单里按服务统一：一个服务默认只占一行，选中 = 本轮只开放这个服务的全部工具；
 * 有过滤词且命中服务里的某个工具时，才把该工具作为下钻行列在服务下面。
 */

import type { Mention } from "@/lib/mentions";

export type SlashPickKind = "skill" | "mcp" | "tool";

/** 「/」菜单里的一项 */
export interface SlashItem {
  kind: SlashPickKind;
  /** 发给后端的标识：技能名 / MCP 服务标识 / 外部工具全名（mcp_<服务>__<工具>） */
  key: string;
  /** 行上的主文字 */
  label: string;
  /** 副文字（技能的类别；MCP 服务显示工具数） */
  group?: string;
  /** 说明：过滤与详情用 */
  description: string;
  /** 仅工具项：所属 MCP 服务的标识 */
  parent?: string;
  /** 仅工具项：原始工具名（引用链接里用的就是它） */
  toolName?: string;
  /** 引用里给人看的名字：技能是技能名；MCP 服务是显示名；工具是「显示名/工具」 */
  mentionLabel?: string;
  /** 过滤时额外参与匹配的文字（下钻的工具行用它放原始工具名，如 run_cypher） */
  aliases?: string[];
}

/** 菜单里的一个 MCP 服务：服务本身一行，它的工具是下钻行 */
export interface McpGroup {
  service: SlashItem;
  tools: SlashItem[];
}

// 服务名本身可以含下划线、工具名也可能带 "__"，在第一个 "__" 处切（与 lib/mcp-tool-name.ts 同一规则）
const MCP_FULL_NAME = /^mcp_([a-z][a-z0-9_-]*?)__(.+)$/;

/** 外部工具全名拆成服务标识与可读的短工具名；不是 MCP 工具全名时返回 null */
export function mcpToolParts(fullName: string): { server: string; tool: string } | null {
  const m = MCP_FULL_NAME.exec(fullName);
  if (!m) return null;
  return { server: m[1], tool: m[2].replace(/[_-]+/g, " ").trim() || m[2] };
}

/** 过滤词是否命中这一项：名称、标识、说明、副文字任一包含即算（不分大小写）；空过滤词全命中 */
export function matchesQuery(item: SlashItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [item.label, item.key, item.description, item.group ?? ""].some((text) =>
    text.toLowerCase().includes(q),
  );
}

/**
 * 下钻工具行的过滤：只按工具自己的名称与说明，不看全名——全名里带着服务标识
 * （mcp_pcb-graph__…），按它匹配的话敲 `/pcb` 会把这个服务的工具全部下钻出来；
 * 要下钻到具体工具，得打到工具自己的名字或说明（`/run`）。
 */
export function matchesToolQuery(tool: SlashItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [tool.label, tool.description, ...(tool.aliases ?? [])].some((text) =>
    text.toLowerCase().includes(q),
  );
}

/**
 * 菜单里的一项选中后写进消息的引用（写法见 lib/mentions.ts）：
 * 技能 → [$技能名](skill://技能名)；MCP 服务 → [@显示名](mcp://服务)；
 * 下钻的工具 → [@显示名/工具](mcp://服务/工具)。工具行缺服务标识或原始工具名时返回 null（不插）。
 */
export function pickMentionOf(item: SlashItem): Mention | null {
  if (item.kind === "skill") return { kind: "skill", label: item.key, name: item.key };
  if (item.kind === "mcp") return { kind: "mcp", label: item.mentionLabel ?? item.label, name: item.key };
  if (!item.parent || !item.toolName) return null;
  return {
    kind: "mcp_tool",
    label: item.mentionLabel ?? `${item.parent}/${item.label}`,
    name: item.parent,
    tool: item.toolName,
  };
}
