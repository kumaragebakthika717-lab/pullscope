"use client";

import { useMemo, useRef, useState } from "react";
import { Activity, ArrowLeft, Info, Loader2, Trash2 } from "lucide-react";
import type { ChartConfiguration } from "chart.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ChartCanvas } from "@/components/analysis/chart-canvas";
import { EnduranceRubricPanel } from "@/components/analysis/endurance/endurance-rubric-panel";
import { VideoPlayer, type PlayerHandle, type VideoSource } from "@/components/workspace/video-player";
import { createTimeStore, useTime, type TimeStore } from "@/lib/time-store";
import { formatDate, formatSeconds } from "@/lib/analysis/format";
import { autoReadout, computeEnduranceMetrics, type AutoMetric, type AutoTone } from "@/lib/analysis/endurance";
import { analyzeMotion, type MotionProgress } from "@/lib/analysis/motion";
import type { EnduranceAnalysis, EnduranceWindow } from "@/lib/analysis/types";
import type { Rating } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE_CLASS: Record<AutoTone, string> = {
  good: "text-good",
  watch: "text-brand",
  neutral: "text-foreground",
};

const CARDS: { metric: AutoMetric; title: string }[] = [
  { metric: "duration", title: "Clip length" },
  { metric: "work_ratio", title: "Work density" },
  { metric: "burst_structure", title: "Bursts" },
  { metric: "tempo_decay", title: "Tempo decay" },
  { metric: "pause_structure", title: "Longest pause" },
  { metric: "settle", title: "Lock-up settle" },
  { metric: "recovery", title: "Post-pause rebound" },
  { metric: "pacing", title: "Pacing" },
];

