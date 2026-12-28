/**
 * 通用 Agent（首页）对话协议类型 —— 对齐 agent-server src/runtime/ws_protocol.py
 *
 * 帧协议与 AKS 平台协议同形（docs/ws-protocol.md 对照档）；
 * 差异：start 载荷用 `message` 字段（AKS 为 `query`），新增 `thinking_level`。
 */

import type { Citation } from "@/lib/chat-types";
import type {
  SubagentDonePayload,
  SubagentPhase,
  SubagentRecord,
  SubagentSessionSnapshot,
  SubagentStartedPayload,
  SubagentState,
  SubagentStep,
} from "@/lib/agent-subagent";

/** C→S start 帧载荷 */
/** 会话工作空间附件元数据（agent_session_file 目录行 / 消息 attachments 字段） */
export interface AgentAttachmentMeta {
  file_id: string;
  kind: "file" | "image";
  name: string;
  size: number;
  mime?: string;
}

export type KnowledgeScope =
  | { mode: "auto"; strict?: boolean }
  | { mode: "selected"; knowledge_base_ids: [string, ...string[]]; strict?: boolean }
  | { mode: "off"; strict?: false };

export interface AgentStartPayload {
  message: string;
  knowledge_scope?: KnowledgeScope;
  /** 模型 id（/api/v1/models 清单项；不传用后端默认模型） */
  model?: string;
  /** pi 标准思考档位（off/minimal/low/medium/high/xhigh/max） */
  thinking_level?: string;
  /** 会话 id（不传由后端新建；跨轮保持上下文） */
  session_id?: string;
  /** 本轮携带的附件（完整元数据；start 帧只发 file_id/kind，UI 侧全量展示） */
  attachments?: AgentAttachmentMeta[];
}

/** start 帧的 wire 形态（附件只发 file_id/kind，服务端按目录行取全量）。
 *  输入框里选中的技能 / MCP / 工作区文件 / 分组以引用的形式写进 message
 *  （[$名字](skill://技能名)、[@名字](mcp://服务[/<工具>])、[@名字](file://文件ID)、
 *  [@名字](folder://分组)，见 lib/mentions.ts）；服务端把文件与分组引用并入本轮的附件装配 */
export type AgentStartFrameData = Omit<AgentStartPayload, "attachments"> & {
  attachments?: Array<{ file_id: string; kind: "file" | "image" }>;
};

export type AgentClientFrame =
  | { type: "start"; data: AgentStartFrameData }
  | { type: "stop"; data?: { session_id?: string } }
  | { type: "session.subscribe"; data: { session_id: string } }
  | { type: "subagent.stop"; data: { session_id?: string; id: string } }
  | { type: "ping" };

/** 工具调用轨迹（时间线展示） */
export interface AgentToolCall {
  id: string;
  name: string;
  /** 参数 JSON 累积（流式拼装） */
  argsText: string;
  status: "running" | "done";
  resultBrief?: string;
  timeMs?: number;
  /** 相对于当前轮次起点的实际执行起始时间；旧记录没有该字段。 */
  startOffsetMs?: number;
  /** 子 agent 行状态（ask_knowledge_agent / ask_research_agent；subagent.* 帧填充，回放从落库 subagent 还原） */
  subagent?: SubagentState;
}

/** 助手的一条文字消息（一轮里可以有多条：调用工具前说的话、最终回答） */
export interface AgentTextSegment {
  kind: "text";
  id: string;
  text: string;
  /** 这条消息里被 [cN] 引用到的引用对象（message.done.citations） */
  citations?: Citation[];
  /** 流式期：这条消息已结束（message.done 到了）；之后的正文属于新的一条 */
  done?: boolean;
}

/**
 * 一轮里的有序段（按发生顺序交错；流式期前端拼装，回放由后端从 items 派生）。
 * 最后一条 text 段是最终回答（UiAgentMessage.text 就是它）；排在工具调用前面的
 * text 段是过程里说的话，渲染在它后面的那段轨道之上。
 */
export type AgentSegment =
  | { kind: "thinking"; text: string }
  | { kind: "tool"; id: string }
  | AgentTextSegment;

/** UI 消息模型 */
export interface WebSource {
  title: string;
  url: string;
}

export interface UiAgentMessage {
  webSources?: WebSource[];
  knowledgeScope?: KnowledgeScope;
  id: string;
  role: "user" | "assistant";
  /**
   * user：用户输入；assistant：最终回答的正文（= segments 里最后一条 text 段，
   * 最后一段不是文字时为空串）。调用工具之前说的话在别的 text 段里，不在这里。
   */
  text: string;
  /** 本轮用户附件（user 消息气泡的 chip/缩略图渲染来源） */
  attachments?: AgentAttachmentMeta[];
  /** 思考墙钟耗时（首个思考增量 → 首个正文/工具增量） */
  thinkingMs?: number;
  toolCalls: AgentToolCall[];
  /**
   * 有序段：思考与工具调用按实际发生顺序交错（多轮 agent loop 的每段思考
   * 跟在触发它的工具调用之后）。流式期前端按帧序拼装；回放由后端从落库
   * items 派生（无轨迹的纯文本轮为空数组）。
   */
  segments: AgentSegment[];
  /** 本轮 token 用量（turn 级；usage 帧 / 回放行填充；cached 用于命中率） */
  usage?: {
    total_tokens?: number;
    input_tokens?: number;
    cached_tokens?: number;
  } | null;
  /** 主回答的引用对象（message.done.citations / 回放行；正文 [cN] 渲染成 chip 的查表来源） */
  citations?: Citation[];
  /** 触发来源（subagent = 后台子智能体完成后自动唤醒的汇报轮） */
  trigger?: "user" | "subagent";
  /** 本轮是否完成（turn.done 收到） */
  done: boolean;
}

