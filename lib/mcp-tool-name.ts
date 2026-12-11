/**
 * 外部工具（MCP）名的可读化。
 *
 * 网关导出的工具全名固定为 `mcp_<服务>__<工具>`，对话时间线里原样显示既长又难读，
 * 这里转成「服务 · 工具」。内置工具的友好名由各对话面板自己维护。
 */

// 服务名本身可以含下划线，工具名也可能带 "__"，所以两个分隔符之间有歧义。
// 在第一个 "__" 处切：工具名带 "__" 远比服务名带 "__" 常见（服务名是管理员起的标识）
const MCP_TOOL_NAME = /^mcp_([a-z][a-z0-9_-]*?)__(.+)$/;

function humanize(part: string): string {
  return part.replace(/[_-]+/g, " ").trim();
}

/** `mcp_github__create_issue` → `github · create issue`；不是 MCP 工具名时返回 null */
export function formatMcpToolName(name: string): string | null {
  const matched = MCP_TOOL_NAME.exec(name);
  if (!matched) return null;
  const tool = humanize(matched[2]);
  return tool ? `${humanize(matched[1])} · ${tool}` : humanize(matched[1]);
}
