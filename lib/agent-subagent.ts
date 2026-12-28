/**
 * 子 agent（ask_knowledge_agent / ask_research_agent）前端状态与文案
 *
 * 只放类型与纯函数，不依赖 React（组件在 components/agent/subagent/）：
 * - WS 帧 subagent.started / progress / done 的 data 载荷类型
 *   （信封 { type, data } 见 lib/agent-chat-types.ts 的 AgentServerFrame；
 *    契约对齐 folio-agent-server docs/子agent设计与实施方案.md §4.1/§4.2，
 *    步骤 / 记录字段与落库 tool_calls[i].subagent 逐一相同）
 * - "帧 → 状态"纯函数：useAgentChat.handleFrame 的三个 case 各一行委托到这里
 * - 行上的状态句 / 已用时文案（子 agent 自己的口吻，整行不出现工具名）
 */

import type { AgentToolCall, UiAgentMessage, WebSource } from "@/lib/agent-chat-types";
import type { Citation } from "@/lib/chat-types";

// ---------------------------------------------------------------------------
// 类型
// ---------------------------------------------------------------------------

/** 子 agent 种类（决定吉祥物色调与文案口吻） */
export type SubagentKind = "knowledge" | "research";

/** 进行中且没有进行中步骤时的阶段提示（subagent.progress 的 phase；不落库） */
export type SubagentPhase = "thinking" | "writing";

/** 子 agent 内部的一条步骤（工具调用或旁白） */
export interface SubagentStep {
  /** 工具步骤 = 工具调用 id；旁白没有 */
  id?: string;
  /** tool = 一次工具调用；note = 中间轮的旁白 */
  kind: "tool" | "note";
  /** 原始工具名（AKS 的 search_knowledge_base 等 / 首页的 web_search），中文由前端翻译 */
  name?: string;
  status: "running" | "done";
  /** 检索 / 读图进度：planning | searching | reranking | loading_images | calling_vlm */
  stage?: string;
  time_ms?: number;
  args?: Record<string, unknown>;
  result_brief?: string;
  items_added?: number;
  /** 因执行预算/重复调用而未实际执行的工具批次 */
  skipped?: boolean;
  /** 正文检索的分阶段耗时（仅 search_knowledge_base 步骤存在） */
  retrieval_timing?: {
    execution_time_ms?: number;
    phase_timings?: Record<string, number>;
    routes?: Array<{
      route?: string;
      execution_time_ms?: number;
      embedding_time_ms?: number;
    }>;
  };
  /** 仅旁白：旁白正文 */
  text?: string;
}

/** 子 agent 一轮的用量汇总 */
export interface SubagentStats {
  rounds?: number;
  tool_calls?: number;
  /** 首页侧总墙钟：父模型发起调用到结果处理完成 */
  time_ms?: number;
  /** AKS 知识服务内部整轮耗时（与 time_ms 口径不同，二者保留） */
  aks_time_ms?: number;
  /** 父侧发起调用到子任务实际开始执行的排队/调度耗时 */
  subagent_queue_ms?: number;
  /** 父侧 HTTP/SSE 调用墙钟（含 AKS 内部时间与传输开销） */
  aks_client_time_ms?: number;
  /** aks_client_time_ms 扣除临时会话创建与 AKS turn 后的认证/传输/流式消费残余估计 */
  aks_transport_overhead_ms?: number;
  /** 引用重排、严格证据过滤和父模型结果格式化耗时 */
  subagent_result_processing_ms?: number;
  /** 总墙钟扣除排队、AKS 调用和结果处理后的父侧派发/记账开销估计 */
  subagent_dispatch_overhead_ms?: number;
  tokens?: number;
  session_create_time_ms?: number;
  scope_time_ms?: number;
  retrieval_time_ms?: number;
  llm_time_ms?: number;
  llm_round_ms?: Record<string, number>;
  llm_first_token_ms_total?: number;
  llm_first_token_ms_max?: number;
  tool_time_ms?: number;
  citation_time_ms?: number;
  persistence_time_ms?: number;
  search_calls?: number;
  search_tool_time_ms_total?: number;
  search_tool_time_ms_max?: number;
  retrieval_execution_ms_total?: number;
  retrieval_execution_ms_max?: number;
  retrieval_embedding_ms_total?: number;
  retrieval_planning_ms_total?: number;
  retrieval_recall_ms_total?: number;
  retrieval_alignment_ms_total?: number;
  retrieval_fusion_ms_total?: number;
  retrieval_rerank_ms_total?: number;
  budget_stop_reason?: string;
  trace_id?: string;
  /** `catalog` 表示后端确定性知识目录答案（元数据出处，不是正文证据） */
  answer_kind?: string;
}

