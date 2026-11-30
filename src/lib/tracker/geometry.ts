/**
 * Pose geometry for Tracker Lab.
 *
 * All math runs on MediaPipe's normalized image landmarks with the x axis scaled by
 * the video aspect ratio, so angles are not distorted by non-square pixels. Values are
 * kinematic proxies: video cannot measure force, EMG or joint torque.
 */

import type {
  TrackerArmMetrics,
  TrackerFrame,
  TrackedPose,
  TrackerPullerSummary,
  TrackerSide,
  TrackerSummary,
  TrackerTracking,
  TrackerWindow,
  TrackedPoint,
} from "./types";

const DEG = 180 / Math.PI;

// MediaPipe pose landmark ids (https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker).
const POSE = {
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
} as const;

// MediaPipe hand landmark ids.
const HAND = { wrist: 0, indexMcp: 5, middleMcp: 9, pinkyMcp: 17 } as const;

export const MIN_VISIBILITY = 0.5;
const START_WINDOW_SEC = 0.6;
const END_WINDOW_SEC = 0.6;

type Pt = { x: number; y: number };

function toPoint(p: TrackedPoint | undefined, aspect: number): Pt | null {
  if (!p) return null;
  return { x: p.x * aspect, y: p.y };
}

function sub(a: Pt, b: Pt): Pt {
  return { x: a.x - b.x, y: a.y - b.y };
}

function len(v: Pt): number {
  return Math.hypot(v.x, v.y);
}

function unit(v: Pt): Pt {
  const l = len(v);
  return l < 1e-9 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l };
}

/** Angle at `b` between rays b→a and b→c, in degrees (0–180). */
export function angleAt(a: Pt, b: Pt, c: Pt): number {
  const u = unit(sub(a, b));
  const v = unit(sub(c, b));
  const dot = Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y));
  return Math.acos(dot) * DEG;
}

/** Direction of the vector from→to in frame degrees, where +y is down the image. */
export function dirDeg(from: Pt, to: Pt): number {
  return Math.atan2(to.y - from.y, to.x - from.x) * DEG;
}

export function wrapDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (Object.is(d, -180)) d = 180;
  return d;
}

/** Signed change from one angle to another, wrapped to (−180, 180]. */
export function angularDelta(from: number, to: number): number {
  return wrapDeg(to - from);
}

/**
 * The pulling arm is assumed to be the one nearest the opponent: right arm for the
 * frame-left puller, left arm for the frame-right puller. Mirrored footage can invert this.
 */
function armIds(side: TrackerSide) {
  return side === "a"
    ? { shoulder: POSE.rightShoulder, elbow: POSE.rightElbow, wrist: POSE.rightWrist }
    : { shoulder: POSE.leftShoulder, elbow: POSE.leftElbow, wrist: POSE.leftWrist };
}

function visible(p: TrackedPoint | undefined): boolean {
  return !!p && (p.v ?? 1) >= MIN_VISIBILITY;
}

export type ArmPoints = { shoulder: Pt; elbow: Pt; wrist: Pt };

/** Arm landmarks for one puller in aspect-corrected image space, or null when occluded. */
export function armPoints(pose: TrackedPose, side: TrackerSide, aspect: number): ArmPoints | null {
  const ids = armIds(side);
  const s = pose.pose[ids.shoulder];
  const e = pose.pose[ids.elbow];
  const w = pose.pose[ids.wrist];
  if (!visible(s) || !visible(e) || !visible(w)) return null;
  const shoulder = toPoint(s, aspect);
  const elbow = toPoint(e, aspect);
  const wrist = toPoint(w, aspect);
  if (!shoulder || !elbow || !wrist) return null;
  return { shoulder, elbow, wrist };
}

/**
 * Direction the wrist would travel under an internal-rotation (toproll-style) turn:
 * perpendicular to the forearm, biased down the image. Falls back to pointing across
 * the table when the forearm is vertical.
 */
