"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, BookOpen, BookOpenCheck, Check, ChevronDown, ChevronRight,
  Globe2, History, Layers, Library, Loader2, Power, Search, Star, Trash2, UserRound, UsersRound,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { KnowledgeScope } from "@/lib/agent-chat-types";
import { fetchKnowledgeBases } from "@/lib/api/knowledge";
import type { KnowledgeBaseInfo } from "@/lib/knowledge-types";
import { cn } from "@/lib/utils";
import type { useKnowledgePreferences } from "./useKnowledgePreferences";

const groups = [
  { id: "private", label: "个人知识库", Icon: UserRound },
  { id: "team", label: "团队知识库", Icon: UsersRound },
  { id: "public", label: "公共知识库", Icon: Globe2 },
];

const modes = [
  { mode: "auto", title: "自动", hint: "按需检索全部可读知识库", Icon: BookOpen },
  { mode: "selected", title: "指定知识库", hint: "只在所选知识库中检索", Icon: BookOpenCheck },
  { mode: "off", title: "不使用知识库", hint: "不发起新的知识库检索", Icon: Power },
] as const;

// 输入框、任务和引用共享一份目录，历史消息不逐条请求。
export const useKnowledgeDirectory = (needed: boolean) => {
  const [items, setItems] = useState<KnowledgeBaseInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);
  const load = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    void fetchKnowledgeBases().then(({ knowledgeBases }) => {
      setItems(knowledgeBases);
      setError(false);
    }).catch(() => setError(true)).finally(() => {
      pending.current = false;
      setLoading(false);
    });
  }, []);
  useEffect(() => {
    if (needed && !items) load();
  }, [needed, items, load]);
  const refresh = useCallback(() => {
    setLoading(true);
    load();
  }, [load]);
  const names = useMemo(
    () => new Map(items?.map((kb) => [kb.knowledge_base_id, kb.knowledge_base_name])),
    [items],
  );
  return { items, names, loading, error, refresh };
};

interface PickerProps {
  value: KnowledgeScope | null;
  onChange: (value: KnowledgeScope) => void;
  directory: ReturnType<typeof useKnowledgeDirectory>;
  preferences: ReturnType<typeof useKnowledgePreferences>;
  disabled: boolean;
}

