"use client";

/**
 * 子 agent 吉祥物 —— 一颗会眨眼的立体小球（画法 B「软糖小球」）
 *
 * 球体渐变与动效源自样例页 /tmp/folio-subagent-probe/mascot-preview.html
 * （FACES.clay、TONES），动效 CSS 在 app/globals.css（选择器加了 subagent-
 * 前缀，关键帧 blink/glance/pop/shake）；完成态笑眼与腮红按 22px 尺寸收细上移。
 *
 * 立体感三件套全是 SVG 渐变：球面明暗（左上受光 + 底部环境阴影）、高光与
 * 底边反光、落地投影（画在动画组外，不跟着弹跳 / 眨眼动）。
 *
 * 渐变定义在共享的 <defs>（每种色调一份，页面上只挂一次）：
 * 列表顶部渲染一次 <SubagentMascotDefs />，每个吉祥物实例只引用渐变 id，
 * 不自带 <defs>——同一页多个实例时同名 id 会互相覆盖。
 */

import { memo } from "react";
import type { SubagentKind, SubagentMood } from "@/lib/agent-subagent";
import { cn } from "@/lib/utils";

/** 色调（照搬样例页 TONES；knowledge 靛蓝 / research 青绿） */
const TONES = {
  indigo: {
    light: "#e0e7ff",
    mid: "#a5b4fc",
    main: "#818cf8",
    deep: "#4f46e5",
    dark: "#3730a3",
    ink: "#1e1b4b",
    beadL: "#3b3f9e",
    beadD: "#0b1029",
    blush: "#f472b6",
  },
  teal: {
    light: "#ccfbf1",
    mid: "#5eead4",
    main: "#2dd4bf",
    deep: "#0d9488",
    dark: "#0f766e",
    ink: "#042f2e",
    beadL: "#0f5f5c",
    beadD: "#032524",
    blush: "#fb7185",
  },
} as const;

type MascotTone = keyof typeof TONES;

/** 软糖小球（样例页 FACES.clay）的落地投影参数 */
const CLAY_GROUND = { rx: 9.6, ry: 1.9, opacity: 0.3 } as const;

/** 共享渐变的 id 前缀（SubagentMascotDefs 挂一次，实例引用同一批 id） */
const defsId = (tone: MascotTone, name: string) => `subagent-mascot-${tone}-${name}`;

/** 共享 <defs> 里每种色调的一份渐变（face/ao/sheen/bead/blush/ink/ground） */
function toneDefs(tone: MascotTone) {
  const c = TONES[tone];
  const g = CLAY_GROUND;
  return (
    <>
      {/* 球面明暗：左上受光、右下收进 deep */}
      <radialGradient id={defsId(tone, "face")} cx="42%" cy="26%" r="96%">
        <stop offset="0%" stopColor={c.light} />
        <stop offset="42%" stopColor={c.mid} />
        <stop offset="84%" stopColor={c.main} />
        <stop offset="100%" stopColor={c.deep} />
      </radialGradient>
      {/* 底部一圈环境阴影，把轮廓托住 */}
      <radialGradient id={defsId(tone, "ao")} cx="50%" cy="120%" r="88%">
        <stop offset="0%" stopColor={c.dark} stopOpacity=".42" />
        <stop offset="62%" stopColor={c.dark} stopOpacity="0" />
      </radialGradient>
      {/* 高光（白色径向淡出） */}
      <radialGradient id={defsId(tone, "sheen")} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fff" />
        <stop offset="100%" stopColor="#fff" stopOpacity="0" />
      </radialGradient>
      {/* 眼珠（带反光的深色珠子） */}
      <radialGradient id={defsId(tone, "bead")} cx="35%" cy="28%" r="80%">
        <stop offset="0%" stopColor={c.beadL} />
        <stop offset="100%" stopColor={c.beadD} />
      </radialGradient>
      {/* 腮红 */}
      <radialGradient id={defsId(tone, "blush")} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor={c.blush} stopOpacity=".75" />
        <stop offset="100%" stopColor={c.blush} stopOpacity="0" />
      </radialGradient>
      {/* 笑眼 / × 眼 / 闭眼的描线 */}
      <linearGradient id={defsId(tone, "ink")} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={c.ink} />
        <stop offset="100%" stopColor={c.beadD} />
      </linearGradient>
      {/* 落地投影 */}
      <radialGradient id={defsId(tone, "ground")} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor={c.dark} stopOpacity={String(g.opacity)} />
        <stop offset="100%" stopColor={c.dark} stopOpacity="0" />
      </radialGradient>
    </>
  );
}

/** 页面只挂一次：两种色调的共享渐变（由子 agent 行所在的列表顶部渲染） */
export const SubagentMascotDefs = memo(function SubagentMascotDefs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={0}
      height={0}
      style={{ position: "absolute" }}
    >
      <defs>
        {toneDefs("indigo")}
        {toneDefs("teal")}
      </defs>
    </svg>
  );
});

/** 眼位（照搬样例页 EYES，viewBox 0 0 32 32） */
const EYES: Array<[number, number]> = [
  [11, 15.6],
  [21, 15.6],
];

