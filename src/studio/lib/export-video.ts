/**
 * Deterministic video export for the studio tools (Tool 1 poster loop, Tool 2 teaser, reusable by Tools 3/4).
 *
 * Frames are not captured in real time: `draw(ctx, timeMs)` is called for frame i at t = i * 1000 / fps on an
 * offscreen canvas at full output size, and each frame goes through WebCodecs `VideoEncoder` via mediabunny's
 * `CanvasSource` into an MP4 (avc) or WebM (vp9 / vp8) file held in memory.
 *
 *   const codecs = await videoSupport(1080, 1920);            // { mp4: 'avc' | null, webm: 'vp9' | 'vp8' | null }
 *   const blob = await exportVideo({ width, height, durationMs: 6000, container: 'webm', draw, onProgress });
 */
import {
  Output, BufferTarget, CanvasSource, AudioBufferSource, Mp4OutputFormat, WebMOutputFormat, QUALITY_HIGH,
  canEncodeVideo, canEncodeAudio, type VideoCodec, type AudioCodec,
} from 'mediabunny';

export type Container = 'mp4' | 'webm';
export type DrawFn = (ctx: CanvasRenderingContext2D, timeMs: number) => void | Promise<void>;

export const EXPORT_FPS = 30;

/** Codecs tried per container, best first. */
const CANDIDATES: Record<Container, VideoCodec[]> = { mp4: ['avc'], webm: ['vp9', 'vp8'] };
const AUDIO_CANDIDATES: Record<Container, AudioCodec[]> = { mp4: ['aac', 'opus'], webm: ['opus', 'vorbis', 'aac'] };

async function audioCodecFor(container: Container): Promise<AudioCodec | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const codec of AUDIO_CANDIDATES[container]) {
    try {
      if (await canEncodeAudio(codec, { numberOfChannels: 2, sampleRate: 44100 })) return codec;
    } catch { /* not supported */ }
  }
  return null;
}

/** First codec per container that this browser's VideoEncoder accepts at this size (null = not available). */
export async function videoSupport(width: number, height: number, fps = EXPORT_FPS): Promise<Record<Container, VideoCodec | null>> {
  const out: Record<Container, VideoCodec | null> = { mp4: null, webm: null };
  if (typeof VideoEncoder === 'undefined') return out;
  for (const c of Object.keys(CANDIDATES) as Container[]) {
    for (const codec of CANDIDATES[c]) {
      try {
        if (await canEncodeVideo(codec, { width, height, frameRate: fps, quality: QUALITY_HIGH })) { out[c] = codec; break; }
      } catch { /* not supported */ }
    }
  }
  return out;
}

export type ExportVideoOptions = {
  width: number;
  height: number;
  durationMs: number;
  container: Container;
  draw: DrawFn;
  fps?: number;
  /** Force a codec; default = first supported for the container. */
  codec?: VideoCodec;
  /** Optional mixed audio track (from the sound panel markers). */
  audio?: AudioBuffer | null;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
};

export async function exportVideo(o: ExportVideoOptions): Promise<{ blob: Blob; codec: VideoCodec; frames: number; audio: boolean }> {
  const fps = o.fps ?? EXPORT_FPS;
  // Encoders want even dimensions (4:2:0 chroma).
  const width = o.width - (o.width % 2), height = o.height - (o.height % 2);
  const codec = o.codec ?? (await videoSupport(width, height, fps))[o.container];
  if (!codec) {
    throw new Error(`This browser cannot encode ${o.container.toUpperCase()} (${CANDIDATES[o.container].join(' / ')}) at ${width}x${height}. Try the other format.`);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  const output = new Output({
    format: o.container === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const source = new CanvasSource(canvas, { codec, quality: QUALITY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(source, { frameRate: fps });
  let audioSource: AudioBufferSource | null = null;
  let audioIncluded = false;
  if (o.audio) {
    const ac = await audioCodecFor(o.container);
    if (ac) {
      audioSource = new AudioBufferSource({ codec: ac, quality: QUALITY_HIGH });
      output.addAudioTrack(audioSource);
    }
  }
  await output.start();

  const total = Math.max(1, Math.round((o.durationMs / 1000) * fps));
  const frameDur = 1 / fps;
  try {
    if (audioSource && o.audio) {
      await audioSource.add(o.audio);
      audioSource.close();
      audioIncluded = true;
    }
    for (let i = 0; i < total; i++) {
      if (o.signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      await o.draw(ctx, (i * 1000) / fps);
      ctx.restore();
      await source.add(i * frameDur, frameDur);
      o.onProgress?.(i + 1, total);
    }
    source.close();
    await output.finalize();
  } catch (e) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    throw e;
  }
  const buf = output.target.buffer!;
  return { blob: new Blob([buf], { type: output.format.mimeType }), codec, frames: total, audio: audioIncluded };
}
