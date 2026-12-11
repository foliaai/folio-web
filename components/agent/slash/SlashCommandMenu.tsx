"use client";

/**
 * 首页输入框的「/」菜单：技能与 MCP 两区，选中后由输入框在光标处换成行内 pill。
 *
 * 交互照知识库对话的 SlashActionMenu（components/knowledge）：
 * - 浮层贴输入框向上展开，分区列出，每区默认 3 项、可展开其余；
 * - 按名称 / 说明实时过滤；↑↓ 跨区移动、Enter 选中、Esc 关闭、点外面关闭；
 * - 鼠标悬停时右侧弹出详情卡。
 *
 * MCP 按服务统一（一个 MCP 一行）：刚敲下「/」时每个服务只占一行，选中 = 本轮只开放这个服务的
 * 全部工具；有过滤词且命中服务里的某个工具时，才把该工具作为下钻行列在服务下面。
 * 触发词的识别与删除在输入框里（components/agent/composer/AgentComposer.tsx），
 * 这里只管浮层自己。与知识库的差别：每一项只有一行（图标 + 名称），行里不放类别、工具数和说明——
 * 说明只在宽屏（≥640px）的悬停详情卡里看，窄屏没有悬停、详情卡不弹，就不显示说明；
 * 刚敲下「/」而清单为空时给一句提示，不再出现"敲了没反应"。
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Plug, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  matchesQuery,
  matchesToolQuery,
  type McpGroup,
  type SlashItem,
} from "./slashCommand";

const SECTION_LIMIT = 3;

interface SlashCommandMenuOptions {
  /** 光标处的触发词：null=未触发；""=刚敲下 /；非空=过滤词 */
  query: string | null;
  skills: SlashItem[];
  mcps: McpGroup[];
  /** 清单首次加载中 */
  loading: boolean;
  /** 选中一项（由输入框在光标处换成 pill） */
  onPick: (item: SlashItem) => void;
}

/** 浮层里的一行：分区标题 / 分隔线 / 可选项 / 「显示其余」 */
type Row =
  | { type: "header"; title: string }
  | { type: "divider" }
  | { type: "item"; item: SlashItem }
  | { type: "more"; text: string; scope: "skills" | "mcps" | "tools"; id: string };

const KIND_TEXT: Record<SlashItem["kind"], string> = {
  skill: "技能",
  mcp: "MCP",
  tool: "MCP 工具",
};

