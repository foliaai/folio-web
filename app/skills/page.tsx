"use client";

/**
 * /skills — 技能与 MCP 服务管理页面
 *
 * 页首用分段切换在「技能」与「MCP 服务」之间切换：两者由同一个服务提供、同属一个管理域。
 * 技能：集市列表始终在底层；点击卡片弹出放大预览，创建/编辑走独立编辑器。
 * MCP 服务：列表 → 详情（含逐个工具的启停），添加/编辑走独立编辑器。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchSkills,
  fetchSkillDetail,
  createSkill,
  updateSkill,
  setSkillEnabled,
  deleteSkill,
  uploadSkillCover,
  deleteSkillCover,
  type SkillDescriptor,
  type SkillDetail,
} from "@/lib/api/skills";
import {
  createMcpServer,
  fetchMcpServers,
  setMcpServerEnabled,
  setMcpToolEnabled,
  updateMcpServer,
  type McpServer,
  type McpServerUpsertPayload,
} from "@/lib/api/mcp";
import { SectionTabs, type SkillsSection } from "@/components/skills/SectionTabs";
import type { SkillEditorSavePayload } from "@/components/skills/SkillEditor";
import { SkillList } from "@/components/skills/SkillList";
import { SkillDetail as SkillDetailComponent } from "@/components/skills/SkillDetail";
import { SkillEditor } from "@/components/skills/SkillEditor";
import { McpServerList } from "@/components/mcp/McpServerList";
import { McpServerDetail } from "@/components/mcp/McpServerDetail";
import { McpServerEditor } from "@/components/mcp/McpServerEditor";
import { canManageServer } from "@/components/mcp/presenters";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { useAuth } from "@/components/auth/AuthProvider";

type View = "list" | "create" | "edit";
type McpView = "list" | "create" | "edit" | "detail";

export default function SkillsPage() {
  const { isAuthenticated } = useAuth();
  const [section, setSection] = useState<SkillsSection>("skills");
  const [view, setView] = useState<View>("list");
  const [skills, setSkills] = useState<SkillDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentName, setCurrentName] = useState<string | null>(null);
  const [detail, setDetail] = useState<SkillDetail | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  // ---- MCP 服务 ----
  const [mcpView, setMcpView] = useState<McpView>("list");
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  const [mcpCanManage, setMcpCanManage] = useState(false);
  const [mcpLoading, setMcpLoading] = useState(true);
  const [mcpError, setMcpError] = useState<string | null>(null);
  // 详情页与编辑器的对象；添加时为 null
  const [mcpCurrent, setMcpCurrent] = useState<McpServer | null>(null);
  const mcpLoaded = useRef(false);
  // 登录后跳回的地址：带上分区参数，登录前在「MCP 服务」里，回来还落在那里
  const [nextPath, setNextPath] = useState("/skills");
  const pageRef = useRef<HTMLDivElement>(null);

  // 每次切换视图回到顶部：详情页比一屏长，带着上一个视图的滚动位置进来会让人以为内容没变。
  // 页面在外层布局的滚动容器里滚动，所以沿祖先把已滚动的都归零
  useEffect(() => {
    window.scrollTo(0, 0);
    for (let node = pageRef.current?.parentElement; node; node = node.parentElement) {
      if (node.scrollTop > 0) node.scrollTop = 0;
    }
  }, [section, view, mcpView]);

  // ?section=mcp 直达「MCP 服务」：书签、从别处链接过来、登录跳回，都能落到正确的分区。
  // 在 effect 里读地址栏，避免服务端渲染与客户端首帧不一致
  useEffect(() => {
    setNextPath(window.location.pathname + window.location.search);
    if (new URLSearchParams(window.location.search).get("section") === "mcp") setSection("mcp");
  }, []);

  // 加载技能列表。silent 用于启停后刷新，避免整页骨架闪一下。
  const loadSkills = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSkills();
      setSkills(data);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "加载技能列表失败，请确认 skill-service 已启动";
      setLoadError(message);
      console.error("加载技能列表失败:", e);
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    void loadSkills();
  }, [loadSkills, isAuthenticated]);

  // 加载 MCP 服务列表。切到该分区时加载；已经加载过就静默刷新，不再闪骨架
  const loadMcpServers = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setMcpLoading(true);
    setMcpError(null);
    try {
      const data = await fetchMcpServers(true);
      setMcpServers(data.servers);
      setMcpCanManage(data.can_manage);
      mcpLoaded.current = true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "加载 MCP 服务列表失败";
      setMcpError(message);
      console.error("加载 MCP 服务列表失败:", e);
    } finally {
      if (!opts?.silent) setMcpLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || section !== "mcp") return;
    void loadMcpServers({ silent: mcpLoaded.current });
  }, [loadMcpServers, isAuthenticated, section]);

  const handleSectionChange = useCallback((next: SkillsSection) => {
    setSection(next);
    // 地址栏跟着分区走：刷新、分享链接都停留在当前分区
    const url = new URL(window.location.href);
    if (next === "mcp") url.searchParams.set("section", "mcp");
    else url.searchParams.delete("section");
    window.history.replaceState(window.history.state, "", url);
    // 切换分区时关掉另一侧打开的预览与编辑器，回来时从列表开始
    setLoadError(null);
    setPreviewOpen(false);
    setDetail(null);
    setCurrentName(null);
    setMcpCurrent(null);
    if (next === "skills") {
      setMcpView("list");
      setView("list");
    }
  }, []);

  const backToMcpList = useCallback(() => {
    setMcpView("list");
    setMcpCurrent(null);
  }, []);

  // 查看详情：列表不卸载，弹出放大卡片预览
  const handleView = useCallback(async (name: string) => {
    setCurrentName(name);
    setPreviewOpen(true);
    setDetail(null);
    setDetailLoading(true);
    try {
      const data = await fetchSkillDetail(name);
      setDetail(data);
    } catch (e) {
      console.error("加载技能详情失败:", e);
      setPreviewOpen(false);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // 启停：先改本地状态，再静默对齐服务端，避免整表卸载闪烁
  const handleToggle = useCallback(
    async (name: string, enabled: boolean) => {
      setSkills((prev) =>
        prev.map((s) => (s.name === name ? { ...s, enabled } : s))
      );
      try {
        await setSkillEnabled(name, enabled);
        await loadSkills({ silent: true });
      } catch (e) {
        setSkills((prev) =>
          prev.map((s) => (s.name === name ? { ...s, enabled: !enabled } : s))
        );
        console.error("启停失败:", e);
      }
    },
    [loadSkills]
  );

  // 删除
  const handleDelete = useCallback(
    async (name: string) => {
      try {
        await deleteSkill(name);
        await loadSkills({ silent: true });
      } catch (e) {
        console.error("删除失败:", e);
      }
    },
    [loadSkills]
  );

  // 创建
  const handleCreate = useCallback(() => {
    setCurrentName(null);
    setView("create");
  }, []);

  // 编辑
  const handleEdit = useCallback((name: string) => {
    setCurrentName(name);
    setPreviewOpen(false);
    setView("edit");
  }, []);

  // 保存（创建或编辑）
  const handleSave = useCallback(
    async ({ body, coverFile, removeCover }: SkillEditorSavePayload) => {
      const saved =
        view === "edit" && currentName
          ? await updateSkill(currentName, body)
          : await createSkill(body);

      if (coverFile) {
        await uploadSkillCover(saved.name, coverFile);
      } else if (removeCover) {
        await deleteSkillCover(saved.name);
      }

      setView("list");
      await loadSkills();
    },
    [view, currentName, loadSkills]
  );

  const handleClosePreview = useCallback(() => {
    setPreviewOpen(false);
    setDetail(null);
    setCurrentName(null);
  }, []);

  // 返回列表（关闭编辑器）
  const handleBack = useCallback(() => {
    setView("list");
    setPreviewOpen(false);
    setDetail(null);
    setCurrentName(null);
  }, []);

  // MCP 启停：先改本地状态，失败则回滚并把原因抛给列表显示
  const handleMcpToggle = useCallback(
    async (name: string, enabled: boolean) => {
      const current = mcpServers.find((s) => s.name === name);
      if (!current || !canManageServer(mcpCanManage, current)) return;
      setMcpServers((prev) => prev.map((s) => (s.name === name ? { ...s, enabled } : s)));
      try {
        await setMcpServerEnabled(name, enabled);
        await loadMcpServers({ silent: true });
      } catch (e) {
        setMcpServers((prev) => prev.map((s) => (s.name === name ? { ...s, enabled: !enabled } : s)));
        throw e;
      }
    },
    [loadMcpServers, mcpServers, mcpCanManage]
  );

  // MCP 保存：服务端会先真实连接一次。测试连接时取消勾选的工具，保存后逐个停用
  const handleMcpSave = useCallback(
    async (payload: McpServerUpsertPayload, disabledTools: string[]) => {
      const editing = mcpView === "edit" ? mcpCurrent : null;
      const saved = editing ? await updateMcpServer(editing.name, payload) : await createMcpServer(payload);
      for (const tool of disabledTools) {
        try {
          await setMcpToolEnabled(saved.server.name, tool, false);
        } catch (e) {
          console.error(`停用工具 ${tool} 失败（可在详情页手动停用）:`, e);
        }
      }
      await loadMcpServers({ silent: true });
      setMcpCurrent(saved.server);
      setMcpView("detail");
    },
    [mcpView, mcpCurrent, loadMcpServers]
  );

  const sectionTabs = <SectionTabs value={section} onChange={handleSectionChange} />;

  return (
    <RequireAuth
      featureLabel="技能与 MCP 服务"
      title="登录以查看技能与 MCP 服务"
      description="技能的创建、编辑与启停会绑定到你的账号；MCP 服务由管理员维护。登录后才能查看与使用。"
      nextPath={nextPath}
    >
      <div ref={pageRef} className="min-h-screen bg-gray-50">
      {section === "skills" && loadError ? (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {loadError}
        </div>
      ) : null}
      {section === "skills" ? (
        <>
          {view !== "create" && view !== "edit" ? (
            <SkillList
              skills={skills}
              loading={loading}
              onView={handleView}
              onToggle={handleToggle}
              onDelete={handleDelete}
              onCreate={handleCreate}
              headerTabs={sectionTabs}
            />
          ) : null}

          {previewOpen ? (
            <SkillDetailComponent
              skill={detail}
              loading={detailLoading}
              onBack={handleClosePreview}
              onEdit={detail?.descriptor.deletable ? handleEdit : undefined}
            />
          ) : null}

          {view === "create" && (
            <SkillEditor onSave={handleSave} onCancel={handleBack} />
          )}

          {view === "edit" && detail && (
            <SkillEditor
              editName={currentName ?? undefined}
              initialBody={detail.body}
              initialCoverUrl={detail.descriptor.cover_url}
              onSave={handleSave}
              onCancel={handleBack}
            />
          )}
        </>
      ) : mcpView === "list" ? (
        <McpServerList
          servers={mcpServers}
          loading={mcpLoading}
          error={mcpError}
          canManage={mcpCanManage}
          headerTabs={sectionTabs}
          onView={(name) => {
            setMcpCurrent(mcpServers.find((server) => server.name === name) ?? null);
            setMcpView("detail");
          }}
          onToggle={handleMcpToggle}
          onCreate={() => {
            setMcpCurrent(null);
            setMcpView("create");
          }}
          onRetry={() => void loadMcpServers()}
        />
      ) : mcpView === "detail" && mcpCurrent ? (
        <McpServerDetail
          name={mcpCurrent.name}
          canManage={mcpCanManage}
          onBack={backToMcpList}
          onEdit={(server) => {
            if (!canManageServer(mcpCanManage, server)) return;
            setMcpCurrent(server);
            setMcpView("edit");
          }}
          onChanged={() => void loadMcpServers({ silent: true })}
        />
      ) : mcpView === "create" || mcpView === "edit" ? (
        <McpServerEditor
          key={mcpView === "edit" ? `edit:${mcpCurrent?.name ?? ""}` : "create"}
          editName={mcpView === "edit" ? mcpCurrent?.name : undefined}
          initial={mcpView === "edit" ? mcpCurrent ?? undefined : undefined}
          onSave={handleMcpSave}
          onCancel={backToMcpList}
        />
      ) : null}
      </div>
    </RequireAuth>
  );
}
