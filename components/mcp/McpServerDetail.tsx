"use client";

/**
 * McpServerDetail — MCP 服务详情
 *
 * 上半部分是配置概览（地址或命令、请求头或环境变量的名称、超时、最近一次连接结果），
 * 下半部分是工具清单，每个工具可以单独启停。停用的工具不会出现在对话里。
 * 管理操作只对管理员显示。
 */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Cable,
  ChevronDown,
  Clock,
  Globe,
  Loader2,
  Pencil,
  Plug,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  deleteMcpServer,
  fetchMcpServer,
  refreshMcpServerTools,
  setMcpServerEnabled,
  setMcpToolEnabled,
  type McpServer,
  type McpTool,
} from "@/lib/api/mcp";
import { builtinStatus, canManageServer, endpointLabel, formatTime, formatTimeout, transportLabel } from "@/components/mcp/presenters";
import { ToggleSwitch } from "@/components/mcp/ToggleSwitch";

interface McpServerDetailProps {
  name: string;
  canManage: boolean;
  onBack: () => void;
  onEdit: (server: McpServer) => void;
  /** 任何会改变列表的操作（启停、刷新、删除）之后通知页面静默刷新 */
  onChanged: () => void;
}

export function McpServerDetail({ name, canManage: admin, onBack, onEdit, onChanged }: McpServerDetailProps) {
  const [data, setData] = useState<{ server: McpServer; tools: McpTool[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingTool, setTogglingTool] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        setData(await fetchMcpServer(name, true));
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "加载 MCP 服务详情失败");
      } finally {
        setLoading(false);
      }
    },
    [name]
  );

  useEffect(() => {
    void load();
  }, [load]);

  /** 执行一个管理操作：期间按钮显示进行中，失败原因显示在页面顶部 */
  const run = async (key: string, action: () => Promise<void>) => {
    setActionError(null);
    setBusy(key);
    try {
      await action();
      return true;
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : "操作失败，请稍后重试");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleToggleServer = async (enabled: boolean) => {
    const ok = await run("server", async () => {
      await setMcpServerEnabled(name, enabled);
    });
    if (ok) {
      setData((prev) => (prev ? { ...prev, server: { ...prev.server, enabled } } : prev));
      onChanged();
    }
  };

  const handleRefresh = async () => {
    const ok = await run("refresh", async () => {
      setData(await refreshMcpServerTools(name));
    });
    if (ok) onChanged();
  };

  const handleToggleTool = async (tool: McpTool, enabled: boolean) => {
    setActionError(null);
    setTogglingTool(tool.name);
    try {
      await setMcpToolEnabled(name, tool.name, enabled);
      // 版本号变了，列表卡片上的「已启用工具数」也要跟着变
      const latest = await fetchMcpServer(name);
      setData(latest);
      onChanged();
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : "启停工具失败");
    } finally {
      setTogglingTool(null);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`确定删除 MCP 服务「${data?.server.display_name ?? name}」？对话里将立刻无法再调用它的工具，此操作不可撤销。`)) {
      return;
    }
    const ok = await run("delete", () => deleteMcpServer(name));
    if (ok) {
      onChanged();
      onBack();
    }
  };

  const server = data?.server;
  const canManage = !!server && canManageServer(admin, server);
  const remote = server ? server.transport !== "stdio" : true;
  const enabledTools = data?.tools.filter((tool) => tool.enabled).length ?? 0;

  return (
    <div className="min-h-screen bg-gray-50/50 pb-16">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <button
          type="button"
          onClick={onBack}
          className="mb-5 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-medium text-muted shadow-xs transition-colors hover:bg-gray-50 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>返回列表</span>
        </button>

        {actionError ? (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed break-words whitespace-pre-line text-red-600"
          >
            <span className="min-w-0 flex-1">{actionError}</span>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setActionError(null)}
              className="shrink-0 cursor-pointer rounded p-0.5 hover:bg-red-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="animate-pulse space-y-4 rounded-3xl border border-gray-200/90 bg-white p-6 shadow-xs">
            <div className="h-6 w-1/3 rounded bg-gray-100" />
            <div className="h-3 w-2/3 rounded bg-gray-100" />
            <div className="h-3 w-full rounded bg-gray-100" />
            <div className="h-24 w-full rounded-xl bg-gray-100" />
          </div>
        ) : error || !server || !data ? (
          <div className="rounded-3xl border border-dashed border-gray-200 bg-white px-6 py-16 text-center shadow-xs">
            <h3 className="text-sm font-bold text-foreground">加载 MCP 服务详情失败</h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed break-words text-muted">
              {error ?? "服务可能已被删除"}
            </p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-gray-50"
            >
              重试
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* 概览 */}
            <div className="rounded-3xl border border-gray-200/90 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-col gap-4 border-b border-gray-100 pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
                      server.enabled ? "bg-primary/10 text-primary-deep" : "bg-gray-100 text-muted-subtle"
                    )}
                  >
                    {remote ? <Globe className="h-5 w-5" /> : <Cable className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-lg font-bold break-all text-foreground">{server.display_name}</h1>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                      <span className="font-mono break-all text-muted">{server.name}</span>
                      <span className="rounded-md bg-gray-100 px-1.5 py-0.5 font-medium text-muted-subtle">
                        {server.builtin ? "平台内置 · 只读" : transportLabel(server.transport)}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 font-medium",
                          !server.enabled ? "text-muted" : server.status === "error" ? "text-amber-700" : "text-primary-deep"
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            !server.enabled ? "bg-gray-400" : server.status === "error" ? "bg-amber-500" : "bg-primary"
                          )}
                        />
                        {server.builtin ? builtinStatus(server.status) : !server.enabled ? "已停用" : server.status === "error" ? "已启用 · 连接异常" : "已启用"}
                      </span>
                    </div>
                  </div>
                </div>

                {canManage ? (
                  <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
                    <button
                      type="button"
                      onClick={() => void handleRefresh()}
                      disabled={busy !== null}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-gray-50 disabled:opacity-50 max-md:min-h-10 sm:flex-none"
                    >
                      {busy === "refresh" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      <span>{busy === "refresh" ? "正在连接…" : "刷新工具"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit(server)}
                      disabled={busy !== null}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-gray-50 disabled:opacity-50 max-md:min-h-10 sm:flex-none"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>编辑</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      disabled={busy !== null}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 max-md:min-h-10 sm:flex-none"
                    >
                      {busy === "delete" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      <span>删除</span>
                    </button>
                  </div>
                ) : null}
              </div>

              {/* 启停 */}
              <div className="flex items-center justify-between gap-3 border-b border-gray-100 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">对首页与知识库启用</p>
                  <p className="mt-0.5 text-[11px] text-muted">停用后，对话里立刻不再出现它的工具。</p>
                </div>
                {canManage ? (
                  <ToggleSwitch
                    checked={server.enabled}
                    disabled={busy !== null}
                    onChange={(next) => void handleToggleServer(next)}
                    label={server.enabled ? `停用 ${server.display_name}` : `启用 ${server.display_name}`}
                  />
                ) : (
                  <span className="shrink-0 text-xs text-muted">{server.enabled ? "已启用" : "已停用"}</span>
                )}
              </div>

              {/* 最近一次连接失败 */}
              {server.status === "error" && server.last_error ? (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed break-words whitespace-pre-line text-amber-800">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    最近一次连接失败（{formatTime(server.last_checked_at)}）
                  </span>
                  <div className="mt-1">{server.last_error}</div>
                  <div className="mt-1.5 text-[11px] text-amber-700">
                    修好配置后点「编辑」重新保存，或点「刷新工具」重试。
                  </div>
                </div>
              ) : null}

              {/* 配置 */}
              {!server.builtin && <dl className="grid grid-cols-1 gap-x-8 gap-y-4 pt-4 sm:grid-cols-2">
                <InfoItem label={remote ? "端点地址" : "启动命令"}>
                  <p className="font-mono text-xs break-all text-foreground">{endpointLabel(server) || "—"}</p>
                  {remote ? <p className="mt-0.5 text-[11px] text-muted">出于安全，地址里的密钥已被遮盖</p> : null}
                </InfoItem>
                <InfoItem label={remote ? "请求头" : "环境变量"}>
                  {server[remote ? "headers" : "env"].length === 0 ? (
                    <span className="text-xs text-muted">无</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {server[remote ? "headers" : "env"].map((entry) => (
                        <span
                          key={entry.name}
                          className="rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] break-all text-muted-subtle"
                        >
                          {entry.name}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="mt-0.5 text-[11px] text-muted">值不显示</p>
                </InfoItem>
                <InfoItem label="单次调用超时">
                  <span className="text-xs text-foreground">{formatTimeout(server.timeout_ms)}</span>
                  {remote ? null : (
                    <span className="mt-0.5 block text-[11px] text-muted">进程启动时间另算，最长 60 秒</span>
                  )}
                </InfoItem>
                <InfoItem label="最近一次连接">
                  <span className="inline-flex items-center gap-1 text-xs text-foreground">
                    <Clock className="h-3.5 w-3.5 text-muted" />
                    {formatTime(server.last_checked_at)}
                  </span>
                </InfoItem>
                <InfoItem label="工具">
                  <span className="text-xs text-foreground">
                    {enabledTools} / {data.tools.length} 已启用
                  </span>
                </InfoItem>
                <InfoItem label="创建者">
                  <span className="font-mono text-xs break-all text-foreground">{server.created_by ?? "—"}</span>
                </InfoItem>
              </dl>}
            </div>

            {/* 工具清单 */}
            <div className="rounded-3xl border border-gray-200/90 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-center gap-2">
                <Plug className="h-4 w-4 text-primary-deep" />
                <h2 className="text-sm font-bold text-foreground">工具（{data.tools.length}）</h2>
              </div>
              <p className="mt-0.5 text-[11px] text-muted">
                {server.builtin ? "使用 @ 指定知识库、文件或文件夹。只会查询你有权读取的资料。"
                  : `对话里的工具名为 mcp_${server.name}__<工具名>。停用的工具不会出现在对话里。`}
              </p>

              {data.tools.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center text-xs text-muted">
                  {server.builtin ? "暂未获取到知识工具清单，平台会自动重试。" : "这个服务没有上报任何工具。可以点「刷新工具」重新拉取。"}
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-gray-100">
                  {data.tools.map((tool) => (
                    <ToolRow
                      key={tool.name}
                      tool={tool}
                      canManage={canManage}
                      toggling={togglingTool === tool.name}
                      onToggle={(next) => void handleToggleTool(tool, next)}
                    />
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 小件
// ---------------------------------------------------------------------------

function InfoItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-muted">{label}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}

function ToolRow({
  tool,
  canManage,
  toggling,
  onToggle,
}: {
  tool: McpTool;
  canManage: boolean;
  toggling: boolean;
  onToggle: (next: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const required = Array.isArray(tool.input_schema?.required) ? (tool.input_schema.required as string[]) : [];
  const properties = (tool.input_schema?.properties ?? {}) as Record<string, { type?: string; description?: string }>;
  const propertyNames = Object.keys(properties);

  return (
    <li className={cn("py-3 transition-opacity", !tool.enabled && "opacity-60")}>
      <div className="flex items-start gap-2">
        {canManage ? (
          <div className="-ml-2 -mt-1">
            <ToggleSwitch
              checked={tool.enabled}
              disabled={toggling}
              onChange={onToggle}
              compact
              label={`${tool.enabled ? "停用" : "启用"}工具 ${tool.name}`}
            />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-mono text-xs break-all text-foreground">{tool.name}</span>
            {tool.title && tool.title !== tool.name ? (
              <span className="text-[11px] text-muted">{tool.title}</span>
            ) : null}
            {tool.annotations?.destructiveHint ? (
              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">有副作用</span>
            ) : null}
            {tool.annotations?.readOnlyHint ? (
              <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-muted-subtle">只读</span>
            ) : null}
          </div>
          {tool.description ? (
            <p className={cn("mt-0.5 text-[11px] leading-relaxed break-words text-muted", !expanded && "line-clamp-2")}>
              {tool.description}
            </p>
          ) : null}
        </div>
      </div>
      {propertyNames.length > 0 ? (
        <div className="mt-1 pl-6 sm:pl-7">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded py-1 text-[11px] text-muted transition-colors hover:text-foreground"
          >
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} />
            参数（{propertyNames.length}
            {required.length > 0 ? `，必填 ${required.length}` : ""}）
          </button>
          {expanded ? (
            <dl className="mt-1 space-y-1.5 border-l border-gray-200 pl-3">
              {propertyNames.map((propertyName) => (
                <div key={propertyName} className="min-w-0">
                  <dt className="font-mono text-[11px] break-all text-foreground">
                    {propertyName}
                    {required.includes(propertyName) ? <span className="text-red-600"> *</span> : null}
                    {properties[propertyName]?.type ? (
                      <span className="ml-1 text-muted-subtle">{properties[propertyName].type}</span>
                    ) : null}
                  </dt>
                  {properties[propertyName]?.description ? (
                    <dd className="text-[11px] leading-relaxed break-words text-muted">
                      {properties[propertyName].description}
                    </dd>
                  ) : null}
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