export const KnowledgeScopePicker = ({ value, onChange, directory, preferences, disabled }: PickerProps) => {
  const [open, setOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<string[]>([]);
  const [groupName, setGroupName] = useState<string | null>(null);
  const { prefs, update, saving } = preferences;
  const { items, names, loading, error, refresh } = directory;
  const selected: string[] = value?.mode === "selected" ? value.knowledge_base_ids : [];
  const unavailable = (ids: string[]) => items ? ids.filter((id) => !names.has(id)) : [];
  const missing = unavailable(draft);
  const activeGroup = prefs.groups.find((g) => g.ids.length === selected.length && g.ids.every((id) => selected.includes(id)));
  const scopeName = disabled ? "载入中" : !value ? "选择范围" : value.mode === "off" ? "知识库已关闭"
    : value.mode === "auto" ? "知识库 · 自动" : unavailable(selected).length ? "请重新选择"
    : activeGroup ? activeGroup.name
    : selected.length === 1 && names.has(selected[0]) ? names.get(selected[0])
    : `已选 ${selected.length} 个知识库`;
  const label = value?.strict ? `仅依据 · ${value.mode === "auto" ? "@ 资料" : scopeName}` : scopeName;
  const matches = selecting && open ? (items ?? []).filter((kb) =>
    `${kb.knowledge_base_name} ${kb.team_name ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()),
  ) : [];

  const apply = (scope: KnowledgeScope) => {
    onChange(scope.mode !== "off" && value?.strict ? { ...scope, strict: true } : scope);
    if (scope.mode === "selected") preferences.remember(scope.knowledge_base_ids);
    setOpen(false);
  };
  const select = (ids: string[]) => {
    if (ids.length && !unavailable(ids).length) apply({ mode: "selected", knowledge_base_ids: [ids[0], ...ids.slice(1)] });
  };
  const save = async () => {
    const name = groupName?.trim();
    if (!name || saving || draft.length < 2 || missing.length) return;
    if (await update({ action: "save", name, ids: draft })) {
      setGroupName(null);
      setSelecting(false);
    }
  };
  const quickLists = [
    { title: "收藏", Icon: Star, ids: prefs.favorites.filter((id) => names.has(id)) },
    { title: "最近使用", Icon: History, ids: prefs.recent.filter((id) => names.has(id) && !prefs.favorites.includes(id)) },
  ];

  return (
    <Popover open={open} onOpenChange={(next) => {
      if (next) {
        setDraft(selected);
        setQuery("");
        setGroupName(null);
        refresh();
        void update();
      }
      setSelecting(false);
      setOpen(next);
    }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`知识库范围：${label}`}
          title={label}
          className={cn(
            "ml-1 flex h-8 min-w-0 max-w-48 items-center gap-1 rounded-full px-2 text-xs text-muted transition-colors hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-7 sm:gap-1.5 sm:px-2.5",
            open && "bg-gray-100",
            selected.length > 0 && "bg-primary/10 font-medium text-primary-deep hover:bg-primary/15",
          )}
        >
          {value?.mode === "off" ? <Power className="h-3.5 w-3.5 shrink-0" /> : <Library className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate">{label}</span>
          <ChevronDown className="hidden h-3 w-3 shrink-0 sm:block" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        collisionPadding={12}
        aria-label="知识库范围"
        className="flex max-h-[min(30rem,var(--radix-popover-content-available-height))] w-[min(21rem,calc(100vw-1.5rem))] flex-col overflow-y-auto p-0 text-sm"
      >
        {preferences.error && <p role="alert" className="px-3 py-2 text-xs text-amber-800">
          快捷设置同步失败<button type="button" className="ml-2 underline" onClick={() => void update()}>重新加载</button>
        </p>}
        {selecting ? (
          <>
            <div className="flex shrink-0 items-center gap-2 px-3 pt-2">
              <button type="button" aria-label="返回范围设置" onClick={() => setSelecting(false)} className="rounded-lg p-2 hover:bg-gray-100">
                <ArrowLeft className="h-4 w-4" />
              </button>
              <span className="flex-1 font-medium">选择知识库</span>
              <span aria-live="polite" className="text-xs tabular-nums text-muted">已选 {draft.length} 个</span>
            </div>
            <label className="mx-3 my-2 flex shrink-0 items-center gap-2 rounded-lg border border-hairline px-2.5 focus-within:border-primary">
              <Search className="h-4 w-4 text-muted" />
              <input
                autoFocus={typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches}
                type="search"
                value={query}
                aria-label="搜索知识库或团队"
                placeholder="搜索知识库或团队"
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
            <div className="min-h-20 overflow-y-auto overscroll-contain px-2 pb-2">
              {loading ? (
                <p role="status" className="flex items-center justify-center gap-2 py-6 text-xs text-muted">
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" />正在加载知识库
                </p>
              ) : error ? (
                <p role="alert" className="py-6 text-center text-xs text-muted">
                  知识库加载失败
                  <button type="button" className="ml-2 text-primary-deep underline" onClick={refresh}>重试</button>
                </p>
              ) : (
                <>
                  {missing.length > 0 && (
                    <div role="alert" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                      {missing.length} 个已选知识库不可用
                      <button type="button" className="ml-2 underline" onClick={() => setDraft(draft.filter((id) => names.has(id)))}>移除不可用项</button>
                    </div>
                  )}
                  {!matches.length && (
                    <p className="py-6 text-center text-xs text-muted">
                      {items?.length ? "没有匹配的知识库，试试其他关键词" : "暂无可读知识库，请先创建或加入团队"}
                    </p>
                  )}
                  {groups.map(({ id, label, Icon }) => {
                    const rows = matches.filter((kb) => (kb.visibility || "private") === id);
                    if (!rows.length) return null;
                    return (
                      <fieldset key={id} className="min-w-0">
                        <legend className="flex items-center gap-1.5 px-2 py-2 text-xs text-muted">
                          <Icon className="h-3.5 w-3.5" />{label}
                        </legend>
                        {rows.map(({ knowledge_base_id: key, knowledge_base_name: name, team_name }) => {
                          const checked = draft.includes(key);
                          const favorite = prefs.favorites.includes(key);
                          return (
                            <div key={key} className={cn("flex items-center rounded-lg hover:bg-gray-50", checked && "bg-primary/5 text-primary-deep")}>
                            <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 sm:min-h-9">
                              <input
                                type="checkbox"
                                checked={checked}
                                className="h-4 w-4 shrink-0 accent-primary"
                                onChange={() => setDraft(checked ? draft.filter((k) => k !== key) : [...draft, key])}
                              />
                              <span className="min-w-0 flex-1 break-all">{name}</span>
                              {team_name && <span className="max-w-[38%] truncate text-xs text-muted" title={team_name}>{team_name}</span>}
                            </label>
                            <button type="button" aria-label={`${favorite ? "取消收藏" : "收藏"}${name}`} aria-pressed={favorite}
                              disabled={saving} onClick={() => void update({ action: "favorite", id: key, enabled: !favorite })}
                              className="shrink-0 rounded-lg p-2.5 text-muted-subtle hover:text-amber-700 aria-pressed:text-amber-600">
                              <Star className={cn("h-4 w-4", favorite && "fill-current")} />
                            </button>
                            </div>
                          );
                        })}
                      </fieldset>
                    );
                  })}
                </>
              )}
            </div>
            {groupName !== null && draft.length > 1 && (
              <div className="flex shrink-0 items-center gap-1 border-t border-hairline px-3 py-2">
                <input autoFocus aria-label="组合名称" placeholder="组合名称" maxLength={40}
                  className="h-9 min-w-0 flex-1 rounded-lg bg-gray-50 px-2 text-sm"
                  value={groupName} onChange={(e) => setGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) void save();
                  }} />
                <button type="button" onClick={() => setGroupName(null)} className="p-2 text-xs text-muted">取消</button>
                <button type="button" disabled={!groupName.trim() || saving || !!missing.length}
                  onClick={() => void save()} className="p-2 text-xs font-medium text-primary-deep disabled:opacity-50">
                  {prefs.groups.some((g) => g.name === groupName.trim()) ? "更新组合" : "保存"}
                </button>
              </div>
            )}
            <div className="flex shrink-0 items-center justify-between border-t border-hairline p-2">
              <button type="button" className="rounded-lg px-3 py-2 text-xs text-muted hover:bg-gray-100 disabled:opacity-50" disabled={!draft.length} onClick={() => setDraft([])}>清空选择</button>
              {draft.length > 1 && draft.length <= 100 && groupName === null && (
                <button type="button" disabled={!!missing.length} className="rounded-lg p-2 text-xs text-primary-deep hover:bg-gray-50" onClick={() => setGroupName("")}>保存为组合</button>
              )}
              <button
                type="button"
                disabled={loading || error || !draft.length || !!missing.length}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-deep disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => select(draft)}
              >确定</button>
            </div>
          </>
        ) : (
          <div className="p-1.5">
            <div className="px-3 py-2 text-xs font-medium text-muted">知识库范围</div>
            {modes.map(({ mode, title, hint, Icon }) => (
              <button
                type="button"
                key={mode}
                aria-pressed={value?.mode === mode}
                onClick={() => {
                  if (mode !== "selected") return apply({ mode });
                  setSelecting(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-gray-50 aria-pressed:bg-primary/5 aria-pressed:text-primary-deep"
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{hint}</span>
                </span>
                {value?.mode === mode && <Check className="h-4 w-4 text-primary" />}
                {mode === "selected" && <ChevronRight className="h-4 w-4 text-muted" />}
              </button>
            ))}
            {value && value.mode !== "off" && (
              <label className="mx-2 mt-1 flex cursor-pointer items-center gap-3 border-t border-hairline px-1 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">仅依据指定资料回答</span>
                  <span className="mt-1 block text-xs leading-5 text-muted">仅查所选库或本轮 @ 资料，不联网，不引用历史回答。缺少依据时明确说明。</span>
                </span>
                <input type="checkbox" role="switch" aria-label="仅依据指定资料回答" checked={!!value.strict}
                  onChange={(e) => onChange({ ...value, strict: e.target.checked })}
                  className="relative h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-gray-200 transition-colors before:absolute before:left-0.5 before:top-0.5 before:h-4 before:w-4 before:rounded-full before:bg-white before:shadow-sm checked:bg-primary checked:before:translate-x-4 motion-safe:before:transition-transform" />
              </label>
            )}
            {!!prefs.groups.length && (
              <div className="mx-2 border-t border-hairline py-1">
                <p className="px-1 py-2 text-xs text-muted">常用组合</p>
                {prefs.groups.map(({ name, ids }) => {
                  const invalid = !!unavailable(ids).length;
                  return <div key={name} className="flex items-center rounded-lg hover:bg-gray-50">
                    <button type="button" disabled={invalid || loading || error || !items} title={ids.map((id) => names.get(id)).join("、")}
                      className="flex min-w-0 flex-1 items-center gap-2 px-1 py-2.5 text-left disabled:opacity-50" onClick={() => select(ids)}>
                      <Layers className="h-4 w-4 shrink-0 text-muted" />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      <span className="text-xs text-muted">{invalid ? "含不可用项" : `${ids.length} 个库`}</span>
                    </button>
                    <button type="button" disabled={saving} aria-label={`删除组合${name}`} onClick={() => void update({ action: "remove", name })}
                      className="rounded-lg p-2 text-muted-subtle hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>;
                })}
              </div>
            )}
            {!error && !loading && quickLists.map(({ title, Icon, ids }) => ids.length > 0 && (
              <div key={title} className="mx-2 border-t border-hairline py-1">
                <p className="flex items-center gap-1.5 px-1 py-2 text-xs text-muted"><Icon className="h-3.5 w-3.5" />{title}</p>
                {ids.map((id) => <button key={id} type="button" onClick={() => select([id])}
                  className="block w-full truncate rounded-lg px-2 py-2 text-left hover:bg-gray-50">{names.get(id)}</button>)}
              </div>
            ))}
            <p className="mx-2 mt-1 border-t border-hairline px-1 py-2 text-xs leading-5 text-muted">从下一条消息生效；@ 资料只限定当前问题。</p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};