export function irDirection(forearm: Pt, side: TrackerSide): Pt {
  const u = unit(forearm);
  const perp = { x: -u.y, y: u.x };
  if (Math.abs(perp.y) < 1e-6) return { x: side === "a" ? 1 : -1, y: 0 };
  return perp.y >= 0 ? perp : { x: -perp.x, y: -perp.y };
}

function handMetrics(
  pose: TrackedPose,
  side: TrackerSide,
  aspect: number,
): Pick<TrackerArmMetrics, "riser_deg" | "wrist_flex_deg" | "pronation_ratio"> {
  const hand = pose.hand;
  if (!hand) return { riser_deg: null, wrist_flex_deg: null, pronation_ratio: null };
  const wrist = toPoint(hand[HAND.wrist], aspect);
  const indexMcp = toPoint(hand[HAND.indexMcp], aspect);
  const middleMcp = toPoint(hand[HAND.middleMcp], aspect);
  const pinkyMcp = toPoint(hand[HAND.pinkyMcp], aspect);
  const arm = armPoints(pose, side, aspect);
  if (!wrist || !indexMcp || !middleMcp || !pinkyMcp || !arm) {
    return { riser_deg: null, wrist_flex_deg: null, pronation_ratio: null };
  }
  const forearmDeg = dirDeg(arm.elbow, arm.wrist);
  const riser = wrapDeg(dirDeg(wrist, indexMcp) - forearmDeg);
  const wristFlex = wrapDeg(dirDeg(wrist, middleMcp) - forearmDeg);
  const handLength = len(sub(middleMcp, wrist));
  const palmWidth = len(sub(pinkyMcp, indexMcp));
  const ratio = handLength > 1e-6 ? palmWidth / handLength : null;
  return { riser_deg: riser, wrist_flex_deg: wristFlex, pronation_ratio: ratio };
}

/**
 * Per-frame metrics for one puller. `back_deg` and `press_deg` are directions of the
 * equal-weight resultants (back pressure + internal rotation) and (press + internal
 * rotation) — directions only, because video carries no force magnitude.
 */
export function frameMetrics(pose: TrackedPose, side: TrackerSide, aspect: number): TrackerArmMetrics {
  const arm = armPoints(pose, side, aspect);
  if (!arm) {
    return {
      elbow_deg: null,
      axis_dev_deg: null,
      forearm_deg: null,
      riser_deg: null,
      wrist_flex_deg: null,
      pronation_ratio: null,
      back_deg: null,
      press_deg: null,
    };
  }
  const elbow = angleAt(arm.shoulder, arm.elbow, arm.wrist);
  const forearm = sub(arm.wrist, arm.elbow);
  const back = unit(sub(arm.shoulder, arm.wrist));
  const ir = irDirection(forearm, side);
  const backResultant = unit({ x: back.x + ir.x, y: back.y + ir.y });
  const pressResultant = unit({ x: ir.x, y: 1 + ir.y });
  const hand = handMetrics(pose, side, aspect);
  return {
    elbow_deg: elbow,
    axis_dev_deg: 180 - elbow,
    forearm_deg: dirDeg(arm.elbow, arm.wrist),
    ...hand,
    back_deg: len(backResultant) > 0 ? Math.atan2(backResultant.y, backResultant.x) * DEG : null,
    press_deg: Math.atan2(pressResultant.y, pressResultant.x) * DEG,
  };
}