/**
 * 子 agent 的完成记录：subagent.done 帧去掉 id 的形状，与落库
 * tool_calls[i].subagent、回放行 tool_calls[i].subagent 字段完全相同。
 */
export interface SubagentRecord {
  web_sources?: WebSource[];
  /** 首页侧工具名：ask_knowledge_agent / ask_research_agent（界面不显示） */
  name: string;
  status: "running" | "done" | "failed" | "cancelled" | "rejected";
  /** 它接下的任务（问题 / 任务文本） */
  question: string;
  steps: SubagentStep[];
  /** 子 agent 的回答原文（[cN] 已按会话重排；调研子 agent 无引用） */
  answer: string;
  citations?: Citation[];
  stats?: SubagentStats;
  /** 后台启动时间戳（毫秒，刷新恢复计时用） */
  started_at?: number;
  /** 失败原因（后台任务失败时由 subagent.done 携带） */
  error?: string;
}

/** session.state 帧里单个运行中后台子智能体的实时快照 */
export interface SubagentSessionSnapshot {
  id: string;
  name: string;
  question: string;
  status: "running";
  steps: SubagentStep[];
  phase?: SubagentPhase;
  started_at?: number;
}

/** subagent.started 帧的 data 载荷 */
export interface SubagentStartedPayload {
  /** 父侧工具调用 id */
  id: string;
  /** 给机器用的名字，界面不显示 */
  name: string;
  /** 它接下的任务文本 */
  task: string;
  /** 服务端后台启动时间戳（毫秒） */
  started_at?: number;
  session_id?: string;
}

/** subagent.progress 帧的 data 载荷（step 与 phase 至少有其一） */
export interface SubagentProgressPayload {
  id: string;
  /** 一条步骤的新增或更新：带 id 按 id 更新，不带 id 追加 */
  step?: SubagentStep;
  /** 只用来换行上的那句话 */
  phase?: SubagentPhase;
  session_id?: string;
}

/** subagent.done 帧的 data 载荷 = 记录 + 父侧工具调用 id */
export type SubagentDonePayload = SubagentRecord & { id: string; session_id?: string };

/** 时间线上子 agent 行的状态（AgentToolCall.subagent 的形状） */
export interface SubagentState {
  kind: SubagentKind;
  /** 它接下的任务（subagent.started 的 task；回放取 record.question） */
  question: string;
  status: SubagentRowStatus;
  /** 进行中且没有进行中步骤时的阶段提示（不落库） */
  phase?: SubagentPhase;
  steps: SubagentStep[];
  /** 结束记录（subagent.done / 回放还原；running 时无） */
  record?: SubagentRecord;
  /** 前端开始计时（帧到达时刻；回放无，用时走 stats.time_ms） */
  startedAt?: number;
  /** 前端结束计时（stats.time_ms 缺失时兜底算用时） */
  endedAt?: number;
}

/** 行的状态：running 含刚接手 / 有步骤 / thinking / writing，见 subagentStatusText */
export type SubagentRowStatus = "running" | "done" | "failed" | "stopped" | "rejected";

/** 吉祥物的状态（眼形与动效；进行中统一为 working 避免动作切换重置动画，rejected 与 stopped 同为闭眼） */
export type SubagentMood = "working" | "done" | "failed" | "stopped";

