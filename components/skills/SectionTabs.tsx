"use client";

/**
 * SectionTabs — 技能页顶层的「技能 / MCP 服务」切换
 *
 * 两者属于同一个管理域（都由 skill-service 提供、都影响智能体的能力），
 * 用分段控件并列在同一页，而不是拆成两个入口。
 */

import { cn } from "@/lib/utils";

export type SkillsSection = "skills" | "mcp";

const TABS: { id: SkillsSection; label: string }[] = [
  { id: "skills", label: "技能" },
  { id: "mcp", label: "MCP 服务" },
];

interface SectionTabsProps {
  value: SkillsSection;
  onChange: (next: SkillsSection) => void;
}

export function SectionTabs({ value, onChange }: SectionTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="管理对象"
      className="inline-flex rounded-xl border border-gray-200 bg-gray-50/80 p-1 text-xs"
    >
      {TABS.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "cursor-pointer rounded-lg px-4 py-1.5 font-medium transition-colors max-md:min-h-10",
              active ? "bg-white text-primary-deep font-semibold shadow-xs" : "text-muted hover:text-foreground"
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
