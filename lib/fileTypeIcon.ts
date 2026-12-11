/**
 * 文件图标取哪一张——规则照 ZCode（它安装包里解析文件图标的那个函数），图标是 VS Code
 * 「Material Icon Theme」那一套（public/file-icons/，ZCode 用的也是它）。
 *
 * 全站的文件图标只有这一套：知识库的目录行 / 上传卡片 / 「@」菜单 / 来源面板 / 引用小胶囊 / 预览页头，
 * 首页的工作区行 / 对话里的引用 / 菜单 / 附件，都从这里取图（画出来是 components/ui/FileIcon）。
 * 别处不要再按扩展名自己画一套。
 *
 *  1. 先按文件名查「特殊文件名」（都按小写）：完整的文件名、去掉最后一个扩展名之后的名字、
 *     再去掉一层……命中就用（README → readme、.gitignore → git、Dockerfile → docker）；
 *  2. 没有扩展名 → 通用文件图标 document；
 *  3. 按最后一个小写扩展名查表（pdf → pdf、docx → word、xlsx → table、png → image…）；
 *  4. 表里没有 → 拿扩展名本身当图标名（public/file-icons/<扩展名>.svg，markdoc、hjson 这些都有）；
 *  5. 图标文件不存在时由 FileIcon 兜底到通用文件图标。
 * 上传时已经判定是图片、但没有扩展名或扩展名不在表里的（fileTypeIconName 的第二个参数），按图片算。
 *
 * 前两张表是从 ZCode 包里原样抄的（特殊文件名 27 条、扩展名 50 条，顺序也照旧）。
 * 第三张是这里补的：ZCode 那边这些格式会落到通用图标（xls、csv、ppt、rar……），
 * 知识库里它们很常见，就指到同一套里最接近的那张。
 */

/** 通用文件图标（没有扩展名、或别的图标加载不到时用它） */
export const DEFAULT_FILE_ICON = "document";

/** 图标文件的目录（静态资源） */
export const FILE_ICON_DIR = "/file-icons";