/** S→C 帧载荷（按 type 收窄） */
export type AgentServerFrame =
  | { type: "session.ready"; data: { session_id: string } }
  | {
      type: "session.state";
      data: {
        session_id: string;
        turn_running: boolean;
        turn_trigger?: "user" | "subagent";
        knowledge_scope?: KnowledgeScope;
        subagents: SubagentSessionSnapshot[];
      };
    }
  | {
      type: "turn.started";
      data: {
        session_id?: string;
        trigger: "user" | "subagent";
        knowledge_scope?: KnowledgeScope;
        subagent_ids?: string[];
      };
    }
  | { type: "thinking.delta"; data: { session_id?: string; text: string } }
  | { type: "content.delta"; data: { session_id?: string; text: string } }
  | {
      type: "tool_call.started";
      data: { session_id?: string; index?: number; id: string; name: string };
    }
  | {
      type: "tool_call.args_delta";
      data: { session_id?: string; index?: number; id: string; text: string };
    }
  | {
      type: "tool_call.completed";
      data: {
        session_id?: string;
        id: string;
        name: string;
        args?: string;
        result_brief?: string;
        time_ms?: number;
        start_offset_ms?: number | null;
      };
    }
  | {
      type: "message.done";
      data: {
        session_id?: string;
        role?: string;
        finish_reason?: string;
        time_ms?: number;
        citations?: Citation[];
        web_sources?: WebSource[];
      };
    }
  /** 子 agent：父模型发起调用（与 tool_call.started 同时；载荷见 SubagentStartedPayload） */
  | { type: "subagent.started"; data: SubagentStartedPayload }
  | {
      type: "subagent.progress";
      data: { session_id?: string; id: string; step?: SubagentStep; phase?: SubagentPhase };
    }
  | { type: "subagent.done"; data: SubagentDonePayload }
  | {
      type: "turn.done";
      data: { session_id?: string; rounds?: number; tool_calls_count?: number; time_ms?: number };
    }
  | {
      type: "usage";
      data: {
        session_id?: string;
        input_tokens?: number;
        output_tokens?: number;
        total_tokens?: number;
        cached_tokens?: number;
      };
    }
  | {
      type: "error";
      data: {
        session_id?: string;
        phase?: string;
        error: string;
        cancelled?: boolean;
        /** 该轮是后台结果的自动汇报，且是被用户发言抢占而取消的（随后紧跟新一轮 turn.started） */
        preempted?: boolean;
      };
    }
  | { type: "pong"; data: Record<string, never> };

/** 模型清单项（与 agent-server /api/v1/models、AKS ChatModelItem 同形） */
export interface AgentModelItem {
  id: string;
  label: string;
  provider: string;
  supports_thinking?: boolean;
  thinking_levels?: string[];
  default_thinking_level?: string | null;
  supports_multimodal?: boolean;
  max_context?: number | null;
}

// ---------------------------------------------------------------------------
// 会话持久化（agent_session / agent_message，接口形状对齐 AKS /api/chat/sessions）
// ---------------------------------------------------------------------------

/** 会话元信息（GET/POST /api/v1/sessions） */
export interface AgentSessionInfo {
  session_id: string;
  user_id: string;
  title: string;
  model?: string | null;
  thinking_level?: string;
  message_count?: number;
  last_message_at?: string | null;
  create_time?: string | null;
}

export interface AgentSessionListResponse {
  items: AgentSessionInfo[];
  total: number;
  page: number;
  page_size: number;
}

/** 落库的工具调用记录（agent_message.tool_calls JSON 数组项） */
export interface AgentPersistedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result_brief?: string | null;
  time_ms?: number | null;
  start_offset_ms?: number | null;
  /** 子 agent 的完成记录（仅子 agent 工具有；= subagent.done 去掉 id） */
  subagent?: SubagentRecord;
}

/** 消息行（GET /api/v1/sessions/{id}/messages；一轮 turn = user + assistant 两行） */
export interface AgentMessageItem {
  web_sources?: WebSource[];
  knowledge_scope?: KnowledgeScope | null;
  message_id: string;
  session_id: string;
  role: "user" | "assistant" | "summary";
  /** 触发来源（subagent = 后台子任务完成后的自动唤醒回复） */
  trigger?: "user" | "subagent" | null;
  content: string;
  attachments?: AgentAttachmentMeta[] | null;
  thinking?: string | null;
  thinking_ms?: number | null;
  tool_calls?: AgentPersistedToolCall[] | null;
  /**
   * 有序段（assistant 行；后端从落库 items 有序数组派生）：thinking 段带 text，
   * tool 段的 id 对齐 tool_calls[].id（call_id），text 段是助手的一条文字消息。
   * text 段里 final 的那条是最终回答（正文不重复下发，取 content），其余带 text。
   * null = 没有任何段（纯文本轮也会有且只有一条 final 的 text 段）。
   */
  segments?: Array<
    | { kind: "thinking"; text: string }
    | { kind: "tool"; id: string; name?: string }
    | { kind: "text"; id: string; text?: string; final?: boolean }
  > | null;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
    cached_tokens?: number;
  } | null;
  /** 主回答引用到的引用对象（assistant 行；旧消息无此字段） */
  citations?: Citation[] | null;
  finish_reason?: string | null;
  create_time?: string | null;
}

export interface AgentMessageListResponse {
  items: AgentMessageItem[];
  total: number;
  page: number;
  page_size: number;
}