// ---------------------------------------------------------------------------
// 小名单与种类
// ---------------------------------------------------------------------------

/** 子 agent 工具名小名单（time 线判断 + tool_call.started / subagent.started 两帧间不闪普通工具行） */
export function isSubagentToolName(name: string): boolean {
  return name === "ask_knowledge_agent" || name === "ask_research_agent";
}

/**
 * 一条工具调用是不是子 agent：名字在名单里，或记录上已有 subagent。
 * 两个条件都查：started 两帧之间靠名字，回放 / 完成后靠记录。
 */
export function isSubagentToolCall(tc: Pick<AgentToolCall, "name" | "subagent">): boolean {
  return Boolean(tc.subagent) || isSubagentToolName(tc.name);
}

export function subagentKindOf(name: string): SubagentKind {
  return name === "ask_research_agent" ? "research" : "knowledge";
}

// ---------------------------------------------------------------------------
// 帧 → 状态（useAgentChat.handleFrame 各 case 一行委托）
// ---------------------------------------------------------------------------

function makeSubagentState(name: string, question: string, startedAt?: number): SubagentState {
  return {
    kind: subagentKindOf(name),
    question,
    status: "running",
    steps: [],
    startedAt: startedAt ?? Date.now(),
  };
}

/** subagent.started：把行状态挂到对应工具调用上（帧序未知，工具行缺失时补建） */
export function applySubagentStart(m: UiAgentMessage, data: SubagentStartedPayload): UiAgentMessage {
  const state = makeSubagentState(data.name, data.task, data.started_at);
  if (!m.toolCalls.some((tc) => tc.id === data.id)) {
    return {
      ...m,
      // 新的工具段排在最后：最终回答还没开始（与 appendToolSegment 同一约定）
      text: "",
      toolCalls: [
        ...m.toolCalls,
        { id: data.id, name: data.name, argsText: "", status: "running", subagent: state },
      ],
      segments: [...m.segments, { kind: "tool", id: data.id }],
    };
  }
  return {
    ...m,
    toolCalls: m.toolCalls.map((tc) => (tc.id === data.id ? { ...tc, subagent: state } : tc)),
  };
}

/** session.state 重连/切会话同步：把服务端实时快照合入已有工具行 */
export function applySubagentSnapshot(
  m: UiAgentMessage,
  snap: SubagentSessionSnapshot,
): UiAgentMessage {
  return {
    ...m,
    toolCalls: m.toolCalls.map((tc) => {
      if (tc.id !== snap.id) return tc;
      const cur = tc.subagent ?? makeSubagentState(snap.name, snap.question, snap.started_at);
      return {
        ...tc,
        subagent: {
          ...cur,
          kind: subagentKindOf(snap.name),
          question: snap.question || cur.question,
          status: "running",
          steps: snap.steps ?? cur.steps,
          phase: snap.phase,
          startedAt: snap.started_at ?? cur.startedAt ?? Date.now(),
          endedAt: undefined,
        },
      };
    }),
  };
}

function upsertStep(steps: SubagentStep[], step: SubagentStep): SubagentStep[] {
  if (step.id) {
    const idx = steps.findIndex((s) => s.id === step.id);
    if (idx >= 0) {
      const next = [...steps];
      // 按 id 更新：增量合并（stage / 完成字段等部分更新不冲掉已有字段）
      next[idx] = { ...next[idx], ...step };
      return next;
    }
  }
  return [...steps, step];
}

/** subagent.progress：新增 / 更新一条步骤，或只换行上的那句话（phase） */
export function applySubagentProgress(m: UiAgentMessage, data: SubagentProgressPayload): UiAgentMessage {
  return {
    ...m,
    toolCalls: m.toolCalls.map((tc) => {
      if (tc.id !== data.id) return tc;
      const cur = tc.subagent ?? makeSubagentState(tc.name, "");
      return {
        ...tc,
        subagent: {
          ...cur,
          steps: data.step ? upsertStep(cur.steps, data.step) : cur.steps,
          phase: data.phase ?? cur.phase,
        },
      };
    }),
  };
}

