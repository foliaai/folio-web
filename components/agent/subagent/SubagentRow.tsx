"use client";

/**
 * 子 agent 那一行（永远露在推理轨道外面，不跟着轨道折叠）
 *
 * 一行 = 会眨眼的吉祥物 + 灰色小字任务 + 一句它自己的话（加粗）+ 已用时。
 * 行本身一直可见——用了子 agent 就得让用户看见；它的具体内容（步骤列表、回答原文、
 * 失败原因）默认收起，点「展开 · N 个步骤」才看，进行中也可以随时展开看进度，
 * 失败时是"展开 · 看原因"（tc.resultBrief 里的失败说明）。文案用子 agent 自己的
 * 口吻，整行不出现工具名或"子 agent"字样（lib/agent-subagent.ts 的 subagentStatusText）。
 *
 * 首页自己的工具（调研子 agent 的 web_search）的文案函数由 AgentChatPanel
 * 通过 helpers 传入，本目录不从 AgentChatPanel import（避免循环引用）。
 */

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, CircleStop } from "lucide-react";

import type { AgentToolCall, KnowledgeScope } from "@/lib/agent-chat-types";
import { displayMentions, knowledgeMentions } from "@/lib/mentions";
import { CitationSources } from "@/components/agent/CitationSources";
import {
  currentRunningStep,
  subagentElapsedText,
  subagentKindOf,
  subagentMoodOf,
  subagentStatusText,
  type SubagentState,
} from "@/lib/agent-subagent";
import { cn } from "@/lib/utils";
import { mascotPhaseOf, SubagentMascot } from "./SubagentMascot";
import { SubagentSteps, subagentStepTitle, type SubagentToolTextHelpers } from "./SubagentSteps";
import { SubagentAnswer } from "./SubagentAnswer";

export interface SubagentRowProps {
  tc: AgentToolCall;
  scope?: KnowledgeScope;
  libraryNames: ReadonlyMap<string, string>;
  /** 单独停止该后台子智能体（仅进行中展示停止按钮，不影响主对话和其他后台任务） */
  onStop?: (id: string) => void;
  /** 首页自己的工具文案（调研子 agent 的步骤用），由 AgentChatPanel 传入 */
  helpers: SubagentToolTextHelpers;
}

/** subagent.started 未到（或帧里 task 为空）时的兜底：从工具参数里取任务文本（question / task） */
export function questionFallbackOf(tc: AgentToolCall): string {
  if (!tc.argsText) return "";
  try {
    const parsed = JSON.parse(tc.argsText) as Record<string, unknown>;
    const q = parsed?.question ?? parsed?.task;
    return typeof q === "string" ? q : "";
  } catch {
    return "";
  }
}

