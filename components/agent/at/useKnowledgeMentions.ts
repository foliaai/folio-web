import { useEffect, useState } from "react";
import type { KnowledgeScope } from "@/lib/agent-chat-types";
import type { KnowledgePreferences } from "@/lib/api/agent-chat";
import { searchKnowledgeAssets, type KnowledgeAsset } from "@/lib/api/knowledge";
import type { KnowledgeKind, Mention } from "@/lib/mentions";

export interface KnowledgeItem {
  type: KnowledgeKind | "kb_group";
  key: string;
  label: string;
  detail: string;
  mentions: Mention[];
}

interface Results {
  key: string;
  assets: KnowledgeAsset[];
  error?: boolean;
}

export const useKnowledgeMentions = (
  query: string | null, scope: KnowledgeScope | null, names: Map<string, string>, prefs: KnowledgePreferences,
) => {
  const [results, setResults] = useState<Results | null>(null);
  const ids = scope?.mode === "selected" ? scope.knowledge_base_ids : undefined;
  const key = query === null || !scope || scope.mode === "off" ? null : JSON.stringify([query, ids]);
  useEffect(() => {
    if (key === null || query === null) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void searchKnowledgeAssets(query, ids ?? [], controller.signal)
        .then((assets) => {
          if (!controller.signal.aborted) setResults({ key, assets });
        }).catch(() => {
          if (!controller.signal.aborted) setResults({ key, assets: [], error: true });
        });
    }, 160);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [key, query, ids]);

  const items: KnowledgeItem[] = [];
  if (key === null) return { items, loading: false, error: false };
  const q = (query ?? "").trim().toLowerCase();
  const allowed = (id: string) => names.has(id) && (!ids || ids.includes(id));
  const library = (id: string): Mention => ({ kind: "kb", name: id, label: names.get(id)! });
  for (const group of prefs.groups) {
    if (group.ids.length > 20 || !group.ids.every(allowed) || !group.name.toLowerCase().includes(q)) continue;
    items.push({ type: "kb_group", key: `group:${group.name}`, label: group.name,
      detail: `组合 · ${group.ids.length} 个库`, mentions: group.ids.map(library) });
  }
  for (const [id, label] of names) {
    if (!allowed(id) || !label.toLowerCase().includes(q)) continue;
    items.push({ type: "kb", key: `kb:${id}`, label, detail: "知识库", mentions: [library(id)] });
  }
  if (results?.key === key) {
    for (const asset of results.assets) {
      if (!allowed(asset.kb_id)) continue;
      const type = asset.kind === "file" ? "kb_file" : "kb_folder";
      const name = `${asset.kb_id}/${asset.kind}/${asset.id}`;
      const detail = asset.parent ? `${asset.kb_name} / ${asset.parent}` : asset.kb_name;
      items.push({ type, key: `kb:${name}`, label: asset.label, detail,
        mentions: [{ kind: type, name, label: asset.label }] });
    }
  }
  return { items, loading: results?.key !== key, error: results?.key === key && !!results.error };
};
