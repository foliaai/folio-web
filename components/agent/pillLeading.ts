/**
 * 引用 pill（不拆开的行内弹性盒，见 mentionPillStyles.ts）里排在名字前面那一项的上下位置，
 * 文件图标（components/ui/FileIcon）和线框图标在这里都是 pill 的一项，共用这一份。
 *
 * - 高度 = 一个行高（CSS 的 lh 单位）、顶着 pill 的上沿（就是名字第一行的行框），图形在这一项里
 *   上下居中。不靠字体的基线 / x 高度来算位置，换系统字体也不会偏；名字折成多行时这一项还是
 *   只有第一行高，图形对着第一行。
 * - 明确不参与基线对齐：这一项里没有文字，基线会被合成为它的下沿，pill 的基线只能取自名字那一项。
 * - 不支持 lh 单位的老内核：不设高度、改成整体居中。
 * - 注意这个项目里 svg 默认是块级的（Tailwind 的基础样式），不能指望它自己坐在文字基线上，
 *   所以要用弹性盒把它居中。
 *
 * 类名写在这个 .ts 文件里也会生成 CSS（Tailwind 的 content 扫描包含 components/ 下的 .ts），
 * 带数值的类名都要写成字面量。
 */
export const LEADING_CLASS =
  "flex shrink-0 items-center self-center [@supports(height:1lh)]:h-[1lh] [@supports(height:1lh)]:self-start";
