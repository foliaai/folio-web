"use client";

import { useState } from "react";
import { fileIconUrl, DEFAULT_FILE_ICON, FILE_ICON_DIR, type FileIconHint } from "@/lib/fileTypeIcon";

/** 通用文件图标：别的图标加载不到时先退到它 */
const GENERIC_ICON = `${FILE_ICON_DIR}/${DEFAULT_FILE_ICON}.svg`;

/**
 * 文件图标——全站文件的样子只有这一套，和 ZCode 同一套图（VS Code「Material Icon Theme」，
 * 在 public/file-icons/），取哪一张见 lib/fileTypeIcon.ts（照 ZCode 的规则）。
 * 知识库的目录行 / 上传卡片 / 菜单 / 来源面板 / 引用小胶囊 / 预览页头，首页的工作区行 /
 * 对话里的引用 / 菜单 / 附件都用它。以后别处再出现文件，也用它，不要再按扩展名画一套。
 *
 * name 是文件名；kind / mime 是上传时的判定（已经判定是图片、但扩展名认不出的按图片算）。
 * 图标加载不到时照 ZCode 的兜底：先退到通用文件图标，再不行就空着（不显示）。
 */
export function FileIcon({
  name,
  kind,
  mime,
  className = "h-5 w-5 shrink-0",
}: {
  name: string;
} & FileIconHint & {
  className?: string;
}) {
  const primary = fileIconUrl(name, { kind, mime });
  /** 加载不到的那个地址 */
  const [broken, setBroken] = useState<string | null>(null);
  const src = broken === primary ? GENERIC_ICON : primary;
  if (broken === src) {
    // 通用图标也加载不到：留一个同样大小的空位
    return <span className={className} aria-hidden="true" />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className={className}
      onError={() => setBroken(src)}
    />
  );
}

/**
 * 文件图标的 HTML（直接拼 DOM 的地方用：输入框里的引用 pill），与 React 版 FileIcon 是同一张图、
 * 同样的属性。加载不到时的兜底要配合 armFileIconFallback。
 */
export function fileIconHtml(
  name: string,
  className: string,
  hint?: FileIconHint,
): string {
  return `<img src="${fileIconUrl(name, hint)}" alt="" aria-hidden="true" class="${className}">`;
}

/**
 * 给拼出来的文件图标接上兜底（React 版是 onError，这里直接挂事件）：加载不到先换通用图标，
 * 通用图标也没有就把它拿掉。
 */
export function armFileIconFallback(img: HTMLImageElement | null): void {
  if (!img) return;
  img.addEventListener("error", () => {
    if (img.dataset.fallback) {
      img.remove();
      return;
    }
    img.dataset.fallback = "1";
    img.src = GENERIC_ICON;
  });
}
