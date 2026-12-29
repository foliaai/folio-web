# Web · 只读管理、直查和委托展示

[返回 RFC-001](https://github.com/foliaai/folio-aks-server/blob/dev/docs/proposals/RFC-001-knowledge-mcp/README.md) · [实测与待验项](https://github.com/foliaai/folio-aks-server/blob/dev/docs/proposals/RFC-001-knowledge-mcp/00_shared/07_local_validation.md)

设计中的代码片段用于说明方案，行号以提案时的代码为准。当前实现见 [MCP 管理接口](../../../lib/api/mcp.ts)、[知识工具展示](../../../components/agent/subagent/knowledgeToolDisplay.ts)和[聊天事件处理](../../../lib/hooks/useAgentChat.ts)。

[接口](https://github.com/foliaai/folio-aks-server/blob/dev/docs/proposals/RFC-001-knowledge-mcp/00_shared/01_protocol.md) · [时序](https://github.com/foliaai/folio-aks-server/blob/dev/docs/proposals/RFC-001-knowledge-mcp/00_shared/02_data_flow.md) · [验收](02_testing_and_acceptance.md)

**范围**：保持 Next.js App Router、严格 TS、现有 Tailwind 和 shadcn/ui；复用原管理页和 WS 事件，既不新建聊天界面也不改变路由判断。前端不存授权凭证、不决定调用顺序、不做答案审核。

## 1. 只读内置项

```tsx
// CURRENT CODE — app/skills/page.tsx:341-345 — DO NOT MODIFY HERE
// McpServerList receives a single global canManage={mcpCanManage}.
```

```ts
// Proposed: components/mcp/presenters.ts, after extending McpServer
import type { McpServer } from "@/lib/api/mcp";

export const canManageServer = (
  admin: boolean,
  server: Pick<McpServer, "builtin" | "read_only">,
): boolean => admin && !server.builtin && !server.read_only;
```

| 文件 | 变更 |
| --- | --- |
| `lib/api/mcp.ts` | `McpServer` 新增可选 `builtin?: boolean; read_only?: boolean`。列表与详情增加可选参数，只有管理页显式请求 `include_builtin=true`。旧服务无字段按外部服务处理 |
| `app/skills/page.tsx` | 全局 `mcpCanManage` 继续控制新增外部服务；打开编辑器前再次判断具体服务，不能仅隐藏按钮 |
| `components/mcp/McpServerList.tsx`、`McpServerDetail.tsx` | 显示“Folio 知识库 · 内置 · 只读”、状态和工具数，说明“查询范围跟随当前对话的知识库设置”；无地址、凭证、测试、删除、编辑、刷新、总开关或单工具开关。异常时展示“暂不可用”，不要把不可用说成未授权 |
| `components/agent/slash/useSlashCatalog.ts` | 保持默认旧列表，另过滤 `builtin`，不要将第一方资料变成 `mcp://`，避免与 `kb://` 重复。已有技能、MCP、文件和知识引用各走原入口 |

## 2. 聊天与历史

`components/agent/AgentChatPanel.tsx` 先精确识别六个预留全名，复用 `components/agent/subagent/knowledgeToolDisplay.ts` 中文动词映射，再回落 `formatMcpToolName`；本地化名称不决定一种调用是否为子任务。直接操作显示普通工具行，例如“列出知识库文件”，无后台卡；委托沿用可展开卡，仅主消息作为正式答案。`lib/hooks/useAgentChat.ts` 继续按调用 ID 更新，`turn.done` 不终止其他后台卡。严格模式状态仅含脱敏阶段，不通过调试、参数弹窗或历史显示审核草稿。

文件/目录元数据沿用 `components/knowledge/CitationChip.tsx` 的两种 `source_type`，正文按 `[cN]` 映射。无文件时展示目录信息，不伪造跳转目标；页码只转换一次。历史加载使用 `segments/tool_calls/citations`，`lib/agent-subagent.ts` 保持子任务跨轮定位，不根据工具显示名称创建第二张卡。主动停止、用户插话、刷新后只显示服务端确认的正式正文和来源。

桌面与移动验证：键盘可访问详情与来源，状态有文本而非仅颜色，长文件名和窄屏不挤出操作区；收窄服务的权限不影响外部服务可操作性。不改站点视觉体系或另建样式文件。
