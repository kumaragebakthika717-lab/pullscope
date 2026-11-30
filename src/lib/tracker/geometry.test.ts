import { describe, expect, it } from "vitest";
import {
  angleAt,
  angularDelta,
  frameMetrics,
  nearestFrame,
  summarizeTracking,
  wrapDeg,
} from "./geometry";
import type { TrackerFrame, TrackedPose, TrackerTracking, TrackedPoint } from "./types";

function pt(x: number, y: number, v = 1): TrackedPoint {
  return { x, y, z: 0, v };
}

/** Builds a TrackedPose with one arm filled in; `side` picks which MediaPipe ids to use. */
function makePose(
  side: "a" | "b",
  shoulder: TrackedPoint,
  elbow: TrackedPoint,
  wrist: TrackedPoint,
  hand?: { index: TrackedPoint; middle: TrackedPoint; pinky: TrackedPoint },
): TrackedPose {
  const pose = Array.from({ length: 33 }, () => pt(0, 0));
  const ids =
    side === "a"
      ? { shoulder: 12, elbow: 14, wrist: 16 }
      : { shoulder: 11, elbow: 13, wrist: 15 };
  pose[ids.shoulder] = shoulder;
  pose[ids.elbow] = elbow;
  pose[ids.wrist] = wrist;
  if (!hand) return { pose, hand: null, handedness: null };
  const landmarks = Array.from({ length: 21 }, () => pt(0, 0));
  landmarks[0] = wrist;
  landmarks[5] = hand.index;
  landmarks[9] = hand.middle;
  landmarks[17] = hand.pinky;
  return { pose, hand: landmarks, handedness: side === "a" ? "Right" : "Left" };
}

function trackingOf(frames: TrackerFrame[], aspect = 1): TrackerTracking {
  return { sample_sec: 1, aspect, frames, detected: { a: frames.length, b: frames.length } };
}

describe("tracker geometry", () => {
  it("computes the elbow angle", () => {
    expect(angleAt({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBeCloseTo(90, 4);
    expect(angleAt({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(180, 4);
  });

  it("wraps angles and angular deltas", () => {
    expect(wrapDeg(370)).toBeCloseTo(10, 6);
    expect(wrapDeg(-190)).toBeCloseTo(170, 6);
    expect(angularDelta(170, -170)).toBeCloseTo(20, 6);
  });

  it("tracks riser and wrist flexion off the forearm", () => {
    const pose = makePose(
      "a",
      pt(0.1, 0.5),
      pt(0.3, 0.5),
      pt(0.5, 0.5),
      {
        index: pt(0.6, 0.4), // 45° off a horizontal forearm, up the thumb side
        middle: pt(0.7, 0.5), // aligned with the forearm
        pinky: pt(0.6, 0.6),
      },
    );
    const m = frameMetrics(pose, "a", 1);
    expect(m.elbow_deg).toBeCloseTo(180, 4);
    expect(m.riser_deg).toBeCloseTo(-45, 4);
    expect(m.wrist_flex_deg).toBeCloseTo(0, 4);
    expect(m.pronation_ratio).toBeCloseTo(1, 3);
    expect(m.back_deg).not.toBeNull();
    expect(m.press_deg).not.toBeNull();
  });

  it("returns nulls for an occluded arm", () => {
    const pose = makePose("b", pt(0.2, 0.3, 0.1), pt(0.4, 0.4), pt(0.6, 0.5));
    const m = frameMetrics(pose, "b", 1);
    expect(m.elbow_deg).toBeNull();
    expect(m.back_deg).toBeNull();
  });

  it("summarises the arm-angle change after the start", () => {
    const straight = makePose("a", pt(0.1, 0.5), pt(0.3, 0.5), pt(0.5, 0.5));
    const bent = makePose("a", pt(0.1, 0.5), pt(0.3, 0.5), pt(0.3, 0.3));
    const frames: TrackerFrame[] = [
      { t: 0, a: straight, b: null },
      { t: 1, a: straight, b: null },
      { t: 2, a: bent, b: null },
      { t: 3, a: bent, b: null },
    ];
    const summary = summarizeTracking(trackingOf(frames), { start_sec: 0, end_sec: 3 });
    expect(summary.a.samples).toBe(4);
    expect(summary.a.start?.elbow_deg).toBeCloseTo(180, 3);
    expect(summary.a.end?.elbow_deg).toBeCloseTo(90, 3);
    expect(summary.a.delta?.elbow_deg).toBeCloseTo(-90, 3);
    expect(summary.a.elbow_series).toHaveLength(4);
    expect(summary.b.samples).toBe(0);
  });

  it("averages within the start and end slices only", () => {
    const straight = makePose("a", pt(0.1, 0.5), pt(0.3, 0.5), pt(0.5, 0.5));
    const bent = makePose("a", pt(0.1, 0.5), pt(0.3, 0.5), pt(0.3, 0.3));
    const frames: TrackerFrame[] = [
      { t: 0, a: straight, b: null },
      { t: 2, a: bent, b: null },
      { t: 6, a: bent, b: null },
    ];
    const summary = summarizeTracking(trackingOf(frames), { start_sec: 0, end_sec: 6 });
    expect(summary.a.start?.elbow_deg).toBeCloseTo(180, 3);
    expect(summary.a.end?.elbow_deg).toBeCloseTo(90, 3);
    expect(summary.a.samples).toBe(3);
  });

  it("finds the nearest tracked frame", () => {
    const pose = makePose("a", pt(0.1, 0.5), pt(0.3, 0.5), pt(0.5, 0.5));
    const frames: TrackerFrame[] = [
      { t: 0, a: pose, b: null },
      { t: 2, a: pose, b: null },
    ];
    expect(nearestFrame(frames, 1.6)?.t).toBe(2);
    expect(nearestFrame(frames, 0.4)?.t).toBe(0);
    expect(nearestFrame([], 1)).toBeNull();
  });
});
