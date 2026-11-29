import { describe, expect, it } from "vitest";
import {
  AUTO_METRICS,
  DEFAULT_ENDURANCE_ATTRIBUTES,
  autoReadout,
  computeEnduranceMetrics,
  type MotionSample,
} from "./endurance";
import { formatSeconds, parseTimeInput } from "./format";

const DT = 0.25;

function build(segments: Array<[number, number]>, dt = DT): MotionSample[] {
  const out: MotionSample[] = [];
  let t = 0;
  for (const [duration, value] of segments) {
    const count = Math.round(duration / dt);
    for (let i = 0; i < count; i++) {
      out.push({ t: Number(t.toFixed(3)), m: value });
      t += dt;
    }
  }
  return out;
}

describe("seeded endurance rubric", () => {
  it("has unique ids, evidence and a metric only where auto analysis applies", () => {
    expect(DEFAULT_ENDURANCE_ATTRIBUTES.length).toBe(20);
    const ids = new Set(DEFAULT_ENDURANCE_ATTRIBUTES.map((attribute) => attribute.id));
    expect(ids.size).toBe(DEFAULT_ENDURANCE_ATTRIBUTES.length);
    for (const attribute of DEFAULT_ENDURANCE_ATTRIBUTES) {
      expect(attribute.evidence.length).toBeGreaterThan(20);
      expect(attribute.display_order).toBeGreaterThan(0);
      if (attribute.mode === "auto") expect(attribute.metric).not.toBeNull();
      else expect(attribute.metric).toBeNull();
    }
  });

  it("covers every auto metric in the readout helper", () => {
    const metrics = computeEnduranceMetrics(build([[1, 0], [2, 0.8], [1, 1], [1, 0.4], [2, 0]]), 6)!;
    for (const metric of AUTO_METRICS) {
      const readout = autoReadout(metric, metrics);
      expect(readout.label.length).toBeGreaterThan(0);
      expect(readout.detail.length).toBeGreaterThan(0);
    }
  });
});

describe("motion metrics", () => {
  it("segments bursts and pauses", () => {
    const metrics = computeEnduranceMetrics(build([[1, 0], [2, 0.8], [1.5, 0], [2, 0.6], [2, 0]]), 8.5)!;
    expect(metrics).not.toBeNull();
    expect(metrics.burst_count).toBe(2);
    expect(metrics.pause_count).toBe(3);
    expect(metrics.active_sec).toBeCloseTo(4, 1);
    expect(metrics.work_ratio).toBeCloseTo(0.47, 1);
    expect(metrics.longest_pause_sec).toBeCloseTo(2, 1);
    expect(metrics.settle_sec).toBeCloseTo(3, 1);
    expect(metrics.recovery_ratio).toBeGreaterThan(0.6);
    expect(metrics.decay_pct).not.toBeNull();
  });

  it("reports a negative decay when the second half slows down", () => {
    const metrics = computeEnduranceMetrics(build([[3, 1], [3, 0.5]]), 6)!;
    expect(metrics.decay_pct).toBeLessThan(-30);
    expect(metrics.burst_count).toBe(1);
    expect(metrics.pause_count).toBe(0);
    expect(metrics.settle_sec).toBeNull();
    expect(metrics.recovery_ratio).toBeNull();
    expect(metrics.work_ratio).toBeCloseTo(1, 1);
  });

  it("requires at least four samples and a positive window", () => {
    expect(computeEnduranceMetrics([], 5)).toBeNull();
    expect(computeEnduranceMetrics(build([[0.5, 1]]), 5)).toBeNull();
    expect(computeEnduranceMetrics(build([[2, 1]]), 0)).toBeNull();
  });

  it("keeps the chart series bounded", () => {
    const metrics = computeEnduranceMetrics(build([[600, 0.5]]), 600)!;
    expect(metrics.series.length).toBeLessThanOrEqual(241);
    expect(metrics.series[metrics.series.length - 1].t).toBeCloseTo(599.75, 1);
  });
});

describe("auto readouts", () => {
  it("flags tempo decay and a good settle time", () => {
    const good = computeEnduranceMetrics(build([[0.5, 0.8], [1, 0], [2, 0.8]]), 3.5)!;
    expect(autoReadout("tempo_decay", good).tone).toBe("good");
    expect(autoReadout("settle", good).tone).toBe("good");

    const fading = computeEnduranceMetrics(build([[3, 1], [3, 0.4]]), 6)!;
    expect(autoReadout("tempo_decay", fading).tone).toBe("watch");
  });

  it("formats work density and duration", () => {
    const metrics = computeEnduranceMetrics(build([[1, 0], [2, 0.8], [1, 0]]), 4)!;
    expect(autoReadout("work_ratio", metrics).label).toMatch(/% moving$/);
    expect(autoReadout("duration", metrics).label).toBe(formatSeconds(metrics.analyzed_sec, 1));
  });
});

describe("time helpers", () => {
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