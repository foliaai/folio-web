"use client";

/**
 * ComposerPlusMenu — 首页输入框左下角的加号与它的菜单
 *
 * 画法照 ZCode 的实现（app.asar 里的 Enn + mY 两个组件）：
 * - 按钮：28px 的无边框图标按钮，默认没有底色，悬停和展开时只有一层很淡的灰底；
 *   没有圆角——左下角原先那排带边框的圆形按钮，整个收进这一个加号里。
 * - 菜单：与输入框卡片等宽，贴在卡片正上方（间距 4px）；分区标题 + 单行选项
 *   （图标 + 名称 + 灰字说明），最下面一行快捷键提示。
 * - 键盘：打开后焦点进菜单，↑↓ 在看得见、可用的选项间循环，Enter / 空格选中，Esc 关闭。
 *   选中一项后焦点交还输入框，接着写（会弹出文件选择框、抽屉的项除外）。
 * - 按钮与选项都在 mousedown 上 preventDefault，不抢输入框的焦点和光标：从菜单里选技能 / MCP 时
 *   pill 落在原来的光标处，而不是一律追加到末尾。
 *
 * 这个组件不认识附件、技能或 MCP：调用方把要做的事按分区分好传进来（sections），
 * 每一项自带 onSelect。清单从哪来、选中后发生什么见 AgentChatPanel。
 */

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type FocusEvent as ReactFocusEvent,
  type ReactNode,
} from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PlusMenuItem {
  /** 分区内唯一即可；同时用作 React key 与 data-testid */
  id: string;
  label: string;
  /** 名称后面的灰字说明 */
  description?: string;
  icon: ReactNode;
  /** 图标位的类名，默认 16px 见方 */
  iconSlotClassName?: string;
  disabled?: boolean;
  /** 禁用原因：行上浮出的原因说明，占掉说明的位置 */
  disabledReason?: string;
  /** 选中后不把焦点交还输入框（会打开文件选择框、抽屉的项） */
  keepFocus?: boolean;
  onSelect: () => void;
}

export interface PlusMenuSection {
  id: string;
  title: string;
  items: PlusMenuItem[];
  /** 清单首次加载中 */
  loading?: boolean;
  /** 没有可选项时显示的一句话 */
  emptyText?: string;
  /** 整段只在部分断点显示（如 lg:hidden）：隐藏时连分区标题一起不出，键盘导航跳过里面的行 */
  className?: string;
}

/** 底部提示里的一个按键：<code> 方块 + 说明 */
export function PlusMenuHint({ keys }: { keys: Array<[string, string]> }) {
  return (
    <>
      {keys.map(([key, text]) => (
        <span key={key} className="flex shrink-0 items-center gap-1.5">
          <code className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-gray-100 font-mono text-[11px] text-foreground">
            {key}
          </code>
          <span>{text}</span>
        </span>
      ))}
    </>
  );
}

/** 要画出来的一个分区：没有可选项时用一句话（加载中 / 为空）占位 */
interface RenderedSection {
  section: PlusMenuSection;
  /** 它的第一项在全部可选项里的序号（键盘高亮按这个序号走） */
  start: number;
  status: string | null;
}

interface ComposerPlusMenuProps {
  /** 加号的名称（aria-label / 悬停提示），同时作为菜单的 aria-label */
  label: string;
  sections: PlusMenuSection[];
  disabled?: boolean;
  /** 加号不可用时的原因（它的悬停提示） */
  disabledReason?: string;
  /** 菜单最下面一行：快捷键提示 */
  footer?: ReactNode;
  /** 选中一项后调用：输入框把焦点拿回来 */
  onResumeInput?: () => void;
  /** 菜单打开时调用（清单会变的内容——如工作区文件——趁机在后台刷新） */
  onOpen?: () => void;
}

