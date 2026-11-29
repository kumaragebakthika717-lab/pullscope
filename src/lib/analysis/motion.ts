/**
 * On-device motion sampling for endurance review.
 *
 * Seeks through a clip, draws each frame to a tiny canvas and records the mean pixel
 * difference between consecutive samples. No network calls, no model, no upload.
 * The result is motion energy, not force: a still arm under maximal load reads as paused.
 */

import type { MotionSample } from "./endurance";

export type MotionProgress = { done: number; total: number };

const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 90;
const MAX_SAMPLES = 600;
const MIN_SAMPLES = 40;

function seekTo(video: HTMLVideoElement, time: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - time) < 1e-3 && video.readyState >= 2) {
      resolve(true);
      return;
    }
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      resolve(ok);
    };
    const onSeeked = () => finish(true);
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    video.addEventListener("seeked", onSeeked, { once: true });
    try {
      video.currentTime = time;
    } catch {
      finish(false);
    }
  });
}

function waitForMetadata(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 1) {
      resolve();
      return;
    }
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onError);
    };
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(
        new Error(
          "The browser could not read this video for analysis. A remote link must allow cross-origin playback — download the file and upload it instead.",
        ),
      );
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("The video took too long to load. Check the file or link and try again."));
    }, 15000);
    video.addEventListener("loadedmetadata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
  });
}

export async function analyzeMotion(
  url: string,
  startSec: number,
  endSec: number,
  options: { onProgress?: (progress: MotionProgress) => void; signal?: AbortSignal } = {},
): Promise<{ samples: MotionSample[]; duration_sec: number }> {
  const { onProgress, signal } = options;
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  if (!url.startsWith("blob:")) video.crossOrigin = "anonymous";
  video.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(video);

  try {
    video.src = url;
    await waitForMetadata(video);

    const mediaDuration = Number.isFinite(video.duration) ? video.duration : null;
    const start = Math.max(0, Math.min(startSec, endSec));
    const end = Math.max(start + 0.5, mediaDuration ? Math.min(endSec, mediaDuration) : endSec);
    const span = end - start;
    if (span < 1) throw new Error("Select at least one second of video to analyse.");

    const total = Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, Math.round(span * 4)));
    const step = span / total;

    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_WIDTH;
    canvas.height = SAMPLE_HEIGHT;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser could not create the analysis canvas.");

    const samples: MotionSample[] = [];
    let previous: Float32Array | null = null;
    let stalled = 0;

    for (let index = 0; index < total; index++) {
      if (signal?.aborted) throw new DOMException("Analysis cancelled.", "AbortError");
      const target = start + index * step;
      const ok = await seekTo(video, Math.min(target, end), 4000);
      if (!ok) stalled += 1;

      ctx.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
      let pixels: Uint8ClampedArray;
      try {
        pixels = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data;
      } catch {
        throw new Error(
          "This video blocks frame access (cross-origin). Download the file and upload it, then run the analysis again.",
        );
      }

      const gray = new Float32Array(SAMPLE_WIDTH * SAMPLE_HEIGHT);
      for (let pixel = 0; pixel < gray.length; pixel++) {
        const offset = pixel * 4;
        gray[pixel] = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
      }

      let motion = 0;
      if (previous) {
        let sum = 0;
        for (let pixel = 0; pixel < gray.length; pixel++) sum += Math.abs(gray[pixel] - previous[pixel]);
        motion = sum / gray.length / 255;
      }
      previous = gray;
      samples.push({ t: Number((index * step).toFixed(3)), m: motion });
      onProgress?.({ done: index + 1, total });

      if (index % 8 === 0) await new Promise((resolve) => window.setTimeout(resolve, 0));
    }

    if (stalled > total * 0.3) {
      throw new Error(
        "The browser could not seek through this video reliably. Download the file and upload it for automatic motion analysis.",
      );
    }

    return { samples, duration_sec: span };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
  }
}