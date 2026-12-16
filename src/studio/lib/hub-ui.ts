/** Small DOM helpers for the Brand Hub pages (no framework, no dialogs). */

type Attrs = Record<string, string | number | boolean | null | undefined | EventListener> & { class?: string };
type Child = Node | string | number | null | undefined | false | Child[];

/** Create an element. Attributes starting with "on" become event listeners; true booleans set the attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'value' && 'value' in el) (el as any).value = String(v);
    else if (k === 'checked' && 'checked' in el) (el as any).checked = Boolean(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

let uid = 0;
export const nextId = (p = 'hub') => `${p}-${++uid}`;

/**
 * Replace `host`'s content with an inline confirm ("Delete x?" [Delete] [Cancel]).
 * Restores the previous content on cancel. Focus moves to Cancel so Enter does not delete by accident.
 */
export function inlineConfirm(host: HTMLElement, message: string, yesLabel: string, onYes: () => Promise<void> | void) {
  const previous = [...host.childNodes];
  const restore = () => { host.replaceChildren(...previous); (previous.find((n) => n instanceof HTMLElement) as HTMLElement | undefined)?.focus?.(); };
  const err = h('span', { class: 'err', role: 'alert' });
  const yes = h('button', { type: 'button', class: 'danger', onclick: async () => {
    yes.disabled = true;
    try { await onYes(); } catch (e) { err.textContent = (e as Error).message; yes.disabled = false; }
  } }, yesLabel);
  const no = h('button', { type: 'button', class: 'secondary', onclick: restore }, 'Cancel');
  host.replaceChildren(h('span', { class: 'hub-confirm' }, h('span', {}, message), yes, no, err));
  no.focus();
}

export const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export const fmtDims = (w?: number, h?: number) => (w && h ? `${w} × ${h}` : 'size unknown');
