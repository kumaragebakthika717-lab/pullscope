import { describe, expect, it } from "vitest";
import { formatGap, formatReaction, summarizeReactions } from "./reaction";
import type { ReactionRound } from "./types";

function round(start: number, left: number | null, right: number | null, id = `${start}`): ReactionRound {
  return { id, start_t: start, left_t: left, right_t: right };
}

describe("reaction summary", () => {
  it("computes who moved first and the gap on a complete round", () => {
    const summary = summarizeReactions([round(10, 10.2, 10.35)], 30);
    expect(summary.total).toBe(1);
    expect(summary.complete).toBe(1);
    expect(summary.incomplete).toBe(0);
    expect(summary.invalid).toBe(0);
    expect(summary.left.starts).toBe(1);
    expect(summary.right.starts).toBe(0);
    expect(summary.rounds[0].winner).toBe("left");
    expect(summary.rounds[0].left_rt).toBeCloseTo(0.2, 6);
    expect(summary.rounds[0].right_rt).toBeCloseTo(0.35, 6);
    expect(summary.rounds[0].gap).toBeCloseTo(0.15, 6);
    expect(summary.avg_gap).toBeCloseTo(0.15, 6);
  });

  it("orders rounds by start signal and averages both pullers", () => {
    const summary = summarizeReactions(
      [round(40, 40.5, 40.2, "late"), round(5, 5.1, 5.3, "early"), round(20, 20.4, 20.3, "middle")],
      30,
    );
    expect(summary.rounds.map((item) => item.id)).toEqual(["early", "middle", "late"]);
    expect(summary.rounds.map((item) => item.round)).toEqual([1, 2, 3]);
    expect(summary.left.starts).toBe(1);
    expect(summary.right.starts).toBe(2);
    expect(summary.left.avg_rt).toBeCloseTo((0.1 + 0.4 + 0.5) / 3, 6);
    expect(summary.right.avg_rt).toBeCloseTo((0.3 + 0.3 + 0.2) / 3, 6);
    expect(summary.left.fastest_rt).toBeCloseTo(0.1, 6);
    expect(summary.right.fastest_rt).toBeCloseTo(0.2, 6);
    expect(summary.avg_gap).toBeCloseTo((0.2 + 0.1 + 0.3) / 3, 6);
  });

  it("keeps a single stamp but withholds the head-to-head result", () => {
    const summary = summarizeReactions([round(3, 3.25, null), round(9, null, 9.4)], 30);
    expect(summary.complete).toBe(0);
    expect(summary.incomplete).toBe(2);
    expect(summary.left.starts).toBe(0);
    expect(summary.right.starts).toBe(0);
    expect(summary.left.reactions).toBe(1);
    expect(summary.right.reactions).toBe(1);
    expect(summary.left.avg_rt).toBeCloseTo(0.25, 6);
    expect(summary.right.avg_rt).toBeCloseTo(0.4, 6);
    expect(summary.rounds[0].winner).toBeNull();
    expect(summary.avg_gap).toBeNull();
  });

  it("flags a reaction stamped before the go and leaves it out of the stats", () => {
    const summary = summarizeReactions([round(10, 9.8, 10.2), round(30, 30.3, 30.25)], 30);
    expect(summary.invalid).toBe(1);
    expect(summary.complete).toBe(1);
    expect(summary.left.starts).toBe(0);
    expect(summary.right.starts).toBe(1);
    expect(summary.left.reactions).toBe(1);
    expect(summary.left.avg_rt).toBeCloseTo(0.3, 6);
    expect(summary.rounds[0].invalid).toBe(true);
    expect(summary.rounds[0].winner).toBeNull();
    expect(summary.avg_gap).toBeCloseTo(0.05, 6);
  });

  it("tolerates a same-frame stamp and treats equal reactions as a tie", () => {
    const sameFrame = summarizeReactions([round(10, 10 - 0.01, 10)], 30);
    expect(sameFrame.invalid).toBe(0);
    expect(sameFrame.rounds[0].left_rt).toBe(0);
    expect(sameFrame.rounds[0].right_rt).toBe(0);
    expect(sameFrame.rounds[0].winner).toBe("tie");
    expect(sameFrame.ties).toBe(1);
    expect(sameFrame.left.starts).toBe(0);
    expect(sameFrame.right.starts).toBe(0);
  });

  it("handles an empty match", () => {
    const summary = summarizeReactions([], 30);
    expect(summary.rounds).toEqual([]);
    expect(summary.total).toBe(0);
    expect(summary.left).toEqual({ starts: 0, reactions: 0, avg_rt: null, fastest_rt: null });
    expect(summary.right).toEqual({ starts: 0, reactions: 0, avg_rt: null, fastest_rt: null });
    expect(summary.avg_gap).toBeNull();
  });
});

describe("reaction formatting", () => {
  it("prints sub-second values in milliseconds", () => {
    expect(formatReaction(0.2)).toBe("200 ms");
    expect(formatReaction(0.033)).toBe("33 ms");
    expect(formatReaction(1.2)).toBe("1.20 s");
    expect(formatReaction(-5.43)).toBe("-5.43 s");
    expect(formatReaction(0)).toBe("0 ms");
    expect(formatReaction(null)).toBe("—");
    expect(formatGap(0.15)).toBe("150 ms");
    expect(formatGap(1.05)).toBe("1.05 s");
  });
});