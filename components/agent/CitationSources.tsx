"use client";

/**
 * 兜底的"参考来源"行
 *
 * 只在"主回答正文里没有任何 [cN] 标记、但消息带着 citations"时显示
 * （判断在前端做），在回答下方平铺列出这些引用：悬浮有预览，点击打开
 * 原文档（复用 CitationChip 的现有行为，手机上点按即开预览）。
 */

import { CitationChip } from "@/components/knowledge/CitationChip";
import { hasCitationMarks } from "@/components/agent/subagent/citationChips";
import type { Citation } from "@/lib/chat-types";

export function CitationSources({
  content,
  citations,
}: {
  content: string;
  citations?: Citation[] | null;
}) {
  const list = citations ?? [];
  // 正文里有内联标记（chip 已在原位渲染）或没有引用：都不显示兜底行
  if (list.length === 0 || hasCitationMarks(content)) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-y-1 text-xs">
      <span className="mr-1 shrink-0 text-muted-faint">参考来源</span>
      {list.map((c, i) => {
        // 序号口径与 MarkdownAnswer 的查表一致：优先 alias（c7 → 7）
        const m = c?.alias ? /^c(\d+)$/i.exec(c.alias) : null;
        const index = m ? Number(m[1]) : i + 1;
        return (
          <CitationChip
            key={c?.alias ?? c?.chunk_id ?? `citation-${i}`}
            index={index}
            citation={c}
            rawChunkId={c?.chunk_id ?? String(index)}
          />
        );
      })}
    </div>
  );
}