export function EnduranceReview({
  analysis,
  source,
  onChange,
  onClose,
  onDelete,
  onAttachVideo,
}: {
  analysis: EnduranceAnalysis;
  source: VideoSource | null;
  onChange: (next: EnduranceAnalysis) => void;
  onClose: () => void;
  onDelete: () => void;
  onAttachVideo: (file: File, keep: boolean) => Promise<void>;
}) {
  const player = useRef<PlayerHandle>(null);
  const [timeStore] = useState<TimeStore>(createTimeStore);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<MotionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const latest = useRef(analysis);
  latest.current = analysis;

  const metrics = analysis.metrics;
  const clip = analysis.window;
  const canAnalyze = source?.kind === "upload" && !!clip && clip.end_sec - clip.start_sec >= 1;
  const left = analysis.left_puller || "Left puller";
  const right = analysis.right_puller || "Right puller";

  function commit(next: EnduranceAnalysis) {
    latest.current = next;
    onChange(next);
  }

  function setWindow(next: EnduranceWindow) {
    commit({ ...latest.current, window: next, updated_at: new Date().toISOString() });
  }

  function rate(attributeId: string, rating: Rating | null) {
    const base = latest.current;
    const ratings = { ...base.ratings };
    if (rating) ratings[attributeId] = rating;
    else delete ratings[attributeId];
    commit({ ...base, ratings, updated_at: new Date().toISOString() });
  }

  async function runAnalysis() {
    if (!source || source.kind !== "upload") {
      setError("Automatic motion analysis needs an uploaded file or a direct video link. YouTube frames cannot be read here.");
      return;
    }
    const current = latest.current;
    if (!current.window || current.window.end_sec - current.window.start_sec < 1) {
      setError("Set a window of at least one second first.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setAnalyzing(true);
    setError(null);
    setProgress({ done: 0, total: 0 });
    try {
      const result = await analyzeMotion(source.url, current.window.start_sec, current.window.end_sec, {
        onProgress: setProgress,
        signal: controller.signal,
      });
      const next = computeEnduranceMetrics(result.samples, result.duration_sec);
      if (!next) throw new Error("The clip was too short or too still to measure.");
      commit({
        ...latest.current,
        metrics: next,
        window: { start_sec: current.window.start_sec, end_sec: current.window.start_sec + result.duration_sec },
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

  const chart = useMemo<ChartConfiguration | null>(() => {
    const series = metrics?.series;
    if (!series?.length) return null;
    return {
      type: "line",
      data: {
        labels: series.map((point) => `${point.t.toFixed(1)}s`),
        datasets: [
          {
            label: "Motion",
            data: series.map((point) => point.m),
            borderColor: "#f59e0b",
            backgroundColor: "rgba(245, 158, 11, 0.12)",
            fill: true,
            tension: 0.3,
            pointRadius: 0,
            pointHoverRadius: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "nearest", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => `${Math.round(Number(ctx.parsed.y) * 100)}% motion`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 8, maxRotation: 0 } },
          y: {
            min: 0,
            max: 1,
            ticks: { callback: (value) => `${Math.round(Number(value) * 100)}%` },
            title: { display: true, text: "pixel change" },
          },
        },
      },
    };
  }, [metrics]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Back to endurance reviews">
            <ArrowLeft />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold uppercase tracking-wide">{analysis.title}</h1>
              <Badge variant="outline">motion proxy</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {formatDate(analysis.date)}
              {analysis.event_name ? ` · ${analysis.event_name}` : ""} · {left} vs {right}
            </p>
          </div>
        </div>
        <Button size="sm" variant="ghost" className="hover:text-bad" onClick={onDelete}>
          <Trash2 /> Delete
        </Button>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {source ? (
            <VideoPlayer
              ref={player}
              source={source}
              fps={analysis.fps}
              timeStore={timeStore}
              onDuration={(duration) => {
                const base = latest.current;
                if (!base.duration_sec || Math.abs(base.duration_sec - duration) > 0.5) {
                  commit({ ...base, duration_sec: duration, updated_at: new Date().toISOString() });
                }
              }}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Video not loaded</CardTitle>
                <CardDescription>
                  {analysis.video_stored
                    ? "The saved copy is missing from this browser. Reattach the file to review and analyse it."
                    : "This review was saved without keeping the video. Reattach the file to play it again."}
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

          {source?.kind === "youtube" && (
            <p className="flex items-start gap-2 rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              YouTube plays here, but its frames cannot be read in the browser. For automatic motion metrics, use an
              uploaded file or a direct MP4/WebM link.
            </p>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Analysis window</CardTitle>
              <CardDescription>
                Trim to one pull or one round. Long clips are sampled more sparsely, so short bursts are easier to miss.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <WindowBar
                player={player}
                timeStore={timeStore}
                range={clip}
                duration={analysis.duration_sec}
                disabled={!source}
                onChange={setWindow}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button onClick={() => void runAnalysis()} disabled={!canAnalyze || analyzing} className="font-semibold">
                  {analyzing ? <Loader2 className="animate-spin" /> : <Activity />}
                  {analyzing ? "Sampling frames…" : metrics ? "Re-run analysis" : "Analyse motion"}
                </Button>
                {analyzing && (
                  <>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {progress && progress.total > 0 ? `${progress.done} / ${progress.total} frames` : "loading…"}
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
            </CardContent>
          </Card>

          {metrics ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {CARDS.map(({ metric, title }) => {
                  const readout = autoReadout(metric, metrics);
                  return (
                    <Card key={metric} size="sm">
                      <CardHeader>
                        <CardDescription>{title}</CardDescription>
                        <CardTitle className={cn("text-lg tabular-nums", TONE_CLASS[readout.tone])}>{readout.label}</CardTitle>
                      </CardHeader>
                      <CardContent className="text-[11px] text-muted-foreground">{readout.detail}</CardContent>
                    </Card>
                  );
                })}
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Motion over the clip</CardTitle>
                  <CardDescription>
                    Pixel change between frames, normalized to the clip&apos;s own peak. Pauses are flat stretches; they can
                    be tactical or fatigue.
                  </CardDescription>
                </CardHeader>
                <CardContent>{chart && <ChartCanvas config={chart} ariaLabel="Motion over time" />}</CardContent>
              </Card>

              <p className="text-[11px] text-muted-foreground">
                Motion metrics are camera- and angle-dependent. They describe visible activity, not force, EMG or oxygen
                use. Rate the rubric beside the video with that limit in mind.
              </p>
            </>
          ) : (
            <div className="grid place-items-center gap-2 rounded-xl border border-dashed py-10 text-center">
              <Activity className="size-8 text-muted-foreground" />
              <p className="text-sm font-semibold">No motion analysis yet</p>
              <p className="max-w-md text-xs text-muted-foreground">
                Set the window to the pull, then analyse. For uploaded files or direct links the frames are read locally.
              </p>
            </div>
          )}
        </div>

        <EnduranceRubricPanel metrics={metrics} ratings={analysis.ratings} onRate={rate} />
      </div>
    </div>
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
  range: EnduranceWindow | null;
  duration: number | null;
  disabled: boolean;
  onChange: (next: EnduranceWindow) => void;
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
          Start at playhead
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
          Window{" "}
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