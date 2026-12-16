"use client";

/**
 * 首页输入框的「@」菜单：列出会话工作区里的文件与分组，选中后由输入框在光标处换成行内 pill。
 *
 * 做法照 ZCode 的「提及」面板：打了 @ 就弹，列工作区文件（文件在前、文件夹在后），边打边筛；
 * ↑↓ 移动、Enter 选中、Esc 关闭、点外面关闭。外壳（浮层位置、行高、键盘）与首页的「/」菜单
 * （components/agent/slash/SlashCommandMenu）是同一套，两个菜单用起来一致。
 *
 * 触发词的识别与删除在输入框里（components/agent/composer/AgentComposer.tsx），这里只管浮层自己。
 * 解析中 / 解析失败的文件照常列出来但不能选（行上写明原因），键盘也会跳过它们。
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Library, Layers } from "lucide-react";
import { cn, humanSize } from "@/lib/utils";
import { FileIcon } from "@/components/ui/FileIcon";
import { FolderGlyph } from "@/components/ui/FolderGlyph";
import { fileStateLabel, unavailableReason, type AtItem } from "./atFiles";
import type { KnowledgeItem } from "./useKnowledgeMentions";

type MenuItem = AtItem | KnowledgeItem;

interface AtFileMenuOptions {
  /** 光标处的触发词：null=未触发；""=刚敲下 @；非空=过滤词 */
  query: string | null;
  items: MenuItem[];
  /** 工作区清单首次加载中 */
  loading: boolean;
  /** 工作区清单拉取失败 */
  error: boolean;
  /** 选中一项（由输入框在光标处换成 pill） */
  onPick: (item: MenuItem) => void;
}

/** 这一项现在能不能选；不能时返回原因 */
function disabledReason(item: MenuItem): string | undefined {
  return item.type === "file" ? unavailableReason(item.file) : undefined;
}