/** 四种眼形（照搬样例页 eyesSVG；靠状态类名控制显隐） */
function eyesOf(tone: MascotTone) {
  const c = TONES[tone];
  const bead = `url(#${defsId(tone, "bead")})`;
  const ink = `url(#${defsId(tone, "ink")})`;
  const blush = `url(#${defsId(tone, "blush")})`;

  // 睁眼：深色珠子 + 珠下投影 + 左上反光点
  const open = EYES.map(([x, y]) => (
    <g key={x} className="eye">
      <ellipse cx={x + 0.3} cy={y + 1.5} rx="2.7" ry="2.1" fill={c.dark} opacity=".32" />
      <ellipse cx={x} cy={y} rx="2.3" ry="2.9" fill={bead} />
      <circle cx={x - 0.85} cy={y - 1.25} r=".78" fill="#fff" opacity=".95" />
    </g>
  ));

  const arc = "M9 14.3q2.1-3.2 4.2 0";
  const arc2 = "M18.8 14.3q2.1-3.2 4.2 0";
  const happy = (
    <g className="eyes-happy">
      <g
        fill="none"
        stroke={c.dark}
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity=".16"
        transform="translate(0,.4)"
      >
        <path d={arc} />
        <path d={arc2} />
      </g>
      <g fill="none" stroke={ink} strokeWidth="1.45" strokeLinecap="round">
        <path d={arc} />
        <path d={arc2} />
      </g>
    </g>
  );

  const cross = (x: number) => `M${x - 1.7} 13.9l3.4 3.4M${x + 1.7} 13.9l-3.4 3.4`;
  const xs = (
    <g className="eyes-x">
      <g
        fill="none"
        stroke={c.dark}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity=".3"
        transform="translate(0,.7)"
      >
        <path d={cross(11)} />
        <path d={cross(21)} />
      </g>
      <g fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round">
        <path d={cross(11)} />
        <path d={cross(21)} />
      </g>
    </g>
  );

  const line = (x: number) => `M${x - 2.6} 15.8h5.2`;
  const closed = (
    <g className="eyes-closed">
      <g
        fill="none"
        stroke={c.dark}
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity=".3"
        transform="translate(0,.7)"
      >
        <path d={line(11)} />
        <path d={line(21)} />
      </g>
      <g fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round">
        <path d={line(11)} />
        <path d={line(21)} />
      </g>
    </g>
  );

  const cheeks = (
    <g className="cheeks">
      <circle cx="7.7" cy="17.6" r="1.85" fill={blush} />
      <circle cx="24.3" cy="17.6" r="1.85" fill={blush} />
    </g>
  );

  return (
    <>
      <g className="eyes-open">{open}</g>
      {happy}
      {xs}
      {closed}
      {cheeks}
    </>
  );
}

/** 软糖小球的身体（照搬样例页 FACES.clay.body） */
function clayBody(tone: MascotTone) {
  return (
    <>
      <circle cx="16" cy="15" r="12.8" fill={`url(#${defsId(tone, "face")})`} />
      <circle cx="16" cy="15" r="12.8" fill={`url(#${defsId(tone, "ao")})`} />
      <ellipse
        cx="12.6"
        cy="7.8"
        rx="8.2"
        ry="4.4"
        fill={`url(#${defsId(tone, "sheen")})`}
        opacity=".55"
      />
      {/* 底边一圈反光，把球"托"起来（宽窄两笔，照搬样例） */}
      <path
        d="M25.9 21.3A12.1 12.1 0 0 1 19.6 26.4"
        fill="none"
        stroke="#fff"
        strokeWidth="2.8"
        strokeLinecap="round"
        opacity=".22"
      />
      <path
        d="M25.9 21.3A12.1 12.1 0 0 1 19.6 26.4"
        fill="none"
        stroke="#fff"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity=".5"
      />
    </>
  );
}

/** 由工具调用 id 稳定导出眨眼相位（0–3）：多实例相位错开，且 SSR / 客户端一致 */
export function mascotPhaseOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h + id.charCodeAt(i) * (i + 7)) % 4;
  }
  return h;
}

export interface SubagentMascotProps {
  /** 种类（决定色调：knowledge 靛蓝 / research 青绿） */
  kind: SubagentKind;
  /** 状态（眼形与动效） */
  mood: SubagentMood;
  /** 尺寸 px（默认 22，展开 / 收起保持不变） */
  size?: number;
  /** 眨眼相位 0–3（mascotPhaseOf(tc.id)；0 不加 data-phase） */
  phase?: number;
  /**
   * 轮廓描边的颜色：多个吉祥物叠放时用来把相邻的球分开（贴着球轮廓的一圈，
   * 画在落地投影后面）。球只占画布的 80%，不能用外层圆底当描边——那会比球大一圈，
   * 叠放时盖住旁边那个球的边。不传就不画，单个吉祥物的样子不变。
   */
  outline?: string;
}

export const SubagentMascot = memo(function SubagentMascot({
  kind,
  mood,
  size = 22,
  phase = 0,
  outline,
}: SubagentMascotProps) {
  const tone: MascotTone = kind === "research" ? "teal" : "indigo";
  const moodClass =
    mood === "working" ? undefined : `subagent-mascot--${mood}`;
  const g = CLAY_GROUND;
  return (
    <span
      className={cn("subagent-mascot", moodClass)}
      data-phase={phase > 0 ? phase : undefined}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32">
        {/* 叠放时的分隔描边：贴着球（r=12.8）向外约 1px，画在自己的落地投影后面 */}
        {outline ? <circle cx="16" cy="15" r="14.2" fill={outline} /> : null}
        {/* 落地投影画在动画组外面：不跟着眨眼 / 弹跳动 */}
        <ellipse
          cx="16"
          cy="29.4"
          rx={g.rx}
          ry={g.ry}
          fill={`url(#${defsId(tone, "ground")})`}
        />
        <g>
          {clayBody(tone)}
          {eyesOf(tone)}
        </g>
      </svg>
    </span>
  );
});