export function useSlashCommandMenu({ query, skills, mcps, loading, onPick }: SlashCommandMenuOptions) {
  const [dismissed, setDismissed] = useState(false);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [showAllMcps, setShowAllMcps] = useState(false);
  const [showAllTools, setShowAllTools] = useState(false);
  // null = 没有用键盘 / 悬停移动过：高亮落在默认项上（见 activeIndex）
  const [highlightIndex, setHighlightIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [detailBottom, setDetailBottom] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const q = (query ?? "").trim().toLowerCase();
  const filtering = q !== "";

  const filteredSkills = useMemo(
    () => (query === null ? [] : skills.filter((item) => matchesQuery(item, q))),
    [query, q, skills],
  );
  // MCP：一个服务一行。没有过滤词时只有服务行；有过滤词时，服务本身或它的任一工具命中就保留这个服务，
  // 并把命中的工具作为下钻行列在它下面
  const groups = useMemo(() => {
    if (query === null) return [];
    return mcps
      .map((group) => {
        const serviceHit = matchesQuery(group.service, q);
        const tools = filtering ? group.tools.filter((tool) => matchesToolQuery(tool, q)) : [];
        return serviceHit || tools.length ? { service: group.service, tools } : null;
      })
      .filter((group): group is McpGroup => group !== null);
  }, [query, q, filtering, mcps]);

  const visibleSkills = showAllSkills ? filteredSkills : filteredSkills.slice(0, SECTION_LIMIT);
  const visibleGroups = showAllMcps ? groups : groups.slice(0, SECTION_LIMIT);
  const visibleTools = (tools: SlashItem[]) =>
    showAllTools ? tools : tools.slice(0, SECTION_LIMIT);

  const rows = useMemo<Row[]>(() => {
    const next: Row[] = [];
    if (visibleSkills.length) {
      next.push({ type: "header", title: "技能" });
      visibleSkills.forEach((item) => next.push({ type: "item", item }));
      if (!showAllSkills && filteredSkills.length > visibleSkills.length) {
        next.push({
          type: "more",
          text: `显示其余 ${filteredSkills.length - visibleSkills.length} 项`,
          scope: "skills",
          id: "skills",
        });
      }
    }
    if (visibleGroups.length) {
      if (next.length) next.push({ type: "divider" });
      next.push({ type: "header", title: "MCP" });
      for (const group of visibleGroups) {
        next.push({ type: "item", item: group.service });
        const shown = visibleTools(group.tools);
        shown.forEach((tool) => next.push({ type: "item", item: tool }));
        if (!showAllTools && group.tools.length > shown.length) {
          // 几个服务可能各有一条「显示其余」：id 带上服务标识，React 的 key 才不重复
          next.push({
            type: "more",
            text: `显示其余 ${group.tools.length - shown.length} 项`,
            scope: "tools",
            id: `tools:${group.service.key}`,
          });
        }
      }
      if (!showAllMcps && groups.length > visibleGroups.length) {
        next.push({
          type: "more",
          text: `显示其余 ${groups.length - visibleGroups.length} 个 MCP`,
          scope: "mcps",
          id: "mcps",
        });
      }
    }
    return next;
  }, [
    visibleSkills,
    filteredSkills,
    showAllSkills,
    visibleGroups,
    groups,
    showAllMcps,
    showAllTools,
  ]);
  const items = useMemo(() => {
    const list: SlashItem[] = [];
    for (const row of rows) if (row.type === "item") list.push(row.item);
    return list;
  }, [rows]);
  const total = filteredSkills.length + groups.length;

  // 刚敲下「/」（还没有过滤词）时浮层总是展开：加载中、清单为空都有话说；
  // 输入了过滤词却没有命中就收起，与知识库一致
  const open = query !== null && !dismissed && (total > 0 || query === "");
  // 默认高亮：有下钻的工具行时落在第一个工具行上（多打几个字就是为了下钻到具体工具），否则第一项；
  // 清单变短时高亮不下标越界
  const autoIndex = items.findIndex((item) => item.kind === "tool");
  const activeIndex = Math.min(
    highlightIndex ?? (autoIndex >= 0 ? autoIndex : 0),
    Math.max(items.length - 1, 0),
  );
  const hovered = hoveredIndex !== null ? (items[hoveredIndex] ?? null) : null;

  // 触发词一变就重开（Esc 只关到下一次输入），高亮回到默认项、分区回到折叠
  useEffect(() => {
    setDismissed(false);
    setHighlightIndex(null);
    setHoveredIndex(null);
    setShowAllSkills(false);
    setShowAllMcps(false);
    setShowAllTools(false);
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

  // 键盘移动高亮时让该项留在浮层的可视区域内
  useEffect(() => {
    if (open) itemRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const pick = (item: SlashItem) => onPick(item);

  /** 由输入框的 onKeyDown 最先调用；返回 true 表示这次按键已被菜单用掉 */
  const handleKeyDown = (e: ReactKeyboardEvent): boolean => {
    // 输入法组字中的按键不碰（候选词里的回车 / 方向键是在选字）
    if (!open || e.nativeEvent.isComposing) return false;
    if (e.key === "Escape") {
      setDismissed(true);
      return true;
    }
    if (!items.length) return false; // 没有可选项：按键交还给输入框（回车照常发送）
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHoveredIndex(null);
      setHighlightIndex(Math.min(activeIndex + 1, items.length - 1));
      return true;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHoveredIndex(null);
      setHighlightIndex(Math.max(activeIndex - 1, 0));
      return true;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      pick(items[activeIndex]);
      return true;
    }
    return false;
  };

  // 详情卡底边对齐当前悬停项（卡片是滚动面板的兄弟节点，不跟着列表滚动）
  const showDetail = (index: number) => {
    setHighlightIndex(index);
    setHoveredIndex(index);
    const panel = panelRef.current;
    const item = itemRefs.current[index];
    if (panel && item) {
      setDetailBottom(Math.max(0, panel.getBoundingClientRect().bottom - item.getBoundingClientRect().bottom));
    }
  };

  const renderItem = (item: SlashItem, index: number) => {
    const isActive = hoveredIndex !== null ? index === hoveredIndex : index === activeIndex;
    const Icon = item.kind === "skill" ? Sparkles : Plug;
    return (
      <button
        key={`${item.kind}:${item.key}`}
        ref={(el) => {
          itemRefs.current[index] = el;
        }}
        type="button"
        role="option"
        aria-selected={isActive}
        data-slash-kind={item.kind}
        data-slash-key={item.key}
        // mousedown 选中：输入框不失焦（与知识库一致）
        onMouseDown={(e) => {
          e.preventDefault();
          pick(item);
        }}
        onMouseEnter={() => showDetail(index)}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground",
          isActive ? "bg-gray-50" : "hover:bg-gray-50",
          // 下钻的工具行缩进到服务行文字的下方，图标小一号
          item.kind === "tool" && "pl-8",
        )}
      >
        <Icon
          className={cn(
            "shrink-0 text-primary/70",
            item.kind === "tool" ? "h-3 w-3" : "h-3.5 w-3.5",
          )}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
      </button>
    );
  };

  const renderMore = (row: Extract<Row, { type: "more" }>) => (
    <button
      key={`more:${row.id}`}
      type="button"
      onMouseDown={(e) => {
        e.preventDefault();
        if (row.scope === "skills") setShowAllSkills(true);
        else if (row.scope === "mcps") setShowAllMcps(true);
        else setShowAllTools(true);
      }}
      onMouseEnter={() => setHoveredIndex(null)}
      className="w-full cursor-pointer px-2.5 py-1.5 text-left text-[11px] text-muted-subtle transition-colors hover:text-foreground"
    >
      {row.text}
    </button>
  );

  const renderMenu = () => {
    if (!open) return null;
    const hasItems = items.length > 0;
    let index = -1;
    return (
      <div
        ref={menuRef}
        data-testid="slash-menu"
        className={cn(
          "absolute bottom-full left-0 z-50 mb-2 origin-bottom-left animate-in fade-in zoom-in-95 duration-100",
          // 窄屏：贴着输入框整宽展开（与同一输入框里的模型选择浮层一致）
          "right-0",
          // sm 以上：回到输入框左上角的定宽浮层，右侧留给悬停详情卡
          "sm:right-auto sm:w-72",
        )}
      >
        <div
          ref={panelRef}
          role="listbox"
          aria-label="斜杠菜单"
          className={cn(
            "w-full rounded-xl border border-hairline bg-white p-1 shadow-xl",
            hasItems && "max-h-[min(60vh,26rem)] overflow-y-auto",
          )}
        >
          {!hasItems ? (
            <div className="px-2.5 py-3 text-[13px] text-muted-subtle">
              {loading ? "正在加载技能与 MCP 服务…" : "暂无可用的技能或 MCP 服务"}
            </div>
          ) : (
            rows.map((row) => {
              switch (row.type) {
                case "header":
                  return (
                    <div
                      key={`header:${row.title}`}
                      className="px-2.5 pb-1 pt-2.5 text-[11px] font-medium tracking-wide text-muted-subtle"
                    >
                      {row.title}
                    </div>
                  );
                case "divider":
                  return <div key="divider" className="mx-3 my-1 h-px bg-gray-100" />;
                case "more":
                  return renderMore(row);
                case "item":
                  index += 1;
                  return renderItem(row.item, index);
              }
            })
          )}
        </div>
        {/* 悬停详情卡：只在有悬停能力的宽屏上出现（窄屏不弹，行里也不放说明） */}
        {hovered ? (
          <div
            className="pointer-events-none absolute left-full ml-2 hidden w-72 max-w-[calc(100vw-20rem)] rounded-[10px] border border-hairline bg-white p-3 shadow-lg sm:block"
            style={{ bottom: detailBottom }}
          >
            <div className="mb-1.5 flex items-center gap-2">
              <span className="min-w-0 truncate text-[13px] font-semibold text-foreground">
                {hovered.label}
              </span>
              <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary-deep">
                {KIND_TEXT[hovered.kind]}
              </span>
            </div>
            <p className="max-h-40 overflow-y-auto whitespace-pre-line text-xs leading-5 text-muted">
              {hovered.description || "暂无说明"}
            </p>
          </div>
        ) : null}
      </div>
    );
  };

  return { open, handleKeyDown, renderMenu };
}
