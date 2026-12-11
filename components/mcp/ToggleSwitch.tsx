"use client";

/**
 * ToggleSwitch — 启停开关（与技能卡片上的开关同一尺寸与动效）
 *
 * 触控区比视觉尺寸大一圈：开关本身只有 28×16px，手机上不好点。
 */

import { cn } from "@/lib/utils";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  /** 紧凑模式：用于工具行这类横向空间紧张的地方 */
  compact?: boolean;
}

export function ToggleSwitch({ checked, onChange, disabled, label, compact }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        // 开关嵌在可点击的卡片里：不能让点击冒泡成「打开详情」
        event.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "cursor-pointer rounded-full p-2 transition-opacity disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-11 max-md:min-w-11",
        compact && "p-1.5 max-md:min-h-10 max-md:min-w-10"
      )}
    >
      <span
        className={cn(
          "relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors",
          checked ? "bg-primary" : "bg-gray-300"
        )}
      >
        <span
          className={cn(
            "pointer-events-none absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow-xs transition-transform duration-200",
            checked ? "translate-x-3" : "translate-x-0"
          )}
        />
      </span>
    </button>
  );
}