function circularMean(values: number[]): number | null {
  if (!values.length) return null;
  let x = 0;
  let y = 0;
  for (const v of values) {
    x += Math.cos(v / DEG);
    y += Math.sin(v / DEG);
  }
  if (Math.hypot(x, y) < 1e-9) return null;
  return Math.atan2(y, x) * DEG;
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function averageMetrics(rows: TrackerArmMetrics[]): TrackerArmMetrics | null {
  if (!rows.length) return null;
  const pick = (key: keyof TrackerArmMetrics) =>
    mean(rows.map((r) => r[key]).filter((v): v is number => v !== null));
  const circ = (key: keyof TrackerArmMetrics) =>
    circularMean(rows.map((r) => r[key]).filter((v): v is number => v !== null));
  return {
    elbow_deg: pick("elbow_deg"),
    axis_dev_deg: pick("axis_dev_deg"),
    forearm_deg: circ("forearm_deg"),
    riser_deg: circ("riser_deg"),
    wrist_flex_deg: circ("wrist_flex_deg"),
    pronation_ratio: pick("pronation_ratio"),
    back_deg: circ("back_deg"),
    press_deg: circ("press_deg"),
  };
}

function angularDeltaOrNull(from: number | null, to: number | null): number | null {
  if (from === null || to === null) return null;
  return angularDelta(from, to);
}

function plainDelta(from: number | null, to: number | null): number | null {
  if (from === null || to === null) return null;
  return to - from;
}

/** Summary across the marked window. `tracking.aspect` is applied to the stored landmarks. */
export function summarizeTracking(tracking: TrackerTracking, window: TrackerWindow): TrackerSummary {
  const metricRows = tracking.frames
    .filter((f) => f.t >= window.start_sec - 1e-6 && f.t <= window.end_sec + 1e-6)
    .map((frame) => ({
      t: frame.t,
      a: frame.a ? frameMetrics(frame.a, "a", tracking.aspect) : null,
      b: frame.b ? frameMetrics(frame.b, "b", tracking.aspect) : null,
    }));

  const summarizeSide = (side: TrackerSide): TrackerPullerSummary => {
    const rows = metricRows
      .map((row) => ({ t: row.t, metrics: side === "a" ? row.a : row.b }))
      .filter((row): row is { t: number; metrics: TrackerArmMetrics } => !!row.metrics && row.metrics.elbow_deg !== null)
      .sort((x, y) => x.t - y.t);
    if (!rows.length) return { side, samples: 0, start: null, end: null, delta: null, elbow_series: [] };
    const startCut = window.start_sec + START_WINDOW_SEC;
    const endFloor = Math.max(window.start_sec, window.end_sec - END_WINDOW_SEC);
    const startRows = rows.filter((r) => r.t <= startCut);
    const endRows = rows.filter((r) => r.t >= endFloor);
    const start = averageMetrics((startRows.length ? startRows : rows.slice(0, 1)).map((r) => r.metrics));
    const end = averageMetrics((endRows.length ? endRows : rows.slice(-1)).map((r) => r.metrics));
    const delta =
      start && end
        ? {
            elbow_deg: plainDelta(start.elbow_deg, end.elbow_deg),
            riser_deg: angularDeltaOrNull(start.riser_deg, end.riser_deg),
            wrist_flex_deg: angularDeltaOrNull(start.wrist_flex_deg, end.wrist_flex_deg),
            pronation_ratio: plainDelta(start.pronation_ratio, end.pronation_ratio),
            back_deg: angularDeltaOrNull(start.back_deg, end.back_deg),
            press_deg: angularDeltaOrNull(start.press_deg, end.press_deg),
          }
        : null;
    return {
      side,
      samples: rows.length,
      start,
      end,
      delta,
      elbow_series: rows.map((r) => ({ t: Number(r.t.toFixed(2)), deg: Number((r.metrics.elbow_deg ?? 0).toFixed(1)) })),
    };
  };

  return {
    start_sec: window.start_sec,
    end_sec: window.end_sec,
    a: summarizeSide("a"),
    b: summarizeSide("b"),
  };
}

/** Nearest-sample lookup for drawing the overlay at an arbitrary playback time. */
export function nearestFrame(frames: TrackerFrame[], t: number): TrackerFrame | null {
  if (!frames.length) return null;
  let best = frames[0];
  let bestGap = Math.abs(best.t - t);
  for (const frame of frames) {
    const gap = Math.abs(frame.t - t);
    if (gap < bestGap) {
      best = frame;
      bestGap = gap;
    }
  }
  return best;
}

export function formatDeg(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(digits)}°`;
}

export function formatRatioDelta(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(digits)}`;
}