export function SubagentRow({ tc, scope, libraryNames, onStop, helpers }: SubagentRowProps) {
  const [open, setOpen] = useState(false);

  // tc.subagent 缺帧兜底（只收到 tool_call.started，subagent.* 一帧都没来）
  const state: SubagentState =
    tc.subagent ?? {
      kind: subagentKindOf(tc.name),
      question: "",
      status: "running",
      steps: [],
    };

  // 后台子智能体的生命周期与派发轮解耦：状态完全由 state.status 驱动
  // （派发轮结束后仍保持 running、22px 小球与计时持续运行，直到 subagent.done 或手动停止）
  const status = state.status;
  const running = status === "running";
  const mood = subagentMoodOf(state);
  const question = state.question || questionFallbackOf(tc);

  // 已用时：进行中每秒刷新一次
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const elapsed = subagentElapsedText(state, now);

  // 行上那句话：优先当前进行中步骤的摘要（「检索「…」」）
  const runningStep = currentRunningStep(state);
  const runningSummary = runningStep
    ? subagentStepTitle(runningStep, state.kind, helpers)
    : undefined;
  const statusText = subagentStatusText(state, runningSummary);

  // 具体内容默认收起：有步骤（或失败原因）就能展开，进行中、已停止、已完成都一样；
  // 额度用完（rejected）什么都没有，不给切换
  const reason = state.record?.error || tc.resultBrief;
  const canToggle =
    status === "failed"
      ? state.steps.length > 0 || Boolean(reason)
      : status !== "rejected" && state.steps.length > 0;
  const canStop = running && Boolean(onStop);
  const ids = scope?.mode === "selected" ? scope.knowledge_base_ids : [];
  const refs = knowledgeMentions(question);
  const displayQuestion = displayMentions(question);
  const scopeText = refs.length ? Array.from(new Set(refs.map((ref) => {
    const kb = libraryNames.get(ref.name.split("/")[0]);
    return kb && ref.kind !== "kb" ? `${kb} / ${ref.label}` : ref.label;
  }))).join("、") : !ids.length ? "全部可读知识库"
    : ids.every((id) => libraryNames.has(id)) ? ids.map((id) => libraryNames.get(id)).join("、")
    : `已指定 ${ids.length} 个知识库`;

  return (
    <div className="w-full" data-subagent-id={tc.id}>
      <div className="flex w-full items-start gap-2.5 py-0.5 select-none">
        <SubagentMascot
          kind={state.kind}
          mood={mood}
          size={22}
          phase={mascotPhaseOf(tc.id)}
        />
        <div className="min-w-0 flex-1">
          {/* 它接下的任务：灰色小字，单行截断 */}
          <div className="truncate text-xs text-muted-subtle" title={displayQuestion || undefined}>
            {displayQuestion}
          </div>
          <div className="mt-0.5 flex min-w-0 items-baseline gap-2">
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-[13px] font-semibold leading-snug",
                running ? "text-primary-deep" : "text-foreground/85",
              )}
              title={statusText}
            >
              {statusText}
            </span>
            {elapsed ? (
              <span className="shrink-0 text-xs tabular-nums leading-snug text-muted-faint">
                {elapsed}
              </span>
            ) : null}
          </div>

          {state.kind === "knowledge" && (
            <div className={cn("mt-1 text-xs text-muted", open ? "break-all" : "truncate")} title={scopeText}>
              检索范围：{scopeText}
            </div>
          )}
          {canToggle || canStop ? (
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {canToggle ? (
                <button
                  type="button"
                  onClick={() => setOpen((v) => !v)}
                  className="inline-flex cursor-pointer select-none items-center gap-0.5 py-0.5 text-xs text-primary transition-colors hover:text-primary-deep"
                  aria-expanded={open}
                >
                  {open ? (
                    <ChevronDown className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                  {open
                    ? "收起"
                    : status === "failed"
                      ? "展开 · 看原因"
                      : `展开 · ${state.steps.length} 个步骤`}
                </button>
              ) : null}
              {canStop ? (
                <button
                  type="button"
                  onClick={() => onStop?.(tc.id)}
                  className="inline-flex cursor-pointer select-none items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-subtle transition-colors hover:bg-red-50 hover:text-red-600"
                  title="停止该后台任务"
                  aria-label="停止该后台任务"
                >
                  <CircleStop className="h-3 w-3" aria-hidden="true" />
                  <span>停止</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {canToggle && open ? (
            <div className="mt-1.5 space-y-2">
              {state.steps.length > 0 ? (
                <SubagentSteps steps={state.steps} kind={state.kind} helpers={helpers} />
              ) : null}
              {status === "failed" && reason ? (
                <div className="rounded-lg border border-hairline/60 bg-gray-50/80 px-3 py-2">
                  <div className="text-xs font-medium text-red-600">失败原因</div>
                  <div className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-subtle">
                    {reason}
                  </div>
                </div>
              ) : null}
              <SubagentAnswer record={state.record} />
            </div>
          ) : null}

          {/* 完成但一条步骤都没有（极端情况）：回答直接平铺，不设切换 */}
          {!canToggle && status === "done" ? (
            <SubagentAnswer record={state.record} />
          ) : null}
          {(open || !canToggle) && (
            <CitationSources
              citations={state.record?.citations}
              webSources={state.record?.web_sources}
              libraryNames={libraryNames}
            />
          )}
        </div>
      </div>
    </div>
  );
}
