"use client";

/**
 * 「@」可选的文件清单：会话工作区的文件 + 还没进工作区列表的待发送上传。
 *
 * 首页面板（AgentChatPanel）里已经有一份待发送上传（输入框上方的附件），这里把它并进来：
 * 新对话还没有会话、文件在临时区时，工作区列表是空的，这时能 @ 的只有它们。
 * 「@」菜单（AtFileMenu）和加号菜单的「文件」区用的是同一份。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listAgentSessionFiles, type AgentWorkspaceFile } from "@/lib/api/agent-chat";

/** 还没随消息发出的上传；还没有文件 ID 的（上传中）不在这份清单里 */
export interface PendingMentionFile {
  fileId: string | null;
  name: string;
  kind: "file" | "image";
  size: number;
  status: "uploading" | "parsing" | "ready" | "failed";
  error?: string;
}

interface Options {
  sessionId: string | null;
  pending: readonly PendingMentionFile[];
  /** 外部刷新信号（上传完成 / 解析结束）：变了就重新拉工作区列表 */
  refreshSignal?: number;
}

export interface MentionableFiles {
  /** 工作区文件在前、还没进工作区的待发送上传在后；工作区还没加载到时是空数组 */
  files: AgentWorkspaceFile[];
  /** 工作区列表首次加载中 */
  loading: boolean;
  /** 工作区列表拉取失败（保留上次拿到的清单） */
  error: boolean;
  /** 重新拉工作区列表 */
  refresh: () => void;
}

export function useMentionableFiles({
  sessionId,
  pending,
  refreshSignal = 0,
}: Options): MentionableFiles {
  const [sessionFiles, setSessionFiles] = useState<AgentWorkspaceFile[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // 只认最后一次请求的结果：切会话、连续刷新时旧请求晚到不能盖掉新的
  const seq = useRef(0);

  const refresh = useCallback(() => {
    const sid = sessionId;
    const mine = ++seq.current;
    if (!sid) {
      setSessionFiles([]);
      setLoading(false);
      setError(false);
      return;
    }
    setLoading(true);
    listAgentSessionFiles(sid)
      .then((items) => {
        if (mine !== seq.current) return;
        setSessionFiles(items);
        setLoading(false);
        setError(false);
      })
      .catch(() => {
        if (mine !== seq.current) return;
        // 失败时留着上次拿到的清单
        setSessionFiles((prev) => prev ?? []);
        setLoading(false);
        setError(true);
      });
  }, [sessionId]);

  // 换会话（含首次挂载）：清掉旧清单重新拉
  useEffect(() => {
    setSessionFiles(null);
    refresh();
  }, [refresh]);

  // 上传完成 / 解析结束：后台刷新，当次仍用旧清单
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (refreshSignal > 0) refreshRef.current();
  }, [refreshSignal]);

  const files = useMemo(() => {
    const listed = sessionFiles ?? [];
    const seen = new Set(listed.map((f) => f.file_id));
    const extra: AgentWorkspaceFile[] = [];
    for (const p of pending) {
      if (!p.fileId || seen.has(p.fileId)) continue;
      seen.add(p.fileId);
      extra.push({
        file_id: p.fileId,
        session_id: sessionId,
        kind: p.kind,
        origin: "upload",
        name: p.name,
        mime: "",
        size: p.size,
        parse_status:
          p.status === "ready" ? "ready" : p.status === "failed" ? "failed" : "parsing",
        parse_error: p.error,
      });
    }
    return [...listed, ...extra];
  }, [sessionFiles, pending, sessionId]);

  return { files, loading, error, refresh };
}
