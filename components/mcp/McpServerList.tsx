"use client";

/**
 * McpServerList — MCP 服务列表
 *
 * 页首沿用技能列表的同款结构：分段切换 + 说明 + 主操作，下面是搜索与筛选，再下面是卡片网格。
 * 卡片显示名称与标识、描述、地址或命令、工具数、连接状态；点击进入详情。
 * 管理操作（添加、启停）只对管理员显示（canManage），普通用户只能查看。
 */

import { useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Cable, ChevronRight, Globe, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { McpServer } from "@/lib/api/mcp";
import { ToggleSwitch } from "@/components/mcp/ToggleSwitch";
import { builtinStatus, canManageServer, endpointLabel, formatTimeout, transportLabel } from "@/components/mcp/presenters";

type StatusFilter = "all" | "enabled" | "disabled" | "error";

interface McpServerListProps {
  servers: McpServer[];
  loading: boolean;
  /** 加载列表失败时的原因；有值时在列表区显示并可重试 */
  error: string | null;
  canManage: boolean;
  headerTabs: ReactNode;
  onView: (name: string) => void;
  onToggle: (name: string, enabled: boolean) => Promise<void>;
  onCreate: () => void;
  onRetry: () => void;
}

export function McpServerList({
  servers,
  loading,
  error,
  canManage,
  headerTabs,
  onView,
  onToggle,
  onCreate,
  onRetry,
}: McpServerListProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<StatusFilter>("all");
  const [toggling, setToggling] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      all: servers.length,
      enabled: servers.filter((s) => s.enabled).length,
      disabled: servers.filter((s) => !s.enabled).length,
      error: servers.filter((s) => s.status === "error").length,
    }),
    [servers]
  );

  const filtered = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return servers.filter((server) => {
      if (activeFilter === "enabled" && !server.enabled) return false;
      if (activeFilter === "disabled" && server.enabled) return false;
      if (activeFilter === "error" && server.status !== "error") return false;
      if (!query) return true;
      return [server.display_name, server.name, server.description, endpointLabel(server)]
        .some((field) => field.toLowerCase().includes(query));
    });
  }, [servers, activeFilter, searchQuery]);

  const handleToggle = async (server: McpServer, enabled: boolean) => {
    setActionError(null);
    setToggling(server.name);
    try {
      await onToggle(server.name, enabled);
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : "启停失败，请稍后重试");
    } finally {
      setToggling(null);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50/50 pb-16">
      {/* 顶部控制栏：与技能列表同一套 max-w + 内边距，切换时左右不跳 */}
      <div className="border-b border-gray-200/80 bg-white">
        <div className="mx-auto max-w-7xl space-y-5 px-6 py-6 sm:px-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              {headerTabs}
              <p className="mt-2 text-xs text-muted">
                接入外部 MCP 服务，启用后它的工具可在首页与知识库对话中调用（共 {counts.all} 个服务 ·{" "}
                {counts.enabled} 个启用中）{canManage ? "" : "。MCP 服务由平台管理员维护。"}
              </p>
            </div>

            {canManage ? (
              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={onCreate}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-medium text-white shadow-sm transition-all hover:bg-primary-light hover:shadow-md hover:shadow-primary/20 max-md:min-h-10 max-sm:w-full max-sm:justify-center"
                >
                  <Plus className="h-4 w-4" />
                  <span>添加服务</span>
                </button>
              </div>
            ) : null}
          </div>

          {/* 搜索与筛选 */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-md">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索名称、标识、描述或地址..."
                aria-label="搜索 MCP 服务"
                className="w-full rounded-xl border border-gray-300 bg-white py-2 pl-9 pr-4 text-xs text-foreground placeholder-gray-400 transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-hidden max-md:min-h-10 max-md:text-base"
              />
            </div>

            <div className="inline-flex w-full rounded-xl border border-gray-200 bg-gray-50/80 p-1 text-xs lg:w-auto">
              {(
                [
                  { id: "all", label: `全部 (${counts.all})` },
                  { id: "enabled", label: `已启用 (${counts.enabled})` },
                  { id: "disabled", label: `已停用 (${counts.disabled})` },
                  { id: "error", label: `连接异常 (${counts.error})` },
                ] as { id: StatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={cn(
                    "flex-1 rounded-lg px-2 py-1.5 font-medium whitespace-nowrap transition-colors max-md:min-h-10 sm:flex-none sm:px-3",
                    activeFilter === tab.id
                      ? "bg-white text-primary-deep font-semibold shadow-xs"
                      : "text-muted hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

        {/* 主体卡片网格。外层布局已有 main 地标，这里不再嵌套一个 */}
      <div className="mx-auto max-w-7xl px-6 py-8 sm:px-10">
        {actionError ? (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-600"
          >
            <span className="min-w-0 break-words">{actionError}</span>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setActionError(null)}
              className="shrink-0 rounded p-0.5 hover:bg-red-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="animate-pulse space-y-3 rounded-2xl border border-gray-200/80 bg-white p-4"
              >
                <div className="flex gap-3">
                  <div className="h-10 w-10 rounded-xl bg-gray-100" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3.5 w-1/2 rounded bg-gray-100" />
                    <div className="h-3 w-1/3 rounded bg-gray-100" />
                  </div>
                </div>
                <div className="h-3 w-full rounded bg-gray-100" />
                <div className="h-3 w-4/5 rounded bg-gray-100" />
                <div className="h-7 w-full rounded-lg bg-gray-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <StateCard
            title="加载 MCP 服务列表失败"
            description={error}
            action={
              <button
                type="button"
                onClick={onRetry}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-gray-50"
              >
                重试
              </button>
            }
          />
        ) : filtered.length === 0 ? (
          servers.length === 0 ? (
            <StateCard
              title="还没有接入 MCP 服务"
              description={
                canManage
                  ? "添加一个远程 MCP 服务，或在服务器上运行一个本地 MCP 服务；启用后它的工具就能在首页与知识库对话中被调用。"
                  : "平台还没有接入 MCP 服务。MCP 服务由平台管理员维护。"
              }
              action={
                canManage ? (
                  <button
                    type="button"
                    onClick={onCreate}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-primary-light max-md:min-h-10"
                  >
                    <Plus className="h-4 w-4" />
                    <span>添加服务</span>
                  </button>
                ) : null
              }
            />
          ) : (
            <StateCard title="没有找到匹配的服务" description="换个关键词，或切回「全部」查看。" />
          )
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((server) => (
              <McpServerCard
                key={server.name}
                server={server}
                canManage={canManageServer(canManage, server)}
                toggling={toggling === server.name}
                onView={onView}
                onToggle={handleToggle}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 状态卡片（空态 / 错误态）
// ---------------------------------------------------------------------------

function StateCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-gray-200 bg-white px-6 py-16 text-center shadow-xs">
      <h3 className="text-sm font-bold text-foreground">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed break-words text-muted">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// McpServerCard
// ---------------------------------------------------------------------------

interface McpServerCardProps {
  server: McpServer;
  canManage: boolean;
  toggling: boolean;
  onView: (name: string) => void;
  onToggle: (server: McpServer, enabled: boolean) => void;
}

function McpServerCard({ server, canManage, toggling, onView, onToggle }: McpServerCardProps) {
  const remote = server.transport !== "stdio";
  const endpoint = server.builtin ? "" : endpointLabel(server);
  const connectionFailed = server.status === "error" && Boolean(server.last_error);

  const open = () => onView(server.name);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
      aria-label={`查看 MCP 服务 ${server.display_name}`}
      className={cn(
        "group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-hidden",
        server.enabled ? "border-gray-200/90" : "border-gray-200/60 bg-gray-50/60"
      )}
    >
      <div className="flex-1 space-y-3 p-4">
        {/* 名称、标识、传输方式 */}
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
              server.enabled ? "bg-primary/10 text-primary-deep" : "bg-gray-100 text-muted-subtle"
            )}
          >
            {remote ? <Globe className="h-5 w-5" /> : <Cable className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-bold text-foreground" title={server.display_name}>
              {server.display_name}
            </h3>
            <p className="truncate font-mono text-[11px] text-muted" title={server.name}>
              {server.name}
            </p>
          </div>
          <span className="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-muted-subtle">
            {server.builtin ? "内置 · 只读" : transportLabel(server.transport)}
          </span>
        </div>

        {/* 描述 */}
        <p className="line-clamp-2 min-h-8 text-xs leading-relaxed text-muted" title={server.description}>
          {server.description || "暂无描述"}
        </p>

        {/* 地址或命令 */}
        {endpoint ? (
          <p
            className="truncate rounded-lg bg-gray-50 px-2 py-1.5 font-mono text-[11px] text-muted-subtle"
            title={endpoint}
          >
            {endpoint}
          </p>
        ) : null}

        {/* 工具与超时 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
          <span>
            工具 {server.tool_count} 个 · 已启用{" "}
            <span className="font-semibold text-foreground">{server.enabled_tool_count}</span>
          </span>
          {!server.builtin && <span className="text-muted-subtle">超时 {formatTimeout(server.timeout_ms)}</span>}
        </div>

        {/* 最近一次连接失败的原因（完整内容在详情页） */}
        {connectionFailed ? (
          <p
            className="line-clamp-2 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-relaxed text-amber-800"
            title={server.last_error ?? undefined}
          >
            <AlertTriangle className="mr-1 inline h-3 w-3 align-[-1px]" />
            最近一次连接失败：{server.last_error}
          </p>
        ) : null}
      </div>

      {/* 底部：左下启停开关，右下进入详情 */}
      <div
        className="flex items-center justify-between border-t border-gray-100 bg-gray-50/50 px-4 py-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="-ml-2 flex items-center gap-1">
          {canManage ? (
            <ToggleSwitch
              checked={server.enabled}
              disabled={toggling}
              onChange={(next) => onToggle(server, next)}
              label={server.enabled ? `停用 ${server.display_name}` : `启用 ${server.display_name}`}
            />
          ) : null}
          <span
            className={cn(
              "text-[11px] font-medium",
              !server.enabled ? "text-muted" : connectionFailed ? "text-amber-700" : "text-primary-deep"
            )}
          >
            {server.builtin ? builtinStatus(server.status) : !server.enabled ? "已停用" : connectionFailed ? "已启用 · 连接异常" : "已启用"}
          </span>
        </div>
        <span className="inline-flex items-center gap-0.5 text-[11px] text-muted transition-colors group-hover:text-primary-deep">
          查看详情
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </div>
  );
}
