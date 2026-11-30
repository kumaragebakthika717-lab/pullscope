"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Crosshair, Info, Loader2, RotateCcw, ScanLine, Trash2 } from "lucide-react";
import type { ChartConfiguration } from "chart.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ChartCanvas } from "@/components/analysis/chart-canvas";
import { TrackerOverlay } from "@/components/tracker-lab/tracker-overlay";
import { TrackerVectorPanel } from "@/components/tracker-lab/tracker-vector-panel";
import { VideoPlayer, type PlayerHandle, type VideoSource } from "@/components/workspace/video-player";
import { createTimeStore, useTime, type TimeStore } from "@/lib/time-store";
import { formatDate, formatSeconds } from "@/lib/analysis/format";
import { formatDeg, summarizeTracking } from "@/lib/tracker/geometry";
import { trackPose, type PoseProgress } from "@/lib/tracker/pose";
import { TRACKER_LIMITS, TRACKER_RESEARCH, TRACKER_VECTOR_MODEL } from "@/lib/tracker/research";
import type { TrackerArmMetrics, TrackerSession, TrackerWindow } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";

const GRADE_LABEL: Record<string, string> = {
  "peer-reviewed": "peer-reviewed",
  conference: "conference",
  coaching: "coaching",
  tooling: "tooling",
};

