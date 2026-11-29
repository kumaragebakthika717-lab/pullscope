/**
 * Endurance analysis for armwrestling, kept entirely on-device.
 *
 * The attribute list is seeded from published armwrestling and forearm-endurance research.
 * Only some attributes can be estimated from match video, and those estimates are motion
 * proxies (pixel change), not force, EMG or oxygen measurements. Every auto value says so.
 */

import { formatSeconds } from "./format";

export type EnduranceCategory = "load" | "grip" | "force" | "position" | "capacity";
export type EnduranceMode = "auto" | "assisted" | "manual";

export type AutoMetric =
  | "duration"
  | "work_ratio"
  | "pause_structure"
  | "tempo_decay"
  | "burst_structure"
  | "settle"
  | "recovery"
  | "pacing";

export type EnduranceAttribute = {
  id: string;
  name: string;
  description: string;
  category: EnduranceCategory;
  mode: EnduranceMode;
  /** Set when a value can be derived from the video motion analysis. */
  metric: AutoMetric | null;
  /** Why the attribute is in the rubric, with the source it came from. */
  evidence: string;
  display_order: number;
  is_active: boolean;
  seeded: boolean;
};

export const ENDURANCE_CATEGORY_ORDER: EnduranceCategory[] = ["load", "grip", "force", "position", "capacity"];

export const ENDURANCE_CATEGORIES: Record<EnduranceCategory, { label: string; blurb: string }> = {
  load: {
    label: "Match load",
    blurb: "How much work the match itself demands: bout length, rounds, active time and rest.",
  },
  grip: {
    label: "Grip & hand",
    blurb: "Holding the lock, slips and strap rounds — the hand is the first link to fail.",
  },
  force: {
    label: "Force retention",
    blurb: "Whether output holds up inside a round and across rounds. Video can only see motion.",
  },
  position: {
    label: "Positional sustainability",
    blurb: "Holding or escaping a position without fouling, and how each side compares.",
  },
  capacity: {
    label: "Measured capacity",
    blurb: "Field or lab tests you record yourself. These cannot be read from match footage.",
  },
};

export const ENDURANCE_MODES: Record<EnduranceMode, { label: string; hint: string }> = {
  auto: { label: "Auto from video", hint: "Filled in from the on-device motion analysis." },
  assisted: { label: "Assisted", hint: "Video gives a starting point; you confirm or correct it." },
  manual: { label: "Manual", hint: "Needs a test or observation the video cannot provide." },
};

type SeedAttribute = Omit<EnduranceAttribute, "display_order" | "is_active" | "seeded">;

