"use client";

/**
 * McpServerEditor — 添加 / 编辑 MCP 服务
 *
 * 表单分四块：基本信息、连接方式、认证与变量、超时与启用。保存前可以先「测试连接」：
 * 服务端按表单里的配置真实连一次并列出工具，连不上时把原因带回来（本地 stdio 服务
 * 还会带上进程的输出末尾）。测试通过后可以取消勾选不想开放的工具，保存后它们默认停用。
 *
 * 密钥（请求头、环境变量的值）只提交不回显：编辑时已保存的密钥只显示名称，
 * 留空表示保持原值，删掉一行表示删除。
 */

import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Cable, CheckCircle2, Eye, EyeOff, Globe, Loader2, Plug, Save, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  testMcpServer,
  type McpSecretEntry,
  type McpServer,
  type McpServerUpsertPayload,
  type McpTool,
  type McpTransport,
} from "@/lib/api/mcp";
import { TRANSPORT_OPTIONS } from "@/components/mcp/presenters";
import { ToggleSwitch } from "@/components/mcp/ToggleSwitch";

interface FormState {
  name: string;
  display_name: string;
  description: string;
  transport: McpTransport;
  url: string;
  command: string;
  /** 每行一个参数 */
  argsText: string;
  headers: McpSecretEntry[];
  env: McpSecretEntry[];
  timeout_ms: number;
  enabled: boolean;
}

interface McpServerEditorProps {
  /** 编辑时的服务名；为空表示添加 */
  editName?: string;
  /** 编辑时的服务端视图：地址已脱敏，密钥只有名称 */
  initial?: McpServer;
  /** disabledTools：测试连接后取消勾选的工具，保存后默认停用 */
  onSave: (payload: McpServerUpsertPayload, disabledTools: string[]) => Promise<void>;
  onCancel: () => void;
}

const EMPTY_ROW: McpSecretEntry = { name: "", value: "" };
const NAME_PATTERN = /^[a-z][a-z0-9_-]{0,39}$/;
const TIMEOUT_OPTIONS = [
  { value: 5000, label: "5 秒" },
  { value: 10000, label: "10 秒" },
  { value: 30000, label: "30 秒（默认）" },
  { value: 60000, label: "60 秒" },
  { value: 120000, label: "2 分钟" },
  { value: 300000, label: "5 分钟" },
];

// 输入框在 768px 以下用 16px：更小的话手机浏览器会在聚焦时自动放大页面
const INPUT_CLASS =
  "w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-base text-foreground placeholder-gray-400 transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-hidden md:text-xs";
const INVALID_CLASS = "border-red-400 focus:border-red-500 focus:ring-red-200";
// 输入类控件的通用高度：768px 以下 40px 起（触控友好），桌面 36px
const CONTROL_CLASS = "min-h-10 md:min-h-9";

function initialForm(initial?: McpServer): FormState {
  if (!initial) {
    return {
      name: "",
      display_name: "",
      description: "",
      transport: "streamable_http",
      url: "",
      command: "",
      argsText: "",
      headers: [EMPTY_ROW],
      env: [EMPTY_ROW],
      timeout_ms: 30000,
      enabled: true,
    };
  }
  const savedRows = (entries: { name: string }[]) => [...entries.map((entry) => ({ name: entry.name, value: "" })), EMPTY_ROW];
  return {
    name: initial.name,
    display_name: initial.display_name === initial.name ? "" : initial.display_name,
    description: initial.description,
    transport: initial.transport,
    // 已保存的地址不回显：它回来时已经脱敏，原样提交会把真实地址覆盖掉。留空即保持不变
    url: "",
    command: initial.command,
    argsText: initial.args.join("\n"),
    headers: initial.transport === "stdio" ? [EMPTY_ROW] : savedRows(initial.headers),
    env: initial.transport === "stdio" ? savedRows(initial.env) : [EMPTY_ROW],
    timeout_ms: initial.timeout_ms,
    enabled: initial.enabled,
  };
}

function cleanRows(rows: McpSecretEntry[]): McpSecretEntry[] {
  return rows
    .filter((row) => row.name.trim() || row.value)
    .map((row) => ({ name: row.name.trim(), value: row.value }));
}

