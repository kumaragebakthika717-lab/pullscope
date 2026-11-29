import { describe, expect, it } from "vitest";
import { compareSessions, intervalPace, sessionMetrics, trendSeries } from "./metrics";
import { formatSeconds, parseTimeInput } from "./format";
import type { SpeedSession } from "./types";

const now = "2026-11-27T10:00:00.000Z";

function entry(time: number, distance: number | null = 100, rest: number | null = 60) {
  return { time_sec: time, distance_m: distance, rest_sec: rest };
}

function session(id: string, date: string, intervals: SpeedSession["intervals"]): SpeedSession {
  return {
    id,
    date,
    title: id,
    discipline: "sprint",
    notes: "",
    intervals,
    created_at: now,
    updated_at: now,
  };
}

describe("interval math", () => {
  it("derives pace per 100m only when distance is present", () => {
    expect(intervalPace({ time_sec: 12, distance_m: 100, rest_sec: null })).toBe(12);
    expect(intervalPace({ time_sec: 6, distance_m: 50, rest_sec: null })).toBe(12);
    expect(intervalPace({ time_sec: 40, distance_m: null, rest_sec: null })).toBeNull();
  });

  it("computes totals, fade, fatigue point and consistency", () => {
    const metrics = sessionMetrics(session("A", "2026-11-20", [entry(12), entry(12.5), entry(13), entry(13.5, 100, null)]));
    expect(metrics).not.toBeNull();
    const m = metrics!;
    expect(m.basis).toBe("distance");
    expect(m.count).toBe(4);
    expect(m.total_distance_m).toBe(400);
    expect(m.work_sec).toBe(51);
    expect(m.rest_sec).toBe(180);
    expect(m.avg_effort).toBeCloseTo(12.75, 5);
    expect(m.best_effort).toBe(12);
    expect(m.worst_effort).toBe(13.5);
    expect(m.fade_pct).toBeCloseTo(8.1633, 3);
    expect(m.fatigue_point?.index).toBe(2);
    expect(m.consistency_cv_pct).toBeCloseTo(4.3847, 3);
  });

  it("uses per-interval time when distances are missing", () => {
    const m = sessionMetrics(session("B", "2026-11-22", [entry(30, null, 90), entry(31, null, 90), entry(33, null, 90)]))!;
    expect(m.basis).toBe("interval");
    expect(m.avg_effort).toBeCloseTo(31.3333, 3);
    expect(m.total_distance_m).toBeNull();
    expect(m.fade_pct).toBeCloseTo(10, 5);
  });

  it("returns null for an empty session and no fatigue point when improving", () => {
    expect(sessionMetrics(session("C", "2026-11-23", []))).toBeNull();
    const improving = sessionMetrics(session("D", "2026-11-24", [entry(13), entry(12.8), entry(12.5)]))!;
    expect(improving.fade_pct).toBeLessThan(0);
    expect(improving.fatigue_point).toBeNull();
  });

  it("compares sessions and sorts trend points by date", () => {
    const a = session("A", "2026-11-20", [entry(12), entry(12.5), entry(13), entry(13.5)]);
    const b = session("B", "2026-11-22", [entry(12), entry(12), entry(12), entry(12)]);
    const { comparison } = compareSessions(a, b);
    expect(comparison.comparable).toBe(true);
    expect(comparison.effort_delta_pct).toBeCloseTo(-5.882, 2);
    expect(comparison.fade_delta_pp).toBeCloseTo(-8.1633, 2);

    const points = trendSeries([b, a], "avg_effort");
    expect(points.map((p) => p.session_id)).toEqual(["A", "B"]);
    expect(points[1].value).toBeCloseTo(12, 5);
  });

  it("parses and formats times", () => {
    expect(parseTimeInput("1:23.4")).toBeCloseTo(83.4, 5);
    expect(parseTimeInput("83.4")).toBeCloseTo(83.4, 5);
    expect(parseTimeInput("1,5")).toBeCloseTo(1.5, 5);
    expect(parseTimeInput("1:02:03")).toBe(3723);
    expect(parseTimeInput("1:75")).toBeNull();
    expect(parseTimeInput("abc")).toBeNull();
    expect(parseTimeInput("0")).toBeNull();
    expect(parseTimeInput("0:00")).toBeNull();
    expect(formatSeconds(83.4)).toBe("1:23.40");
    expect(formatSeconds(12.75)).toBe("0:12.75");
    expect(formatSeconds(3723)).toBe("62:03.00");
  });
});
