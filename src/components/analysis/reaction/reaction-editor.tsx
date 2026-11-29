"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Flag,
  Loader2,
  Pencil,
  Timer,
  Trash2,
  Upload,
  User,
  X,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { VideoPlayer, type PlayerHandle, type VideoSource } from "@/components/workspace/video-player";
import { createTimeStore } from "@/lib/time-store";
import { formatTimecode } from "@/lib/timecode";
import { formatReaction, summarizeReactions, type ReactionSide, type RoundReaction } from "@/lib/analysis/reaction";
import { formatDate } from "@/lib/analysis/format";
import type { ReactionRound, SpeedAnalysis } from "@/lib/analysis/types";
import { cn } from "@/lib/utils";

function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.getAttribute("role") === "combobox";
}

function latestRound(rounds: readonly ReactionRound[]): ReactionRound | null {
  if (!rounds.length) return null;
  return [...rounds].sort((a, b) => b.start_t - a.start_t)[0];
}

export function ReactionEditor({
  analysis,
  source,
  onChange,
  onClose,
  onEditDetails,
  onDelete,
  onAttachVideo,
}: {
  analysis: SpeedAnalysis;
  source: VideoSource | null;
  onChange: (next: SpeedAnalysis) => void;
  onClose: () => void;
  onEditDetails: () => void;
  onDelete: () => void;
  onAttachVideo: (file: File, keep: boolean) => Promise<void>;
}) {
  const player = useRef<PlayerHandle>(null);
  const [timeStore] = useState(createTimeStore);
  const [selectedId, setSelectedId] = useState<string | null>(() => latestRound(analysis.rounds)?.id ?? null);
  const [blockedRoundId, setBlockedRoundId] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [keepFile, setKeepFile] = useState(true);
  const latest = useRef(analysis);
  latest.current = analysis;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const fps = analysis.fps;
  const leftName = analysis.left_puller || "Left puller";
  const rightName = analysis.right_puller || "Right puller";
  const summary = useMemo(() => summarizeReactions(analysis.rounds, fps), [analysis.rounds, fps]);
  const selectedSummary = summary.rounds.find((round) => round.id === selectedId) ?? null;
  const blocked = summary.rounds.find((round) => round.id === blockedRoundId) ?? null;
  const blockedOpen = blocked !== null && (blocked.invalid || blocked.left_rt === null || blocked.right_rt === null);

  const commit = useCallback(
    (next: SpeedAnalysis) => {
      latest.current = next;
      onChange(next);
    },
    [onChange],
  );

  const addRound = useCallback(() => {
    const p = player.current;
    if (!p) return;
    const base = latest.current;
    const pending = summarizeReactions(base.rounds, base.fps).rounds.find(
      (round) => round.invalid || round.left_rt === null || round.right_rt === null,
    );
    if (pending) {
      setBlockedRoundId(pending.id);
      setSelectedId(pending.id);
      p.pause();
      p.seek(pending.start_t);
      return;
    }
    p.pause();
    const t = p.getCurrentTime();
    const round: ReactionRound = { id: crypto.randomUUID(), start_t: t, left_t: null, right_t: null };
    setBlockedRoundId(null);
    setSelectedId(round.id);
    commit({ ...base, rounds: [...base.rounds, round], updated_at: new Date().toISOString() });
  }, [commit]);

  const stamp = useCallback(
    (side: ReactionSide) => {
      const p = player.current;
      if (!p) return;
      p.pause();
      const t = p.getCurrentTime();
      const base = latest.current;
      const id = selectedRef.current ?? latestRound(base.rounds)?.id ?? null;
      if (!id) return;
      setSelectedId(id);
      commit({
        ...base,
        rounds: base.rounds.map((round) =>
          round.id === id ? { ...round, [side === "left" ? "left_t" : "right_t"]: t } : round,
        ),
        updated_at: new Date().toISOString(),
      });
    },
    [commit],
  );

  const clearStamp = useCallback(
    (roundId: string, side: ReactionSide) => {
      const base = latest.current;
      commit({
        ...base,
        rounds: base.rounds.map((round) =>
          round.id === roundId ? { ...round, [side === "left" ? "left_t" : "right_t"]: null } : round,
        ),
        updated_at: new Date().toISOString(),
      });
    },
    [commit],
  );

  const deleteRound = useCallback(
    (round: RoundReaction) => {
      const base = latest.current;
      if (selectedRef.current === round.id) setSelectedId(null);
      commit({
        ...base,
        rounds: base.rounds.filter((candidate) => candidate.id !== round.id),
        updated_at: new Date().toISOString(),
      });
    },
    [commit],
  );

  const seekTo = useCallback((t: number) => {
    player.current?.pause();
    player.current?.seek(t);
  }, []);

  const onDuration = useCallback(
    (duration: number) => {
      const base = latest.current;
      if (!base.duration_sec || Math.abs(base.duration_sec - duration) > 0.5) {
        commit({ ...base, duration_sec: duration, updated_at: new Date().toISOString() });
      }
    },
    [commit],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      if (isTypingTarget(e.target)) return;
      const p = player.current;
      if (!p) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      switch (e.key) {
        case " ":
          if (target?.closest("button, a")) return;
          e.preventDefault();
          p.toggle();
          break;
        case ",":
        case "<":
          e.preventDefault();
          p.stepFrame(-1);
          break;
        case ".":
        case ">":
          e.preventDefault();
          p.stepFrame(1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          p.seekBy(-1);
          break;
        case "ArrowRight":
          e.preventDefault();
          p.seekBy(1);
          break;
        case "g":
        case "G":
          e.preventDefault();
          addRound();
          break;
        case "1":
          e.preventDefault();
          stamp("left");
          break;
        case "2":
          e.preventDefault();
          stamp("right");
          break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addRound, stamp]);

  async function attach(file: File | null) {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES && keepFile) setKeepFile(false);
    setAttaching(true);
    setAttachError(null);
    try {
      await onAttachVideo(file, keepFile && file.size <= MAX_UPLOAD_BYTES);
    } catch (e) {
      setAttachError((e as Error).message);
    } finally {
      setAttaching(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <header className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeft /> All analyses
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-2xl font-bold uppercase tracking-wide">{analysis.title}</h1>
          <p className="text-xs text-muted-foreground">
            {formatDate(analysis.date)} · {leftName} vs {rightName}
            {analysis.event_name ? ` · ${analysis.event_name}` : ""} · {fps} fps
            {analysis.fps_source === "default" ? " (default — set the real fps if stepping looks off)" : ""}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Badge variant="outline" className="hidden sm:inline-flex">
            Saved locally
          </Badge>
          <Button variant="ghost" size="icon-sm" aria-label="Edit analysis details" onClick={onEditDetails}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Delete speed analysis" onClick={onDelete}>
            <Trash2 />
          </Button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {source ? (
            <VideoPlayer ref={player} source={source} fps={fps} timeStore={timeStore} onDuration={onDuration} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Video not attached</CardTitle>
                <CardDescription>
                  This analysis has no stored video. Attach the file to time rounds — reaction times use the video&apos;s timeline.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-matroska,video/*"
                  aria-label="Load the match video"
                  disabled={attaching}
                  onChange={(e) => void attach(e.target.files?.[0] ?? null)}
                />
                <label className="flex items-start gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-[#f59e0b]"
                    checked={keepFile}
                    onChange={(e) => setKeepFile(e.target.checked)}
                  />
                  Keep this copy in the browser for next time (under 500 MB).
                </label>
                {attaching && (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" /> Loading video…
                  </p>
                )}
                {attachError && (
                  <p className="text-sm text-bad" role="alert">
                    {attachError}
                  </p>
                )}
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Upload className="size-3.5" /> If the browser blocks the file, use an MP4 (H.264).
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">Measure every start</CardTitle>
                <Button
                  size="sm"
                  disabled={!source}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    addRound();
                  }}
                >
                  <Flag /> Mark the go (G)
                </Button>
              </div>
              <CardDescription>
                Every round needs both reactions. Frame-step with <span className="text-foreground">,</span> /{" "}
                <span className="text-foreground">.</span> to the referee&apos;s start, press{" "}
                <span className="text-foreground">G</span>, then step to each puller&apos;s first move and press{" "}
                <span className="text-foreground">1</span> / <span className="text-foreground">2</span>. The next round opens
                only after this one is fully measured.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  variant="secondary"
                  className="h-12 justify-start font-semibold"
                  disabled={!source || summary.total === 0}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    stamp("left");
                  }}
                >
                  <User /> {leftName} reacted <span className="ml-auto text-xs opacity-60">1</span>
                </Button>
                <Button
                  variant="secondary"
                  className="h-12 justify-start font-semibold"
                  disabled={!source || summary.total === 0}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    stamp("right");
                  }}
                >
                  <User /> {rightName} reacted <span className="ml-auto text-xs opacity-60">2</span>
                </Button>
              </div>

              <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                {selectedSummary ? (
                  <span>
                    Stamping <span className="font-medium text-foreground">round {selectedSummary.round}</span> · go at{" "}
                    <span className="font-mono text-foreground">{formatTimecode(selectedSummary.start_t, fps)}</span>.{" "}
                    <span className={selectedSummary.left_rt === null ? "text-brand" : "text-foreground"}>
                      {leftName} {selectedSummary.left_rt === null ? "not timed" : formatReaction(selectedSummary.left_rt)}
                    </span>
                    {" · "}
                    <span className={selectedSummary.right_rt === null ? "text-brand" : "text-foreground"}>
                      {rightName} {selectedSummary.right_rt === null ? "not timed" : formatReaction(selectedSummary.right_rt)}
                    </span>
                    . Re-stamp to overwrite; step back and press again to redo.
                  </span>
                ) : summary.total > 0 ? (
                  "No round selected — a stamp goes to the latest round. Click R# below to re-time an older one."
                ) : (
                  "No rounds yet — pause at the referee’s go and press G."
                )}
              </div>

              {blockedOpen && blocked && (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 rounded-md border border-brand/40 bg-brand/10 px-3 py-2 text-xs text-brand"
                >
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    {blocked.invalid
                      ? `Round ${blocked.round} has a stamp before the go — re-stamp it or delete the round before adding the next start.`
                      : `Round ${blocked.round} still needs ${
                          [blocked.left_rt === null ? leftName : null, blocked.right_rt === null ? rightName : null]
                            .filter(Boolean)
                            .join(" and ")
                        } before the next start — step to the first move and press 1 / 2, or delete the round.`}
                  </span>
                </p>
              )}

              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Timer className="mt-0.5 size-3.5 shrink-0" />
                Reaction = stamp − go. The smaller reaction moves first; the gap is the difference between the two. One frame is
                about {Math.round(1000 / Math.max(1, fps))} ms at this fps. Every start is counted once both pullers are timed.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rounds</CardTitle>
              <CardDescription>
                {summary.total} round{summary.total === 1 ? "" : "s"} · {summary.complete} fully measured
                {summary.incomplete > 0 ? ` · ${summary.incomplete} still missing a reaction` : ""}. Every start is measured
                once both pullers are timed; click a round number to jump to its go.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {summary.rounds.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No rounds timed yet.</p>
              ) : (
                <table className="w-full min-w-[600px] text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1 pr-3 font-medium">Round</th>
                      <th className="py-1 pr-3 font-medium">Go</th>
                      <th className="py-1 pr-3 text-right font-medium">{leftName}</th>
                      <th className="py-1 pr-3 text-right font-medium">{rightName}</th>
                      <th className="py-1 pr-3 font-medium">First move</th>
                      <th className="py-1 text-right font-medium">Gap</th>
                      <th className="py-1" />
                    </tr>
                  </thead>
                  <tbody>
                    {summary.rounds.map((round) => {
                      const isSelected = round.id === selectedId;
                      const stampRound = analysis.rounds.find((item) => item.id === round.id);
                      return (
                        <tr
                          key={round.id}
                          className={cn("border-t border-border", isSelected && "bg-accent/60")}
                        >
                          <td className="py-1.5 pr-3">
                            <button
                              type="button"
                              className="font-mono tabular-nums hover:text-brand"
                              onClick={() => {
                                setSelectedId(round.id);
                                seekTo(round.start_t);
                              }}
                              title="Select this round and jump to its go"
                            >
                              R{round.round}
                            </button>
                          </td>
                          <td className="py-1.5 pr-3 font-mono tabular-nums text-muted-foreground">
                            {formatTimecode(round.start_t, fps)}
                          </td>
                          <ReactionCell
                            value={round.left_rt}
                            stamp={stampRound?.left_t ?? null}
                            fps={fps}
                            invalid={round.invalid}
                            onSelect={() => setSelectedId(round.id)}
                            onClear={() => clearStamp(round.id, "left")}
                          />
                          <ReactionCell
                            value={round.right_rt}
                            stamp={stampRound?.right_t ?? null}
                            fps={fps}
                            invalid={round.invalid}
                            onSelect={() => setSelectedId(round.id)}
                            onClear={() => clearStamp(round.id, "right")}
                          />
                          <td className="py-1.5 pr-3">
                            <WinnerLabel round={round} leftName={leftName} rightName={rightName} />
                          </td>
                          <td className="py-1.5 text-right font-mono tabular-nums">{round.gap === null ? "—" : formatReaction(round.gap)}</td>
                          <td className="py-1.5 pl-2 text-right">
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Delete round ${round.round}`}
                              onClick={() => deleteRound(round)}
                            >
                              <Trash2 />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <SideCard
              name={leftName}
              starts={summary.left.starts}
              total={summary.total}
              measured={summary.left.reactions}
              avg={summary.left.avg_rt}
              fastest={summary.left.fastest_rt}
              accent="left"
            />
            <SideCard
              name={rightName}
              starts={summary.right.starts}
              total={summary.total}
              measured={summary.right.reactions}
              avg={summary.right.avg_rt}
              fastest={summary.right.fastest_rt}
              accent="right"
            />
          </div>
          <Card size="sm">
            <CardHeader>
              <CardDescription>Average gap</CardDescription>
              <CardTitle className="font-display text-2xl">
                {summary.avg_gap === null ? "—" : formatReaction(summary.avg_gap)}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs text-muted-foreground">
              <p>
                {summary.complete === 0
                  ? "Time both pullers in a round to see how far apart they were."
                  : `Across ${summary.complete} timed round${summary.complete === 1 ? "" : "s"}.`}
              </p>
              {summary.ties > 0 && <p>{summary.ties} dead heat{summary.ties === 1 ? "" : "s"} (same frame).</p>}
              {summary.incomplete > 0 && (
                <p>
                  {summary.incomplete} round{summary.incomplete === 1 ? "" : "s"} missing a reaction — excluded from starts and gap.
                </p>
              )}
              {summary.invalid > 0 && (
                <p className="text-bad">
                  {summary.invalid} round{summary.invalid === 1 ? "" : "s"} stamped before the go — fix or delete to include them.
                </p>
              )}
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">
            Reactions are measured from your frame stamps, not a sensor. Everything saves to this browser automatically.
          </p>
        </div>
      </div>
    </div>
  );
}

function ReactionCell({
  value,
  stamp,
  fps,
  invalid,
  onSelect,
  onClear,
}: {
  value: number | null;
  stamp: number | null;
  fps: number;
  invalid: boolean;
  onSelect: () => void;
  onClear: () => void;
}) {
  if (stamp === null)
    return (
      <td className="py-1.5 pr-3 text-right">
        <button
          type="button"
          className="text-muted-foreground/60 hover:text-brand"
          title="Select this round to time this reaction"
          onClick={onSelect}
        >
          Not timed
        </button>
      </td>
    );
  return (
    <td className="py-1.5 pr-3 text-right">
      <span className={cn("group inline-flex items-center gap-1 font-mono tabular-nums", invalid && "text-bad")}>
        {formatReaction(value)}
        <span className="text-[10px] text-muted-foreground">{formatTimecode(stamp, fps)}</span>
        <button
          type="button"
          className="rounded p-0.5 text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground"
          aria-label="Clear this reaction"
          onClick={onClear}
        >
          <X className="size-3" />
        </button>
      </span>
    </td>
  );
}

function WinnerLabel({ round, leftName, rightName }: { round: RoundReaction; leftName: string; rightName: string }) {
  if (round.invalid) return <span className="text-bad">Before the go</span>;
  if (round.winner === null) {
    const missing = [round.left_rt === null ? leftName : null, round.right_rt === null ? rightName : null].filter(
      (name): name is string => name !== null,
    );
    return (
      <span className="flex items-center gap-1 text-brand">
        <AlertTriangle className="size-3" /> Needs {missing.join(" + ")}
      </span>
    );
  }
  if (round.winner === "tie") return <span className="text-muted-foreground">Dead heat</span>;
  return (
    <span className="flex items-center gap-1">
      <Zap className="size-3 text-brand" />
      {round.winner === "left" ? leftName : rightName}
      <span className="text-muted-foreground">ahead {formatReaction(round.gap)}</span>
    </span>
  );
}

function SideCard({
  name,
  starts,
  total,
  measured,
  avg,
  fastest,
  accent,
}: {
  name: string;
  starts: number;
  total: number;
  measured: number;
  avg: number | null;
  fastest: number | null;
  accent: ReactionSide;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <div className="flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", accent === "left" ? "bg-brand" : "bg-muted-foreground")} />
          <CardDescription className="truncate">{name}</CardDescription>
        </div>
        <CardTitle className="font-display text-2xl">
          {starts}
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            {total ? `of ${total} starts won` : "starts won"}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1 text-xs">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Reactions timed</span>
          <span className={cn("font-mono tabular-nums", measured < total && "text-brand")}>
            {measured} / {total}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Avg reaction</span>
          <span className="font-mono tabular-nums">{formatReaction(avg)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Fastest</span>
          <span className="font-mono tabular-nums">{formatReaction(fastest)}</span>
        </div>
      </CardContent>
    </Card>
  );
}