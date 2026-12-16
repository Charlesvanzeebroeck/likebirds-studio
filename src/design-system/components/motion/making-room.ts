/**
 * "Making Room at the Table" motion preset as a FLIP helper.
 *
 *   makeRoom(container, () => { container.insertBefore(newCard, ref); });
 *
 * Records where the container's children are, runs the DOM change, then slides every
 * neighbour from its old place to its new one; new children take their seat with a
 * short fade-up. Duration and easing come from --lb-preset-making-room-duration /
 * --lb-preset-making-room-easing (MotionVars.astro, or inline overrides in Tool 3),
 * falling back to the token preset. Reduced motion (OS setting, or
 * `data-reduced-motion` on <html>): the layout changes instantly.
 */
import { preset } from '../../motion';

export function motionReduced(doc: Document = document) {
  const win = doc.defaultView ?? window;
  return doc.documentElement.hasAttribute('data-reduced-motion') || win.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Duration (ms) and CSS easing of a preset, as currently set on the document. */
export function presetTiming(id: 'making-room' | 'library-slip-pull', doc: Document = document) {
  const win = doc.defaultView ?? window;
  const cs = win.getComputedStyle(doc.documentElement);
  const p = preset(id);
  const d = parseFloat(cs.getPropertyValue(`--lb-preset-${id}-duration`));
  const e = cs.getPropertyValue(`--lb-preset-${id}-easing`).trim();
  return { duration: Number.isFinite(d) ? d : p.durationMs, easing: e || p.easingCss };
}

export function makeRoom(container: Element, change: () => void): Animation[] {
  const doc = container.ownerDocument;
  const before = new Map<Element, DOMRect>();
  for (const el of Array.from(container.children)) before.set(el, el.getBoundingClientRect());
  change();
  if (motionReduced(doc)) return [];
  const { duration, easing } = presetTiming('making-room', doc);
  const rise = parseFloat((doc.defaultView ?? window).getComputedStyle(doc.documentElement).getPropertyValue('--lb-space-4')) || 0;
  const anims: Animation[] = [];
  for (const el of Array.from(container.children)) {
    const after = el.getBoundingClientRect();
    const prev = before.get(el);
    if (!prev) {
      anims.push(el.animate([{ opacity: 0, transform: `translateY(${rise}px)` }, { opacity: 1, transform: 'none' }], { duration, easing, fill: 'backwards' }));
      continue;
    }
    const dx = prev.left - after.left;
    const dy = prev.top - after.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    anims.push(el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration, easing }));
  }
  return anims;
}
