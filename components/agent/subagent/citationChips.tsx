"use client";

/**
 * 正文里的 [cN] → 引用 chip 的渲染逻辑 —— 复制件
 * （文件/目录元数据引用同样按 MarkdownAnswer 的口径隐藏，不在正文重复展示）
 *
 * 复制自 components/knowledge/MarkdownAnswer.tsx 约 41–128 行
 * （CHUNK_REF_RE / splitTextToChips / mapChildren）与约 171–196 行
 * （react-markdown components 钩子里 makeTransform 生成的容器转换：
 *  p / li / td / th / strong / em / span / h1–h6；代码块和 pre 不处理）。
 * 知识库对话的文件保持不动（设计文档 D9）；chip 组件是独立的
 * @/components/knowledge/CitationChip，直接 import 使用。
 *
 * 供 AgentMarkdown（agent 正文，可选 citations 入参）与子 agent 的回答
 * （SubagentAnswer）使用。
 */

import { Children } from "react";
import type { ReactNode } from "react";
import { CitationChip } from "@/components/knowledge/CitationChip";
import type { Citation } from "@/lib/chat-types";
import { isMetadataCitation } from "@/lib/citation-metadata";

// 匹配 `[cN]`（c + 1-6 位纯数字）—— 照搬 MarkdownAnswer.CHUNK_REF_RE
export const CHUNK_REF_RE = /\[c\d{1,6}\]/gi;

export interface CitationLookup {
  byAlias: Map<string, { index: number; citation: Citation }>;
}

/** 预建查表：alias → citation（照搬 MarkdownAnswer 的 useMemo 逻辑） */
export function buildCitationLookup(citations?: Citation[]): CitationLookup {
  const byAlias = new Map<string, { index: number; citation: Citation }>();
  (citations ?? []).forEach((c, i) => {
    // 优先使用 alias 编号（如 "c7" → 7），与 ReferencesSidePanel 保持一致
    let idx = i + 1;
    if (c?.alias) {
      const m = /^c(\d+)$/i.exec(c.alias);
      if (m) idx = Number(m[1]);
    }
    if (c?.alias) byAlias.set(c.alias.toLowerCase(), { index: idx, citation: c });
  });
  return { byAlias };
}

/**
 * 字符串切片：把 `[cN]` 替换为 CitationChip。
 * 同时把"陌生引用号"（在 citations 列表里查不到）也渲染为降级灰色 chip，
 * LLM 引用了 message.citations 里没有的引用号也不会显示原始裸文本。
 */
export function splitTextToChips(
  text: string,
  lookup: CitationLookup,
  warnedUnknown: Set<string>,
): ReactNode {
  if (!text || !text.includes("[")) return text;

  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  CHUNK_REF_RE.lastIndex = 0;

  while ((match = CHUNK_REF_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0].slice(1, -1); // 去掉 [ ]
    const key = raw.toLowerCase();

    const known = lookup.byAlias.get(key);

    let index: number | "?";
    let citation: Citation | undefined;
    if (known) {
      index = known.index;
      citation = known.citation;
    } else {
      index = "?";
      citation = undefined;
      if (!warnedUnknown.has(key)) {
        warnedUnknown.add(key);
        if (typeof window !== "undefined") {
          // eslint-disable-next-line no-console
          console.warn(
            "[citation] LLM 引用了 message.citations 里没有的引用号:",
            raw,
            `（citations 已有 ${lookup.byAlias.size} 条）`
          );
        }
      }
    }
    // 文件/目录元数据不是正文证据：底部来源负责展示，内联处不重复渲染 chip。
    if (citation && isMetadataCitation(citation)) {
      lastIndex = match.index + match[0].length;
      continue;
    }
    parts.push(
      <CitationChip
        key={`${raw}-${match.index}`}
        index={index}
        citation={citation}
        rawChunkId={citation?.chunk_id ?? raw}
      />
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length === 1 ? parts[0] : parts;
}

/** 递归把 children 中的字符串节点转换为 chip 混合数组 */
export function mapChildren(
  children: ReactNode,
  lookup: CitationLookup,
  warnedUnknown: Set<string>,
): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === "string") {
      return splitTextToChips(child, lookup, warnedUnknown);
    }
    if (typeof child === "number") {
      return child;
    }
    return child;
  });
}

/**
 * react-markdown 的 components 钩子：覆盖所有可能携带文本的容器，
 * 把子节点里的 [cN] 换成 chip。code / pre 不在清单里（代码里的 [cN]
 * 不应被替换），调用方自己的 code / pre 覆盖不受影响。
 */
export function makeCitationComponents(
  lookup: CitationLookup,
  warnedUnknown: Set<string>,
): Record<string, React.ComponentType<Record<string, unknown>>> {
  const makeTransform = (Tag: React.ElementType) => {
    const Component = (props: Record<string, unknown>) => {
      const { node: _node, children, ...rest } = props as {
        node?: unknown;
        children?: ReactNode;
      } & Record<string, unknown>;
      const transformed = mapChildren(children, lookup, warnedUnknown);
      return <Tag {...rest}>{transformed}</Tag>;
    };
    return Component;
  };

  return {
    p: makeTransform("p"),
    li: makeTransform("li"),
    td: makeTransform("td"),
    th: makeTransform("th"),
    strong: makeTransform("strong"),
    em: makeTransform("em"),
    span: makeTransform("span"),
    h1: makeTransform("h1"),
    h2: makeTransform("h2"),
    h3: makeTransform("h3"),
    h4: makeTransform("h4"),
    h5: makeTransform("h5"),
    h6: makeTransform("h6"),
  };
}
