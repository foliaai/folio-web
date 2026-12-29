"use client";

/**
 * 通用 Agent（首页）对话 hook —— agent-server /api/v1/chat/ws + /api/v1/sessions
 *
 * 与 useKnowledgeChat 的关系：连接管理/心跳/重连/会话回放模式同源，协议与
 * 状态机面向 agent-server（docs/ws-protocol.md）。
 *
 * 会话持久化（v1.0.0）：
 * - 落库由后端负责（turn 结束 persist_turn）；本 hook 管会话列表/切换/重命名/
 *   删除与刷新恢复（localStorage 记住上次活跃会话）
 * - 惰性建会话：新对话不预建，首条消息时才 POST /sessions（避免堆积空会话）
 * - 回放聚合：agent_message 的 user/assistant 两行 → UiAgentMessage
 *   （assistant 行自带 thinking/tool_calls，回放不依赖其他行）
 * - 刷新恢复（localStorage）：记住上次活跃的会话——停在「新对话」时也记下来，刷新后还停在
 *   空的新对话里；输入框里没发出去的草稿按会话另存（lib/composerDraft），所以每个会话
 *   各自的草稿都还在
 *
 * 重连策略：指数退避 1s→2s→5s（封顶），与架构方案 §8.2 一致。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  openAgentStream,
  type AgentStreamHandle,
  createAgentSession,
  deleteAgentSession,
  listAgentMessages,
  listAgentSessions,
  renameAgentSession,
} from "@/lib/api/agent-chat";
import type {
  AgentMessageItem,
  AgentServerFrame,
  AgentSessionInfo,
  AgentStartPayload,
  KnowledgeScope,
  UiAgentMessage,
} from "@/lib/agent-chat-types";
import { titleOfQuestion } from "@/lib/mentions";
import {
  agentDraftKey,
  draftScopeOf,
  moveDraft,
  NEW_SESSION_DRAFT,
  saveDraft,
} from "@/lib/composerDraft";
import {
  appendTextDelta,
  appendThinkingDelta,
  appendToolSegment,
  closeTextSegment,
  segmentsFromPersisted,
  withThinkingMs,
} from "@/lib/agent-flow";
import {
  applySubagentDone,
  applySubagentProgress,
  applySubagentSnapshot,
  applySubagentStart,
  runningSubagentsOf,
  subagentStateFromRecord,
  type RunningSubagentItem,
} from "@/lib/agent-subagent";
import { getAuthToken } from "@/lib/auth";
import { handleAuthExpired, isTokenExpired } from "@/lib/auth-expired";

export type AgentConnectionState = "connecting" | "open" | "closed";

const ACTIVE_SESSION_KEY = "agent-chat-active-session-v1";
const AUTO_SCOPE: KnowledgeScope = { mode: "auto" };

let localSeq = 0;
function makeLocalId(prefix: string): string {
  localSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${localSeq}`;
}

function loadPersistedActiveSession(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

function persistActiveSession(id: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id) window.localStorage.setItem(ACTIVE_SESSION_KEY, id);
    else window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // ignore
  }
}

/** 剥离 user content 里的 LLM 注入文本（存根块/图片占位/后台任务状态/对不上的 MCP 引用注记）
 *  ——发送时气泡只显示用户原文，回放须一致；旧数据 content 未清洗，这里兜底。
 *  消息里的引用（技能 [$名字](skill://…)、MCP、工作区文件与分组）是用户发出的原文，保留，由气泡渲染成 pill */
function cleanPersistedUserText(raw: string): string {
  let t = raw ?? "";
  for (const mark of [
    "[本次会话附件]",
    "[后台任务状态]",
    "[后台任务结果]",
    "[指定技能与工具]",
  ]) {
    const idx = t.indexOf(mark);
    if (idx >= 0) t = t.slice(0, idx);
  }
  t = t.replace(/\[图片附件[^\]]*\]/g, "");
  return t.trim();
}

