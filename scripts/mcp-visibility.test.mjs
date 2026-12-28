import assert from "node:assert/strict";
import test from "node:test";
import { canManageServer, mentionable } from "../components/mcp/presenters.ts";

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