/** running / done / failed / cancelled / rejected → 行状态（cancelled 按"被停止"呈现） */
export function subagentRecordStatusToRowStatus(status: SubagentRecord["status"]): SubagentRowStatus {
  switch (status) {
    case "running":
      return "running";
    case "done":
      return "done";
    case "failed":
      return "failed";
    case "cancelled":
      return "stopped";
    case "rejected":
      return "rejected";
  }
}

/** subagent.done：落记录、定格状态（服务端取消 / 失败也走这里） */
export function applySubagentDone(m: UiAgentMessage, data: SubagentDonePayload): UiAgentMessage {
  const { id, session_id: _sid, ...record } = data;
  void _sid;
  return {
    ...m,
    toolCalls: m.toolCalls.map((tc) => {
      if (tc.id !== id) return tc;
      const cur = tc.subagent;
      return {
        ...tc,
        subagent: {
          ...(cur ?? makeSubagentState(record.name, "", record.started_at)),
          question: record.question || (cur?.question ?? ""),
          status: subagentRecordStatusToRowStatus(record.status),
          steps: record.steps ?? cur?.steps ?? [],
          phase: undefined,
          record,
          endedAt: Date.now(),
        },
      };
    }),
  };
}

/** 回放：落库 tool_calls[i].subagent → 行状态（没有 id 字段，直接就是记录） */
export function subagentStateFromRecord(record: SubagentRecord): SubagentState {
  const status = subagentRecordStatusToRowStatus(record.status);
  return {
    kind: subagentKindOf(record.name),
    question: record.question,
    status,
    steps: record.steps ?? [],
    record: status === "running" ? undefined : record,
    startedAt: record.started_at,
  };
}

/**
 * 流式阶段先用得上的引用：message.done 还没到时，本轮子 agent 记录里的引用
 * （编号与最终回答是同一套）先拿去渲染 chip，正文里的 [cN] 不必裸露到流结束。
 * 本轮没有带引用的子 agent 时返回 undefined（行为与没有 citations 一致）。
 */
export function turnSubagentCitations(m: Pick<UiAgentMessage, "toolCalls">): Citation[] | undefined {
  const out: Citation[] = [];
  for (const tc of m.toolCalls) {
    const list = tc.subagent?.record?.citations;
    if (list && list.length > 0) out.push(...list);
  }
  return out.length > 0 ? out : undefined;
}

/**
 * 会话级已完成的子 agent 引用集合：自动唤醒的助手消息没有上一轮的 toolCalls，
 * 流式输出 [cN] 时靠这份会话汇总提前解析成可交互 chip，等 message.done 到齐再收敛。
 */
export function sessionSubagentCitations(
  messages: ReadonlyArray<Pick<UiAgentMessage, "toolCalls" | "citations">>,
): Citation[] | undefined {
  const seen = new Set<string>();
  const out: Citation[] = [];
  const push = (list?: Citation[]) => {
    if (!list) return;
    for (const c of list) {
      const key = (c.alias || c.chunk_id || "").toLowerCase();
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      out.push(c);
    }
  };
  for (const m of messages) {
    for (const tc of m.toolCalls) {
      push(tc.subagent?.record?.citations);
    }
    push(m.citations);
  }
  return out.length > 0 ? out : undefined;
}

/** 当前会话中正在后台运行的子智能体列表（供输入框上方轻量状态条展示） */
export interface RunningSubagentItem {
  tc: AgentToolCall;
  state: SubagentState;
}

export function runningSubagentsOf(
  messages: ReadonlyArray<Pick<UiAgentMessage, "role" | "toolCalls">>,
): RunningSubagentItem[] {
  const out: RunningSubagentItem[] = [];
  for (const m of messages) {
    if (m.role !== "assistant") continue;
    for (const tc of m.toolCalls) {
      if (tc.subagent && tc.subagent.status === "running") {
        out.push({ tc, state: tc.subagent });
      }
    }
  }
  return out;
}

