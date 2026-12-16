/** Client side of /hub/directions: activate, duplicate, rename, delete (inline confirm). */
import { getTokens, putTokens, setActiveDirection, toast } from './client';
import { h, inlineConfirm } from './hub-ui';
import { slugify } from './hub-image';

const root = document.querySelector<HTMLElement>('[data-hub-directions]')!;

async function mutate(fn: (t: any) => void) {
  const t = await getTokens();
  fn(t);
  await putTokens(t);
}

root.querySelectorAll<HTMLElement>('[data-dir]').forEach((row) => {
  const id = row.dataset.dir!;
  const err = row.querySelector<HTMLElement>('[data-err]')!;
  const fail = (e: unknown) => { err.textContent = (e as Error).message; };

  row.querySelector('[data-activate]')?.addEventListener('click', async () => {
    try { await setActiveDirection(id); toast(`Active direction: ${id}`); } catch (e) { fail(e); }
  });

  const renameBtn = row.querySelector<HTMLButtonElement>('[data-rename]')!;
  const host = row.querySelector<HTMLElement>('[data-rename-host]')!;
  renameBtn.addEventListener('click', () => {
    if (host.firstChild) { host.replaceChildren(); renameBtn.setAttribute('aria-expanded', 'false'); return; }
    const current = row.querySelector('[data-label]')!.textContent ?? '';
    const input = h('input', { type: 'text', value: current, 'aria-label': `New label for ${id}` });
    const form = h('form', { class: 'row', style: 'margin-top:6px' }, input, h('button', { type: 'submit' }, 'Save label'),
      h('button', { type: 'button', class: 'secondary', onclick: () => { host.replaceChildren(); renameBtn.setAttribute('aria-expanded', 'false'); renameBtn.focus(); } }, 'Cancel'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const label = input.value.trim();
      if (!label) { err.textContent = 'Label is required'; return; }
      try { await mutate((t) => { t.directions[id].label = label; }); toast(`Renamed to ${label}`); } catch (e2) { fail(e2); }
    });
    host.replaceChildren(form);
    renameBtn.setAttribute('aria-expanded', 'true');
    input.focus();
    input.select();
  });

  const delHost = row.querySelector<HTMLElement>('[data-del-host]')!;
  row.querySelector<HTMLButtonElement>('[data-delete]')!.addEventListener('click', () => {
    if (id === root.dataset.active) return;
    inlineConfirm(delHost, `Delete direction ${id}?`, 'Delete', async () => {
      await mutate((t) => {
        if (t.meta.activeDirection === id) throw new Error('The active direction cannot be deleted');
        delete t.directions[id];
      });
      toast(`Deleted ${id}`);
    });
  });
});

// Create by duplicating
const form = root.querySelector<HTMLFormElement>('[data-create]')!;
const cErr = form.querySelector<HTMLElement>('[data-create-err]')!;
const idIn = form.querySelector<HTMLInputElement>('[name=id]')!;
const labelIn = form.querySelector<HTMLInputElement>('[name=label]')!;
let idTouched = false;
idIn.addEventListener('input', () => (idTouched = true));
labelIn.addEventListener('input', () => { if (!idTouched) idIn.value = slugify(labelIn.value).replace(/\./g, '-'); });
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  cErr.textContent = '';
  const id = slugify(idIn.value).replace(/\./g, '-');
  const label = labelIn.value.trim();
  const from = form.querySelector<HTMLSelectElement>('[name=from]')!.value;
  const activate = form.querySelector<HTMLInputElement>('[name=activate]')!.checked;
  if (!label) { cErr.textContent = 'Label is required'; labelIn.focus(); return; }
  if (!id) { cErr.textContent = 'Id is required'; idIn.focus(); return; }
  try {
    await mutate((t) => {
      if (t.directions[id]) throw new Error(`A direction "${id}" already exists`);
      const copy = structuredClone(t.directions[from]);
      copy.label = label;
      copy.status = 'draft';
      delete copy.note;
      t.directions[id] = copy;
      if (activate) t.meta.activeDirection = id;
    });
    toast(`Created ${label}`);
    form.reset();
    idTouched = false;
  } catch (err) { cErr.textContent = (err as Error).message; }
});

// The page is rendered from generated tokens: reload when tokens.json changes.
window.addEventListener('lb:tokens-updated', () => location.reload());
