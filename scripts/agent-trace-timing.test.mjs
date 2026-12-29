import assert from "node:assert/strict";
import test from "node:test";
import { toolTimingLabel } from "../lib/agent-trace-timing.ts";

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