const SEED: SeedAttribute[] = [
  {
    id: "end-bout-duration",
    name: "Bout duration",
    description: "Time from the go to the pin for one pull. Mark the analysed window to the actual round.",
    category: "load",
    mode: "auto",
    metric: "duration",
    evidence:
      "Kawa timed fights at 200 fps: mean ≈6.6 ± 0.4 s (women) and 7.1 ± 0.5 s (men), with 27% of men's bouts over 9 s.",
  },
  {
    id: "end-round-count",
    name: "Rounds completed",
    description: "Rounds in the match and how many went the distance. Rule set matters.",
    category: "load",
    mode: "assisted",
    metric: null,
    evidence:
      "EVW supermatches are best of 5 (best of 7 for titles); WAF runs double elimination. Rest structure differs (see below).",
  },
  {
    id: "end-work-density",
    name: "Work density",
    description: "Share of the round with visible motion. Low density means long holds or stalls, not necessarily low effort.",
    category: "load",
    mode: "auto",
    metric: "work_ratio",
    evidence:
      "Motion share is a video proxy. No study validates pixel change as force; treat it as a pacing signal only.",
  },
  {
    id: "end-between-round-rest",
    name: "Between-round recovery",
    description: "Rest available before the next pull and how much motion returns after it.",
    category: "load",
    mode: "assisted",
    metric: null,
    evidence:
      "EVW allows 60 s between rounds and pullers switch sides. WAF sets no standard break between matches. The video only shows motion rebound.",
  },
  {
    id: "end-pacing-profile",
    name: "Pacing profile",
    description: "Burst-and-stall cadence: how many separate attacks happen per minute of the round.",
    category: "force",
    mode: "auto",
    metric: "pacing",
    evidence:
      "Short bouts lean on fast anaerobic output (Kawa), so repeated bursts matter more than a steady grind. Cadence is read from motion peaks.",
  },
  {
    id: "end-tempo-decay",
    name: "Tempo decay",
    description: "Second-half motion rate compared with the first half. A drop is a fatigue proxy, not a force measurement.",
    category: "force",
    mode: "auto",
    metric: "tempo_decay",
    evidence:
      "Markerless-video studies report kinematic drift as fatigue develops, but no single video metric is validated as a fatigue measure.",
  },
  {
    id: "end-pause-structure",
    name: "Pause & stall structure",
    description: "Number and length of stalls. Long pauses can be tactical (king's move) or a sign of reloading.",
    category: "force",
    mode: "auto",
    metric: "pause_structure",
    evidence:
      "Stalling is part of the sport and rule-dependent; the module reports pause length without assuming intent.",
  },
  {
    id: "end-burst-structure",
    name: "Burst length & count",
    description: "How many sustained attacks happen and how long each lasts before a reset.",
    category: "force",
    mode: "auto",
    metric: "burst_structure",
    evidence:
      "Repeated near-maximal efforts rely on creatine-phosphate resynthesis between bursts; motion segmentation approximates the bursts.",
  },
  {
    id: "end-settle-time",
    name: "Lock-up settle time",
    description: "Time until motion first settles for at least a second after the go.",
    category: "force",
    mode: "auto",
    metric: "settle",
    evidence:
      "A slow settle often means the pull turns into a grind from the start. Derived from motion only; no published armwrestling norm exists.",
  },
  {
    id: "end-post-pause-rebound",
    name: "Post-pause rebound",
    description: "Motion after a stall compared with motion just before it. Higher means the puller reloads after resting.",
    category: "force",
    mode: "auto",
    metric: "recovery",
    evidence:
      "Motion rebound is a rough reload signal. It is not perfusion or oxygen recovery, which needs NIRS in a lab.",
  },
  {
    id: "end-grip-hold",
    name: "Grip hold duration",
    description: "Time the lock holds before a slip or strap. Mark slips, or use rounds where the hands stay visible.",
    category: "grip",
    mode: "assisted",
    metric: null,
    evidence:
      "Grip is the first link to fail. Field tests use time-to-failure at a set %MVC; video needs a clear wrist view and slip markers.",
  },
  {
    id: "end-slip-strap",
    name: "Slip & strap frequency",
    description: "Slips per match and how many rounds restart in the strap.",
    category: "grip",
    mode: "manual",
    metric: null,
    evidence:
      "In EVW, after two slip rounds every later round starts strapped; WAF restarts in the strap after an unclear slip. Count from the footage.",
  },
  {
    id: "end-position-retention",
    name: "Position retention",
    description: "How long toproll, hook or press positions are held before an elbow foul or pin.",
    category: "position",
    mode: "assisted",
    metric: null,
    evidence:
      "Elbow and shoulder rules decide what counts as holding a position (WAF/EVW foul lists). Mark the losing moment, then divide by round time.",
  },
  {
    id: "end-defence-duration",
    name: "Defensive hold",
    description: "Time spent in a losing position before the pin or foul. Long defences are endurance even when the round is lost.",
    category: "position",
    mode: "assisted",
    metric: null,
    evidence:
      "Defensive endurance is visible as time under load; video shows the duration, not the force being resisted.",
  },
  {
    id: "end-side-balance",
    name: "Left/right endurance balance",
    description: "Compare how each arm holds up across rounds and sides.",
    category: "position",
    mode: "assisted",
    metric: null,
    evidence:
      "EVW pullers switch sides each round and shoulder rotator imbalance is common in armwrestlers (Gonzaga et al. 2026), so side matters.",
  },
  {
    id: "end-isometric-ttf",
    name: "Forearm isometric time-to-failure",
    description: "Seconds holding a set percentage of maximal voluntary contraction. Record from a field test.",
    category: "capacity",
    mode: "manual",
    metric: null,
    evidence:
      "Time-to-failure at 30% MVC is a standard forearm endurance test (Zhu et al. 2026) and is not observable in a match video.",
  },
  {
    id: "end-grip-endurance",
    name: "Grip strength endurance",
    description: "Repeated dynamometry or an intermittent contraction endurance test (ICET).",
    category: "capacity",
    mode: "manual",
    metric: null,
    evidence:
      "ICET at 70% MVIC (Wang et al. 2025) and repeated grip tests measure hand endurance outside the match.",
  },
  {
    id: "end-rfd",
    name: "Arm power & time-to-peak",
    description: "Rate of force development and time-to-peak force in a short maximal effort.",
    category: "capacity",
    mode: "manual",
    metric: null,
    evidence:
      "Coletta et al. 2025 (JSCR) found armwrestlers' rate-of-force advantage in a 3 s test disappeared in a 20 s sustained isometric test.",
  },
  {
    id: "end-shoulder-ratio",
    name: "Shoulder rotator endurance ratio",
    description: "External vs internal rotation endurance. Imbalance shows up as a durability risk.",
    category: "capacity",
    mode: "manual",
    metric: null,
    evidence:
      "Gonzaga et al. 2026 reports shoulder rotator-cuff imbalance in armwrestlers; tested with isokinetic or manual dynamometry.",
  },
  {
    id: "end-nirs",
    name: "Local oxygen extraction (NIRS)",
    description: "Forearm oxygen desaturation during a sustained hold. Lab equipment only.",
    category: "capacity",
    mode: "manual",
    metric: null,
    evidence:
      "Coletta et al. 2025 measured greater forearm deoxygenation in a 20 s sustained isometric test with NIRS. Match video cannot measure this.",
  },
];

