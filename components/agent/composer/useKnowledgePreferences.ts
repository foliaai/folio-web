import { useCallback, useRef, useState } from "react";
import { knowledgePreferences, type KnowledgeChange, type KnowledgePreferences } from "@/lib/api/agent-chat";

export const useKnowledgePreferences = () => {
  const [prefs, setPrefs] = useState<KnowledgePreferences>({ favorites: [], recent: [], groups: [] });
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const queue = useRef(Promise.resolve());

  // Serialize reads and edits so a slow initial GET can't undo a newer star or saved group.
  const update = useCallback((change?: KnowledgeChange) => {
    if (change) setSaving(true);
    const request = queue.current.then(async () => {
      try {
        const next = await knowledgePreferences(change);
        setPrefs(next);
        setError(false);
        return true;
      } catch {
        setError(true);
        return false;
      } finally {
        if (change) setSaving(false);
      }
    });
    queue.current = request.then(() => undefined);
    return request;
  }, []);
  const remember = (ids: string[]) => {
    if (ids.length) void update({ action: "recent", ids: Array.from(new Set(ids)).slice(0, 10) });
  };
  return { prefs, saving, error, update, remember };
};
