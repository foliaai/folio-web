"use client";

/**
 * 右键菜单：首页会话工作区、知识库目录的文件行 / 文件夹行共用。
 *
 * 画法照 ZCode 文件树的右键菜单（app.asar 里的 HJn + GL + KL）：宽 256px 的面板，每项一行
 * 「16px 图标 + 文字」（高 28px），分组之间一条分隔线，危险操作红字。ZCode 的行上没有任何悬停
 * 按钮，管理动作全在这个菜单里，「添加到聊天」是其中一项。
 *
 * 两种打开方式，同一份菜单：
 * - 右键（桌面）：菜单落在鼠标点上，放不下就往左 / 往上翻，始终不出屏幕。
 * - 从某个按钮打开（触屏没有右键，行上给一个「⋯」）：菜单右上角对齐按钮的右下角。
 * 仓库里没有 Radix，定位、键盘、点外面关闭都在这里手写。
 *
 * 键盘：打开后焦点进面板，↑↓ 在可用项之间循环，Enter / 空格选中，Esc 关闭并把焦点还回去。
 * 选中一项后，如果动作自己没有挪动焦点（下载、删除这类），焦点也还回去——「添加到聊天」会把焦点
 * 交给输入框，这种就不抢回来。
 *
 * 行上触发时要在 onContextMenu 里调 openAtPoint：它会 stopPropagation，否则同一个事件冒泡到
 * document 会被当成「点在菜单外面」，把刚打开的菜单又关掉。
 */

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ContextMenuItem {
  id: string;
  label: string;
  /** 图标（16px） */
  icon?: ReactNode;
  /** 危险操作：红字，悬停浅红底 */
  danger?: boolean;
  disabled?: boolean;
  /** 不可用的原因（行的悬停提示） */
  disabledReason?: string;
  /** 这一项前面画一条分隔线 */
  separatorBefore?: boolean;
  onSelect: () => void;
}

/** 菜单从哪里打开：鼠标点（右键），或某个元素（行上的「⋯」、键盘的菜单键） */
export type ContextMenuAnchor =
  | { kind: "point"; x: number; y: number }
  | { kind: "element"; el: HTMLElement };

export interface ContextMenuProps {
  anchor: ContextMenuAnchor;
  items: ContextMenuItem[];
  onClose: () => void;
  /** 无障碍名称（如「文件操作」） */
  label?: string;
  testId?: string;
}

/** 一处清单 / 一行一份菜单状态。menu 为 null 时没有菜单打开 */
export function useContextMenu() {
  const [menu, setMenu] = useState<Omit<ContextMenuProps, "onClose"> | null>(null);
  const close = useCallback(() => setMenu(null), []);
  /** 行上右键 */
  const openAtPoint = (e: ReactMouseEvent, items: ContextMenuItem[], label?: string, testId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ anchor: { kind: "point", x: e.clientX, y: e.clientY }, items, label, testId });
  };
  /** 从某个元素打开：菜单对齐在它的右下方 */
  const openAtElement = (el: HTMLElement, items: ContextMenuItem[], label?: string, testId?: string) => {
    setMenu({ anchor: { kind: "element", el }, items, label, testId });
  };
  const menuProps: ContextMenuProps | null = menu ? { ...menu, onClose: close } : null;
  return { menuProps, openAtPoint, openAtElement, close };
}

/**
 * 行尾的「⋯」：触屏没有右键，用它打开这一行的右键菜单；桌面上不出（右键即可）。
 * 点击后菜单的右上角对齐按钮的右下角。
 */
export function ContextMenuTriggerButton({
  label,
  onClick,
  testId,
}: {
  label: string;
  onClick: (el: HTMLElement) => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick(e.currentTarget);
      }}
      className="hidden h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-muted-subtle transition-colors hover:bg-gray-200/60 hover:text-foreground [@media(hover:none)]:flex"
      title="更多操作"
      aria-label={`更多操作：${label}`}
      aria-haspopup="menu"
      data-testid={testId}
    >
      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/** 把焦点还给打开菜单前的地方（元素还在页面上才还） */
function focusIfConnected(el: HTMLElement | null): void {
  if (el && el.isConnected) el.focus({ preventScroll: true });
}

