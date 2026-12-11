/**
 * 对话输入框的草稿：没发出去的文字按会话存在 localStorage 里，刷新、切走再回来还在。
 *
 * 做法照 ZCode——它的输入框草稿也是按会话各存一份（还没发过消息的「新对话」单独算一份），
 * 文字只剩空白就不存。一个会话一个键；首页对话（AgentComposer）和知识库对话
 * （MentionComposer）各用各的前缀。存取都在输入框里做（每次内容变化存一次），
 * 外面只在「新对话」变成正式会话、删除会话时动它。
 *
 * 存什么由各家的输入框自己定：首页存序列化后的全文（引用写成
 * [$名字](skill://…) / [@名字](file://…) / [@名字](folder://…)，与发出去的是同一份文字），
 * 知识库存分段结构（见 MentionComposer）。
 */

/** 还没有会话时首页草稿的归属：点了「新对话」、首条消息还没发出去 */
export const NEW_SESSION_DRAFT = "__new__";

/** 这个会话的草稿存在哪：没有会话就是「新对话」那一份 */
export function draftScopeOf(sessionId: string | null): string {
  return sessionId ?? NEW_SESSION_DRAFT;
}

export function agentDraftKey(scope: string): string {
  return `agent-chat-draft-v1:${scope}`;
}

export function knowledgeDraftKey(sessionId: string): string {
  return `knowledge-chat-draft-v1:${sessionId}`;
}

/** 读一份草稿；没有（或 localStorage 不可用）返回空串 */
export function loadDraft(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** 存一份草稿：只剩空白就不算草稿，存着的删掉。存不下（配额满 / 隐私模式）不影响输入；没有键（会话还没定下来）不存 */
export function saveDraft(key: string | null, text: string): void {
  if (!key) return;
  try {
    if (text.trim()) window.localStorage.setItem(key, text);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** 把一份草稿挪到另一个键下（「新对话」发出去首条消息、有了会话 ID 之后） */
export function moveDraft(fromKey: string, toKey: string): void {
  if (fromKey === toKey) return;
  const text = loadDraft(fromKey);
  saveDraft(fromKey, "");
  saveDraft(toKey, text);
}
