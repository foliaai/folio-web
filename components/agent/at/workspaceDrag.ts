/**
 * 从工作区把文件 / 分组拖进输入框：拖拽数据的读写。
 *
 * 做法照 ZCode：工作区行可以拖，拖拽数据里放一个自定义类型（这份引用项本身）和一份 text/plain
 * （引用写法）——拖到输入框上变成 pill，拖到别处粘下来的是引用的文字。原生拖放只有鼠标设备有，
 * 触屏走行尾「⋯」打开的右键菜单里的「添加到聊天」。
 */

import type { DragEvent } from "react";
import type { AgentWorkspaceFile } from "@/lib/api/agent-chat";
import {
  WORKSPACE_GROUPS,
  atMentionTextOf,
  groupOf,
  type AtGroupItem,
  type AtItem,
  type WorkspaceGroupKey,
} from "./atFiles";

/** 拖拽数据里的自定义类型：有它就说明拖的是工作区的文件 / 分组 */
export const WORKSPACE_DRAG_MIME = "application/x-folio-workspace-file";

/** 开始拖一个工作区项时放进拖拽数据 */
export function setWorkspaceDrag(e: DragEvent, item: AtItem): void {
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData(WORKSPACE_DRAG_MIME, JSON.stringify(item));
  e.dataTransfer.setData("text/plain", atMentionTextOf(item));
}

/** 这次拖的是不是工作区的文件 / 分组（拖动过程中读不到数据本身，只能看类型） */
export function isWorkspaceDrag(e: DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes(WORKSPACE_DRAG_MIME);
}

/** 松开时取出拖的那一项；数据不是本应用放的返回 null */
export function workspaceDragItem(e: DragEvent): AtItem | null {
  try {
    const raw = e.dataTransfer.getData(WORKSPACE_DRAG_MIME);
    const data: unknown = raw ? JSON.parse(raw) : null;
    if (!data || typeof data !== "object") return null;
    const d = data as Record<string, unknown>;
    const file = d.file as Partial<AgentWorkspaceFile> | undefined;
    if (d.type === "file" && file && typeof file.file_id === "string" && typeof file.name === "string") {
      return { type: "file", key: `file:${file.file_id}`, file: file as AgentWorkspaceFile };
    }
    if (d.type === "folder" && (d.group === "upload" || d.group === "agent")) {
      const group = d.group as WorkspaceGroupKey;
      return {
        type: "folder",
        key: `folder:${group}`,
        group,
        label: WORKSPACE_GROUPS.find((g) => g.key === group)?.label ?? group,
        count: Number(d.count) || 0,
      };
    }
  } catch {
    /* 数据坏了：当没有 */
  }
  return null;
}

/** 工作区里一个分组的引用项（拖拽、「添加到聊天」用）；分组里没有文件时返回 null */
export function groupAtItem(
  files: readonly AgentWorkspaceFile[] | null,
  group: WorkspaceGroupKey,
): AtGroupItem | null {
  const count = (files ?? []).filter((f) => groupOf(f) === group).length;
  if (count === 0) return null;
  return {
    type: "folder",
    key: `folder:${group}`,
    group,
    label: WORKSPACE_GROUPS.find((g) => g.key === group)?.label ?? group,
    count,
  };
}
