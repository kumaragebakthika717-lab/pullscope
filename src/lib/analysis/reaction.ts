import type { ReactionRound } from "./types";

export type ReactionSide = "left" | "right";
export type RoundWinner = ReactionSide | "tie";

export type RoundReaction = {
  id: string;
  /** 1-based position in the match, ordered by start time. */
  round: number;
  start_t: number;
  left_t: number | null;
  right_t: number | null;
  /** Reaction time in seconds: move time minus the start signal. */
  left_rt: number | null;
  right_rt: number | null;
  /** Who moved first. Null until both pullers have a valid reaction. */
  winner: RoundWinner | null;
  /** Absolute difference between the two reaction times. */
  gap: number | null;
  /** A stamp earlier than the start signal; the round is excluded from the head-to-head stats. */
  invalid: boolean;
};

export type SideReactionStats = {
  /** Rounds this puller moved first. */
  starts: number;
  reactions: number;
  avg_rt: number | null;
  fastest_rt: number | null;
};

export type ReactionSummary = {
  rounds: RoundReaction[];
  total: number;
  /** Rounds with both reaction times stamped. */
  complete: number;
  /** Rounds missing at least one reaction. */
  incomplete: number;
  invalid: number;
  ties: number;
  left: SideReactionStats;
  right: SideReactionStats;
  /** Mean gap between first and second movement across complete rounds. */
  avg_gap: number | null;
};

/**
 * A stamp can land on the same frame as the start signal because the player seeks to the
 * middle of a frame; allow half a frame of slack before calling a reaction "before the go".
 */
function frameSlack(fps: number): number {
  return 0.5 / Math.max(1, fps);
}

function reactionTime(t: number | null, start: number): number | null {
  if (t === null) return null;
  return t - start;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sideStats(reactions: number[], starts: number): SideReactionStats {
  return {
    starts,
    reactions: reactions.length,
    avg_rt: average(reactions),
    fastest_rt: reactions.length ? Math.min(...reactions) : null,
  };
}

export function summarizeReactions(rounds: readonly ReactionRound[], fps: number): ReactionSummary {
  const ordered = [...rounds].sort((a, b) => a.start_t - b.start_t);
  const slack = frameSlack(fps);

  const results: RoundReaction[] = ordered.map((round, index) => {
    const rawLeft = reactionTime(round.left_t, round.start_t);
    const rawRight = reactionTime(round.right_t, round.start_t);
    const invalid =
      (rawLeft !== null && rawLeft < -slack) || (rawRight !== null && rawRight < -slack);
    const left = invalid ? rawLeft : rawLeft === null ? null : Math.max(0, rawLeft);
    const right = invalid ? rawRight : rawRight === null ? null : Math.max(0, rawRight);
    const both = left !== null && right !== null && !invalid;
    let winner: RoundWinner | null = null;
    let gap: number | null = null;
    if (both) {
      gap = Math.abs(left - right);
      winner = gap < 1e-6 ? "tie" : left < right ? "left" : "right";
    }
    return {
      id: round.id,
      round: index + 1,
      start_t: round.start_t,
      left_t: round.left_t,
      right_t: round.right_t,
      left_rt: left,
      right_rt: right,
      winner,
      gap,
      invalid,
    };
  });

  const valid = results.filter((result) => !result.invalid);
  const complete = valid.filter((result) => result.left_rt !== null && result.right_rt !== null);
  const leftReactions = valid.flatMap((result) => (result.left_rt === null ? [] : [result.left_rt]));
  const rightReactions = valid.flatMap((result) => (result.right_rt === null ? [] : [result.right_rt]));

  return {
    rounds: results,
    total: results.length,
    complete: complete.length,
    incomplete: results.length - complete.length - results.filter((result) => result.invalid).length,
    invalid: results.filter((result) => result.invalid).length,
    ties: complete.filter((result) => result.winner === "tie").length,
    left: sideStats(leftReactions, complete.filter((result) => result.winner === "left").length),
    right: sideStats(rightReactions, complete.filter((result) => result.winner === "right").length),
    avg_gap: average(complete.flatMap((result) => (result.gap === null ? [] : [result.gap]))),
  };
}

/** Reaction times read best in milliseconds; longer values fall back to seconds. */
export function formatReaction(rt: number | null): string {
  if (rt === null || !Number.isFinite(rt)) return "—";
  return Math.abs(rt) < 1 ? `${Math.round(rt * 1000)} ms` : `${rt.toFixed(2)} s`;
}

export function formatGap(gap: number | null): string {
  if (gap === null || !Number.isFinite(gap)) return "—";
  return Math.abs(gap) < 1 ? `${Math.round(gap * 1000)} ms` : `${gap.toFixed(2)} s`;
}