export const DEFAULT_ENDURANCE_ATTRIBUTES: EnduranceAttribute[] = SEED.map((attribute, index) => ({
  ...attribute,
  display_order: index + 1,
  is_active: true,
  seeded: true,
}));

export const ENDURANCE_RESEARCH_NOTE =
  "Seeded from peer-reviewed armwrestling and forearm-endurance work (Coletta 2025; Gonzaga 2026; Kawa fight-duration study; Zhu 2026; Wang 2025) plus WAF/EVW rule sets. Auto values are motion proxies, not force or EMG.";

/* ------------------------------------------------------------------ */
/* Motion math                                                         */
/* ------------------------------------------------------------------ */

export type MotionSample = { t: number; m: number };

export type EnduranceMetrics = {
  analyzed_sec: number;
  sample_dt: number;
  active_sec: number;
  work_ratio: number;
  pause_count: number;
  pause_sec: number;
  longest_pause_sec: number;
  mean_pause_sec: number;
  burst_count: number;
  mean_burst_sec: number;
  tempo_per_min: number;
  first_half_motion: number;
  second_half_motion: number;
  decay_pct: number | null;
  settle_sec: number | null;
  recovery_ratio: number | null;
  peak_t: number;
  peak_motion: number;
  /** Smoothed, normalized motion for charting. */
  series: { t: number; m: number }[];
};

/** Hysteresis keeps soft transitions from flickering between active and paused. */
const ACTIVE_ON = 0.28;
const ACTIVE_OFF = 0.16;
const MIN_ACTIVE_SEC = 0.25;
const MIN_PAUSE_SEC = 0.4;

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

type Run = { value: boolean; start: number; end: number };

function toRuns(flags: boolean[]): Run[] {
  const runs: Run[] = [];
  for (let i = 0; i < flags.length; i++) {
    const last = runs[runs.length - 1];
    if (last && last.value === flags[i]) last.end = i;
    else runs.push({ value: flags[i], start: i, end: i });
  }
  return runs;
}

/** Flips runs shorter than `minSamples` to `fillWith`. One pass is enough for this use. */
function mergeShortRuns(flags: boolean[], minSamples: number, fillWith: boolean): boolean[] {
  const runs = toRuns(flags);
  const next = [...flags];
  for (const run of runs) {
    if (run.value === fillWith) continue;
    if (run.end - run.start + 1 >= minSamples) continue;
    for (let i = run.start; i <= run.end; i++) next[i] = fillWith;
  }
  return next;
}