export function ComposerPlusMenu({
  label,
  sections,
  disabled,
  disabledReason,
  footer,
  onResumeInput,
  onOpen,
}: ComposerPlusMenuProps) {
  const [open, setOpen] = useState(false);
  // 键盘高亮的那一项（在全部可选项里的序号）；鼠标悬停只靠 CSS，不动它
  const [activeIndex, setActiveIndex] = useState(0);
  // 外层 div 包住加号和菜单：判断「点在外面」「焦点离开」都以它为界。
  // 它不能是定位元素——菜单要相对于外面的输入框卡片定位（与卡片等宽）
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const itemEls = useRef<Array<HTMLButtonElement | null>>([]);
  const focusBeforeOpenRef = useRef<HTMLElement | null>(null);

  const renderedSections: RenderedSection[] = [];
  const flatItems: PlusMenuItem[] = [];
  for (const section of sections) {
    // 既没有可选项、也没有话说的分区整段不出
    if (section.items.length === 0 && !section.loading && !section.emptyText) continue;
    renderedSections.push({
      section,
      start: flatItems.length,
      status:
        section.items.length > 0
          ? null
          : section.loading
            ? "正在加载…"
            : (section.emptyText ?? ""),
    });
    flatItems.push(...section.items);
  }
  const count = flatItems.length;

  /** 这一项能不能选：可用，并且当前断点下看得见（offsetParent 为 null = display:none） */
  const canPick = (index: number) => {
    const el = itemEls.current[index];
    return !!el && !flatItems[index]?.disabled && el.offsetParent !== null;
  };

  /** 从 from 出发按方向找下一项能选的；找不到返回 -1 */
  const nextPickable = (from: number, dir: 1 | -1) => {
    for (let step = 1; step <= count; step++) {
      const next = ((((from + dir * step) % count) + count) % count);
      if (canPick(next)) return next;
    }
    return -1;
  };

  const active = Math.min(activeIndex, Math.max(count - 1, 0));

  /** 收起。restoreFocus：焦点还在菜单里时交还给打开前的位置，否则不动 */
  const close = (restoreFocus: boolean) => {
    const focusedWithin =
      !!document.activeElement && !!rootRef.current?.contains(document.activeElement);
    if (restoreFocus && focusedWithin) {
      // 打开前正在输入框里写：回到输入框（光标还在原处）；其余情况回到加号本身
      const before = focusBeforeOpenRef.current;
      if (before && before.isContentEditable && before.isConnected) before.focus();
      else triggerRef.current?.focus();
    }
    setOpen(false);
  };

  // 打开：记下焦点原来在哪、高亮落到第一项，再把焦点挪进菜单（方向键由菜单自己接）
  useEffect(() => {
    if (!open) return;
    focusBeforeOpenRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // 高亮落到第一项能选的（跳过不可用、当前断点下隐藏的行）
    setActiveIndex(Math.max(nextPickable(-1, 1), 0));
    panelRef.current?.focus({ preventScroll: true });
    if (onOpen) onOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 点在加号和菜单外面：收起，不替用户挪焦点（点到了哪里，焦点就跟到哪里）
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // 键盘高亮移动时让那一行留在菜单的可视区域内
  useEffect(() => {
    if (open) itemEls.current[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const choose = (item: PlusMenuItem) => {
    if (item.disabled) return;
    setOpen(false);
    item.onSelect();
    if (!item.keepFocus) onResumeInput?.();
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!open) {
      // 加号上按 ↑ 直接打开（Enter、空格走按钮原生的 click）
      if (e.key === "ArrowUp" && !disabled) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      const next = nextPickable(active, e.key === "ArrowDown" ? 1 : -1);
      if (next >= 0) setActiveIndex(next);
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      const item = flatItems[active];
      if (item && canPick(active)) choose(item);
    }
  };

  // 焦点离开加号与菜单（Tab 走了、别处被点）：收起
  const handleBlur = (e: ReactFocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
  };

  const renderItem = (sectionId: string, item: PlusMenuItem, index: number) => {
    const isSelected = index === active;
    const note = item.disabled && item.disabledReason ? item.disabledReason : item.description;
    return (
      <div key={item.id} className="py-px">
        <button
          ref={(el) => {
            itemEls.current[index] = el;
          }}
          type="button"
          role="option"
          aria-selected={isSelected}
          aria-disabled={item.disabled || undefined}
          data-testid={`plus-item:${sectionId}:${item.id}`}
          title={item.disabled && item.disabledReason ? item.disabledReason : undefined}
          // mousedown 选中：输入框不失焦，光标留在原处
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => choose(item)}
          className={cn(
            "flex h-8 w-full items-center gap-3 rounded-lg px-3 text-left transition-colors",
            item.disabled
              ? "cursor-not-allowed opacity-50"
              : isSelected
                ? "bg-gray-100"
                : "hover:bg-gray-50",
          )}
        >
          <span className={cn("flex shrink-0 items-center justify-center", item.iconSlotClassName ?? "h-4 w-4")}>
            {item.icon}
          </span>
          <span className="shrink-0 truncate text-[13px] font-medium text-foreground">
            {item.label}
          </span>
          {note ? (
            <span className="min-w-0 flex-1 truncate text-xs text-muted-subtle">{note}</span>
          ) : null}
        </button>
      </div>
    );
  };

  return (
    <div ref={rootRef} className="shrink-0" onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        title={disabled ? (disabledReason ?? label) : label}
        // 不抢输入框的焦点与光标
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) close(true);
          else if (!disabled) setOpen(true);
        }}
        className={cn(
          "flex h-7 w-7 items-center justify-center text-foreground transition-colors",
          "hover:bg-gray-100 aria-expanded:bg-gray-100",
          disabled && "cursor-not-allowed opacity-50",
        )}
        data-testid="plus-trigger"
      >
        <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          data-testid="plus-menu"
          // 相对输入框卡片定位（卡片的 1px 边框之内）：左右各让出 1px、下边距多 1px，
          // 菜单的外缘才与卡片的外缘对齐、离卡片顶边正好 4px
          className="absolute -inset-x-px bottom-full z-50 mb-[5px] origin-bottom-left animate-in fade-in zoom-in-95 duration-100 outline-none"
        >
          <div className="overflow-hidden rounded-xl border border-hairline bg-white shadow-xl">
            {/* 矮屏：菜单最多长到离屏幕顶还剩一段，再长就在这里面滚 */}
            <div className="max-h-[min(24rem,calc(100dvh-18rem))] overflow-y-auto px-1 py-[3px]">
              {renderedSections.length === 0 ? (
                <div className="px-3 py-3 text-[13px] text-muted-subtle">暂无可添加的内容</div>
              ) : (
                renderedSections.map(({ section, start, status }) => (
                  <div key={section.id} className={section.className}>
                    <div className="flex h-8 items-center px-3 text-[11px] font-semibold tracking-wide text-muted-subtle">
                      {section.title}
                    </div>
                    {status ? (
                      <div className="px-3 py-2 text-xs text-muted-subtle">{status}</div>
                    ) : (
                      section.items.map((item, offset) =>
                        renderItem(section.id, item, start + offset),
                      )
                    )}
                  </div>
                ))
              )}
            </div>
            {footer ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-xs text-muted">
                {footer}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
