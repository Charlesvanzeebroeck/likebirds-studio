/**
 * Visual picker for an image <select>: thumbnails instead of file names. The select stays the
 * source of truth (hidden); clicking a tile sets its value and fires `change`, so the page's own
 * logic is untouched. Re-syncs when the select's options or value change.
 */
import { resolveAsset, type Manifest } from '../../lib/assets-core';

const pretty = (v: string) => v.replace(/^(bird|photo|texture|portrait|cover|floorplan)-/, '').replace(/-/g, ' ');

export function tilePicker(sel: HTMLSelectElement, getManifest: () => Manifest) {
  const wrap = document.createElement('div');
  wrap.className = 'tile-picker';
  const search = document.createElement('input');
  search.type = 'search'; search.className = 'tpl-img-search';
  const grid = document.createElement('div');
  grid.className = 'tpl-images'; grid.setAttribute('role', 'group');
  const label = sel.id ? document.querySelector<HTMLLabelElement>(`label[for="${sel.id}"]`) : null;
  if (label) grid.setAttribute('aria-label', label.textContent ?? '');
  const name = document.createElement('span');
  name.className = 'tpl-img-name';
  label?.append(name);
  sel.hidden = true;
  sel.after(wrap);
  wrap.append(search, grid);

  const build = () => {
    const m = getManifest();
    const opts = [...sel.options].filter((o) => o.value !== '__ph');
    grid.replaceChildren(...opts.map((o) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tpl-img';
      const title = o.value ? pretty(o.value) : o.text;
      b.title = title; b.dataset.search = title.toLowerCase(); b.setAttribute('aria-label', title);
      const a = o.value ? resolveAsset(o.value, m) : undefined;
      if (a) b.style.backgroundImage = `url("/assets/${a.file}?v=${a.updatedAt}")`;
      else { b.classList.add('tpl-img--none'); b.textContent = o.value ? title : 'None'; }
      b.dataset.value = o.value;
      b.addEventListener('click', () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); mark(); });
      return b;
    }));
    search.hidden = opts.length <= 12;
    search.placeholder = `Search ${opts.length - 1} images`;
    mark();
  };
  const mark = () => {
    for (const b of grid.querySelectorAll<HTMLElement>('.tpl-img')) b.setAttribute('aria-pressed', String(b.dataset.value === sel.value));
    name.textContent = sel.value && sel.value !== '__ph' ? pretty(sel.value) : 'None';
  };
  search.addEventListener('input', () => {
    const v = search.value.trim().toLowerCase();
    for (const b of grid.querySelectorAll<HTMLElement>('.tpl-img')) b.hidden = !!v && !(b.dataset.search ?? '').includes(v);
  });
  sel.addEventListener('change', mark);
  new MutationObserver(build).observe(sel, { childList: true });
  build();
  return { refresh: build };
}