/** 扩展名（小写，没有扩展名是空串） */
export function fileExt(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

/** 图片提示：上传时已经判定是图片、或类型是 image/*——扩展名认不出图片时按图片算 */
export interface FileIconHint {
  kind?: "file" | "image";
  mime?: string | null;
}

/** 特殊文件名 → 图标（键是小写的文件名 / 去掉扩展名后的名字） */
const SPECIAL_FILE_NAMES: Record<string, string> = {
  ".editorconfig": "editorconfig",
  ".env": "settings",
  ".gitattributes": "git",
  ".gitignore": "git",
  ".npmrc": "npm",
  ".nvmrc": "nodejs_alt",
  ".prettierrc": "prettier",
  ".yarnrc": "yarn",
  "babel.config": "babel",
  bun: "lock",
  "bun.lock": "lock",
  cargo: "rust",
  "cargo.lock": "lock",
  dockerfile: "docker",
  eslint: "eslint",
  "eslint.config": "eslint",
  gemfile: "gemfile",
  jest: "jest",
  "jest.config": "jest",
  makefile: "makefile",
  "package-lock": "lock",
  "pnpm-lock": "lock",
  readme: "readme",
  tsconfig: "tsconfig",
  vitest: "vitest",
  "vitest.config": "vitest",
  yarn: "yarn",
};

/** 扩展名 → 图标（照 ZCode） */
const EXTENSION_ICONS: Record<string, string> = {
  backup: "document",
  bash: "console",
  cjs: "javascript",
  cts: "typescript",
  css: "css",
  doc: "word",
  docx: "word",
  go: "go",
  html: "html",
  java: "java",
  jpeg: "image",
  jpg: "image",
  js: "javascript",
  jsx: "react",
  json: "json",
  jsonl: "json",
  mjs: "javascript",
  md: "markdown",
  m4a: "audio",
  m4v: "video",
  flac: "audio",
  mov: "video",
  mp3: "audio",
  mp4: "video",
  ogg: "audio",
  opus: "audio",
  mts: "typescript",
  pdf: "pdf",
  php: "php",
  png: "image",
  pptx: "powerpoint",
  py: "python",
  responses: "json",
  rs: "rust",
  sb: "storybook",
  sql: "database",
  sh: "console",
  snap: "snapcraft",
  svg: "svg",
  toml: "toml",
  ts: "typescript",
  tsx: "react_ts",
  txt: "document",
  wav: "audio",
  weba: "audio",
  webm: "video",
  xlsx: "table",
  yaml: "yaml",
  yml: "yaml",
  zsh: "console",
};

/** 扩展名 → 图标（这里补的，见文件头） */
const EXTRA_EXTENSION_ICONS: Record<string, string> = {
  xls: "table",
  xlsm: "table",
  csv: "table",
  tsv: "table",
  ppt: "powerpoint",
  pptm: "powerpoint",
  pps: "powerpoint",
  odp: "powerpoint",
  docm: "word",
  htm: "html",
  gif: "image",
  webp: "image",
  bmp: "image",
  ico: "image",
  heic: "image",
  tif: "image",
  tiff: "image",
  avif: "image",
  rar: "zip",
  "7z": "zip",
  tar: "zip",
  gz: "zip",
  tgz: "zip",
  avi: "video",
  mkv: "video",
  aac: "audio",
};

/** 这个文件该用哪张文件图标：返回图标名（public/file-icons/<名>.svg） */
export function fileTypeIconName(fileName: string, hint?: FileIconHint): string {
  // 只看文件名这一段（带路径的取最后一段），与 ZCode 一致
  const cut = Math.max(fileName.lastIndexOf("/"), fileName.lastIndexOf("\\"));
  const lower = (cut === -1 ? fileName : fileName.slice(cut + 1)).toLowerCase();
  const dot = lower.lastIndexOf(".");
  // 候选依次是：完整的文件名、去掉最后一个扩展名、再去掉一层……（a.b.c → a.b → a）
  const candidates = new Set([lower, dot === -1 ? lower : lower.slice(0, dot)]);
  let stem = dot === -1 ? "" : lower.slice(0, dot);
  while (stem.includes(".")) {
    stem = stem.slice(0, stem.lastIndexOf("."));
    if (stem) candidates.add(stem);
  }
  for (const name of candidates) {
    const icon = SPECIAL_FILE_NAMES[name];
    if (icon) return icon;
  }
  const looksImage = hint?.kind === "image" || (hint?.mime ?? "").startsWith("image/");
  if (dot === -1) return looksImage ? "image" : DEFAULT_FILE_ICON;
  const ext = lower.slice(dot + 1);
  const icon = EXTENSION_ICONS[ext] ?? EXTRA_EXTENSION_ICONS[ext] ?? (ext || DEFAULT_FILE_ICON);
  // 「拿扩展名当图标名」那一步的扩展名是用户文件名里的一段：只放行安全的字符，
  // 别的（带引号、尖括号、空格……）一律退到通用图标——这个名字会被拼进 HTML
  if (!SAFE_ICON_NAME.test(icon)) return DEFAULT_FILE_ICON;
  // 上传时已经判定是图片、或类型是 image/*，而扩展名是表里没有的（photo.dat 这种）：按图片算；
  // 表里有的扩展名照表走（.svg 有自己的图标）
  if (looksImage && !(ext in EXTENSION_ICONS) && !(ext in EXTRA_EXTENSION_ICONS)) {
    return "image";
  }
  return icon;
}

/** 图标名只允许这些字符（见 fileTypeIconName） */
const SAFE_ICON_NAME = /^[a-z0-9_-]{1,32}$/;

/** 这个文件的图标地址 */
export function fileIconUrl(fileName: string, hint?: FileIconHint): string {
  return `${FILE_ICON_DIR}/${fileTypeIconName(fileName, hint)}.svg`;
}
