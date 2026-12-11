/**
 * 文件夹的图形（lucide 的 folder，线宽 1.75，跟随文字颜色），不按类型分。
 * 图形数据只有下面这一段：React 版（FolderGlyph）与拼 DOM 用的 SVG 字符串（两个尺寸）都出自它。
 * 首页的工作区分组标题、菜单行、对话里的引用 pill，知识库输入框里的目录 pill 用的是它；
 * 知识库自己的目录行、「@」菜单用的是 lucide 的 folder 图标（同一个图形）。
 */

const FOLDER_BODY =
  '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>';

const svgOpen = (size: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
  'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" ' +
  'aria-hidden="true">';

/** 文件夹图标的 SVG 字符串（1em × 1em，跟随文字颜色）：知识库输入框里的目录 pill 用（图标位本身就是 1em 见方） */
export const FOLDER_ICON_SVG = `${svgOpen("1em")}${FOLDER_BODY}</svg>`;

/** 16 × 16 的版本：与文件图标同大（首页对话里的引用 pill 用，那里的文件图标固定 16px） */
export const FOLDER_ICON_SVG_16 = `${svgOpen("16")}${FOLDER_BODY}</svg>`;

/** 文件夹图标（React 版） */
export function FolderGlyph({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      // 图形数据是本文件里的静态字符串（与拼 DOM 的 FOLDER_ICON_SVG 同源），不来自外部
      dangerouslySetInnerHTML={{ __html: FOLDER_BODY }}
    />
  );
}
