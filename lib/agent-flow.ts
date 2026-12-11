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
 * 帧 → 段的规则：
 * - thinking.delta：接着写最后一段思考，最后一段不是思考就开新段；
 * - content.delta：接着写最后一条还没收尾的文字，否则开新的一条；
 * - message.done：这条文字到此为止，之后的内容属于新的一条；
 * - tool_call.started：追加一段工具调用。
 * 回放由后端把落库的 items 派生成同样的段（segmentsFromPersisted）。
 */

import type { AgentMessageItem, AgentSegment, AgentTextSegment, AgentToolCall, UiAgentMessage } from "@/lib/agent-chat-types";
import { isSubagentToolCall } from "@/lib/agent-subagent";
import type { Citation } from "@/lib/chat-types";

/** 最后一段是文字时返回它的正文，否则是空串（最终回答还没开始） */
function answerTextOf(segments: AgentSegment[]): string {
  const last = segments[segments.length - 1];
  return last && last.kind === "text" ? last.text : "";
}

/** 换一组段，并把 text 对齐到"最后一条文字段" */
function withSegments(m: UiAgentMessage, segments: AgentSegment[]): UiAgentMessage {
  return { ...m, segments, text: answerTextOf(segments) };
}

/** thinking.delta：工具调用之后的思考会成为新的一段（渲染时与工具交错） */
export function appendThinkingDelta(m: UiAgentMessage, text: string): UiAgentMessage {
  if (!text) return m;
  const segs = [...m.segments];
  const last = segs[segs.length - 1];
  if (last && last.kind === "thinking") {
    segs[segs.length - 1] = { kind: "thinking", text: last.text + text };
  } else {
    segs.push({ kind: "thinking", text });
  }
  return withSegments(m, segs);
}

export function appendTextDelta(m: UiAgentMessage, text: string): UiAgentMessage {
  if (!text) return m;
  const segs = [...m.segments];
  const last = segs[segs.length - 1];
  if (last && last.kind === "text" && !last.done) {
    segs[segs.length - 1] = { ...last, text: last.text + text };
  } else {
    segs.push({ kind: "text", id: `text-${segs.length}`, text });
  }
  return withSegments(m, segs);
}

/** 工具调用一来，它前面那句话就不再可能是最终回答 */
export function appendToolSegment(m: UiAgentMessage, id: string): UiAgentMessage {
  return withSegments(m, [...m.segments, { kind: "tool", id }]);
}

/**
 * message.done：这条文字到此为止；带回来的引用对象只属于它。
 * 消息级的 citations 跟着换成这一条的——最终回答的引用以它自己的 message.done 为准，
 * 不能沿用前面某句话的。
 */
export function closeTextSegment(m: UiAgentMessage, citations: Citation[] | undefined): UiAgentMessage {
  const segs = [...m.segments];
  const last = segs[segs.length - 1];
  if (last && last.kind === "text") {
    segs[segs.length - 1] = { ...last, done: true, citations };
  }
  return { ...m, segments: segs, citations };
}

/**
 * 思考耗时：首个思考增量 → 首个正文 / 工具增量（与回放行的 thinking_ms 同一口径，
 * 见 agent-server 的 _StreamBridge）。只有第一次从思考切到产出时记，之后再思考不覆盖。
 */
export function withThinkingMs(m: UiAgentMessage, thinkingStartedAt: number | null): UiAgentMessage {
  if (thinkingStartedAt == null || m.thinkingMs != null) return m;
  return { ...m, thinkingMs: Date.now() - thinkingStartedAt };
}

/** 回放：后端派生的段 → UI 的段（最终回答的正文取 content，不重复下发） */
export function segmentsFromPersisted(m: AgentMessageItem): AgentSegment[] {
  const out: AgentSegment[] = [];
  let hasAnswer = false;
  (m.segments ?? []).forEach((s, i) => {
    if (s.kind === "thinking") {
      if (s.text) out.push({ kind: "thinking", text: s.text });
    } else if (s.kind === "tool") {
      if (s.id) out.push({ kind: "tool", id: s.id });
    } else {
      const text = s.final ? m.content ?? "" : s.text ?? "";
      if (text.trim()) {
        out.push({ kind: "text", id: s.id || `text-${i}`, text, done: true });
        hasAnswer = hasAnswer || Boolean(s.final);
      }
    }
  });
  // 旧版本的 agent-server 不派生文字段：正文画在最后，和以前一样
  if (!hasAnswer && m.content) {
    out.push({ kind: "text", id: "text-final", text: m.content, done: true });
  }
  return out;
}

export type AgentFlowBlock =
  /** 连续的思考 / 工具段（不含子 agent）：一段可折叠的轨道 */
  | { kind: "trace"; key: string; first: boolean; segments: AgentSegment[] }
  /** 一次子 agent 调用：单独一行，永远露在轨道外面（具体内容默认收起） */
  | { kind: "subagent"; key: string; tc: AgentToolCall }
  /**
   * 一条文字消息：isAnswer = 它是本轮最后一段（最终回答）。
   * key 用段的序号而不是 id：回放时一轮里多条文字消息的 id 可能相同（SDK 的占位 id）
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
      blocks.push({ kind: "trace", key: `trace-${index}`, first: index === 0, segments: [seg] });
    }
  });
  return blocks;
}
