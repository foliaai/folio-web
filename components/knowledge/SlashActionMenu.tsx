"use client";

/**
 * SlashActionMenu — 知识库输入框的 `/` 动作菜单
 *
 * 交互：
 * 1. 输入框敲 `/` + 后续字符 → 弹出浮层（触发词由 MentionComposer 按光标位置算出，不限行首）
 * 2. 按名称 / 说明实时过滤；动作多于 SECTION_LIMIT 条时先露前几条，可展开其余
 * 3. 键盘上下选择 + Enter 选中；Esc 关闭、点外面关闭
 * 4. 鼠标悬停某项时右侧弹出详情卡片
 * 5. 选中后直接执行（由前端执行，不经过 LLM），不进编辑器
 *
 * 这里只有动作：技能与 MCP 属于首页 agent，知识库对话不提供。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { type ActionDescriptor } from "@/lib/actions/types";
import { CHAT_ACTIONS } from "@/lib/actions/chat-actions";

const SECTION_LIMIT = 3;

function formatTitle(name: string): string {
  return name
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

interface SlashActionMenuProps {
  /** 由编辑器算出的 `/` query：null=未触发；""=刚敲下/；非空=过滤词 */
  query: string | null;
  /** 选中动作回调 */
  onSelect: (name: string) => void;
}

export function SlashActionMenu({
  query: slashQuery,
  onSelect,
}: SlashActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [detailBottom, setDetailBottom] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // 检测是否触发 `/` 模式（由 MentionComposer 基于光标位置算出，不限行首）
  const filteredActions = useMemo<ActionDescriptor[]>(() => {
    if (slashQuery === null) return [];
    const q = slashQuery.toLowerCase();
    return CHAT_ACTIONS.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
    );
  }, [slashQuery]);

  const visibleActions = showAll
    ? filteredActions
    : filteredActions.slice(0, SECTION_LIMIT);
  const hiddenActions = Math.max(0, filteredActions.length - SECTION_LIMIT);

  const hoveredAction =
    hoveredIndex !== null ? (visibleActions[hoveredIndex] ?? null) : null;

  // 控制浮层显隐
  useEffect(() => {
    setOpen(slashQuery !== null && filteredActions.length > 0);
    setHighlightIndex(0);
    setHoveredIndex(null);
    setShowAll(false);
  }, [slashQuery, filteredActions.length]);

  // 详情卡片底边对齐当前 hover 项，子面板向上展开
  useEffect(() => {
    if (hoveredIndex === null) return;
    const panel = menuPanelRef.current;
    const item = itemRefs.current[hoveredIndex];
    if (!panel || !item) return;
    const panelRect = panel.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    setDetailBottom(panelRect.height - (itemRect.bottom - panelRect.top));
  }, [hoveredIndex, visibleActions, showAll]);

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // 键盘导航（由父组件编辑器的 onKeyDown 调用）
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent): boolean => {
      if (!open) return false;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightIndex((i) => Math.min(i + 1, visibleActions.length - 1));
        return true;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightIndex((i) => Math.max(i - 1, 0));
        return true;
      }
      if (e.key === "Enter" && visibleActions[highlightIndex]) {
        e.preventDefault();
        onSelect(visibleActions[highlightIndex].name);
        setOpen(false);
        return true;
      }
      if (e.key === "Escape") {
        setOpen(false);
        return true;
      }
      return false;
    },
    [open, visibleActions, highlightIndex, onSelect]
  );

  const renderRow = (action: ActionDescriptor, index: number) => {
    const isActive =
      index === hoveredIndex ||
      (hoveredIndex === null && index === highlightIndex);

    return (
      <button
        key={action.name}
        ref={(el) => {
          itemRefs.current[index] = el;
        }}
        type="button"
        role="option"
        aria-selected={index === highlightIndex}
        onMouseDown={(e) => {
          e.preventDefault();
          onSelect(action.name);
          setOpen(false);
        }}
        onMouseEnter={(e) => {
          setHighlightIndex(index);
          setHoveredIndex(index);
          const panel = menuPanelRef.current;
          if (panel) {
            const panelRect = panel.getBoundingClientRect();
            const itemRect = e.currentTarget.getBoundingClientRect();
            setDetailBottom(panelRect.height - (itemRect.bottom - panelRect.top));
          }
        }}
        className={cn(
          "flex w-full items-center gap-2.5 px-3 py-[7px] text-left text-[13px] text-neutral-800",
          isActive ? "bg-neutral-100" : "hover:bg-neutral-50"
        )}
      >
        <Zap
          className="h-3.5 w-3.5 shrink-0 text-neutral-500"
          strokeWidth={1.75}
        />
        <span className="truncate">{action.name}</span>
      </button>
    );
  };

  return {
    open,
    handleKeyDown,
    renderMenu: () =>
      open ? (
        <div ref={menuRef} className="absolute bottom-full left-0 z-50 mb-2">
          <div
            ref={menuPanelRef}
            className="relative w-60 overflow-visible rounded-xl border border-gray-200 bg-white shadow-xl"
            role="listbox"
            aria-label="Slash menu"
            onMouseLeave={() => setHoveredIndex(null)}
          >
            {/* 动作分区 */}
            <div className="pb-1">
              <div className="px-3 pb-1 pt-2.5 text-[11px] font-medium tracking-wide text-neutral-400">
                动作
              </div>
              {visibleActions.map((action, i) => renderRow(action, i))}
              {!showAll && hiddenActions > 0 ? (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setShowAll(true);
                  }}
                  onMouseEnter={() => setHoveredIndex(null)}
                  className="w-full px-3 py-[7px] text-left text-[11px] text-neutral-400 transition-colors hover:text-neutral-600"
                >
                  Show {hiddenActions} more
                </button>
              ) : null}
            </div>

            {/* 悬停详情卡片 */}
            {hoveredAction && hoveredIndex !== null ? (
              <div
                className="pointer-events-none absolute left-full z-10 ml-2 w-[min(100vw-2rem,280px)] rounded-[10px] border border-neutral-200/90 bg-white p-3 shadow-[0_4px_16px_rgba(15,23,42,0.08)]"
                style={{ bottom: detailBottom }}
              >
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-[13px] font-semibold leading-snug text-neutral-900">
                    {formatTitle(hoveredAction.name)}
                  </span>
                  <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600">
                    动作
                  </span>
                </div>
                <div className="max-h-[180px] overflow-y-auto text-[12px] leading-relaxed text-neutral-600">
                  {hoveredAction.description}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null,
  };
}