/**
 * 停止 / 取消 / 断线的收尾：服务端不会再发 subagent.done，
 * 把还在进行中的子 agent 行置为 stopped（已收到的步骤保留）。
 */
export function markSubagentsStopped(m: UiAgentMessage): UiAgentMessage {
  let changed = false;
  const toolCalls = m.toolCalls.map((tc) => {
    if (tc.subagent && tc.subagent.status === "running") {
      changed = true;
      return {
        ...tc,
        subagent: { ...tc.subagent, status: "stopped" as const, phase: undefined, endedAt: Date.now() },
      };
    }
    return tc;
  });
  return changed ? { ...m, toolCalls } : m;
}

// ---------------------------------------------------------------------------
// 行上那句话 / 已用时（子 agent 自己的口吻，不出现工具名）
// ---------------------------------------------------------------------------

/** 当前进行中的工具步骤（取最后一条；旁白不算） */
export function currentRunningStep(state: SubagentState): SubagentStep | undefined {
  let found: SubagentStep | undefined;
  for (const s of state.steps) {
    if (s.kind === "tool" && s.status === "running") found = s;
  }
  return found;
}

/** 行状态 → 吉祥物状态（进行中保持单一动画状态不随内部步骤/阶段切换，避免重置抽搐；rejected 同 stopped：闭眼） */
export function subagentMoodOf(state: SubagentState): SubagentMood {
  switch (state.status) {
    case "done":
      return "done";
    case "failed":
      return "failed";
    case "stopped":
    case "rejected":
      return "stopped";
    case "running":
      return "working";
  }
}

/**
 * 行上的那句话。runningStepSummary 是当前进行中步骤的摘要（组件用工具文案
 * 函数拼好传进来，如「检索「FastSegFormer 网络结构」」）；没有进行中步骤时
 * 按 phase 或兜底文案。
 */
export function subagentStatusText(state: SubagentState, runningStepSummary?: string): string {
  if (state.status === "running") {
    if (runningStepSummary) return runningStepSummary;
    if (state.phase === "thinking") return "想一下…";
    if (state.phase === "writing") return "正在整理…";
    // 没报阶段：刚接手（无步骤）用开场白，轮间空档按"在琢磨"
    return state.steps.length === 0 ? "我来查一下…" : "想一下…";
  }
  if (state.status === "done") {
    const record = state.record;
    if (state.kind === "research") {
      const searched =
        record?.stats?.tool_calls ??
        (record ? record.steps.filter((s) => s.kind === "tool").length : 0);
      return searched > 0 ? `查好了 · 搜了 ${searched} 次` : "查好了";
    }
    const parts: string[] = ["查好了"];
    const rounds = record?.stats?.rounds;
    const cited = record?.citations?.length ?? 0;
    // 有哪个数据写哪个
    if (rounds != null && rounds > 0) parts.push(`${rounds} 轮`);
    if (cited > 0) parts.push(`引用 ${cited} 段`);
    return parts.join(" · ");
  }
  switch (state.status) {
    case "failed":
      return "没查成";
    case "stopped":
      return "已停止";
    case "rejected":
      return "这次没查 · 本会话的次数用完了";
    default:
      return "我来查一下…";
  }
}

/**
 * 已用时文案：进行中"已用时 N 秒"（每秒在走，nowMs 由组件每秒刷新）；
 * 结束后"用时 N 秒"（优先 stats.time_ms，缺失再走前端起止差）。
 * 额度用完（rejected）不显示。
 */
export function subagentElapsedText(state: SubagentState, nowMs: number): string | null {
  if (state.status === "rejected") return null;
  if (state.status === "running") {
    if (state.startedAt == null) return null;
    return `已用时 ${Math.max(0, Math.floor((nowMs - state.startedAt) / 1000))} 秒`;
  }
  const ms =
    state.record?.stats?.time_ms ??
    (state.startedAt != null && state.endedAt != null ? state.endedAt - state.startedAt : null);
  if (ms == null) return null;
  return `用时 ${Math.max(1, Math.round(ms / 1000))} 秒`;
}