export function ContextMenu({ anchor, items, onClose, label, testId }: ContextMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const itemEls = useRef<Array<HTMLButtonElement | null>>([]);
  // 键盘 / 悬停高亮的那一项；-1 = 没有高亮（刚打开时）
  const [active, setActive] = useState(-1);
  // 量完尺寸才落位：落位前不画出来，免得先在左上角闪一下
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  // 打开那一刻焦点在哪（右键不会挪焦点，通常还停在输入框里）
  const focusBeforeRef = useRef<HTMLElement | null>(null);

  const enabled = items.map((item) => !item.disabled);

  const restoreFocus = () => {
    if (anchor.kind === "element") focusIfConnected(anchor.el);
    else focusIfConnected(focusBeforeRef.current);
  };

  // 落位
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const M = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxHeight = Math.max(vh - M * 2, 96);
    const rect = el.getBoundingClientRect();
    const w = rect.width;
    const h = Math.min(rect.height, maxHeight);
    let left: number;
    let top: number;
    if (anchor.kind === "element") {
      const r = anchor.el.getBoundingClientRect();
      left = r.right - w;
      top = r.bottom + 4;
      if (top + h > vh - M) top = r.top - 4 - h;
    } else {
      left = anchor.x;
      top = anchor.y;
      if (left + w > vw - M) left = anchor.x - w;
      if (top + h > vh - M) top = anchor.y - h;
    }
    left = Math.min(Math.max(left, M), Math.max(vw - M - w, M));
    top = Math.min(Math.max(top, M), Math.max(vh - M - h, M));
    setPos({ left, top, maxHeight });
  }, [anchor]);

  // 打开：记下焦点原来在哪，再把焦点挪进面板（方向键 / Esc 由面板自己接）
  useEffect(() => {
    focusBeforeRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  // 点在菜单外面 / 别处右键 / 页面滚动、窗口变化：关闭（不替用户挪焦点）
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onContextMenu = (e: MouseEvent) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      e.preventDefault();
      onClose();
    };
    const dismiss = () => onClose();
    const onScroll = (e: Event) => {
      // 菜单自己内部滚动（方向键把高亮挪到看不见的行上）不算
      if (panelRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [onClose]);

  // 高亮移动时让那一行留在菜单的可视区域内
  useEffect(() => {
    if (active >= 0) itemEls.current[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  /** 选中一项。动作自己挪了焦点（如「添加到聊天」把焦点交给输入框）就不抢回来 */
  const choose = (index: number) => {
    const item = items[index];
    if (!item || item.disabled) return;
    item.onSelect();
    const current = document.activeElement;
    const stillHere = current === document.body || panelRef.current?.contains(current);
    if (stillHere) restoreFocus();
    onClose();
  };

  const step = (dir: 1 | -1) => {
    if (!enabled.some(Boolean)) return;
    let next = active;
    for (let i = 0; i < items.length; i += 1) {
      // 刚打开时没有高亮：↓ 落到第一项，↑ 落到最后一项
      next = next < 0 ? (dir === 1 ? 0 : items.length - 1) : (next + dir + items.length) % items.length;
      if (enabled[next]) break;
    }
    setActive(next);
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      restoreFocus();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      step(1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      step(-1);
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      choose(active);
      return;
    }
    if (e.key === "Tab") onClose();
  };

  if (typeof document === "undefined") return null;
  // 落位前（首帧）透明不可点：挂上来是为了量尺寸，量完才落到位置上，不会先在左上角闪一下。
  // 量尺寸和落位在同一帧里完成，所以这里不加任何过渡 / 动画类：单独的 duration-* 在这个项目里
  // 只是过渡时长，会让菜单从左上角「飞」到鼠标点上。
  const ready = pos !== null;

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={label}
      aria-hidden={ready ? undefined : true}
      tabIndex={-1}
      data-testid={testId}
      onKeyDown={handleKeyDown}
      style={ready ? { left: pos.left, top: pos.top, maxHeight: pos.maxHeight } : { left: 0, top: 0 }}
      className={cn(
        "fixed z-[2000] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-hairline bg-white p-1 text-foreground outline-none",
        ready ? "shadow-xl" : "pointer-events-none opacity-0",
      )}
    >
      {items.map((item, index) => {
        const isActive = index === active;
        return (
          <Fragment key={item.id}>
            {item.separatorBefore ? <div className="-mx-1 my-1 h-px bg-hairline" /> : null}
            <button
              ref={(el) => {
                itemEls.current[index] = el;
              }}
              type="button"
              role="menuitem"
              aria-disabled={item.disabled || undefined}
              data-active={isActive ? "" : undefined}
              data-testid={testId ? `${testId}:${item.id}` : undefined}
              title={item.disabled && item.disabledReason ? item.disabledReason : undefined}
              // 不抢面板的焦点：方向键继续可用，输入框的光标也不动
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(index)}
              className={cn(
                "flex h-8 w-full cursor-default select-none items-center gap-2 rounded-lg px-2 text-left text-[13px]",
                item.disabled
                  ? "cursor-not-allowed text-muted-subtle"
                  : item.danger
                    ? "text-red-600 data-[active]:bg-red-50"
                    : "text-foreground data-[active]:bg-gray-100",
              )}
            >
              {item.icon ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">{item.icon}</span>
              ) : null}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
            </button>
          </Fragment>
        );
      })}
    </div>,
    document.body,
  );
}

/** 键盘打开右键菜单的按键（菜单键、Shift+F10），与浏览器原生右键菜单的键位一致 */
export function isContextMenuKey(e: ReactKeyboardEvent): boolean {
  return e.key === "ContextMenu" || (e.shiftKey && e.key === "F10");
}