function mean(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

export function computeEnduranceMetrics(samples: MotionSample[], windowSec: number): EnduranceMetrics | null {
  const clean = samples
    .filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.m) && sample.m >= 0)
    .sort((a, b) => a.t - b.t);
  if (clean.length < 4 || !(windowSec > 0)) return null;

  const times = clean.map((sample) => sample.t);
  const raw = clean.map((sample) => sample.m);
  const span = Math.max(windowSec, times[times.length - 1] - times[0], 0.25);
  const dt = Math.max((times[times.length - 1] - times[0]) / (clean.length - 1), span / clean.length, 0.01);

  const scale = percentile(raw, 0.95) || 1;
  const normalized = raw.map((value) => Math.min(1, value / scale));
  const smooth = normalized.map((value, index) => {
    const before = normalized[index - 1] ?? value;
    const after = normalized[index + 1] ?? value;
    return before * 0.25 + value * 0.5 + after * 0.25;
  });

  let activeState = false;
  let flags = normalized.map((value) => {
    if (activeState) {
      if (value < ACTIVE_OFF) activeState = false;
    } else if (value >= ACTIVE_ON) {
      activeState = true;
    }
    return activeState;
  });
  flags = mergeShortRuns(flags, Math.max(1, Math.round(MIN_PAUSE_SEC / dt)), true);
  flags = mergeShortRuns(flags, Math.max(1, Math.round(MIN_ACTIVE_SEC / dt)), false);

  const runs = toRuns(flags);
  const runSec = (run: Run) => (run.end - run.start + 1) * dt;
  const activeRuns = runs.filter((run) => run.value);
  const pauseRuns = runs.filter((run) => !run.value);

  const analyzed = clean.length * dt;
  const activeSec = activeRuns.reduce((sum, run) => sum + runSec(run), 0);
  const pauseSec = pauseRuns.reduce((sum, run) => sum + runSec(run), 0);
  const longestPause = pauseRuns.reduce((max, run) => Math.max(max, runSec(run)), 0);

  const midTime = times[0] + span / 2;
  const firstHalf = mean(smooth.filter((_, index) => times[index] < midTime));
  const secondHalf = mean(smooth.filter((_, index) => times[index] >= midTime));
  const decay = firstHalf > 0.03 ? ((secondHalf - firstHalf) / firstHalf) * 100 : null;

  let settle: number | null = null;
  for (const run of pauseRuns) {
    if (run.start > 0 && runSec(run) >= 1) {
      settle = times[run.start];
      break;
    }
  }

  const windowSamples = Math.max(1, Math.round(0.8 / dt));
  const rebounds: number[] = [];
  for (const run of pauseRuns) {
    if (runSec(run) < 1 || run.end >= clean.length - 1) continue;
    const before = smooth.slice(Math.max(0, run.start - windowSamples), run.start);
    const after = smooth.slice(run.end + 1, Math.min(clean.length, run.end + 1 + windowSamples));
    const beforeMean = mean(before);
    const afterMean = mean(after);
    if (beforeMean > 0.02 && after.length) rebounds.push(afterMean / beforeMean);
  }
  const recovery = rebounds.length ? mean(rebounds) : null;

  let peakIndex = 0;
  for (let i = 1; i < smooth.length; i++) if (smooth[i] > smooth[peakIndex]) peakIndex = i;

  const maxPoints = 240;
  const step = Math.max(1, Math.ceil(clean.length / maxPoints));
  const series: { t: number; m: number }[] = [];
  for (let i = 0; i < clean.length; i += step) {
    series.push({ t: Number((times[i] - times[0]).toFixed(3)), m: Number(smooth[i].toFixed(3)) });
  }
  const lastT = Number((times[times.length - 1] - times[0]).toFixed(3));
  if (series[series.length - 1]?.t !== lastT) series.push({ t: lastT, m: Number(smooth[smooth.length - 1].toFixed(3)) });

  return {
    analyzed_sec: analyzed,
    sample_dt: dt,
    active_sec: activeSec,
    work_ratio: analyzed > 0 ? Math.min(1, activeSec / analyzed) : 0,
    pause_count: pauseRuns.length,
    pause_sec: pauseSec,
    longest_pause_sec: longestPause,
    mean_pause_sec: pauseRuns.length ? pauseSec / pauseRuns.length : 0,
    burst_count: activeRuns.length,
    mean_burst_sec: activeRuns.length ? activeSec / activeRuns.length : 0,
    tempo_per_min: analyzed > 0 ? activeRuns.length / (analyzed / 60) : 0,
    first_half_motion: firstHalf,
    second_half_motion: secondHalf,
    decay_pct: decay,
    settle_sec: settle,
    recovery_ratio: recovery,
    peak_t: times[peakIndex],
    peak_motion: smooth[peakIndex],
    series,
  };
}

