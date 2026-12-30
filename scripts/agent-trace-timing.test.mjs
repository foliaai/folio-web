import assert from "node:assert/strict";
import test from "node:test";
import { reasoningLabel, toolTimingLabel } from "../lib/agent-trace-timing.ts";

test("AC-WEB-003: missing telemetry and off do not imply a thinking phase", () => {
  assert.equal(reasoningLabel({ usage: { requested_level: "low" } }), "");
  assert.equal(reasoningLabel({ usage: { requested_level: "off", reasoning_tokens: 0 } }), "");
  assert.equal(reasoningLabel({ thinkingMs: 1200, usage: { reasoning_tokens: null } }), "推理 · 1.2s");
  assert.equal(reasoningLabel({ thinkingMs: 36, usage: { reasoning_tokens: 5 } }), "推理 · <0.1s · 5 tokens");
  assert.equal(reasoningLabel({ usage: { reasoning_tokens: 24 } }), "推理 · 24 tokens");
});

test("parallel tools sharing the same 10s wait count it only once", () => {
  assert.equal(toolTimingLabel([
    { startOffsetMs: 5200, timeMs: 10002 },
    { startOffsetMs: 5200, timeMs: 10002 },
  ]), "10.0s（含并行）");
});

test("serial calls add their durations, not the model wait between them", () => {
  assert.equal(toolTimingLabel([
    { startOffsetMs: 0, timeMs: 10000 },
    { startOffsetMs: 15000, timeMs: 10000 },
  ]), "20.0s");
});

test("out-of-order, nested and partially overlapping calls work across batches", () => {
  const tools = [
    { startOffsetMs: 9000, timeMs: 1000 },
    { startOffsetMs: 1200, timeMs: 500 },
    { startOffsetMs: 3000, timeMs: 2000 },
    { startOffsetMs: 1000, timeMs: 3000 },
  ];
  assert.equal(toolTimingLabel(tools), "5.0s（含并行）");
  assert.equal(tools[0].startOffsetMs, 9000);
});

test("legacy tools with no offsets cannot establish overlap", () => {
  assert.equal(toolTimingLabel([{ timeMs: 10002 }, { timeMs: 10002 }]), "最长单次 10.0s");
  assert.equal(toolTimingLabel([{ timeMs: 300 }]), "0.3s");
  assert.equal(toolTimingLabel([{ timeMs: 2000 }, {}]), "");
  assert.equal(toolTimingLabel([]), "");
  assert.equal(toolTimingLabel([{ timeMs: 0 }]), "");
});
