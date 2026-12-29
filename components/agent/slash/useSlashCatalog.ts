"use client";

/**
 * 首页「/」菜单的两份清单：技能与 MCP 服务，都来自 skill-service。
 *
 * - 技能：启用中的全部技能（与知识库对话的「/」菜单同一来源、同一接口）；
 * - MCP：一个服务一组（服务行 + 它的工具行）。没有跨服务的汇总接口，所以先拉服务列表、
 *   再逐个拉详情——首页挂载时后台预取，打开菜单时超过一分钟才刷新一次；
 * - 任何失败都静默：哪一份拉不到，菜单里就没有哪个分区，不影响对话。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMcpServer, fetchMcpServers } from "@/lib/api/mcp";
import { mentionable } from "@/components/mcp/presenters";
import { fetchSkills } from "@/lib/api/skills";
import {
  mcpToolParts,
  type McpGroup,
  type SlashItem,
} from "./slashCommand";

const REFRESH_MS = 60_000;

async function loadSkills(): Promise<SlashItem[]> {
  const skills = await fetchSkills({ enabledOnly: true });
  return skills.map((s) => ({
    kind: "skill",
    key: s.name,
    label: s.name,
    group: s.category || (s.source === "custom" ? "自定义" : "内置"),
    description: s.description || "",
  }));
}

async function loadMcps(): Promise<McpGroup[]> {
  const { servers } = await fetchMcpServers();
  const usable = servers.filter(mentionable);
  const details = await Promise.all(
    usable.map((s) => fetchMcpServer(s.name).catch(() => null)),
  );
    // 单个服务的详情拉失败只缺它那一组，不连累其他服务
    return details.flatMap((detail) => {
      if (!detail || detail.server.builtin) return [];
      const server = detail.server;
      // 管理员起的显示名（「元器件知识图谱」），没有才退回标识
      const serviceLabel = server.display_name || server.name;
      const tools: SlashItem[] = detail.tools
        .filter((t) => t.enabled && t.full_name)
        .map((t) => ({
          // 下钻行只写工具名：所属的服务就在上面那一行
          kind: "tool" as const,
          key: t.full_name,
          label: mcpToolParts(t.full_name)?.tool ?? t.full_name,
          // 引用离开菜单、写进消息：名字要带上服务，看得出是哪个服务的哪个工具
          mentionLabel: `${serviceLabel}/${mcpToolParts(t.full_name)?.tool ?? t.name}`,
          // 引用链接里用的是原始工具名
          toolName: t.name,
          // 下钻过滤可以打原始工具名（run_cypher），不只可读化后的「run cypher」
          aliases: [t.name],
          parent: server.name,
          group: "",
          description: t.description || t.title || "",
        }));
      if (!tools.length) return [];
      return [
        {
          service: {
            kind: "mcp",
            key: server.name,
            label: serviceLabel,
            mentionLabel: serviceLabel,
            group: `${tools.length} 个工具`,
            // 第一行是服务说明，第二行列出工具名：悬停详情卡与过滤都用它
            description: [
              server.description,
              `工具：${tools.map((t) => t.label).join("、")}`,
            ]
              .filter(Boolean)
              .join("\n"),
          },
          tools,
        },
      ];
    });
}

export function useSlashCatalog() {
  const [skills, setSkills] = useState<SlashItem[]>([]);
  const [mcps, setMcps] = useState<McpGroup[]>([]);
  // 首次加载完成前为 true：菜单据此显示「正在加载」而不是「暂无可用」
  const [loading, setLoading] = useState(true);
  const loadedAtRef = useRef(0);

  const load = useCallback(async () => {
    loadedAtRef.current = Date.now();
    const [nextSkills, nextMcps] = await Promise.all([
      loadSkills().catch(() => null),
      loadMcps().catch(() => null),
    ]);
    // 拉失败的那一份保留旧值
    if (nextSkills) setSkills(nextSkills);
    if (nextMcps) setMcps(nextMcps);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 打开菜单时调用：清单超过一分钟就在后台刷新（不阻塞菜单，当次仍用旧清单） */
  const refresh = useCallback(() => {
    if (Date.now() - loadedAtRef.current > REFRESH_MS) void load();
  }, [load]);

  return { skills, mcps, loading, refresh };
}
