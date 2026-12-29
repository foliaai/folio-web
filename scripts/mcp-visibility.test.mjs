import assert from "node:assert/strict";
import test from "node:test";
import { canManageServer, mentionable } from "../components/mcp/presenters.ts";
import { knowledgeOperation, knowledgeTrace } from "../lib/mcp-tool-name.ts";

test("AC-WEB-001: administrators can edit only writable external entries", () => {
  assert.equal(canManageServer(true, { builtin: true }), false);
  assert.equal(canManageServer(true, { read_only: true }), false);
  assert.equal(canManageServer(false, {}), false);
  assert.equal(canManageServer(true, {}), true);
});

test("AC-WEB-002: slash menu excludes the knowledge server", () => {
  const external = { enabled: true, enabled_tool_count: 6 };
  assert.equal(mentionable({ ...external, builtin: true }), false);
  assert.equal(mentionable(external), true);
});

test("Knowledge trace distinguishes default paging, zero hits and missing legacy details", () => {
  assert.equal(knowledgeOperation("mcp_folio_knowledge__list_documents"), "list_documents");
  assert.equal(knowledgeOperation("mcp_other__list_documents"), undefined);
  const result = JSON.stringify({
    status: "ok", data: { total_files: 2, returned_files: 1, limit: 1, offset: 0, items: [{ file_name: "one.pdf" }] },
  });
  const trace = knowledgeTrace(result);
  assert.match(trace.summary, /1.*2/);
  assert.match(trace.emptyArgs, /limit=1.*offset=0/);
  assert.deepEqual(JSON.parse(trace.result), JSON.parse(result));
  assert.match(knowledgeTrace('{"data":{"hit_count":0}}').summary, /0/);
  assert.match(knowledgeTrace("知识操作结束").emptyArgs, /未记录/);
  assert.match(knowledgeTrace("严格模式已隐藏调用详情").emptyArgs, /严格模式/);
  assert.match(knowledgeTrace("知识操作未完成：FORBIDDEN").summary, /FORBIDDEN/);
});
