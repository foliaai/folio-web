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

export const knowledgeOperation = (name: string): string | undefined =>
  /^mcp_folio_knowledge__(list_documents|get_knowledge_base_overview|get_document_info|search_knowledge_base|grep_chunks|read_chunks)$/.exec(name)?.[1];

/** Live tool_call.completed and replay use the same result_brief projection. */
export const knowledgeTrace = (brief = "") => {
  if (brief === "知识操作结束" || !brief) {
    return { summary: "未记录详情", emptyArgs: "未记录输入参数", result: "未记录执行结果" };
  }
  if (brief === "严格模式已隐藏调用详情") {
    return { summary: "严格模式", emptyArgs: "严格模式不展示输入参数", result: "严格模式不展示执行结果" };
  }
  try {
    const result = JSON.parse(brief) as { data: Record<string, unknown> };
    const data = result.data;
    const totals = data.totals as { total_files?: number } | undefined;
    let summary = "已完成";
    if (typeof data.returned_files === "number") {
      summary = `返回 ${data.returned_files} 个文件，共 ${data.total_files} 个`;
    } else if (typeof totals?.total_files === "number") {
      summary = `共 ${totals.total_files} 个文件`;
    } else if (typeof data.file_name === "string") {
      summary = data.file_name;
    } else if (typeof data.hit_count === "number") {
      summary = `命中 ${data.hit_count} 个片段`;
    } else if (typeof data.item_count === "number") {
      summary = `返回 ${data.item_count} 项`;
    }
    if (typeof data.omitted_items === "number") summary += `，省略 ${data.omitted_items} 项`;
    const paging = typeof data.limit === "number" && typeof data.offset === "number"
      ? `（limit=${data.limit}，offset=${data.offset}）` : "";
    return { summary, emptyArgs: `使用默认参数${paging}`, result: JSON.stringify(result, null, 2) };
  } catch {
    return { summary: brief, emptyArgs: "无可展示的输入参数", result: brief };
  }
};