/** 落库消息行 → UI 消息模型（user/assistant 两行成对，assistant 行自带工具轨迹） */
function fromPersistedMessage(m: AgentMessageItem): UiAgentMessage {
  if (m.role === "user") {
    return {
      id: m.message_id,
      role: "user",
      text: cleanPersistedUserText(m.content ?? ""),
      attachments: (m.attachments ?? []).filter((a) => a && a.file_id),
      toolCalls: [],
      segments: [],
      done: true,
    };
  }
  const toolCalls = (m.tool_calls ?? []).map((tc) => ({
    id: tc.id,
    name: tc.name,
    argsText: (() => {
      try {
        return JSON.stringify(tc.arguments ?? {}, null, 2);
      } catch {
        return "";
      }
    })(),
    status: "done" as const,
    resultBrief: tc.result_brief ?? undefined,
    timeMs: tc.time_ms ?? undefined,
    startOffsetMs: tc.start_offset_ms ?? undefined,
    // 子 agent 记录（= subagent.done 去掉 id）还原成行状态；旧消息无此字段
    subagent: tc.subagent ? subagentStateFromRecord(tc.subagent) : undefined,
  }));
  // 有序段：后端从落库 items 派生的唯一事实源（思考 / 工具 / 文字消息按发生顺序）
  const segments = segmentsFromPersisted(m);
  return {
    id: m.message_id,
    role: "assistant",
    text: m.content,
    thinkingMs: m.thinking_ms ?? undefined,
    usage: m.usage
      ? {
          total_tokens: m.usage.total_tokens,
          input_tokens: m.usage.input_tokens,
          cached_tokens: m.usage.cached_tokens,
        }
      : null,
    citations: m.citations ?? undefined,
    webSources: m.web_sources,
    trigger: m.trigger ?? undefined,
    knowledgeScope: m.knowledge_scope ?? AUTO_SCOPE,
    toolCalls,
    segments,
    done: true,
  };
}

