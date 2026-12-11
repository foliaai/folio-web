"use client";

/**
 * 子 agent 的回答原文（展开区里显示）
 *
 * 用 AgentMarkdown 渲染并传入 record.citations：回答里的 [cN]（已按会话
 * 重排，与主回答同一套编号）渲染成引用 chip。调研子 agent 没有 citations，
 * 走纯文本渲染。
 */

import { AgentMarkdown } from "@/components/agent/AgentMarkdown";
import type { SubagentRecord } from "@/lib/agent-subagent";

export function SubagentAnswer({ record }: { record?: SubagentRecord }) {
  if (!record?.answer) return null;
  return (
    <div className="rounded-lg border border-hairline/60 bg-gray-50/60 px-3 py-2 text-[13px] leading-relaxed text-foreground/85">
      <AgentMarkdown content={record.answer} citations={record.citations} />
    </div>
  );
}
