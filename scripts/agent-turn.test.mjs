import assert from "node:assert/strict";
import test from "node:test";
import { applyTurnFrame, replayTrace } from "../lib/agent-turn.ts";

const empty = { id: "a1", role: "assistant", text: "", segments: [], toolCalls: [], done: false };

test("AC-WEB-007: citations from narration stay on that segment, not on the next answer", () => {
  const citations = [{ alias: "c1" }];
  const narration = [
    { type: "content.delta", data: { text: "第一段[c1]", citations } },
    { type: "message.done", data: { citations } },
  ].reduce(applyTurnFrame, empty);
  for (const next of [
    { type: "thinking.delta", data: { text: "核实" } },
    { type: "tool_call.started", data: { id: "t2", name: "lookup" } },
    { type: "content.delta", data: { text: "新回答" } },
  ]) {
    const updated = applyTurnFrame(narration, next);
    assert.deepEqual(updated.segments[0].citations, citations);
    assert.equal(updated.citations, undefined);
  }
});

test("AC-WEB-008: parallel tools keep their full argument JSON when completion order reverses", () => {
  const data = { a: { text: "长文本".repeat(200) }, b: { query: "test" } };
  const calls = [
    ...["a", "b"].map((id) => ({ type: "tool_call.started", data: { id, name: "lookup" } })),
    ...["b", "a"].map((id) => ({
      type: "tool_call.completed", data: { id, name: "lookup", args: JSON.stringify(data[id]) },
    })),
  ].reduce(applyTurnFrame, empty).toolCalls;
  assert.deepEqual(calls.map((c) => [c.id, c.status, JSON.parse(c.argsText)]),
    [["a", "done", data.a], ["b", "done", data.b]]);
});

test("AC-WEB-006: the same ordered trace survives streaming, correction and replay", () => {
  const citations = [{ alias: "c1" }];
  const events = [
    { type: "thinking.delta", data: { text: "查" } },
    { type: "thinking.delta", data: { text: "资料" } },
    { type: "content.delta", data: { text: "先核对来源" } },
    { type: "message.done", data: {} },
    { type: "tool_call.started", data: { id: "t1", name: "search" } },
    { type: "tool_call.completed", data: { id: "t1", name: "search", args: "{}", time_ms: 10 } },
    { type: "thinking.delta", data: { text: "核对" } },
    { type: "content.delta", data: { text: "已撤回", citations: [{ alias: "c2" }] } },
    { type: "content.reset", data: {} },
    { type: "content.delta", data: { text: "最终结论[c1]" } },
    { type: "message.done", data: { citations } },
  ];
  const live = events.reduce(applyTurnFrame, empty);
  const restored = replayTrace({
    trace: [
      { kind: "thinking", text: "查资料" },
      { kind: "text", text: "先核对来源" },
      { kind: "tool", id: "t1" },
      { kind: "thinking", text: "核对" },
    ],
    content: "最终结论[c1]", citations,
  });
  assert.deepEqual(live.segments, restored);
  assert.deepEqual(live.citations, citations);
  assert.equal(live.text, "最终结论[c1]");
  assert.equal(live.toolCalls[0].timeMs, 10);
  assert.deepEqual(empty.segments, []);
});

test("AC-WEB-006: strict phases do not manufacture text and terminal messages ignore late deltas", () => {
  const active = applyTurnFrame(empty, { type: "turn.phase", data: { phase: "thinking" } });
  assert.equal(active.phase, "thinking");
  assert.deepEqual(active.segments, []);
  const done = { ...active, done: true };
  assert.equal(applyTurnFrame(done, { type: "thinking.delta", data: { text: "late" } }), done);
});