export interface UseAgentChatResult {
  messages: UiAgentMessage[];
  /** 主对话本轮进行中（后台子任务运行期间为 false，不阻塞用户输入） */
  busy: boolean;
  /**
   * busy 期间仍可发言：正在输出的是后台结果的自动汇报（用户发言会抢占它，
   * 服务端取消那一轮并在用户这轮结束后重新汇报）
   */
  preemptable: boolean;
  /** 当前会话正在后台运行的子智能体列表 */
  runningSubagents: RunningSubagentItem[];
  connection: AgentConnectionState;
  lastError: string | null;
  /** 当前会话 id（无活跃会话时为 null——首条消息时惰性创建） */
  sessionId: string | null;
  knowledgeScope: KnowledgeScope | null;
  setKnowledgeScope: (scope: KnowledgeScope) => void;
  /** 会话列表（活跃度倒序） */
  sessions: AgentSessionInfo[];
  sessionsLoading: boolean;
  /** 历史消息回放中（切会话/刷新恢复；与知识库一致，先出加载态不闪欢迎页） */
  historyLoading: boolean;
  /** 开启新对话（本地清空；会话在首条消息时创建） */
  newSession: () => void;
  /** 切换会话（REST 回放历史 + WS 订阅实时态） */
  selectSession: (sessionId: string) => Promise<void>;
  renameSession: (sessionId: string, title: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  /**
   * 发送一条消息，返回这一条有没有真正交给服务端：true = 发出去了；false = 没发出去（连接没就绪、
   * 会话没建成），调用方据此把文字放回输入框；null = 没尝试（内容为空，或上一条还在发）
   */
  sendMessage: (payload: AgentStartPayload) => Promise<boolean | null>;
  /** 仅停止当前主对话回复，不动后台子智能体 */
  stop: () => void;
  /** 单独停止某一个运行中的后台子智能体 */
  stopSubagent: (callId: string) => void;
}

export function useAgentChat(): UseAgentChatResult {
  const [messages, setMessages] = useState<UiAgentMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<AgentConnectionState>("connecting");
  const [lastError, setLastError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [knowledgeScope, setScope] = useState<KnowledgeScope | null>(AUTO_SCOPE);
  // 未发送的修改仅属于该会话；已发送的范围随 assistant 行回放。
  const scopeDrafts = useRef(new Map<string, KnowledgeScope>());
  const setKnowledgeScope = useCallback((scope: KnowledgeScope) => {
    if (sessionId) scopeDrafts.current.set(sessionId, scope);
    setScope(scope);
  }, [sessionId]);
  const [sessions, setSessions] = useState<AgentSessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);

  const wsRef = useRef<AgentStreamHandle | null>(null);
  const retryRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  /** 当前活跃会话（WS 回调与发送路径共用的唯一事实源） */
  const activeIdRef = useRef<string | null>(null);
  /** 当前进行中的 assistant 消息 id（帧归位用） */
  const inflightIdRef = useRef<string | null>(null);
  /** 发送中哨兵：waitForOpen/ensureSession 异步段内拦截重复发送（busy 尚未置位） */
  const sendingRef = useRef(false);
  const thinkingStartRef = useRef<number | null>(null);
  /** 断线重连刚好撞上服务端正在跑一轮主回复时，等 turn.done 静默拉全量补齐 */
  const resyncOnTurnDoneRef = useRef(false);
  /** 对账时服务端应比本地多出的助手消息数（断线期间服务端自己起的那一轮，本地没有占位） */
  const resyncExtraRef = useRef(0);
  /** 进行中主回复的触发来源；subagent = 后台结果的自动汇报，用户发言可以抢占它 */
  const [inflightTrigger, setInflightTrigger] = useState<"user" | "subagent" | null>(null);
  /** 本端刚发出 start、还没等到服务端 turn.started(user)：那一轮不重复建占位 */
  const selfStartPendingRef = useRef(false);
  const messagesRef = useRef<UiAgentMessage[]>([]);
  messagesRef.current = messages;

  const fetchAllMessages = useCallback(async (targetId: string): Promise<UiAgentMessage[]> => {
    const all: AgentMessageItem[] = [];
    let page = 1;
    let total = Number.POSITIVE_INFINITY;
    while (all.length < total) {
      const data = await listAgentMessages(targetId, page, 100);
      total = data.total ?? 0;
      const items = data.items ?? [];
      if (items.length === 0) break;
      all.push(...items);
      page += 1;
      if (page > 100) break;
    }
    return all.map(fromPersistedMessage);
  }, []);

  /**
   * 静默重拉当前会话历史（不清空界面、不闪加载态；用于断线重连后补齐离线期间完成的后台结果）。
   * 服务端在 turn.done 之后才异步落库：传 expectAssistant（本地已有的助手消息数）时，
   * 拉回来的还不够就隔一会儿再试，避免刚好抢在落库之前把刚结束的那条回复冲掉。
   */
  const refreshSessionMessages = useCallback(
    async (targetId: string, opts?: { expectAssistant?: number }) => {
      for (const delay of [0, 500, 1500]) {
        if (delay > 0) await new Promise((r) => window.setTimeout(r, delay));
        if (activeIdRef.current !== targetId) return;
        try {
          const next = await fetchAllMessages(targetId);
          if (activeIdRef.current !== targetId) return;
          const enough =
            opts?.expectAssistant == null ||
            next.filter((m) => m.role === "assistant").length >= opts.expectAssistant;
          if (enough) {
            setMessages(next);
            return;
          }
        } catch {
          // 静默兜底，不覆盖已有展示
        }
      }
    },
    [fetchAllMessages],
  );

  const patchInflight = useCallback(
    (patch: (m: UiAgentMessage) => UiAgentMessage) => {
      const id = inflightIdRef.current;
      if (!id) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? patch(m) : m))
      );
    },
    []
  );

  /** 按工具调用 id 跨轮定位对应的助手消息并原地更新（后台子智能体进度/完成不再依赖 inflightIdRef） */
  const patchByToolCallId = useCallback(
    (
      callId: string,
      patch: (m: UiAgentMessage) => UiAgentMessage,
      fallbackInflight = false,
    ) => {
      setMessages((prev) => {
        for (let i = prev.length - 1; i >= 0; i -= 1) {
          const m = prev[i];
          if (m.role === "assistant" && m.toolCalls.some((tc) => tc.id === callId)) {
            const next = [...prev];
            next[i] = patch(m);
            return next;
          }
        }
        if (fallbackInflight && inflightIdRef.current) {
          const id = inflightIdRef.current;
          return prev.map((m) => (m.id === id ? patch(m) : m));
        }
        return prev;
      });
    },
    [],
  );

  const handleFrame = useCallback(
    (frame: AgentServerFrame) => {
      // 跨会话帧过滤：切会话后延迟到达的旧会话帧直接丢弃
      const frameSid =
        frame.type !== "pong" && "session_id" in frame.data
          ? (frame.data as { session_id?: string }).session_id
          : undefined;
      // 首条消息也先经 REST 建好会话；停在新对话时不接收上一会话的迟到帧。
      if (frameSid && frameSid !== activeIdRef.current) {
        return;
      }

      switch (frame.type) {
        case "session.ready":
          break;

        case "session.state": {
          const { session_id: sid, turn_running, subagents } = frame.data;
          if (frame.data.knowledge_scope && !scopeDrafts.current.has(sid) && !selfStartPendingRef.current) {
            setScope(frame.data.knowledge_scope);
          }
          const activeMap = new Map(subagents.map((s) => [s.id, s]));
          const curMessages = messagesRef.current;

          // 检查本地是否残留"离线期间已结束"的 running 行或未完结主消息
          let needsResync = false;
          for (const m of curMessages) {
            if (m.role !== "assistant") continue;
            if (!m.done && !turn_running && m.id !== inflightIdRef.current) {
              needsResync = true;
              break;
            }
            for (const tc of m.toolCalls) {
              if (tc.subagent?.status === "running" && !activeMap.has(tc.id)) {
                needsResync = true;
                break;
              }
            }
            if (needsResync) break;
          }

          if (needsResync) {
            if (inflightIdRef.current) {
              // 正在流式接收一轮主回复：整表替换会让进行中的消息失去归位目标，等这轮结束再对账
              resyncOnTurnDoneRef.current = true;
              resyncExtraRef.current = 0;
            } else {
              if (!turn_running) setBusy(false);
              void refreshSessionMessages(sid);
            }
          } else if (activeMap.size > 0) {
            // 将服务端仍在运行的实时步骤 / 阶段 / 启动时刻合入本地行
            setMessages((prev) =>
              prev.map((m) => {
                if (m.role !== "assistant") return m;
                let next = m;
                for (const tc of m.toolCalls) {
                  const snap = activeMap.get(tc.id);
                  if (snap) next = applySubagentSnapshot(next, snap);
                }
                return next;
              }),
            );
          }

          if (turn_running) {
            if (!inflightIdRef.current) {
              // 断线期间服务端自己起了一轮（如后台结果的自动汇报），本地没有它的占位：
              // 先按忙碌显示，等 turn.done 再重拉历史补齐那一条
              setBusy(true);
              setInflightTrigger(frame.data.turn_trigger ?? "user");
              resyncOnTurnDoneRef.current = true;
              resyncExtraRef.current = 1;
            }
          } else if (!inflightIdRef.current) {
            setBusy(false);
          }
          break;
        }

        case "turn.started": {
          // 本端刚发起的那一轮：发送时已经建好用户气泡 + 助手占位
          const own = frame.data.trigger === "user" && selfStartPendingRef.current;
          if (own) selfStartPendingRef.current = false;
          if (!own) {
            const scope = frame.data.knowledge_scope ?? AUTO_SCOPE;
            if (frame.data.trigger === "user" && !scopeDrafts.current.has(frame.data.session_id ?? "")) {
              setScope(scope);
            }
            // 服务端自己起的一轮（后台结果自动汇报，或同会话另一端发起）：新建助手占位。
            // 新一轮开始 = 上一条还没完结的助手回复已被停止 / 抢占，就地收尾
            const prevId = inflightIdRef.current;
            if (prevId) {
              setMessages((prev) =>
                prev.map((m) => (m.id === prevId ? { ...m, done: true } : m)),
              );
            }
            const assistantId = makeLocalId("a");
            inflightIdRef.current = assistantId;
            thinkingStartRef.current = null;
            resyncOnTurnDoneRef.current = false;
            setInflightTrigger(frame.data.trigger);
            setBusy(true);
            setMessages((prev) => [
              ...prev,
              {
                id: assistantId,
                role: "assistant",
                text: "",
                toolCalls: [],
                segments: [],
                trigger: frame.data.trigger,
                knowledgeScope: scope,
                done: false,
              },
            ]);
          }
          break;
        }

        case "thinking.delta": {
          if (thinkingStartRef.current == null) thinkingStartRef.current = Date.now();
          // 段的拼接规则都在 lib/agent-flow.ts
          patchInflight((m) => appendThinkingDelta(m, frame.data.text ?? ""));
          break;
        }

        case "content.delta":
          patchInflight((m) =>
            withThinkingMs(appendTextDelta(m, frame.data.text ?? ""), thinkingStartRef.current),
          );
          break;

        case "tool_call.started": {
          const { id, name } = frame.data;
          patchInflight((m) =>
            withThinkingMs(
              // 子 agent 工具的 subagent.started 可能先到并已建行，去重防双行
              m.toolCalls.some((t) => t.id === id)
                ? m
                : {
                    ...appendToolSegment(m, id),
                    toolCalls: [
                      ...m.toolCalls,
                      { id, name, argsText: "", status: "running" },
                    ],
                  },
              thinkingStartRef.current,
            ),
          );
          break;
        }

        case "tool_call.args_delta": {
          const { id, text } = frame.data;
          patchInflight((m) =>
            withThinkingMs(
              {
                ...m,
                toolCalls: m.toolCalls.map((tc) =>
                  tc.id === id ? { ...tc, argsText: tc.argsText + (text ?? "") } : tc
                ),
              },
              thinkingStartRef.current,
            ),
          );
          break;
        }

        case "tool_call.completed": {
          const { id, result_brief, time_ms, start_offset_ms, args } = frame.data;
          patchInflight((m) => ({
            ...m,
            toolCalls: m.toolCalls.map((tc) =>
              tc.id === id
                ? {
                    ...tc,
                    status: "done" as const,
                    // completed 帧带完整参数（部分工具不走 args_delta 流式）
                    argsText: args || tc.argsText,
                    resultBrief: result_brief ?? tc.resultBrief,
                    timeMs: time_ms ?? tc.timeMs,
                    startOffsetMs: start_offset_ms ?? tc.startOffsetMs,
                  }
                : tc
            ),
          }));
          break;
        }

        case "message.done": {
          const started = thinkingStartRef.current;
          patchInflight((m) => ({
            // 这条文字到此为止；引用对象（正文 [cN] → chip 的查表来源）跟着这一条走
            ...closeTextSegment(m, frame.data.citations),
            webSources: frame.data.web_sources,
            // 思考耗时在首个正文 / 工具增量时已经记下（withThinkingMs）；这里只兜底
            thinkingMs: m.thinkingMs ?? (started != null ? Date.now() - started : undefined),
          }));
          break;
        }

        // 子 agent 三帧：按 tc.id 跨轮定位，后台异步执行期间可自由切换轮次或并发跑多个
        case "subagent.started":
          patchByToolCallId(
            frame.data.id,
            (m) => applySubagentStart(m, frame.data),
            true,
          );
          break;

        case "subagent.progress":
          patchByToolCallId(frame.data.id, (m) => applySubagentProgress(m, frame.data));
          break;

        case "subagent.done":
          patchByToolCallId(frame.data.id, (m) => applySubagentDone(m, frame.data));
          break;

        case "usage": {
          const { total_tokens, input_tokens, cached_tokens } = frame.data;
          patchInflight((m) => ({
            ...m,
            usage: { total_tokens, input_tokens, cached_tokens },
          }));
          break;
        }

        case "turn.done": {
          // 整个主 turn 结束：把进行中的 assistant 消息标记完结，输入框立刻解锁
          // （仍在后台跑的子智能体行不受影响，继续按 tc.id 独立接收 progress/done）
          const id = inflightIdRef.current;
          if (id) {
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, done: true } : m)),
            );
          }
          inflightIdRef.current = null;
          thinkingStartRef.current = null;
          setInflightTrigger(null);
          setBusy(false);
          if (resyncOnTurnDoneRef.current) {
            resyncOnTurnDoneRef.current = false;
            const sid = activeIdRef.current;
            if (sid) {
              const localCount = messagesRef.current.filter((m) => m.role === "assistant").length;
              const expectAssistant = localCount + resyncExtraRef.current;
              resyncExtraRef.current = 0;
              void refreshSessionMessages(sid, { expectAssistant });
            }
          }
          break;
        }

        case "error": {
          // 单任务 subagent.stop 空回执静默，不动主对话 busy
          if (frame.data?.phase === "subagent.stop") {
            break;
          }
          // 后台汇报被（本端或另一端的）用户发言抢占：完全不动状态，紧接着的 turn.started 收拾现场。
          // 必须排在重置 selfStartPendingRef 之前——本端抢占时，"用户那一轮开始"的帧还在后面
          if (frame.data?.cancelled && frame.data?.preempted) {
            break;
          }
          selfStartPendingRef.current = false;
          const cancelled = Boolean(frame.data?.cancelled);
          // stop 空回执（本端已无进行中 turn）静默：常见于断线后点停止解卡
          const stopNop =
            frame.data?.phase === "stop" && inflightIdRef.current == null;
          if (!cancelled && !stopNop) setLastError(frame.data?.error ?? "未知错误");
          const curId = inflightIdRef.current;
          inflightIdRef.current = null;
          thinkingStartRef.current = null;
          resyncOnTurnDoneRef.current = false;
          setInflightTrigger(null);
          // 仅完结当前主回复消息，保留后台运行中的子智能体（主/子停止完全解耦）
          if (curId) {
            setMessages((prev) =>
              prev.map((m) => (m.id === curId ? { ...m, done: true } : m)),
            );
          }
          setBusy(false);
          break;
        }

        default:
          break;
      }
    },
    [patchInflight, patchByToolCallId, refreshSessionMessages]
  );

  const connect = useCallback(() => {
    setConnection("connecting");
    const handle = openAgentStream({
      onOpen: () => {
        retryRef.current = 0;
        setConnection("open");
        setLastError(null);
        // 断线 / HMR 后重连：后端 SessionRuntime 会继续跑后台子智能体与主 turn，
        // 这里主动订阅当前会话，由 session.state 精确对账恢复，不再盲目把子任务标成 stopped
        const sid = activeIdRef.current;
        if (sid) {
          inflightIdRef.current = null;
          thinkingStartRef.current = null;
          setInflightTrigger(null);
          handle.subscribeSession(sid);
        } else {
          inflightIdRef.current = null;
          thinkingStartRef.current = null;
          setInflightTrigger(null);
          setBusy(false);
        }
      },
      onFrame: handleFrame,
      onError: () => {
        /* onclose 随后触发，重连逻辑集中在 onClose */
      },
      onClose: () => {
        setConnection("closed");
        wsRef.current = null;
        // 凭证已过期：重连握手必被拒（无限退避死循环），直接走全局过期跳转
        if (isTokenExpired(getAuthToken())) {
          handleAuthExpired();
          return;
        }
        // 指数退避重连：1s → 2s → 5s（封顶）
        const delay = [1000, 2000, 5000][Math.min(retryRef.current, 2)];
        retryRef.current += 1;
        if (retryTimerRef.current != null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(connect, delay);
      },
    });
    wsRef.current = handle;
  }, [handleFrame]);

  useEffect(() => {
    connect();
    return () => {
      if (retryTimerRef.current != null) window.clearTimeout(retryTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------------------------------------------------------------------------
  // 会话列表 + 刷新恢复（localStorage 上次活跃会话 → 回放）
  // -------------------------------------------------------------------------

  const selectSession = useCallback(
    async (targetId: string) => {
      activeIdRef.current = targetId;
      inflightIdRef.current = null;
      thinkingStartRef.current = null;
      selfStartPendingRef.current = false;
      resyncOnTurnDoneRef.current = false;
      setInflightTrigger(null);
      setBusy(false);
      setSessionId(targetId);
      setScope(scopeDrafts.current.get(targetId) ?? null);
      persistActiveSession(targetId);
      setMessages([]);
      setHistoryLoading(true);
      try {
        const next = await fetchAllMessages(targetId);
        // 竞态防御：翻页期间用户又切了会话，丢弃本次结果
        if (activeIdRef.current !== targetId) return;
        setMessages(next);
        const latest = next.findLast((m) => m.role === "assistant" && m.trigger !== "subagent");
        setScope(scopeDrafts.current.get(targetId) ?? latest?.knowledgeScope ?? AUTO_SCOPE);
        // 订阅该会话的 WS 实时通道，接管仍在后台运行的子智能体进度或主回复
        wsRef.current?.subscribeSession(targetId);
      } catch {
        if (activeIdRef.current === targetId) {
          setLastError("历史消息加载失败");
        }
      } finally {
        // 仅当前会话的加载才解除；被新切换/新建抢占时不误清对方的加载态
        if (activeIdRef.current === targetId) setHistoryLoading(false);
      }
    },
    [fetchAllMessages],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await listAgentSessions(1, 50);
        if (cancelled) return;
        setSessions(data.items ?? []);
        const persisted = loadPersistedActiveSession();
        // 上次停在「新对话」：刷新后还停在那里（不自动跳到最近的会话），没发出去的草稿也在那里
        const target =
          persisted === NEW_SESSION_DRAFT
            ? undefined
            : (persisted
                ? data.items?.find((s) => s.session_id === persisted)
                : undefined) ?? data.items?.[0];
        if (target) {
          await selectSession(target.session_id);
        }
      } catch {
        // 服务未起 / 网络失败：空会话列表，不阻断（WS 重连兜底）
      } finally {
        if (!cancelled) setSessionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const newSession = useCallback(() => {
    activeIdRef.current = null;
    inflightIdRef.current = null;
    thinkingStartRef.current = null;
    selfStartPendingRef.current = false;
    resyncOnTurnDoneRef.current = false;
    setInflightTrigger(null);
    setBusy(false);
    setSessionId(null);
    setScope(AUTO_SCOPE);
    setMessages([]);
    setLastError(null);
    setHistoryLoading(false);
    // 记下停在了「新对话」：刷新后还在这里，输入框里的草稿也还在
    persistActiveSession(NEW_SESSION_DRAFT);
  }, []);

  const renameSession = useCallback(async (targetId: string, title: string) => {
    const updated = await renameAgentSession(targetId, title);
    setSessions((prev) =>
      prev.map((s) => (s.session_id === targetId ? updated : s))
    );
  }, []);

  const deleteSession = useCallback(
    async (targetId: string) => {
      await deleteAgentSession(targetId);
      scopeDrafts.current.delete(targetId);
      // 会话没了，它名下没发出去的草稿一并清掉
      saveDraft(agentDraftKey(draftScopeOf(targetId)), "");
      setSessions((prev) => prev.filter((s) => s.session_id !== targetId));
      if (activeIdRef.current === targetId) {
        // 删的是活跃会话 → 本地清空（不自动跳别的会话，用户显式选择）
        activeIdRef.current = null;
        setSessionId(null);
        setScope(AUTO_SCOPE);
        setMessages([]);
        setHistoryLoading(false);
        persistActiveSession(null);
      }
    },
    []
  );

  const sendMessage = useCallback(
    (payload: AgentStartPayload): Promise<boolean | null> => {
      const text = payload.message.trim();
      // 正在输出的是后台结果的自动汇报时，用户发言可以抢占它（服务端会取消这一轮，
      // 结果在这一轮之后重新汇报）；用户自己发起的那一轮还在跑则照旧不允许插话
      const preemptWakeup = busy && inflightTrigger === "subagent";
      const scope = payload.knowledge_scope ?? knowledgeScope;
      if (!scope || !text || (busy && !preemptWakeup) || sendingRef.current) return Promise.resolve(null);
      const targetId = activeIdRef.current;
      sendingRef.current = true;

      /**
       * 等待 WS 就绪（最长 5s）：页面刚打开 / 断线重连期间用户点发送，
       * 不应静默失败——错误提示还会被随后的 onOpen 清掉，表现为"没反应"。
       * 连接就绪后立即继续；超时才报错（此时错误会保留到下次成功）。
       */
      const waitForOpen = (timeoutMs = 5000): Promise<boolean> => {
        const ws = wsRef.current;
        if (ws && ws.readyState() === WebSocket.OPEN) return Promise.resolve(true);
        return new Promise((resolve) => {
          const t0 = Date.now();
          const timer = window.setInterval(() => {
            const cur = wsRef.current;
            if (cur && cur.readyState() === WebSocket.OPEN) {
              window.clearInterval(timer);
              resolve(true);
            } else if (Date.now() - t0 > timeoutMs) {
              window.clearInterval(timer);
              resolve(false);
            }
          }, 150);
        });
      };

      return (async (): Promise<boolean | null> => {
        const ok = await waitForOpen();
        if (activeIdRef.current !== targetId) {
          sendingRef.current = false;
          return null;
        }
        if (!ok) {
          sendingRef.current = false;
          setLastError("服务连接中，请稍候重试");
          return false;
        }

        // 无活跃会话 → 惰性创建（标题取首条消息截断，与后端 upsert 同口径；
        // 消息里的技能 / MCP / 文件引用不进标题）
        let createdId: string | null = null;
        const ensureSession = async (): Promise<string | null> => {
          if (activeIdRef.current) return activeIdRef.current;
          try {
            const created = await createAgentSession({
              title: titleOfQuestion(text).slice(0, 30),
              model: payload.model ?? null,
              thinking_level: payload.thinking_level ?? "off",
            });
            if (activeIdRef.current !== targetId) return null;
            createdId = created.session_id;
            activeIdRef.current = created.session_id;
            setSessionId(created.session_id);
            persistActiveSession(created.session_id);
            setSessions((prev) => [created, ...prev]);
            return created.session_id;
          } catch {
            setLastError("会话创建失败，请重试");
            return null;
          }
        };
        /** 「新对话」刚有了会话 ID：还是同一个对话，输入框里没发出去的草稿跟着挪到它名下 */
        const adoptDraft = () => {
          if (createdId) {
            moveDraft(agentDraftKey(NEW_SESSION_DRAFT), agentDraftKey(createdId));
          }
        };

        const sid = await ensureSession();
        if (!sid) {
          sendingRef.current = false;
          return false;
        }
        const current = wsRef.current;
        if (activeIdRef.current !== sid) {
          sendingRef.current = false;
          return null;
        }
        if (!current || current.readyState() !== WebSocket.OPEN) {
          sendingRef.current = false;
          // 这一条没发出去：草稿跟着刚建出来的会话走（调用方会把文字放回输入框）
          adoptDraft();
          setLastError("服务连接中断，请重试");
          return false;
        }

        // busy 接管重复发送拦截，哨兵释放
        setBusy(true);
        sendingRef.current = false;
        // 抢占后台汇报：没发完的那条汇报撤掉（它不落库，结果会在这一轮之后重新汇报）
        const preemptedId = preemptWakeup ? inflightIdRef.current : null;

        // 用户消息（含附件元数据）+ 空的 assistant 占位
        const attachmentMetas = (payload.attachments ?? []).filter((a) => a && a.file_id);
        const assistantId = makeLocalId("a");
        inflightIdRef.current = assistantId;
        thinkingStartRef.current = null;
        selfStartPendingRef.current = true;
        resyncOnTurnDoneRef.current = false;
        setInflightTrigger("user");
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== preemptedId),
          {
            id: makeLocalId("u"),
            role: "user",
            text,
            attachments: attachmentMetas,
            toolCalls: [],
            segments: [],
            done: true,
          },
          {
            id: assistantId,
            role: "assistant",
            knowledgeScope: scope,
            text: "",
            toolCalls: [],
            segments: [],
            done: false,
          },
        ]);

        current.send({
          type: "start",
          data: {
            message: text,
            model: payload.model || undefined,
            thinking_level: payload.thinking_level || undefined,
            session_id: sid,
            knowledge_scope: scope,
            // D1/D2：附件随 start 帧上送（临时区文件由后端绑定归位；
            // 非 ready 附件后端直接拒发——前端发送锁与之配套）
            attachments: attachmentMetas.length
              ? attachmentMetas.map((a) => ({ file_id: a.file_id, kind: a.kind }))
              : undefined,
          },
        });
        scopeDrafts.current.delete(sid);
        // 发完再挪草稿：调用方发的时候已经清空了输入框，那份草稿随之删掉，这里没东西可挪；
        // 没清空输入框的调用（欢迎页的推荐问题）才真的把「新对话」的草稿挪到新会话名下
        adoptDraft();
        return true;
      })();
    },
    [busy, inflightTrigger, knowledgeScope]
  );

  const stop = useCallback(() => {
    wsRef.current?.stop(activeIdRef.current);
  }, []);

  const stopSubagent = useCallback((callId: string) => {
    wsRef.current?.stopSubagent(activeIdRef.current, callId);
  }, []);

  const runningSubagents = useMemo(() => runningSubagentsOf(messages), [messages]);
  /** 正在输出的是后台结果的自动汇报：此刻仍可发言（抢占它），而不是被它锁住输入框 */
  const preemptable = busy && inflightTrigger === "subagent";

  return {
    messages,
    busy,
    preemptable,
    runningSubagents,
    connection,
    lastError,
    sessionId,
    knowledgeScope,
    setKnowledgeScope,
    sessions,
    sessionsLoading,
    historyLoading,
    newSession,
    selectSession,
    renameSession,
    deleteSession,
    sendMessage,
    stop,
    stopSubagent,
  };
}