export function TrackerReview({
  session,
  source,
  onChange,
  onClose,
  onDelete,
  onAttachVideo,
}: {
  session: TrackerSession;
  source: VideoSource | null;
  onChange: (next: TrackerSession) => void;
  onClose: () => void;
  onDelete: () => void;
  onAttachVideo: (file: File, keep: boolean) => Promise<void>;
}) {
  const player = useRef<PlayerHandle>(null);
  const [timeStore] = useState<TimeStore>(createTimeStore);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<PoseProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [overlay, setOverlay] = useState(true);
  const [attaching, setAttaching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const latest = useRef(session);
  latest.current = session;

  const tracking = session.tracking;
  const window_ = session.window;
  const summary = useMemo(
    () => (tracking && window_ ? summarizeTracking(tracking, window_) : null),
    [tracking, window_],
  );
  const aName = session.a_name || "Frame-left puller";
  const bName = session.b_name || "Frame-right puller";
  const names = { a: aName, b: bName };

  const canTrack =
    source?.kind === "upload" && !!window_ && window_.end_sec - window_.start_sec >= 1 && !analyzing;

  function commit(next: TrackerSession) {
    latest.current = next;
    onChange(next);
  }

  function setWindow(next: TrackerWindow) {
    commit({ ...latest.current, window: next, updated_at: new Date().toISOString() });
  }

  async function runTracking() {
    if (!source || source.kind !== "upload") {
      setError("Tracking needs an uploaded file or a direct video link. YouTube frames cannot be read in the browser.");
      return;
    }
    const current = latest.current;
    if (!current.window || current.window.end_sec - current.window.start_sec < 1) {
      setError("Mark a round of at least one second first.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setAnalyzing(true);
    setError(null);
    setProgress({ done: 0, total: 0, phase: "loading" });
    try {
      const result = await trackPose(source.url, current.window.start_sec, current.window.end_sec, {
        onProgress: setProgress,
        signal: controller.signal,
      });
      const last = result.frames.at(-1);
      const endSec = last ? Math.min(current.window.end_sec, last.t + result.sample_sec) : current.window.end_sec;
      commit({
        ...latest.current,
        tracking: result,
        aspect: result.aspect,
        window: { start_sec: current.window.start_sec, end_sec: Number(endSec.toFixed(2)) },
        updated_at: new Date().toISOString(),
      });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      abortRef.current = null;
      setAnalyzing(false);
      setProgress(null);
    }
  }

  const elbowChart = useMemo<ChartConfiguration | null>(() => {
    if (!summary || !window_) return null;
    const start = window_.start_sec;
    const toPoints = (rows: { t: number; deg: number }[]) =>
      rows.map((row) => ({ x: Number((row.t - start).toFixed(2)), y: row.deg }));
    return {
      type: "line",
      data: {
        datasets: [
          {
            label: aName,
            data: toPoints(summary.a.elbow_series),
            borderColor: "#f59e0b",
            backgroundColor: "rgba(245, 158, 11, 0.10)",
            tension: 0.25,
            pointRadius: 0,
            pointHoverRadius: 3,
            spanGaps: true,
          },
          {
            label: bName,
            data: toPoints(summary.b.elbow_series),
            borderColor: "#22d3ee",
            backgroundColor: "rgba(34, 211, 238, 0.10)",
            tension: 0.25,
            pointRadius: 0,
            pointHoverRadius: 3,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "nearest", intersect: false },
        plugins: {
          legend: { display: true, labels: { boxWidth: 10, boxHeight: 2 } },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${Number(ctx.parsed.y).toFixed(1)}°`,
            },
          },
        },
        scales: {
          x: {
            type: "linear",
            grid: { display: false },
            ticks: { maxTicksLimit: 8, maxRotation: 0 },
            title: { display: true, text: "seconds after round start" },
          },
          y: {
            grid: { color: "rgba(255,255,255,0.06)" },
            title: { display: true, text: "elbow angle (°)" },
          },
        },
      },
    };
  }, [summary, window_, aName, bName]);

  const totalSamples = tracking?.frames.length ?? 0;
  const coverageA = totalSamples ? Math.round(((tracking?.detected.a ?? 0) / totalSamples) * 100) : 0;
  const coverageB = totalSamples ? Math.round(((tracking?.detected.b ?? 0) / totalSamples) * 100) : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Back to tracking sessions">
            <ArrowLeft />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold uppercase tracking-wide">{session.title}</h1>
              <Badge variant="outline">pose tracking</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {formatDate(session.date)}
              {session.event_name ? ` · ${session.event_name}` : ""} · {names.a} vs {names.b}
            </p>
          </div>
        </div>
        <Button size="sm" variant="ghost" className="hover:text-bad" onClick={onDelete}>
          <Trash2 /> Delete
        </Button>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          {source ? (
            <div className="relative">
              <VideoPlayer
                ref={player}
                source={source}
                fps={session.fps}
                timeStore={timeStore}
                onDuration={(duration) => {
                  const base = latest.current;
                  if (!base.duration_sec || Math.abs(base.duration_sec - duration) > 0.5) {
                    commit({ ...base, duration_sec: duration, updated_at: new Date().toISOString() });
                  }
                }}
              />
              {tracking && overlay && (
                <div className="pointer-events-none absolute inset-x-0 top-0 aspect-video">
                  <TrackerOverlay tracking={tracking} timeStore={timeStore} visible={overlay} />
                </div>
              )}
              {tracking && (
                <div className="absolute right-2 top-2 z-20">
                  <Button size="sm" variant="outline" className="bg-black/60 backdrop-blur" onClick={() => setOverlay((v) => !v)}>
                    <ScanLine /> {overlay ? "Hide skeleton" : "Show skeleton"}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Video not loaded</CardTitle>
                <CardDescription>
                  {session.video_stored
                    ? "The saved copy is missing from this browser. Reattach the file to replay the overlay."
                    : "This session was saved without keeping the video. Reattach the file to track and replay it."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-matroska,video/*"
                  disabled={attaching}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setAttaching(true);
                    await onAttachVideo(file, true);
                    setAttaching(false);
                  }}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Mark the round</CardTitle>
              <CardDescription>
                Set the start to the &ldquo;go&rdquo; and the end where you stop caring. Arm-angle change is measured from
                the first 0.6 s to the last 0.6 s of this window.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <WindowBar
                player={player}
                timeStore={timeStore}
                range={window_}
                duration={session.duration_sec}
                disabled={!source}
                onChange={setWindow}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button onClick={() => void runTracking()} disabled={!canTrack} className="font-semibold">
                  {analyzing ? <Loader2 className="animate-spin" /> : tracking ? <RotateCcw /> : <Crosshair />}
                  {analyzing ? "Tracking…" : tracking ? "Re-run tracking" : "Track movement"}
                </Button>
                {analyzing && (
                  <>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {progress?.phase === "loading"
                        ? "loading pose + hand models…"
                        : progress && progress.total > 0
                          ? `${progress.done} / ${progress.total} frames`
                          : "starting…"}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => abortRef.current?.abort()}>
                      Cancel
                    </Button>
                  </>
                )}
              </div>
              {error && (
                <p className="mt-3 rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-xs text-bad" role="alert">
                  {error}
                </p>
              )}
              {source?.kind === "youtube" && (
                <p className="mt-3 flex items-start gap-2 rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  YouTube plays here, but its frames cannot be read in the browser. Upload the clip for tracking.
                </p>
              )}
            </CardContent>
          </Card>

          {summary && tracking ? (
            <>
              <ArmAngleHeadline summary={summary} names={names} />

              <div className="grid gap-3 sm:grid-cols-3">
                <MetricCard label="Frames sampled" value={String(totalSamples)} detail={`~${Math.round(1 / tracking.sample_sec)} fps`} />
                <MetricCard label="Coverage · left" value={`${coverageA}%`} detail={names.a} />
                <MetricCard label="Coverage · right" value={`${coverageB}%`} detail={names.b} />
              </div>

              {(coverageA < 35 || coverageB < 35) && (
                <p className="rounded-md border border-brand/40 bg-brand/10 px-3 py-2 text-xs text-brand">
                  One puller was detected in fewer than 35% of samples. Keep both upper bodies in frame with the arms
                  unobstructed — occlusion makes the deltas unreliable.
                </p>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Elbow angle across the round</CardTitle>
                  <CardDescription>
                    Flexion at the elbow for each puller. A falling line means the arm is bending under the pull.
                  </CardDescription>
                </CardHeader>
                <CardContent>{elbowChart && <ChartCanvas config={elbowChart} ariaLabel="Elbow angle over the round" />}</CardContent>
              </Card>

              <HandVectorsCard summary={summary} names={names} />

              <TrackerVectorPanel summary={summary} names={names} />

              <ResearchCard />
            </>
          ) : (
            <div className="grid place-items-center gap-2 rounded-xl border border-dashed py-10 text-center">
              <Crosshair className="size-8 text-muted-foreground" />
              <p className="text-sm font-semibold">No tracking yet</p>
              <p className="max-w-md text-xs text-muted-foreground">
                Mark the round start, then track movement. The skeleton overlay and the angle, hand-vector and resultant
                readouts appear here.
              </p>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <Card size="sm">
            <CardHeader>
              <CardDescription>How to read it</CardDescription>
              <CardTitle className="text-base">Kinematics, not force</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>
                Video gives joint angles and hand orientation. It does not measure newtons, EMG or joint torque, so every
                number here is a movement proxy.
              </p>
              <p>
                Pulling arm is assumed to be the one nearest the opponent: right arm for the frame-left puller, left arm
                for the frame-right puller. Mirrored footage flips this.
              </p>
              <p>The overlay replays at about three samples per second and snaps to the nearest tracked frame.</p>
            </CardContent>
          </Card>
          <Card size="sm">
            <CardHeader>
              <CardDescription>Skeleton colours</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-brand" /> {names.a}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-cyan-400" /> {names.b}
              </span>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function ArmAngleHeadline({
  summary,
  names,
}: {
  summary: ReturnType<typeof summarizeTracking>;
  names: { a: string; b: string };
}) {
  const rows = [
    { key: "a" as const, name: names.a, data: summary.a },
    { key: "b" as const, name: names.b, data: summary.b },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Arm angle after the start</CardTitle>
        <CardDescription>
          Change in elbow flexion from the first 0.6 s to the last 0.6 s. Negative means the arm bent further.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        {rows.map(({ key, name, data }) => {
          const delta = data.delta?.elbow_deg ?? null;
          return (
            <div key={key} className="rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{name}</p>
                <span className={cn("size-2.5 rounded-full", key === "a" ? "bg-brand" : "bg-cyan-400")} />
              </div>
              <p className="mt-1 font-display text-4xl font-bold tabular-nums">
                {delta === null ? "—" : formatDeg(delta)}
                <span className="ml-1 text-sm font-medium text-muted-foreground">elbow</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {data.start?.elbow_deg === null || data.start?.elbow_deg === undefined
                  ? "No start sample"
                  : `${absoluteDeg(data.start.elbow_deg)} at start → ${
                      data.end?.elbow_deg === null || data.end?.elbow_deg === undefined
                        ? "—"
                        : absoluteDeg(data.end.elbow_deg)
                    } at end`}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {delta === null
                  ? "Not enough visible samples for this puller."
                  : delta < -3
                    ? "Arm bent further under the pull."
                    : delta > 3
                      ? "Arm opened up / stayed more extended."
                      : "Arm angle held roughly steady."}
              </p>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function absoluteDeg(value: number): string {
  return `${Math.round(value)}°`;
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: string }) {  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="font-display text-2xl tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardContent className="truncate text-[11px] text-muted-foreground">{detail}</CardContent>
    </Card>
  );
}

function HandVectorsCard({
  summary,
  names,
}: {
  summary: ReturnType<typeof summarizeTracking>;
  names: { a: string; b: string };
}) {
  type Delta = NonNullable<ReturnType<typeof summarizeTracking>["a"]["delta"]>;
  const row = (
    label: string,
    hint: string,
    pick: (m: TrackerArmMetrics) => number | null,
    pickDelta: (d: Delta) => number | null,
    format: (v: number | null) => string,
  ) => {
    const sides = [
      { key: "a" as const, data: summary.a },
      { key: "b" as const, data: summary.b },
    ];
    return (
      <div key={label} className="space-y-1">
        <p className="text-sm font-medium">
          {label} <span className="text-[11px] font-normal text-muted-foreground">— {hint}</span>
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {sides.map(({ key, data }) => {
            const start = data.start ? pick(data.start) : null;
            const end = data.end ? pick(data.end) : null;
            const delta = data.delta ? pickDelta(data.delta) : null;
            const missingHand = start === null && end === null && delta === null;
            return (
              <div key={key} className="flex items-center justify-between gap-2 rounded-md bg-muted/30 px-2.5 py-1.5 text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className={cn("size-2 rounded-full", key === "a" ? "bg-brand" : "bg-cyan-400")} />
                  {names[key]}
                </span>
                {missingHand ? (
                  <span className="text-[11px] italic text-muted-foreground">hand not detected</span>
                ) : (
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {format(start)} → {format(end)}
                    <span className="ml-1.5 font-semibold text-foreground">{format(delta)}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Hand vectors: riser, pronation, wrist flexion</CardTitle>
        <CardDescription>
          Automatic changes from the tracked hand landmarks. Riser and wrist flexion are signed angles off the forearm;
          pronation is palm width over hand length — a lower ratio looks more pronated.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {row(
          "Riser",
          "hand axis toward the index knuckle, thumb side",
          (m) => m.riser_deg,
          (d) => d.riser_deg,
          (v) => formatDeg(v, 0),
        )}
        {row(
          "Pronation",
          "palm width / hand length; lower = more turned palm-down",
          (m) => m.pronation_ratio,
          (d) => d.pronation_ratio,
          (v) => (v === null ? "—" : v.toFixed(2)),
        )}
        {row(
          "Wrist flexion",
          "hand angle toward the middle knuckle, palm side",
          (m) => m.wrist_flex_deg,
          (d) => d.wrist_flex_deg,
          (v) => formatDeg(v, 0),
        )}
        <p className="text-[11px] text-muted-foreground">
          Δ pronation is shown as a plain ratio change; a negative delta means the palm turned further toward the table.
          These are 2D camera-plane proxies — wrist rotation is the least reliable of the three.
        </p>
      </CardContent>
    </Card>
  );
}

function ResearchCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ArrowUpRight className="size-4 text-brand" /> Evidence and limits
        </CardTitle>
        <CardDescription>
          The research this module leans on, graded by strength of evidence. Open an entry for the finding and source.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Resultant model</p>
          <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
            {TRACKER_VECTOR_MODEL.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sources</p>
          {TRACKER_RESEARCH.map((entry) => (
            <details key={entry.title} className="rounded-md border bg-muted/20 px-3 py-2">
              <summary className="cursor-pointer list-none text-sm font-medium">
                <span className="flex flex-wrap items-center gap-2">
                  {entry.title}
                  <Badge variant="outline" className="text-[10px] uppercase">
                    {GRADE_LABEL[entry.grade] ?? entry.grade}
                  </Badge>
                  <span className="font-mono text-[10px] text-muted-foreground">{entry.year}</span>
                </span>
              </summary>
              <p className="mt-2 text-xs text-muted-foreground">{entry.finding}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {entry.source} ·{" "}
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand underline decoration-brand/40 underline-offset-2"
                >
                  source
                </a>
              </p>
            </details>
          ))}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Limits</p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {TRACKER_LIMITS.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function WindowBar({
  player,
  timeStore,
  range,
  duration,
  disabled,
  onChange,
}: {
  player: { current: PlayerHandle | null };
  timeStore: TimeStore;
  range: TrackerWindow | null;
  duration: number | null;
  disabled: boolean;
  onChange: (next: TrackerWindow) => void;
}) {
  const time = useTime(timeStore);
  const start = range?.start_sec ?? null;
  const end = range?.end_sec ?? null;
  const length = start !== null && end !== null ? Math.max(0, end - start) : null;

  function setStart() {
    const now = player.current?.getCurrentTime() ?? time;
    const nextEnd = end !== null && end > now + 0.5 ? end : Math.max(now + 1, duration ?? now + 10);
    onChange({ start_sec: Math.max(0, now), end_sec: nextEnd });
  }

  function setEnd() {
    const now = player.current?.getCurrentTime() ?? time;
    const safeEnd = Math.max(now, 1);
    const nextStart = start !== null && start < safeEnd - 0.5 ? start : Math.max(0, safeEnd - 1);
    onChange({ start_sec: nextStart, end_sec: safeEnd });
  }

  function setFull() {
    if (duration) onChange({ start_sec: 0, end_sec: duration });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={setStart} disabled={disabled}>
          Round start at playhead
        </Button>
        <Button size="sm" variant="outline" onClick={setEnd} disabled={disabled}>
          End at playhead
        </Button>
        <Button size="sm" variant="ghost" onClick={setFull} disabled={disabled || !duration}>
          Full video
        </Button>
        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">playhead {formatSeconds(time, 1)}</span>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>
          Round{" "}
          <span className="font-mono text-foreground">
            {start === null ? "—" : formatSeconds(start, 1)} → {end === null ? "—" : formatSeconds(end, 1)}
          </span>
        </span>
        {length !== null && <span>· {formatSeconds(length, 1)} long</span>}
        {length !== null && length < 1 && <span className="text-bad">· needs at least 1 s</span>}
      </p>
    </div>
  );
}
