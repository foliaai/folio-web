/**
 * MCP 服务 REST API 客户端
 * 调用 skill-service 的 /mcp-servers 端点。
 *
 * MCP 服务与技能同域管理：同一个服务、同一个基址（见 lib/api/skills.ts）。
 * 读接口登录即可；增删改、启停、测试连接仅管理员可用（服务端返回 403）。
 */

import { authFetch } from "@/lib/api/http";
import { skillApiUrl } from "@/lib/api/skills";
import { getCommonHeaders } from "@/lib/config";

// ---------------------------------------------------------------------------
// Types（与 skill-server 的 api/schemas.py 对应）
// ---------------------------------------------------------------------------

export type McpTransport = "streamable_http" | "sse" | "stdio";

export interface McpSecretEntry {
  name: string;
  /** 留空表示沿用已保存的值（编辑时不必重新输入密钥） */
  value: string;
}

export interface McpSecretEntryResponse {
  name: string;
  configured: boolean;
}

export interface McpServer {
  builtin?: boolean;
  read_only?: boolean;
  /** 标识，创建后不可改；工具全名为 mcp_<name>__<tool> */
  name: string;
  display_name: string;
  description: string;
  transport: McpTransport;
  /** 已脱敏：查询串的值被遮盖。stdio 服务为空 */
  url: string;
  command: string;
  args: string[];
  /** 只返回名称，值永不回显 */
  headers: McpSecretEntryResponse[];
  env: McpSecretEntryResponse[];
  timeout_ms: number;
  enabled: boolean;
  status: "ok" | "error" | "unchecked";
  last_error: string | null;
  last_checked_at: string | null;
  tool_count: number;
  enabled_tool_count: number;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface McpToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpTool {
  name: string;
  full_name: string;
  title: string;
  description: string;
  input_schema: Record<string, unknown>;
  annotations: McpToolAnnotations | null;
  enabled: boolean;
  updated_at: string | null;
}

export interface McpServerUpsertPayload {
  name: string;
  display_name: string;
  description: string;
  transport: McpTransport;
  url: string;
  command: string;
  args: string[];
  headers: McpSecretEntry[];
  env: McpSecretEntry[];
  timeout_ms: number;
  enabled: boolean;
}

export interface McpServerListResponse {
  servers: McpServer[];
  /** 当前用户是否为管理员：决定是否显示添加、启停等管理操作 */
  can_manage: boolean;
}

export interface McpServerDetailResponse {
  server: McpServer;
  tools: McpTool[];
}

interface ApiResponse<T> {
  code: number;
  message: string;
  data: T | null;
}

// ---------------------------------------------------------------------------
// 请求
// ---------------------------------------------------------------------------

function describeStatus(status: number): string | null {
  if (status === 403) return "只有管理员可以管理 MCP 服务";
  if (status === 503) return "MCP 网关尚未就绪：请检查 skill-service 的 MCP_SECRET_KEY 与数据库连接";
  return null;
}

/** 服务端的错误详情：HTTPException 的 {detail: string}，或请求体校验的 {detail: [{loc, msg}]} */
async function readError(resp: Response, fallback: string): Promise<string> {
  const body = (await resp.json().catch(() => null)) as { detail?: unknown } | null;
  const detail = body?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item: { loc?: unknown[]; msg?: string }) => {
        const field = (item.loc ?? [])
          .filter((part): part is string | number => part !== "body")
          .join(".");
        return field ? `${field}：${item.msg ?? "不合法"}` : item.msg ?? "请求不合法";
      })
      .join("；");
  }
  return `${fallback}（HTTP ${resp.status}）`;
}

async function request<T>(
  path: string,
  init: RequestInit,
  fallback: string
): Promise<T> {
  const headers: Record<string, string> = { ...getCommonHeaders() };
  if (init.body) headers["Content-Type"] = "application/json";

  let resp: Response;
  try {
    resp = await authFetch(skillApiUrl(path), { ...init, headers });
  } catch (err: unknown) {
    throw new Error("无法连接技能服务，请确认 skill-service 已启动且 Next.js 已配置 /skill-api 代理", {
      cause: err,
    });
  }

  if (!resp.ok) throw new Error(describeStatus(resp.status) ?? (await readError(resp, fallback)));
  return ((await resp.json()) as ApiResponse<T>).data as T;
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export async function fetchMcpServers(includeBuiltin = false): Promise<McpServerListResponse> {
  const path = includeBuiltin ? "/mcp-servers?include_builtin=true" : "/mcp-servers";
  return request<McpServerListResponse>(path, {}, "加载 MCP 服务列表失败");
}

export async function fetchMcpServer(name: string, includeBuiltin = false): Promise<McpServerDetailResponse> {
  return request<McpServerDetailResponse>(
    `/mcp-servers/${encodeURIComponent(name)}${includeBuiltin ? "?include_builtin=true" : ""}`,
    {},
    "加载 MCP 服务详情失败"
  );
}

/** 用一份尚未保存的配置去真实连接，返回发现的工具。本地 stdio 服务首次启动可能要下载依赖，耗时较长 */
export async function testMcpServer(
  payload: McpServerUpsertPayload
): Promise<McpTool[]> {
  const data = await request<{ tools: McpTool[] }>(
    "/mcp-servers/test",
    { method: "POST", body: JSON.stringify(payload) },
    "测试连接失败"
  );
  return data?.tools ?? [];
}

export async function createMcpServer(
  payload: McpServerUpsertPayload
): Promise<McpServerDetailResponse> {
  return request<McpServerDetailResponse>(
    "/mcp-servers",
    { method: "POST", body: JSON.stringify(payload) },
    "添加 MCP 服务失败"
  );
}

export async function updateMcpServer(
  name: string,
  payload: McpServerUpsertPayload
): Promise<McpServerDetailResponse> {
  return request<McpServerDetailResponse>(
    `/mcp-servers/${encodeURIComponent(name)}`,
    { method: "PUT", body: JSON.stringify(payload) },
    "保存 MCP 服务失败"
  );
}

export async function setMcpServerEnabled(name: string, enabled: boolean): Promise<void> {
  await request<null>(
    `/mcp-servers/${encodeURIComponent(name)}/enabled`,
    { method: "PATCH", body: JSON.stringify({ enabled }) },
    "启停 MCP 服务失败"
  );
}

export async function refreshMcpServerTools(name: string): Promise<McpServerDetailResponse> {
  return request<McpServerDetailResponse>(
    `/mcp-servers/${encodeURIComponent(name)}/refresh`,
    { method: "POST" },
    "刷新工具失败"
  );
}

export async function setMcpToolEnabled(
  name: string,
  tool: string,
  enabled: boolean
): Promise<void> {
  await request<null>(
    `/mcp-servers/${encodeURIComponent(name)}/tools/${encodeURIComponent(tool)}/enabled`,
    { method: "PATCH", body: JSON.stringify({ enabled }) },
    "启停工具失败"
  );
}

export async function deleteMcpServer(name: string): Promise<void> {
  await request<null>(`/mcp-servers/${encodeURIComponent(name)}`, { method: "DELETE" }, "删除 MCP 服务失败");
}