export type AutoTone = "good" | "watch" | "neutral";
export type AutoReadout = { label: string; detail: string; tone: AutoTone };

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Turns a metric into a short readout. Thresholds are heuristics for review, not validated cut-offs. */
export function autoReadout(metric: AutoMetric, metrics: EnduranceMetrics): AutoReadout {
  switch (metric) {
    case "duration":
      return {
        label: formatSeconds(metrics.analyzed_sec, 1),
        detail: metrics.analyzed_sec >= 9 ? "longer bout — more glycolytic demand" : "short bout — mainly anaerobic power",
        tone: "neutral",
      };
    case "work_ratio":
      return {
        label: `${Math.round(metrics.work_ratio * 100)}% moving`,
        detail: `${formatSeconds(metrics.active_sec, 0)} active of ${formatSeconds(metrics.analyzed_sec, 0)}`,
        tone: "neutral",
      };
    case "pause_structure": {
      const share = metrics.analyzed_sec > 0 ? metrics.longest_pause_sec / metrics.analyzed_sec : 0;
      return {
        label: `${plural(metrics.pause_count, "pause")} · longest ${formatSeconds(metrics.longest_pause_sec, 1)}`,
        detail: share > 0.3 ? "one stall took over a third of the round" : `mean ${formatSeconds(metrics.mean_pause_sec, 1)}`,
        tone: share > 0.3 ? "watch" : "neutral",
      };
    }
    case "tempo_decay":
      return {
        label: metrics.decay_pct === null ? "—" : `${metrics.decay_pct > 0 ? "+" : ""}${metrics.decay_pct.toFixed(0)}%`,
        detail: "second half vs first half motion",
        tone: metrics.decay_pct === null ? "neutral" : metrics.decay_pct >= -15 ? "good" : metrics.decay_pct <= -35 ? "watch" : "neutral",
      };
    case "burst_structure":
      return {
        label: `${plural(metrics.burst_count, "burst")} · ${formatSeconds(metrics.mean_burst_sec, 1)} avg`,
        detail: `${metrics.tempo_per_min.toFixed(1)} bursts per minute`,
        tone: "neutral",
      };
    case "settle":
      return {
        label: metrics.settle_sec === null ? "never settled" : formatSeconds(metrics.settle_sec, 1),
        detail: "until motion first calms for 1 s",
        tone: metrics.settle_sec === null ? "neutral" : metrics.settle_sec <= 1 ? "good" : metrics.settle_sec > 3 ? "watch" : "neutral",
      };
    case "recovery":
      return {
        label: metrics.recovery_ratio === null ? "—" : `${Math.round(metrics.recovery_ratio * 100)}% of pre-stall motion`,
        detail: "motion rebound after a stall",
        tone: metrics.recovery_ratio === null ? "neutral" : metrics.recovery_ratio >= 1.05 ? "good" : metrics.recovery_ratio < 0.8 ? "watch" : "neutral",
      };
    case "pacing":
      return {
        label: `${plural(metrics.burst_count, "burst")} in ${formatSeconds(metrics.analyzed_sec, 0)}`,
        detail: metrics.work_ratio >= 0.6 ? "continuous grind" : metrics.burst_count >= 3 ? "burst-and-reset" : "few long efforts",
        tone: "neutral",
      };
  }
}

export const AUTO_METRICS: AutoMetric[] = [
  "duration",
  "work_ratio",
  "pause_structure",
  "tempo_decay",
  "burst_structure",
  "settle",
  "recovery",
  "pacing",
];