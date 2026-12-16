/**
 * Turns short selects in tool panels into segmented buttons (Charles's studio pattern, `.s-seg`).
 * The select stays in the DOM (hidden) and keeps being the source of truth: buttons set its value and
 * dispatch `change`, and programmatic option changes are mirrored back.
 */
function enhance(sel: HTMLSelectElement) {
  if (sel.dataset.seg === 'off' || sel.dataset.segDone) return;
  const opts = [...sel.options];
  const fits = opts.length >= 2 && opts.length <= 5 && opts.every((o) => o.text.length <= 18);
  if (!fits && sel.dataset.seg !== 'on') return;
  sel.dataset.segDone = '1';
  const seg = document.createElement('div');
  seg.className = 's-seg studio-seg';
  seg.setAttribute('role', 'group');
  const label = sel.id ? document.querySelector(`label[for="${sel.id}"]`)?.textContent?.trim() : '';
  if (label) seg.setAttribute('aria-label', label);
  const render = () => {
    seg.replaceChildren(...[...sel.options].map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.text.replace(/\s*\(.*\)$/, '');
      b.title = o.text;
      b.disabled = o.disabled || sel.disabled;
      b.setAttribute('aria-pressed', String(o.value === sel.value));
      b.addEventListener('click', () => {
        if (sel.value === o.value) return;
        sel.value = o.value;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        sync();
      });
      return b;
    }));
  };
  const sync = () => seg.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(sel.options[i]?.value === sel.value)));
  render();
  sel.addEventListener('change', sync);
  sel.addEventListener('lb:seg-sync', sync);
  new MutationObserver(render).observe(sel, { childList: true, subtree: true, attributes: true });
  sel.hidden = true;
  sel.after(seg);
}

function scan(root: ParentNode = document) {
  root.querySelectorAll<HTMLSelectElement>('.studio-tool__controls select').forEach(enhance);
}
scan();
new MutationObserver(() => scan()).observe(document.body, { childList: true, subtree: true });
// Programmatic `sel.value = x` doesn't fire events: mirror it to the buttons.
const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!;
Object.defineProperty(HTMLSelectElement.prototype, 'value', {
  get() { return desc.get!.call(this); },
  set(v) { desc.set!.call(this, v); if ((this as HTMLSelectElement).dataset.segDone) (this as HTMLSelectElement).dispatchEvent(new Event('lb:seg-sync')); },
});
