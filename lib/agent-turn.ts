import type {
  AgentMessageItem, AgentSegment, AgentServerFrame, AgentTraceEntry, UiAgentMessage,
} from "@/lib/agent-chat-types";

type TurnFrame = Extract<AgentServerFrame, {
  type: "turn.phase" | "thinking.delta" | "content.delta" | "content.reset" | "message.done"
    | "tool_call.started" | "tool_call.completed" | "usage";
}>;

/** Live deltas and compact history entries follow the same ordering and text boundaries. */
const append = (segments: AgentSegment[], entry: AgentTraceEntry, done = false): AgentSegment[] => {
  const last = segments.at(-1);
  if (entry.kind === "tool") return [...segments, entry];
  if (!entry.text) return segments;
  if (entry.kind === "thinking") {
    return last?.kind === "thinking"
      ? [...segments.slice(0, -1), { kind: "thinking", text: last.text + entry.text }]
      : [...segments, entry];
  }
  if (last?.kind === "text" && !last.done) {
    return [...segments.slice(0, -1), { ...last, text: last.text + entry.text }];
  }
  return [...segments, { ...entry, citations: entry.citations, id: `text-${segments.length}`, done }];
};

export const replayTrace = (message: AgentMessageItem): AgentSegment[] => {
  let segments: AgentSegment[] = [];
  for (const entry of message.trace) segments = append(segments, entry, true);
  return append(segments, {
    kind: "text", text: message.content, citations: message.citations ?? undefined,
  }, true);
};

export const applyTurnFrame = (m: UiAgentMessage, frame: TurnFrame): UiAgentMessage => {
  if (m.done) return m;
  const last = m.segments.at(-1);
  switch (frame.type) {
    case "turn.phase":
      return { ...m, phase: frame.data.phase };
    case "thinking.delta":
      return {
        ...m, text: "", citations: undefined, phase: "thinking",
        segments: append(m.segments, { kind: "thinking", text: frame.data.text }),
      };
    case "content.delta": {
      const segments = append(m.segments, { kind: "text", text: frame.data.text });
      const current = segments.at(-1);
      return {
        ...m, segments, phase: "answering", text: current?.kind === "text" ? current.text : "",
        citations: frame.data.citations ?? (last?.kind === "text" && !last.done ? m.citations : undefined),
      };
    }
    case "content.reset":
      if (last?.kind !== "text" || last.done) return m;
      return { ...m, text: "", citations: undefined, segments: m.segments.slice(0, -1) };
    case "message.done": {
      const { citations, web_sources } = frame.data;
      const segments = last?.kind === "text"
        ? [...m.segments.slice(0, -1), { ...last, done: true, citations }]
        : m.segments;
      return { ...m, segments, citations, webSources: web_sources, phase: undefined };
    }
    case "tool_call.started": {
      const { id, name } = frame.data;
      if (m.toolCalls.some((t) => t.id === id)) return { ...m, phase: undefined };
      return {
        ...m, text: "", citations: undefined, phase: undefined, segments: append(m.segments, { kind: "tool", id }),
        toolCalls: [...m.toolCalls, { id, name, argsText: "", status: "running" }],
      };
    }
    case "tool_call.completed": {
      const { id, result_brief, time_ms, start_offset_ms, args } = frame.data;
      return {
        ...m,
        toolCalls: m.toolCalls.map((tc) => tc.id !== id ? tc : {
          ...tc, status: "done", argsText: args,
          resultBrief: result_brief ?? tc.resultBrief, timeMs: time_ms ?? tc.timeMs,
          startOffsetMs: start_offset_ms ?? tc.startOffsetMs,
        }),
      };
    }
    case "usage": {
      const { thinking_ms, ...usage } = frame.data;
      delete usage.session_id;
      return { ...m, usage, thinkingMs: thinking_ms ?? undefined };
    }
  }
};
