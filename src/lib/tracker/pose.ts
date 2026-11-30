/**
 * On-device pose + hand tracking for Tracker Lab.
 *
 * Seeks through a clip, draws each sampled frame to a canvas and runs MediaPipe
 * PoseLandmarker + HandLandmarker in IMAGE mode. Everything runs in the browser —
 * no upload, no API key. Landmarks are stored normalized (x/y/z + visibility) so the
 * overlay can be replayed later without re-running inference.
 */

import type { TrackedPoint, TrackedPose, TrackerFrame, TrackerTracking } from "./types";

export type PoseProgress = { done: number; total: number; phase: "loading" | "sampling" };

const WASM_PATH = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const POSE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const HAND_MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const SAMPLE_FPS = 3;
const MAX_FRAMES = 240;
const MAX_WIDTH = 640;
const SEEK_TIMEOUT_MS = 4000;

type Landmarker = {
  detect: (image: HTMLCanvasElement) => {
    landmarks?: { x: number; y: number; z: number; visibility?: number }[][];
    handednesses?: { categoryName: string }[][];
  };
  close: () => void;
};

type Engine = { pose: Landmarker; hand: Landmarker; delegate: "GPU" | "CPU" };

let landmarkersPromise: Promise<Engine> | null = null;

async function buildLandmarkers(delegate: "GPU" | "CPU"): Promise<Engine> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
  const pose = await vision.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: POSE_MODEL, delegate },
    runningMode: "IMAGE",
    numPoses: 2,
    minPoseDetectionConfidence: 0.4,
    minPosePresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
  });
  const hand = await vision.HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: HAND_MODEL, delegate },
    runningMode: "IMAGE",
    numHands: 4,
    minHandDetectionConfidence: 0.4,
    minHandPresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
  });
  return { pose: pose as unknown as Landmarker, hand: hand as unknown as Landmarker, delegate };
}

async function createLandmarkers(): Promise<Engine> {
  try {
    return await buildLandmarkers("GPU");
  } catch {
    return await buildLandmarkers("CPU");
  }
}

function getLandmarkers() {
  if (!landmarkersPromise) {
    landmarkersPromise = createLandmarkers().catch((error) => {
      landmarkersPromise = null;
      throw error;
    });
  }
  return landmarkersPromise;
}

function closeEngine(engine: Engine | null) {
  if (!engine) return;
  try {
    engine.pose.close();
    engine.hand.close();
  } catch {
    /* already closed */
  }
}

/** GPU contexts can be lost in background tabs; rebuild on CPU rather than failing the pass. */
async function swapToCpu(engine: Engine): Promise<Engine> {
  const next = await buildLandmarkers("CPU");
  closeEngine(engine);
  landmarkersPromise = Promise.resolve(next);
  return next;
}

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
          "The browser could not read this video for tracking. A remote link must allow cross-origin playback — download the file and upload it instead.",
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

function toPoints(raw: { x: number; y: number; z: number; visibility?: number }[]): TrackedPoint[] {
  return raw.map((point) => ({ x: point.x, y: point.y, z: point.z, v: point.visibility ?? 1 }));
}

function meanX(points: TrackedPoint[], ids: number[]): number {
  let sum = 0;
  let count = 0;
  for (const id of ids) {
    const point = points[id];
    if (point && point.v >= 0.3) {
      sum += point.x;
      count += 1;
    }
  }
  return count ? sum / count : 0.5;
}

