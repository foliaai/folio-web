import type { AgentPhase, AgentToolCall, UiAgentMessage } from "@/lib/agent-chat-types";

export const formatSeconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

export const phaseLabels: Record<AgentPhase, string> = {
  thinking: "正在思考…",
  answering: "正在组织回答…",
  checking: "正在核对引用…",
  reviewing: "正在审核资料依据…",
};

export const reasoningLabel = (
  { thinkingMs, usage }: Pick<UiAgentMessage, "thinkingMs" | "usage">,
): string => {
  const tokens = usage?.reasoning_tokens;
  if (!usage?.reasoning_events && thinkingMs == null && !tokens) return "";
  const details: string[] = [];
  if (thinkingMs != null) details.push(thinkingMs < 100 ? "<0.1s" : formatSeconds(thinkingMs));
  if (tokens != null) details.push(`${tokens.toLocaleString()} tokens`);
  return ["推理", ...details].join(" · ");
};

/** 只累计有工具执行的时间，既不重复计算并行区间，也不算两批之间的模型等待。 */
export const toolTimingLabel = (
  tools: readonly Pick<AgentToolCall, "startOffsetMs" | "timeMs">[],
): string => {
  const intervals: { start: number; end: number }[] = [];
  let longest = 0;
  for (const { startOffsetMs, timeMs } of tools) {
    if (timeMs == null || !Number.isFinite(timeMs) || timeMs < 0) return "";
    longest = Math.max(longest, timeMs);
    if (startOffsetMs != null && Number.isFinite(startOffsetMs) && startOffsetMs >= 0) {
      intervals.push({ start: startOffsetMs, end: startOffsetMs + timeMs });
    }
  }

  // 历史记录仅有单次耗时，无法还原工具间的并行关系。
  if (intervals.length !== tools.length) {
    if (formatSeconds(longest) === "0.0s") return "";
    return tools.length > 1 ? `最长单次 ${formatSeconds(longest)}` : formatSeconds(longest);
  }

  let elapsed = 0;
  let coveredUntil = 0;
  let parallel = false;
  for (const { start, end } of intervals.sort((a, b) => a.start - b.start)) {
    if (end === start) continue;
    if (start < coveredUntil) parallel = true;
    elapsed += Math.max(0, end - Math.max(start, coveredUntil));
    coveredUntil = Math.max(coveredUntil, end);
  }
  if (formatSeconds(elapsed) === "0.0s") return "";
  return `${formatSeconds(elapsed)}${parallel ? "（含并行）" : ""}`;
};
