/**
 * 一轮助手消息的"段"与"块"（只放类型与纯函数，不依赖 React）
 *
 * 一轮 = 若干有序段（AgentSegment）：思考、工具调用、文字消息按发生顺序排着。
 * 渲染时把连续的思考 / 工具段连成一段"轨道"（可折叠）；文字消息和子 agent 画在
 * 它实际发生的位置。子 agent 不进轨道、单独成块、永远露在外面——用了子 agent
 * 就得让用户看见，不能跟着轨道一起被折叠：
 *
 *   [轨道：思考…] → "我先查一下…" → 子 agent 那一行 → [轨道：…] → 最终回答
 *
 * 最后一条文字段才是最终回答（UiAgentMessage.text 就是它）。它后面一旦又来了
 * 思考 / 工具段，它前面的那句话就只是"过程里说过的话"。
 *
 * 帧与回放记录在 agent-turn.ts 归并成段。这里只负责按 UI 展示方式分组。
 */

import type { AgentSegment, AgentTextSegment, AgentToolCall, UiAgentMessage } from "@/lib/agent-chat-types";
import { isSubagentToolCall } from "@/lib/agent-subagent";

export type AgentFlowBlock =
  /** 连续的思考 / 工具段（不含子 agent）：一段可折叠的轨道 */
  | { kind: "trace"; key: string; segments: AgentSegment[] }
  /** 一次子 agent 调用：单独一行，永远露在轨道外面（具体内容默认收起） */
  | { kind: "subagent"; key: string; tc: AgentToolCall }
  /**
   * 一条文字消息：isAnswer = 它是本轮最后一段（最终回答）。
   */
  | { kind: "text"; key: string; segment: AgentTextSegment; isAnswer: boolean };

/** 段 → 块：按发生顺序，连续的思考 / 工具段连成一段轨道；子 agent 单独成块 */
export function flowBlocksOf(m: UiAgentMessage): AgentFlowBlock[] {
  const blocks: AgentFlowBlock[] = [];
  const lastIndex = m.segments.length - 1;
  m.segments.forEach((seg, index) => {
    const last = blocks[blocks.length - 1];
    const tc = seg.kind === "tool" ? m.toolCalls.find((t) => t.id === seg.id) : undefined;
    if (seg.kind === "text") {
      blocks.push({ kind: "text", key: `text-${index}`, segment: seg, isAnswer: index === lastIndex });
    } else if (seg.kind === "tool" && tc && isSubagentToolCall(tc)) {
      blocks.push({ kind: "subagent", key: `subagent-${index}`, tc });
    } else if (last && last.kind === "trace") {
      last.segments.push(seg);
    } else {
      blocks.push({ kind: "trace", key: `trace-${index}`, segments: [seg] });
    }
  });
  return blocks;
}
