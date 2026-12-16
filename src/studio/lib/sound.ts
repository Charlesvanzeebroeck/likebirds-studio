/**
 * Birdsong punctuation for the motion tools.
 * Curated short clips (public/assets/sounds/manifest.json), one-shot markers snapped to
 * motion keyframes, soft/medium/heavy intensity. Muted by default; everything works muted.
 * The same markers render to an offline mix for video export when sound is enabled.
 */
import { h } from './hub-ui';

export type SoundIntensity = 'soft' | 'medium' | 'heavy';
export type SoundClip = {
  id: string; title: string; intensity: SoundIntensity; file: string; durationMs: number;
  credit: string; license: string; source: string; note?: string;
};
export type SoundManifest = { updatedAt: number; clips: SoundClip[] };
export type SoundMarker = { id: string; atMs: number; clipId: string; intensity: SoundIntensity };

export const INTENSITY_GAIN: Record<SoundIntensity, number> = { soft: 0.38, medium: 0.62, heavy: 0.9 };
const INTENSITY_LABEL: Record<SoundIntensity, string> = { soft: 'Soft', medium: 'Medium', heavy: 'Heavy' };

export async function fetchSounds(): Promise<SoundManifest> {
  const res = await fetch(`/assets/sounds/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) return { updatedAt: 0, clips: [] };
  return res.json();
}

const clipUrl = (c: SoundClip, m: SoundManifest) => `/assets/${c.file}?v=${m.updatedAt}`;
let uid = 0;
const newMarkerId = () => `sm-${Date.now().toString(36)}-${++uid}`;

export type SoundPanelOptions = {
  host: HTMLElement;
  storageKey: string;
  getTime: () => number;
  getDuration: () => number;
  snap: (ms: number) => number;
  seek?: (ms: number) => void;
  defaults: () => SoundMarker[];
  onMute?: (muted: boolean) => void;
};

export class SoundPanel {
  private o: SoundPanelOptions;
  private manifest: SoundManifest = { updatedAt: 0, clips: [] };
  private markers: SoundMarker[] = [];
  private enabled = false;
  private intensity: SoundIntensity = 'medium';
  private clipId = '';
  private lastMs: number | null = null;
  private playing: HTMLAudioElement[] = [];
  private decoded = new Map<string, AudioBuffer>();
  private root!: HTMLElement;
  private list!: HTMLElement;
  private enableBox!: HTMLInputElement;
  private stateEl!: HTMLElement;
  private intensitySel!: HTMLSelectElement;
  private clipSel!: HTMLSelectElement;
  private addBtn!: HTMLButtonElement;
  private addTime!: HTMLElement;

  constructor(opts: SoundPanelOptions) {
    this.o = opts;
  }

  async init() {
    this.manifest = await fetchSounds();
    this.clipId = this.manifest.clips[0]?.id ?? '';
    this.buildUi();
    this.markers = this.loadMarkers() ?? this.o.defaults().map((m) => ({ ...m, id: m.id || newMarkerId() })).sort((a, b) => a.atMs - b.atMs);
    this.saveMarkers();
    this.render();
  }

  /** Call on pause/seek/restart so forward crossing detection starts clean. */
  resetClock() { this.lastMs = null; this.stopPreview(); }

  /** Called every frame while the preview is moving. */
  tick(nowMs: number) {
    if (this.addTime) this.addTime.textContent = `${(nowMs / 1000).toFixed(2)} s`;
    if (this.lastMs === null) { this.lastMs = nowMs; return; }
    const prev = this.lastMs;
    const dur = Math.max(1, this.o.getDuration());
    let ranges: [number, number][] = [[prev, nowMs]];
    if (nowMs < prev) ranges = [[prev, dur], [0, nowMs]]; // loop wrap
    this.lastMs = nowMs;
    if (!this.enabled) return;
    for (const [a, b] of ranges) {
      for (const m of this.markers) {
        if (m.atMs >= a && m.atMs < b) this.playClip(m.clipId, m.intensity);
      }
    }
  }

  get isEnabled() { return this.enabled; }
  get hasMarkers() { return this.markers.length > 0; }

  /** Offline mix of the current markers, for the video export. Null when muted or empty. */
  async renderMix(durationMs: number): Promise<AudioBuffer | null> {
    if (!this.enabled || !this.markers.length || !this.manifest.clips.length) return null;
    const sr = 44100;
    const ctx = new OfflineAudioContext(2, Math.ceil((durationMs / 1000) * sr), sr);
    for (const m of this.markers) {
      const clip = this.manifest.clips.find((c) => c.id === m.clipId);
      if (!clip) continue;
      const buffer = await this.decodeClip(clip);
      if (!buffer) continue;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      g.gain.value = INTENSITY_GAIN[m.intensity];
      src.connect(g).connect(ctx.destination);
      src.start(Math.max(0, m.atMs / 1000));
    }
    return ctx.startRendering();
  }

  private async decodeClip(clip: SoundClip): Promise<AudioBuffer | null> {
    if (this.decoded.has(clip.id)) return this.decoded.get(clip.id)!;
    try {
      const res = await fetch(clipUrl(clip, this.manifest));
      const arr = await res.arrayBuffer();
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      const ac = new Ctx();
      const buf: AudioBuffer = await new Promise((resolve, reject) => ac.decodeAudioData(arr, resolve, reject));
      if (ac.state !== 'closed') ac.close().catch(() => {});
      this.decoded.set(clip.id, buf);
      return buf;
    } catch { return null; }
  }

  private playClip(clipId: string, intensity: SoundIntensity) {
    const clip = this.manifest.clips.find((c) => c.id === clipId);
    if (!clip) return;
    try {
      const a = new Audio(clipUrl(clip, this.manifest));
      a.volume = Math.min(1, INTENSITY_GAIN[intensity]);
      this.playing.push(a);
      a.addEventListener('ended', () => { this.playing = this.playing.filter((x) => x !== a); }, { once: true });
      void a.play().catch(() => { /* blocked or muted: everything still works */ });
    } catch { /* audio unavailable */ }
  }

  private stopPreview() {
    for (const a of this.playing) { try { a.pause(); a.currentTime = 0; } catch {} }
    this.playing = [];
  }

  private storage() {
    try { return localStorage.getItem(this.o.storageKey); } catch { return null; }
  }

  private loadMarkers(): SoundMarker[] | null {
    try {
      const raw = this.storage();
      if (!raw) return null;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return null;
      const valid = arr.filter((m) => typeof m?.atMs === 'number' && typeof m?.clipId === 'string')
        .map((m) => ({
          id: typeof m.id === 'string' ? m.id : newMarkerId(),
          atMs: Math.max(0, Math.round(m.atMs)),
          clipId: m.clipId,
          intensity: ['soft', 'medium', 'heavy'].includes(m.intensity) ? m.intensity : 'medium',
        }));
      return valid;
    } catch { return null; }
  }

  private saveMarkers() {
    try { localStorage.setItem(this.o.storageKey, JSON.stringify(this.markers)); } catch { /* ignore */ }
  }

  private buildUi() {
    this.root = h('div', { class: 'sound-panel' });
    this.root.innerHTML = `
      <div class="sound-panel__head">
        <label class="row hub-check"><input type="checkbox" data-snd-enable /> Sound on</label>
        <span class="muted sound-panel__state" data-snd-state>Muted (default)</span>
      </div>
      <div class="sound-panel__grid">
        <div class="field"><label for="snd-intensity">Intensity</label>
          <select id="snd-intensity" data-snd-intensity>
            <option value="soft">Soft</option><option value="medium" selected>Medium</option><option value="heavy">Heavy</option>
          </select>
        </div>
        <div class="field"><label for="snd-clip">Clip</label><select id="snd-clip" data-snd-clip></select></div>
      </div>
      <div class="row sound-panel__actions">
        <button type="button" class="secondary" data-snd-add>Add marker at <span data-snd-time>0.00 s</span></button>
        <button type="button" class="secondary" data-snd-test>Hear clip</button>
      </div>
      <p class="muted sound-panel__note">Markers snap to motion keyframes. Birdsong punctuation, not ambience.</p>
      <ol class="sound-markers" data-snd-markers></ol>`;
    this.o.host.replaceChildren(this.root);
    this.list = this.root.querySelector('[data-snd-markers]')!;
    this.enableBox = this.root.querySelector('[data-snd-enable]')!;
    this.stateEl = this.root.querySelector('[data-snd-state]')!;
    this.intensitySel = this.root.querySelector('[data-snd-intensity]')!;
    this.clipSel = this.root.querySelector('[data-snd-clip]')!;
    this.addBtn = this.root.querySelector('[data-snd-add]')!;
    this.addTime = this.root.querySelector('[data-snd-time]')!;

    this.clipSel.replaceChildren(...this.manifest.clips.map((c) => h('option', { value: c.id }, `${INTENSITY_LABEL[c.intensity]} · ${c.title} (${(c.durationMs / 1000).toFixed(1)}s)`)));
    if (this.clipId) this.clipSel.value = this.clipId;
    else { this.addBtn.disabled = true; this.root.querySelector<HTMLButtonElement>('[data-snd-test]')!.disabled = true; }

    this.enableBox.addEventListener('change', () => {
      this.enabled = this.enableBox.checked;
      if (!this.enabled) this.stopPreview();
      this.o.onMute?.(!this.enabled);
      this.render();
    });
    this.intensitySel.addEventListener('change', () => { this.intensity = this.intensitySel.value as SoundIntensity; });
    this.clipSel.addEventListener('change', () => { this.clipId = this.clipSel.value; });
    this.addBtn.addEventListener('click', () => {
      if (!this.clipId) return;
      const atMs = Math.max(0, Math.round(this.o.snap(this.o.getTime())));
      this.markers.push({ id: newMarkerId(), atMs, clipId: this.clipId, intensity: this.intensity });
      this.markers.sort((a, b) => a.atMs - b.atMs);
      this.saveMarkers();
      this.render();
    });
    this.root.querySelector('[data-snd-test]')?.addEventListener('click', () => {
      if (this.clipId) this.playClip(this.clipId, this.intensity);
    });
  }

  private render() {
    this.enableBox.checked = this.enabled;
    this.stateEl.textContent = this.enabled ? 'On · birdsong punctuation' : 'Muted (default)';
    this.addTime.textContent = `${(this.o.getTime() / 1000).toFixed(2)} s`;
    if (!this.markers.length) {
      this.list.replaceChildren(h('li', { class: 'muted sound-marker-empty' }, 'No markers yet. Add one at the current preview time.'));
      return;
    }
    this.list.replaceChildren(...this.markers.map((m) => {
      const clip = this.manifest.clips.find((c) => c.id === m.clipId);
      const timeBtn = h('button', { type: 'button', class: 'secondary sound-marker__time', title: 'Jump to marker', onclick: () => { this.o.seek?.(m.atMs); this.resetClock(); } }, `${(m.atMs / 1000).toFixed(2)} s`);
      const audition = h('button', { type: 'button', class: 'secondary sound-marker__play', 'aria-label': 'Hear marker', title: 'Hear marker', onclick: () => this.playClip(m.clipId, m.intensity) }, '▶');
      const remove = h('button', { type: 'button', class: 'danger sound-marker__remove', 'aria-label': 'Remove marker', title: 'Remove marker', onclick: () => {
        this.markers = this.markers.filter((x) => x.id !== m.id);
        this.saveMarkers();
        this.render();
      } }, '×');
      return h('li', { class: 'sound-marker', 'data-marker': m.id },
        timeBtn,
        h('span', { class: 'sound-marker__label' }, `${INTENSITY_LABEL[m.intensity]} · ${clip?.title ?? m.clipId}`),
        h('span', { class: 'row sound-marker__tools' }, audition, remove));
    }));
  }
}
