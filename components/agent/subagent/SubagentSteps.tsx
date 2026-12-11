"use client";

/**
 * 子 agent 的步骤列表（纯展示）
 *
 * 行格式："检索「A 合同 付款条款」 · 8 段 · 1.9 秒"；进行中的步骤尾部跟
 * 阶段文案（如"多路召回中…"）；旁白步骤直接显示 text。
 * AKS 工具的中文名 / 图标 / 摘要查副本 knowledgeToolDisplay；首页自己的
 * 工具（调研子 agent 的 web_search）由 AgentChatPanel 把现成的文案函数
 * 通过 helpers 传进来（不从 AgentChatPanel import，避免循环引用）。
 */

import { Check, Loader2, StickyNote } from "lucide-react";
import type { ComponentType } from "react";

import type { SubagentKind, SubagentStep } from "@/lib/agent-subagent";
import { cn } from "@/lib/utils";
import {
  extractKnowledgeToolSummary,
  getKnowledgeToolFriendlyName,
  getKnowledgeToolIcon,
  getStepStageLabel,
} from "./knowledgeToolDisplay";

/** 首页自己的工具文案函数（AgentChatPanel 传入，给调研子 agent 的步骤用） */
export interface SubagentToolTextHelpers {
  getHomeToolName: (name: string) => string;
  getHomeToolIcon: (name: string) => ComponentType<{ className?: string }>;
  getHomeToolSummary: (name: string, args?: Record<string, unknown>) => string;
}

/** 一条步骤的标题（状态句与步骤列表共用）：工具 = 中文名「摘要」，旁白 = 正文 */
export function subagentStepTitle(
  step: SubagentStep,
  kind: SubagentKind,
  helpers: SubagentToolTextHelpers,
): string {
  if (step.kind === "note") return step.text ?? "";
  if (!step.name) return "";
  const summary =
    kind === "knowledge"
      ? extractKnowledgeToolSummary(step)
      : helpers.getHomeToolSummary(step.name, step.args);
  const name =
    kind === "knowledge"
      ? getKnowledgeToolFriendlyName(step.name)
      : helpers.getHomeToolName(step.name);
  return summary ? `${name}「${summary}」` : name;
}

/** 一条步骤的图标（进行中统一转圈；完成后按工具显示图标；旁白用便签） */
function StepIcon({
  step,
  kind,
  helpers,
}: {
  step: SubagentStep;
  kind: SubagentKind;
  helpers: SubagentToolTextHelpers;
}) {
  if (step.kind === "note") {
    return <StickyNote className="mt-[3px] h-3 w-3 shrink-0 text-muted-faint" />;
  }
  if (step.status === "running") {
    return <Loader2 className="mt-[3px] h-3 w-3 shrink-0 animate-spin text-primary" />;
  }
  const Icon =
    kind === "knowledge"
      ? getKnowledgeToolIcon(step.name)
      : helpers.getHomeToolIcon(step.name ?? "");
  return <Icon className="mt-[3px] h-3 w-3 shrink-0 text-muted-faint" />;
}

export function SubagentSteps({
  steps,
  kind,
  helpers,
  className,
}: {
  steps: SubagentStep[];
  kind: SubagentKind;
  helpers: SubagentToolTextHelpers;
  className?: string;
}) {
  if (steps.length === 0) return null;
  return (
    <ul className={cn("space-y-0.5 text-[12.5px] leading-relaxed", className)}>
      {steps.map((step, i) => {
        const running = step.status === "running";
        const stageLabel = running ? getStepStageLabel(step.stage) : null;
        const showItems = !running && step.kind === "tool" && step.items_added != null;
        const showTime =
          !running && step.kind === "tool" && step.time_ms != null && step.time_ms >= 100;
        return (
          <li key={step.id ?? `note-${i}`} className="flex min-w-0 items-start gap-1.5">
            <StepIcon step={step} kind={kind} helpers={helpers} />
            <span className="min-w-0 flex-1 break-words text-muted">
              {step.kind === "note" ? (
                <span className="text-foreground/70">{subagentStepTitle(step, kind, helpers)}</span>
              ) : (
                subagentStepTitle(step, kind, helpers)
              )}
              {stageLabel ? <span className="text-muted-faint"> · {stageLabel}</span> : null}
              {showItems ? (
                <span className="text-muted-faint"> · {step.items_added} 段</span>
              ) : null}
              {showTime ? (
                <span className="text-muted-faint"> · {(step.time_ms! / 1000).toFixed(1)} 秒</span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
