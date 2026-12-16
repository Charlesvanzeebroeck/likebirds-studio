/** Client side of /hub/design-system: motion preset demos, ink threshold demo, token editor. */
import './hub-tokens';
import { preset, bezier, stepped, reducedMotion, type PresetId } from '../../design-system/motion';
import { cssVar } from './client';
import { inkAlpha, parseColor } from './hub-image';

// --- Motion presets ---------------------------------------------------------
const reducedBox = document.querySelector<HTMLInputElement>('#motion-reduced');
if (reducedBox && reducedMotion()) reducedBox.checked = true;

document.querySelectorAll<HTMLElement>('[data-preset]').forEach((row) => {
  const id = row.dataset.preset as PresetId;
  const el = row.querySelector<HTMLElement>('[data-el]');
  const btn = row.querySelector<HTMLButtonElement>('[data-play]');
  if (!el || !btn) return;
  let raf = 0;
  const apply = (p: number) => {
    switch (id) {
      case 'perch-and-snap': el.style.transform = `translateY(${(1 - p) * -110}px)`; break;
      case 'library-slip-pull': el.style.transform = `translateY(${(1 - p) * 70}px)`; break;
      case 'making-room': el.style.flexBasis = `${p * 64}px`; break;
      case 'intaglio-ink-bite': el.style.opacity = String(0.06 + p * 0.94); break;
      case 'daylight-drift': el.style.left = `${-40 + p * 140}%`; break;
    }
  };
  btn.addEventListener('click', () => {
    cancelAnimationFrame(raf);
    const pr = preset(id);
    const reduced = reducedBox?.checked ?? false;
    if (reduced) {
      // Reduced-motion fallbacks as described in the preset.
      el.style.transition = 'none';
      apply(1);
      if (id === 'library-slip-pull') {
        el.style.opacity = '0';
        requestAnimationFrame(() => { el.style.transition = `opacity ${pr.durationMs}ms linear`; el.style.opacity = '1'; });
      } else if (id === 'perch-and-snap' || id === 'intaglio-ink-bite') {
        el.style.visibility = 'hidden';
        requestAnimationFrame(() => (el.style.visibility = ''));
      } else if (id === 'daylight-drift') {
        el.style.left = '30%';
      }
      return;
    }
    el.style.transition = 'none';
    el.style.visibility = '';
    if (id !== 'intaglio-ink-bite') el.style.opacity = '1';
    const ease = bezier(pr.easingCss);
    const start = performance.now();
    btn.textContent = 'Playing…';
    const tick = (now: number) => {
      const raw = Math.min(1, (now - start) / pr.durationMs);
      apply(ease(stepped(raw, pr.fps, pr.durationMs)));
      if (raw < 1) raf = requestAnimationFrame(tick);
      else btn.textContent = 'Play';
    };
    apply(0);
    raf = requestAnimationFrame(tick);
  });
});

// --- Ink threshold demo -----------------------------------------------------
const demo = document.querySelector<HTMLElement>('[data-ink-demo]');
if (demo) {
  const canvas = demo.querySelector('canvas')!;
  const range = demo.querySelector<HTMLInputElement>('#ink-thr')!;
  const out = demo.querySelector('output')!;
  const img = new Image();
  img.src = demo.dataset.src!;
  img.onload = () => {
    const scale = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const src = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const draw = () => {
      const copy = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
      const ink = parseColor(cssVar('--lb-ink-color')) ?? undefined;
      inkAlpha(copy.data, Number(range.value), 0.08, ink);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.putImageData(copy, 0, 0);
      out.textContent = Number(range.value).toFixed(2);
    };
    range.addEventListener('input', draw);
    draw();
  };
}
