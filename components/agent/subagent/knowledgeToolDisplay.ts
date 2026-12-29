/**
 * 知识系统（AKS）工具的界面文案 —— 复制件
 *
 * 复制自 components/knowledge/KnowledgeChatPanel.tsx 约 271–447 行：
 * RETRIEVAL_STAGE_LABEL / IMAGE_TOOL_STAGE_LABEL（检索 / 读图阶段中文文案）、
 * getToolFriendlyName（AKS 工具中文名）、getToolIcon（AKS 工具图标）、
 * extractToolSummary（一行摘要）。知识库对话的文件保持不动（设计文档 D9），
 * 这份副本不会跟着那边漂移；文件头注明来源，方便对照。
 *
 * 适配点：入参从 ToolCallRecord 改为子 agent 的 SubagentStep 形状
 * （args 是对象而非 JSON 字符串；去掉 argsText 分支）。
 * GrepSearchIcon 用 createElement 保持本文件无 JSX。
 */

import { createElement, type ComponentType } from "react";
import { BookOpen, Compass, FileText, Image as ImageIcon, Layers, Plug, Wrench } from "lucide-react";

import { formatMcpToolName } from "@/lib/mcp-tool-name";
import type { SubagentStep } from "@/lib/agent-subagent";

/** 检索阶段进度文案（阶段名出自 AKS retrieve_service.py） */
export const RETRIEVAL_STAGE_LABEL: Record<string, string> = {
  planning: "大模型规划检索路线…",
  searching: "多路召回中…",
  reranking: "精排结果中…",
};

/** 读图阶段进度文案 */
export const IMAGE_TOOL_STAGE_LABEL: Record<string, string> = {
  loading_images: "加载图片中…",
  calling_vlm: "调用多模态大模型理解图片…",
};

/** 步骤上的阶段 → 中文文案（两个映射都查；未知阶段不显示） */
export function getStepStageLabel(stage?: string): string | null {
  if (!stage) return null;
  return RETRIEVAL_STAGE_LABEL[stage] ?? IMAGE_TOOL_STAGE_LABEL[stage] ?? null;
}

/** 适中比例放大镜图标（复制自 KnowledgeChatPanel 的 GrepSearchIcon） */
function GrepSearchIcon({ className }: { className?: string }) {
  return createElement(
    "svg",
    {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      className,
    },
    createElement("circle", { cx: "10.5", cy: "10.5", r: "6.8" }),
    createElement("path", { d: "m21 21-5.7-5.7" }),
  );
}

/** AKS 工具的友好中文名（复制自 KnowledgeChatPanel.getToolFriendlyName） */
export function getKnowledgeToolFriendlyName(name?: string): string {
  if (!name) return "";
  switch (name) {
    case "list_documents":
      return "列出知识库文件";
    case "get_knowledge_base_overview":
      return "统计知识库";
    case "get_document_info":
      return "查看文件信息";
    case "search_knowledge_base":
      return "检索";
    case "grep_chunks":
      return "关键词检索";
    case "skeleton":
      return "大纲";
    case "drill_down":
      return "下钻";
    case "roll_up":
      return "向上汇总";
    case "context_window":
      return "上下文窗口";
    case "read_chunks":
      return "读取";
    case "read_image_chunks":
      return "读图";
    case "skills_list":
      return "技能列表";
    case "skill_view":
      return "技能详情";
    default:
      // 外部工具（mcp_<服务>__<工具>）显示成「服务 · 工具」
      return formatMcpToolName(name) ?? name;
  }
}

/** AKS 工具的线性图标（复制自 KnowledgeChatPanel.getToolIcon） */
export function getKnowledgeToolIcon(name?: string): ComponentType<{ className?: string }> {
  if (name && name.startsWith("mcp_")) return Plug;
  switch (name) {
    case "search_knowledge_base":
      return BookOpen;
    case "grep_chunks":
      return GrepSearchIcon;
    case "skeleton":
      return Compass;
    case "drill_down":
    case "roll_up":
    case "context_window":
      return Layers;
    case "read_chunks":
      return FileText;
    case "read_image_chunks":
      return ImageIcon;
    case "skills_list":
    case "skill_view":
      return Wrench;
    default:
      return Wrench;
  }
}

/**
 * 提取工具调用的核心参数作为单行摘要
 * （复制自 KnowledgeChatPanel.extractToolSummary，入参适配 SubagentStep）
 */
export function extractKnowledgeToolSummary(step: Pick<SubagentStep, "name" | "args">): string {
  const args = (step.args || {}) as Record<string, unknown>;
  // 模型给的参数不是合法 JSON 时，AKS 存的是原始残片（只有 _raw 一个键）：
  // 如实说"参数不完整"，不把残缺的原文甩到步骤里（实测 read_image_chunks 遇到过）
  if (typeof args._raw === "string" && Object.keys(args).length === 1) {
    return "参数不完整";
  }
  if (step.name === "search_knowledge_base" && args.query_text) {
    return String(args.query_text);
  }
  if (step.name === "grep_chunks" && (args.pattern || args.query)) {
    return String(args.pattern || args.query);
  }
  if (step.name === "skeleton" && (args.document_id || args.file_name)) {
    return String(args.document_id || args.file_name);
  }
  if (step.name === "drill_down") {
    const anchor = args.section_id || args.document_id || "";
    const target = args.target ? ` → ${args.target}` : "";
    return `${anchor}${target}`.trim() || "下钻检索";
  }
  if (step.name === "roll_up") {
    const anchor = args.chunk_id || args.section_id || "";
    const target = args.target ? ` → ${args.target}` : "";
    return `${anchor}${target}`.trim() || "向上回溯";
  }
  if (step.name === "context_window" && args.chunk_id) {
    return `chunk: ${args.chunk_id}`;
  }
  if (step.name === "read_chunks" && Array.isArray(args.chunk_ids)) {
    return args.chunk_ids.join(", ") || `${args.chunk_ids.length} 个片段`;
  }
  if (step.name === "read_image_chunks") {
    if (Array.isArray(args.chunk_ids)) {
      return args.chunk_ids.join(", ") || `${args.chunk_ids.length} 张图片`;
    }
    if (args.prompt) return String(args.prompt);
  }
  if (step.name === "skills_list") {
    return args.category ? `分类: ${args.category}` : "全部可用技能";
  }
  if (step.name === "skill_view" && args.skill_name) {
    return String(args.skill_name);
  }

  for (const [key, val] of Object.entries(args)) {
    if (typeof val === "string" && val.trim()) {
      return `${key}: ${val}`;
    }
    if (Array.isArray(val) && val.length > 0) {
      return `${key}: [${val.join(", ")}]`;
    }
  }

  return step.name || "执行工具";
}
