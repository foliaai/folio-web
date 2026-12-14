/**
 * 复制文本到剪贴板的统一出口。
 *
 * navigator.clipboard 只在安全上下文（HTTPS、localhost）里存在；用 http://IP 访问的环境
 * （JP）里它是 undefined，直接调用会抛 TypeError，按钮看起来就是"点了没反应"。
 * 所以：Clipboard API 可用就用它；不可用或写失败时退回 execCommand("copy")（不要求安全
 * 上下文）。两种都不行才 reject，调用方照旧只处理成功分支。
 */

/** 页面上原先的选区和焦点：退回方案要借一个临时 textarea，用完还原 */
function copyWithExecCommand(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const selection = window.getSelection();
    const ranges = selection
      ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange())
      : [];
    const active = document.activeElement;

    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    // 固定在视口左上角而不是移出屏幕：iOS 上移出屏幕的元素选不中，fixed 也防止页面滚走
    el.style.position = "fixed";
    el.style.top = "0";
    el.style.left = "0";
    el.style.opacity = "0";
    document.body.appendChild(el);

    if (/ipad|iphone|ipod/i.test(navigator.userAgent)) {
      // iOS Safari：只读的 textarea 选不中，要临时改成可编辑再手动圈选
      el.contentEditable = "true";
      el.readOnly = false;
      const range = document.createRange();
      range.selectNodeContents(el);
      selection?.removeAllRanges();
      selection?.addRange(range);
      el.setSelectionRange(0, text.length);
    } else {
      el.select();
      el.setSelectionRange(0, text.length);
    }

    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }

    document.body.removeChild(el);
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
    selection?.removeAllRanges();
    ranges.forEach((range) => selection?.addRange(range));

    if (ok) resolve();
    else reject(new Error('execCommand("copy") 返回失败'));
  });
}

export function copyText(text: string): Promise<void> {
  const writeText = navigator.clipboard?.writeText?.bind(navigator.clipboard);
  // 没有 Clipboard API 时留在点击事件的同步调用栈里直接走回退，保住用户手势（execCommand 需要它）
  if (!writeText) return copyWithExecCommand(text);
  return writeText(text).catch(() => copyWithExecCommand(text));
}