export function useAtFileMenu({ query, items, loading, error, onPick }: AtFileMenuOptions) {
  const [dismissed, setDismissed] = useState(false);
  // null = 没有用键盘 / 悬停移动过：高亮落在第一项能选的上
  const [moved, setMoved] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemEls = useRef<Array<HTMLButtonElement | null>>([]);

  // 刚敲下「@」（还没有过滤词）时浮层总是展开：加载中、没有文件都有话说
  const open = query !== null && !dismissed;

  // 能选的项（解析中 / 解析失败的文件跳过），带着它在 items 里的序号
  const selectable = useMemo(
    () => items.map((item, index) => ({ item, index })).filter(({ item }) => !disabledReason(item)),
    [items],
  );
  const active = Math.min(moved ?? 0, Math.max(selectable.length - 1, 0));
  const activeRow = selectable[active];
  const filtering = (query ?? "").trim() !== "";

  // 触发词一变就重开（Esc 只关到下一次输入），高亮回到第一项
  useEffect(() => {
    setDismissed(false);
    setMoved(null);
  }, [query]);

  // 点浮层外面关闭
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setDismissed(true);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // 键盘移动高亮时让那一行留在浮层的可视区域内
  useEffect(() => {
    if (open && activeRow) itemEls.current[activeRow.index]?.scrollIntoView({ block: "nearest" });
  }, [open, activeRow]);

  const showAt = (position: number) => setMoved(Math.min(Math.max(position, 0), selectable.length - 1));

  /** 悬停到一行上：能选的才移动高亮（不能选的行悬停时高亮留在原地） */
  const hoverAt = (index: number) => {
    const position = selectable.findIndex((row) => row.index === index);
    if (position >= 0) setMoved(position);
  };

  /** 由输入框的 onKeyDown 调用（排在「/」菜单之后）；返回 true 表示这次按键已被菜单用掉 */
  const handleKeyDown = (e: ReactKeyboardEvent): boolean => {
    // 输入法组字中的按键不碰（候选词里的回车 / 方向键是在选字）
    if (!open || e.nativeEvent.isComposing) return false;
    if (e.key === "Escape") {
      setDismissed(true);
      return true;
    }
    if (!selectable.length) {
      if (loading && e.key === "Enter" && !e.shiftKey) e.preventDefault();
      return e.defaultPrevented;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      showAt(active + 1);
      return true;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      showAt(active - 1);
      return true;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onPick(activeRow.item);
      return true;
    }
    return false;
  };

  const renderItem = (item: MenuItem, index: number) => {
    const reason = disabledReason(item);
    const isActive = !!activeRow && activeRow.index === index;
    const isFile = item.type === "file";
    const label = isFile ? item.file.name : item.label;
    return (
      <button
        key={item.key}
        ref={(el) => {
          itemEls.current[index] = el;
        }}
        type="button"
        role="option"
        aria-selected={isActive}
        aria-disabled={reason ? true : undefined}
        data-at-kind={item.type}
        data-at-key={item.key}
        data-testid={`at-item:${item.key}`}
        title={reason ?? `引用 ${"detail" in item ? `${item.detail} / ` : ""}${label}`}
        // mousedown 选中：输入框不失焦、光标留在原处（与「/」菜单一致）
        onMouseDown={(e) => {
          e.preventDefault();
          if (!reason) onPick(item);
        }}
        onMouseEnter={() => hoverAt(index)}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground",
          reason
            ? "cursor-not-allowed opacity-50"
            : isActive
              ? "cursor-pointer bg-gray-50"
              : "cursor-pointer hover:bg-gray-50",
        )}
      >
        {/* 文件是文件图标（全站同一套）；文件夹是统一图形。两个都是 16px 见方，名字对得齐 */}
        {isFile ? (
          <FileIcon name={item.file.name} kind={item.file.kind} mime={item.file.mime} className="h-4 w-4 shrink-0" />
        ) : item.type === "kb" ? (
          <Library className="h-4 w-4 shrink-0 text-primary-deep" />
        ) : item.type === "kb_group" ? (
          <Layers className="h-4 w-4 shrink-0 text-primary-deep" />
        ) : item.type === "kb_file" ? (
          <FileIcon name={label} className="h-4 w-4 shrink-0" />
        ) : (
          <FolderGlyph className="h-4 w-4 shrink-0 text-primary/70" />
        )}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="max-w-[42%] shrink-0 truncate text-[11px] text-muted-subtle">
          {isFile
            ? (fileStateLabel(item.file) ?? humanSize(item.file.size))
            : "detail" in item ? item.detail : `${item.count} 个文件`}
        </span>
      </button>
    );
  };

  const renderMenu = () => {
    if (!open) return null;
    let status: string | null = null;
    if (loading && items.length === 0) status = "正在查找资料…";
    else if (error && items.length === 0) status = "资料加载失败，请稍后再试";
    else if (items.length === 0) {
      status = filtering ? "没有匹配的资料" : "暂无可引用的资料";
    }
    return (
      <div
        ref={menuRef}
        data-testid="at-menu"
        className={cn(
          "absolute bottom-full left-0 z-50 mb-2 origin-bottom-left animate-in fade-in zoom-in-95 duration-100",
          // 窄屏：贴着输入框整宽展开
          "right-0",
          // sm 以上：输入框左上角的定宽浮层
          "sm:right-auto sm:w-80",
        )}
      >
        <div
          role="listbox"
          aria-label="引用文件或知识库"
          className={cn(
            "w-full rounded-xl border border-hairline bg-white p-1 shadow-xl",
            items.length > 0 && "max-h-[min(60vh,26rem)] overflow-y-auto",
          )}
        >
          {status ? (
            <div className="px-2.5 py-3 text-[13px] text-muted-subtle">{status}</div>
          ) : (
            <>
              {items.map(renderItem)}
              {(loading || error) && <p role="status" className="px-2.5 py-2 text-xs text-muted">
                {loading ? "正在查找更多资料…" : "部分资料未能加载，请重试"}
              </p>}
            </>
          )}
        </div>
      </div>
    );
  };

  return { open, handleKeyDown, renderMenu };
}
