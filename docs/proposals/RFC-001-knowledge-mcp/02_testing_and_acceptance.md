# Web · 验收与测试先行

[返回 RFC-001](https://github.com/foliaai/folio-aks-server/blob/dev/docs/proposals/RFC-001-knowledge-mcp/README.md) · [实测与待验项](https://github.com/foliaai/folio-aks-server/blob/dev/docs/proposals/RFC-001-knowledge-mcp/00_shared/07_local_validation.md)

以下是验收标准与测试草案，不是测试结果。

[设计](01_design.md) · [跨系统](https://github.com/foliaai/folio-aks-server/blob/dev/docs/proposals/RFC-001-knowledge-mcp/00_shared/05_acceptance_overview.md)。`package.json` 当前无 test 脚本；优先使用 Node 内置 `node:test` 配合支持 TS 类型擦除的 Node 版本测试纯函数，浏览器测试结合已授权的本地测试账号。不得假设已有 Jest、Vitest 或 Playwright 工程。

| ID | 优先级 | Given | When | Then |
| --- | --- | --- | --- | --- |
| AC-WEB-001 | P0 | 管理员、普通用户、旧服务 | 加载列表与详情 | 内置服务只读，管理员仍能改外部服务 |
| AC-WEB-002 | P0 | 同一登录态查看管理页和 `/` 菜单 | 获取清单 | 内置项只在管理页出现，不重复插入 MCP 引用 |
| AC-WEB-003 | P0 | 直查、委托、审核失败及历史夹具 | WS 完成、刷新和重连 | 工具行和卡片不混；正文、来源与历史一致；失败无草稿 |
| AC-WEB-004 | P1 | 320px 和 1440px 视口 | 键盘访问详情和来源，后台汇报时插话 | 无横向溢出、重复正式消息或状态丢失 |
| AC-WEB-005 | P0 | 思考、核对、审核与段落流 | 首帧、重置、完成及刷新 | 无固定思考占位；清除未完成段及旧引用，工具轨迹不变；实时与回放推理统计一致 |
| AC-WEB-006 | P0 | 交错的思考、旁白和工具 | 对比 WS 与 `trace` 回放并注入迟到帧 | 段顺序与引用一致，正式正文只出现一次，已完成消息拒绝迟到增量 |
| AC-WEB-007 | P0 | 旁白引用与后续回答 | 切换到下一段思考、工具或正文 | 来源保留在原段，下一段不继承 |
| AC-WEB-008 | P1 | 并行工具、长参数、逆序完成 | 按真实 ID 查看实时与回放参数 | 内容可解析、完整且不串行 |

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { canManageServer } from "../components/mcp/presenters.ts";
import { filterMentionable } from "../lib/mcp-visibility.ts";

test("AC-WEB-001: builtin remains read-only", () => {
  assert.equal(canManageServer(true, {builtin: true}), false);
  assert.equal(canManageServer(true, {}), true);
  assert.equal(canManageServer(false, {}), false);
});

test("AC-WEB-002: one knowledge entry", () => {
  const items = [{name: "folio_knowledge", builtin: true}, {name: "parts"}];
  assert.deepEqual(filterMentionable(items), [{name: "parts"}]);
});
```

纯函数若现有 presenters 有运行时别名依赖，统一放 `lib/mcp-visibility.ts` 并调整导入；测试用 `.mts` 在应用 TS 构建外执行，不修改产品依赖来适配文档样例。以下为拟议浏览器验收驱动片段，依赖联调阶段提供的页面夹具，不表示已有该脚本：

```python
import pytest

@pytest.mark.ac("AC-WEB-003")
async def test_replay(page_fixture):
    live = await page_fixture.run_cases("direct", "task", "strict-rejected")
    assert live == await page_fixture.reload_and_capture()
    assert live.task_cards == 1 and "DRAFT_FACT" not in live.text

@pytest.mark.ac("AC-WEB-004")
@pytest.mark.parametrize("width", [320, 1440])
async def test_access(page_fixture, width):
    result = await page_fixture.keyboard_flow_with_followup(width)
    assert result.source_reachable and result.overflow_px == 0
    assert result.unique_messages == result.message_count
```

运行类型检查与现有构建；另测旧后端忽略 `include_builtin`、离线状态、长文件名、空目录、断线重连、`stop` 和 `subagent.stop`。用浏览器事件与 REST 历史核对，截图不能证明来源合法。