function buildPayload(form: FormState): McpServerUpsertPayload {
  const remote = form.transport !== "stdio";
  return {
    name: form.name.trim(),
    display_name: form.display_name.trim(),
    description: form.description.trim(),
    transport: form.transport,
    url: remote ? form.url.trim() : "",
    command: remote ? "" : form.command.trim(),
    args: remote ? [] : form.argsText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
    headers: remote ? cleanRows(form.headers) : [],
    env: remote ? [] : cleanRows(form.env),
    timeout_ms: form.timeout_ms,
    enabled: form.enabled,
  };
}

function validate(form: FormState, options: { editing: boolean; hasSavedUrl: boolean }): Record<string, string> {
  const errors: Record<string, string> = {};
  const remote = form.transport !== "stdio";

  if (!NAME_PATTERN.test(form.name.trim())) {
    errors.name = "以小写字母开头，只能包含小写字母、数字、中划线和下划线，最长 40 个字符";
  }

  if (remote) {
    const url = form.url.trim();
    if (!url && !(options.editing && options.hasSavedUrl)) {
      errors.url = "请填写 MCP 端点地址";
    } else if (url && !/^https?:\/\/\S+$/i.test(url)) {
      errors.url = "地址必须以 http:// 或 https:// 开头，且不能包含空格";
    }
    if (form.headers.some((row) => !row.name.trim() && row.value)) {
      errors.headers = "有一行填了值但没填名称";
    }
  } else {
    const command = form.command.trim();
    if (!command) {
      errors.command = "请填写启动命令，例如 npx、uvx、python";
    } else if (/\s/.test(command)) {
      errors.command = "这里只能填一个可执行文件名或路径；参数填在「参数」里，环境变量填在「环境变量」里";
    }
    if (form.env.some((row) => !row.name.trim() && row.value)) {
      errors.env = "有一行填了值但没填名称";
    }
  }
  return errors;
}

