/**
 * MCP 服务的展示辅助：传输方式、地址或命令、超时与时间的可读化。
 * 列表、编辑器、详情三处共用，避免各写一套。
 */

import type { McpServer, McpTransport } from "@/lib/api/mcp";

export const canManageServer = (admin: boolean, server: Pick<McpServer, "builtin" | "read_only">) =>
  admin && !server.builtin && !server.read_only;

export const mentionable = (server: Pick<McpServer, "builtin" | "enabled" | "enabled_tool_count">) =>
  !server.builtin && server.enabled && server.enabled_tool_count > 0;

export const builtinStatus = (status: McpServer["status"]) =>
  status === "ok" ? "可用" : status === "error" ? "暂不可用" : "尚未检查";

export const TRANSPORT_OPTIONS: {
  id: McpTransport;
  label: string;
  hint: string;
}[] = [
  { id: "streamable_http", label: "Streamable HTTP", hint: "远程服务，推荐" },
  { id: "sse", label: "SSE", hint: "远程服务，旧版协议" },
  { id: "stdio", label: "本地 stdio", hint: "在服务器上运行命令" },
];

export function transportLabel(transport: McpTransport): string {
  return TRANSPORT_OPTIONS.find((option) => option.id === transport)?.label ?? transport;
}

/** 远程服务显示地址，本地服务显示命令与参数 */
export function endpointLabel(server: Pick<McpServer, "transport" | "url" | "command" | "args">): string {
  if (server.transport === "stdio") {
    return [server.command, ...server.args].filter(Boolean).join(" ");
  }
  return server.url;
}

export function formatTimeout(ms: number): string {
  if (ms % 1000 !== 0) return `${ms} 毫秒`;
  const seconds = ms / 1000;
  return seconds % 60 === 0 && seconds > 0 ? `${seconds / 60} 分钟` : `${seconds} 秒`;
}

const TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
};

export function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("zh-CN", TIME_OPTIONS);
}