function nearestHand(wrist: TrackedPoint | undefined, hands: TrackedPoint[][]): number {
  if (!wrist) return -1;
  let best = -1;
  let bestDist = 0.08;
  hands.forEach((hand, index) => {
    const dist = (hand[0].x - wrist.x) ** 2 + (hand[0].y - wrist.y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  });
  return best;
}

export const TRACKER_ASPECT_FALLBACK = 16 / 9;

export async function trackPose(
  url: string,
  startSec: number,
  endSec: number,
  options: { onProgress?: (progress: PoseProgress) => void; signal?: AbortSignal } = {},
): Promise<TrackerTracking> {
  const { onProgress, signal } = options;
  onProgress?.({ done: 0, total: 0, phase: "loading" });

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  if (!url.startsWith("blob:")) video.crossOrigin = "anonymous";
  video.style.cssText = "position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(video);

  let trackers: Engine | null = null;

  try {
    video.src = url;
    await waitForMetadata(video);

    const mediaDuration = Number.isFinite(video.duration) ? video.duration : null;
    const start = Math.max(0, Math.min(startSec, endSec));
    const end = Math.max(start + 0.5, mediaDuration ? Math.min(endSec, mediaDuration) : endSec);
    const span = end - start;
    if (span < 1) throw new Error("Mark at least one second of video to track.");

    const aspect =
      video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : TRACKER_ASPECT_FALLBACK;

    const width = Math.min(MAX_WIDTH, video.videoWidth || 640);
    const height = Math.round(width / aspect);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("This browser could not create the tracking canvas.");

    trackers = await getLandmarkers();
    if (signal?.aborted) throw new DOMException("Tracking cancelled.", "AbortError");

    const total = Math.min(MAX_FRAMES, Math.max(12, Math.round(span * SAMPLE_FPS)));
    const step = span / total;
    const frames: TrackerFrame[] = [];
    let detectedA = 0;
    let detectedB = 0;
    let stalled = 0;
    let blank = 0;

    for (let index = 0; index < total; index++) {
      if (signal?.aborted) throw new DOMException("Tracking cancelled.", "AbortError");
      const t = start + index * step;
      const ok = await seekTo(video, Math.min(t, end), SEEK_TIMEOUT_MS);
      if (!ok) stalled += 1;

      ctx.drawImage(video, 0, 0, width, height);

      let poseResult: ReturnType<Landmarker["detect"]>;
      let handResult: ReturnType<Landmarker["detect"]>;
      try {
        poseResult = trackers.pose.detect(canvas);
        handResult = trackers.hand.detect(canvas);
      } catch (firstError) {
        if (trackers.delegate === "GPU") {
          try {
            const cpu = await swapToCpu(trackers);
            trackers = cpu;
            poseResult = trackers.pose.detect(canvas);
            handResult = trackers.hand.detect(canvas);
          } catch {
            blank += 1;
            frames.push({ t: Number(t.toFixed(3)), a: null, b: null });
            onProgress?.({ done: index + 1, total, phase: "sampling" });
            continue;
          }
        } else {
          void firstError;
          blank += 1;
          frames.push({ t: Number(t.toFixed(3)), a: null, b: null });
          onProgress?.({ done: index + 1, total, phase: "sampling" });
          continue;
        }
      }

      const poses = (poseResult.landmarks ?? []).map(toPoints).filter((points) => points.length >= 25);
      const hands = (handResult.landmarks ?? []).map(toPoints);
      const handedness = handResult.handednesses ?? [];

      const buildPose = (points: TrackedPoint[], handIndex: number): TrackedPose => {
        const hand = handIndex >= 0 && hands[handIndex]?.length >= 21 ? hands[handIndex] : null;
        const label = handedness[handIndex]?.[0]?.categoryName;
        const resolved = label === "Left" || label === "Right" ? label : null;
        return { pose: points, hand, handedness: resolved };
      };

      let frame: TrackerFrame;
      if (poses.length === 0) {
        frame = { t: Number(t.toFixed(3)), a: null, b: null };
      } else if (poses.length === 1) {
        const points = poses[0];
        const rightWrist = points[16];
        const leftWrist = points[15];
        const wrist = (rightWrist?.v ?? 0) >= (leftWrist?.v ?? 0) ? rightWrist : leftWrist;
        const pose = buildPose(points, nearestHand(wrist, hands));
        // Single visible puller: place it by its shoulder position.
        const side: "a" | "b" = meanX(points, [11, 12]) > 0.5 ? "a" : "b";
        frame = { t: Number(t.toFixed(3)), a: side === "a" ? pose : null, b: side === "b" ? pose : null };
      } else {
        const sorted = [...poses].sort(
          (first, second) =>
            meanX(first, [11, 12]) + meanX(first, [15, 16]) - (meanX(second, [11, 12]) + meanX(second, [15, 16])),
        );
        const left = sorted[0];
        const right = sorted[sorted.length - 1];
        // a = frame-left puller (pulling with the right arm), b = frame-right (left arm).
        const aIndex = nearestHand(left[16], hands);
        const remaining = hands.filter((_, index) => index !== aIndex);
        const bLocal = nearestHand(right[15], remaining);
        const bIndex = bLocal >= 0 ? hands.indexOf(remaining[bLocal]) : -1;
        frame = { t: Number(t.toFixed(3)), a: buildPose(left, aIndex), b: buildPose(right, bIndex) };
      }

      if (frame.a) detectedA += 1;
      if (frame.b) detectedB += 1;
      frames.push(frame);
      onProgress?.({ done: index + 1, total, phase: "sampling" });

      if (index % 4 === 0) await new Promise((resolve) => window.setTimeout(resolve, 0));
    }

    if (stalled > total * 0.3) {
      throw new Error(
        "The browser could not seek through this video reliably. Download the file and upload it for tracking.",
      );
    }
    if (blank > total * 0.3) {
      throw new Error(
        "The tracker could not read the sampled frames. Download the file and upload it — a remote link often blocks frame access.",
      );
    }
    if (detectedA + detectedB === 0) {
      throw new Error(
        "No puller was detected. Frame both athletes from the side, with the upper body visible, then try again.",
      );
    }

    return {
      sample_sec: step,
      aspect,
      frames,
      detected: { a: detectedA, b: detectedB },
    };
  } finally {
    // Models stay cached for the next pass; they are closed on dispose.
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
  }
}

export function disposeTrackerModels(): void {
  const pending = landmarkersPromise;
  landmarkersPromise = null;
  pending?.then(closeEngine).catch(() => undefined);
}