export function McpServerEditor({ editName, initial, onSave, onCancel }: McpServerEditorProps) {
  const [form, setForm] = useState<FormState>(() => initialForm(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showValues, setShowValues] = useState(false);

  // 测试连接：结果只对测试时的那份表单有效，表单一改就作废
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testedTools, setTestedTools] = useState<McpTool[] | null>(null);
  const [disabledTools, setDisabledTools] = useState<string[]>([]);
  const formVersion = useRef(0);

  const editing = Boolean(editName);
  const remote = form.transport !== "stdio";

  const patch = (changes: Partial<FormState>) => {
    formVersion.current += 1;
    setForm((prev) => ({ ...prev, ...changes }));
    setTestedTools(null);
    setTestError(null);
    setDisabledTools([]);
  };

  const updateRow = (key: "headers" | "env", index: number, changes: Partial<McpSecretEntry>) => {
    patch({
      [key]: withTrailingRow(
        form[key].map((row, i) => (i === index ? { ...row, ...changes } : row))
      ),
    } as Partial<FormState>);
  };

  const removeRow = (key: "headers" | "env", index: number) => {
    patch({ [key]: withTrailingRow(form[key].filter((_, i) => i !== index)) } as Partial<FormState>);
  };

  const runValidation = (): boolean => {
    const found = validate(form, { editing, hasSavedUrl: Boolean(initial?.url) });
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const handleTest = async () => {
    if (!runValidation()) return;
    const version = formVersion.current;
    setTesting(true);
    setTestError(null);
    try {
      const tools = await testMcpServer(buildPayload(form));
      if (formVersion.current !== version) return;
      setTestedTools(Array.isArray(tools) ? tools : []);
      setDisabledTools([]);
    } catch (e: unknown) {
      if (formVersion.current !== version) return;
      setTestError(e instanceof Error ? e.message : "测试连接失败");
      setTestedTools(null);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!runValidation()) return;
    setSaveError(null);
    setSaving(true);
    try {
      await onSave(buildPayload(form), testedTools ? disabledTools : []);
    } catch (e: unknown) {
      setSaveError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const secretRows = remote ? form.headers : form.env;
  const secretKey = remote ? "headers" : "env";
  const savedNames = new Set((remote ? initial?.headers ?? [] : initial?.env ?? []).map((entry) => entry.name));

  return (
    <div className="min-h-screen bg-gray-50/50 pb-16">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <button
          type="button"
          onClick={onCancel}
          className="mb-5 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-medium text-muted shadow-xs transition-colors hover:bg-gray-50 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>返回列表</span>
        </button>

        <div className="space-y-6 rounded-3xl border border-gray-200/90 bg-white p-5 shadow-xs sm:p-8">
          {/* 标题与操作 */}
          <div className="flex flex-col gap-4 border-b border-gray-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Plug className="h-5 w-5 shrink-0 text-primary-deep" />
                <h1 className="text-xl font-bold break-all text-foreground">
                  {editing ? `编辑 MCP 服务：${editName}` : "添加 MCP 服务"}
                </h1>
              </div>
              <p className="mt-1 text-xs text-muted">
                保存时会按这里的配置真实连接一次，连不上就不会保存。
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-gray-50 max-md:min-h-11 sm:flex-none sm:py-2"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || testing}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-primary-light disabled:opacity-50 max-md:min-h-11 sm:flex-none sm:py-2"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{saving ? "正在连接并保存…" : editing ? "保存" : "添加"}</span>
              </button>
            </div>
          </div>

          {saveError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed break-words whitespace-pre-line text-red-600"
            >
              {saveError}
            </div>
          ) : null}

          {/* 一、基本信息 */}
          <section className="space-y-4">
            <SectionTitle index={1} title="基本信息" />
            <Field label="标识" htmlFor="mcp-name" error={errors.name} hint="创建后不可修改；对话里的工具会以它为前缀（mcp_标识__工具名）">
              <input
                id="mcp-name"
                type="text"
                value={form.name}
                disabled={editing}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="例如 github、company-wiki"
                autoComplete="off"
                spellCheck={false}
                className={cn(INPUT_CLASS, CONTROL_CLASS, "font-mono", errors.name && INVALID_CLASS, editing && "bg-gray-50 text-muted")}
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="显示名称" htmlFor="mcp-display-name" hint="留空则使用标识">
                <input
                  id="mcp-display-name"
                  type="text"
                  value={form.display_name}
                  onChange={(e) => patch({ display_name: e.target.value })}
                  placeholder="例如 GitHub"
                  maxLength={128}
                  className={INPUT_CLASS}
                />
              </Field>
              <Field label="描述" htmlFor="mcp-description" hint="给使用者看的说明">
                <input
                  id="mcp-description"
                  type="text"
                  value={form.description}
                  onChange={(e) => patch({ description: e.target.value })}
                  placeholder="这个服务能做什么"
                  maxLength={1024}
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
          </section>

          {/* 二、连接方式 */}
          <section className="space-y-4">
            <SectionTitle index={2} title="连接方式" />
            <div role="radiogroup" aria-label="传输方式" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TRANSPORT_OPTIONS.map((option) => {
                const active = form.transport === option.id;
                const Icon = option.id === "stdio" ? Cable : Globe;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => patch({ transport: option.id })}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
                      active
                        ? "border-primary bg-primary/5 shadow-xs"
                        : "border-gray-200 bg-white hover:border-primary/40"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary-deep" : "text-muted")} />
                    <span className="min-w-0">
                      <span className={cn("block text-xs font-semibold", active ? "text-primary-deep" : "text-foreground")}>
                        {option.label}
                      </span>
                      <span className="block text-[11px] text-muted">{option.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {remote ? (
              <>
                <Field
                  label="MCP 端点地址"
                  htmlFor="mcp-url"
                  error={errors.url}
                  hint={
                    editing && initial?.url
                      ? `已保存：${initial.url}。留空保持不变；要换地址就直接填新的`
                      : "服务提供方给出的 MCP 地址，通常以 /mcp 或 /sse 结尾"
                  }
                >
                  <input
                    id="mcp-url"
                    type="url"
                    value={form.url}
                    onChange={(e) => patch({ url: e.target.value })}
                    placeholder={editing && initial?.url ? "留空保持已保存的地址" : "https://example.com/mcp"}
                    autoComplete="off"
                    spellCheck={false}
                    className={cn(INPUT_CLASS, CONTROL_CLASS, "font-mono", errors.url && INVALID_CLASS)}
                  />
                </Field>
                <p className="text-[11px] leading-relaxed text-muted">
                  地址里如果带密钥（查询参数），保存后显示时会被遮盖；也可以把密钥放到下面的请求头里。
                </p>
              </>
            ) : (
              <>
                <Field
                  label="启动命令"
                  htmlFor="mcp-command"
                  error={errors.command}
                  hint="一个可执行文件名或路径，不经过 shell"
                >
                  <input
                    id="mcp-command"
                    type="text"
                    value={form.command}
                    onChange={(e) => patch({ command: e.target.value })}
                    placeholder="npx"
                    autoComplete="off"
                    spellCheck={false}
                    className={cn(INPUT_CLASS, CONTROL_CLASS, "font-mono", errors.command && INVALID_CLASS)}
                  />
                </Field>
                <Field label="参数" htmlFor="mcp-args" hint="每行一个，按顺序传给命令">
                  <textarea
                    id="mcp-args"
                    value={form.argsText}
                    onChange={(e) => patch({ argsText: e.target.value })}
                    placeholder={"-y\n@modelcontextprotocol/server-everything"}
                    rows={3}
                    spellCheck={false}
                    className={cn(INPUT_CLASS, CONTROL_CLASS, "resize-y font-mono leading-relaxed")}
                  />
                </Field>
                <Notice>
                  本地服务会在服务器上以低权限用户运行，拿不到本系统的任何凭证。用 npx 或 uvx
                  启动的服务，第一次运行要下载依赖：服务器需要能访问对应的包仓库，或者在这里的环境变量里配置镜像源
                  （例如 npm_config_registry）。
                </Notice>
              </>
            )}
          </section>

          {/* 三、认证与变量 */}
          <section className="space-y-3">
            <SectionTitle
              index={3}
              title={remote ? "请求头" : "环境变量"}
              hint={
                remote
                  ? "随每次请求发送，常用来放认证信息（如 Authorization、X-API-Key）。"
                  : "启动命令时注入的环境变量，密钥一律填在这里，不要写进参数。"
              }
            />
            <div className="space-y-2">
              <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_2rem] gap-2 px-0.5 text-[11px] text-muted-subtle sm:grid">
                <span>名称</span>
                <span>值</span>
                <span />
              </div>
              {secretRows.map((row, index) => {
                const isSaved = editing && savedNames.has(row.name);
                return (
                  <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_2.25rem] items-center gap-2">
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => updateRow(secretKey, index, { name: e.target.value })}
                      placeholder={remote ? "Authorization" : "API_TOKEN"}
                      aria-label={`${remote ? "请求头" : "环境变量"}名称`}
                      autoComplete="off"
                      spellCheck={false}
                      className={cn(INPUT_CLASS, CONTROL_CLASS, "font-mono")}
                    />
                    <input
                      type={showValues ? "text" : "password"}
                      value={row.value}
                      onChange={(e) => updateRow(secretKey, index, { value: e.target.value })}
                      placeholder={isSaved ? "已保存，留空保持不变" : "值"}
                      aria-label={`${remote ? "请求头" : "环境变量"}值`}
                      autoComplete="new-password"
                      spellCheck={false}
                      className={cn(INPUT_CLASS, CONTROL_CLASS, "font-mono")}
                    />
                    <button
                      type="button"
                      onClick={() => removeRow(secretKey, index)}
                      aria-label="删除这一行"
                      title="删除这一行"
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-red-50 hover:text-red-600 md:h-9 md:w-9"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] leading-relaxed text-muted">
                值只提交不回显。编辑时留空保持原值，删掉一行即删除已保存的值。
              </p>
              <button
                type="button"
                onClick={() => setShowValues((v) => !v)}
                aria-pressed={showValues}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted transition-colors hover:bg-gray-100 hover:text-foreground"
              >
                {showValues ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showValues ? "隐藏值" : "显示值"}
              </button>
            </div>
            {errors[secretKey] ? (
              <p role="alert" className="text-[11px] text-red-600">
                {errors[secretKey]}
              </p>
            ) : null}
          </section>

          {/* 四、超时与启用 */}
          <section className="space-y-4">
            <SectionTitle index={4} title="超时与启用" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="单次调用超时"
                htmlFor="mcp-timeout"
                hint={remote ? "超过这个时间本次调用按失败处理" : "工具执行时间的上限；进程的启动时间另算，最长 60 秒"}
              >
                <select
                  id="mcp-timeout"
                  value={form.timeout_ms}
                  onChange={(e) => patch({ timeout_ms: Number(e.target.value) })}
                  className={cn(INPUT_CLASS, CONTROL_CLASS, "cursor-pointer")}
                >
                  {TIMEOUT_OPTIONS.some((option) => option.value === form.timeout_ms) ? null : (
                    <option value={form.timeout_ms}>{form.timeout_ms} 毫秒</option>
                  )}
                  {TIMEOUT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
              <div>
                <span className="block text-xs font-semibold text-foreground">保存后立即启用</span>
                <p className="mt-0.5 text-[11px] text-muted">启用后，它的工具对首页与知识库的所有用户可见。</p>
                <div className="-ml-2 mt-1">
                  <ToggleSwitch
                    checked={form.enabled}
                    onChange={(next) => patch({ enabled: next })}
                    label="保存后立即启用"
                  />
                  <span className="ml-1 text-xs text-muted">{form.enabled ? "启用" : "暂不启用"}</span>
                </div>
              </div>
            </div>
          </section>

          {/* 测试连接 */}
          <section className="space-y-3 border-t border-gray-100 pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-foreground">测试连接</h2>
                <p className="mt-0.5 text-[11px] text-muted">
                  用上面填写的配置真实连接一次。本地服务第一次启动可能要等依赖下载完。
                </p>
              </div>
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || saving}
                className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-gray-50 disabled:opacity-50 sm:w-auto sm:shrink-0"
              >
                {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                <span>{testing ? "正在连接…" : "测试连接"}</span>
              </button>
            </div>

            {testError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed break-words whitespace-pre-line text-red-600"
              >
                <span className="font-semibold">连接失败：</span>
                {testError}
              </div>
            ) : null}

            {testedTools ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-deep">
                  <CheckCircle2 className="h-4 w-4" />
                  连接成功，发现 {testedTools.length} 个工具
                </p>
                {testedTools.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-muted">这个服务没有上报任何工具，保存后对话里不会出现新工具。</p>
                ) : (
                  <>
                    <p className="mt-1 text-[11px] text-muted">
                      取消勾选的工具在保存后默认停用，之后可以在详情页逐个开启。
                    </p>
                    <ul className="mt-1 divide-y divide-emerald-200/70">
                      {testedTools.map((tool) => {
                        const checked = !disabledTools.includes(tool.name);
                        return (
                          <li key={tool.name}>
                            <label className="flex cursor-pointer items-start gap-2.5 py-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setDisabledTools((prev) =>
                                    checked ? [...prev, tool.name] : prev.filter((name) => name !== tool.name)
                                  )
                                }
                                aria-label={`开放工具 ${tool.name}`}
                                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                              />
                              <span className="min-w-0">
                                <span className="block font-mono text-xs break-all text-foreground">{tool.name}</span>
                                <span className="block text-[11px] leading-relaxed break-words text-muted">
                                  {tool.description || tool.title || "（没有说明）"}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 小件
// ---------------------------------------------------------------------------

/** 末尾始终留一个空行供填写；删到空时也保留一行 */
function withTrailingRow(rows: McpSecretEntry[]): McpSecretEntry[] {
  const next = rows.length === 0 ? [EMPTY_ROW] : rows.slice();
  const last = next[next.length - 1];
  if (last.name || last.value) next.push(EMPTY_ROW);
  return next;
}

function SectionTitle({ index, title, hint }: { index: number; title: string; hint?: string }) {
  return (
    <div>
      <h2 className="text-sm font-bold text-foreground">
        <span className="mr-1.5 text-muted-subtle">{index}.</span>
        {title}
      </h2>
      {hint ? <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{hint}</p> : null}
    </div>
  );
}

function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-foreground">
        {label}
      </label>
      {hint ? <p className="mt-0.5 text-[11px] leading-relaxed break-words text-muted">{hint}</p> : null}
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p role="alert" className="mt-1 text-[11px] text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-[11px] leading-relaxed text-muted">
      {children}
    </p>
  );
}
