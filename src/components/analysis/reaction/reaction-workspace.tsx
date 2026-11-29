"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Timer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ReactionSetup } from "@/components/analysis/reaction/reaction-setup";
import { ReactionEditor } from "@/components/analysis/reaction/reaction-editor";
import { ReactionDetailsDialog } from "@/components/analysis/reaction/reaction-details-dialog";
import type { VideoSource } from "@/components/workspace/video-player";
import { deleteSpeedAnalysis, getVideo, listSpeedAnalyses, putVideo, saveSpeedAnalysis } from "@/lib/analysis/store";
import { formatReaction, summarizeReactions } from "@/lib/analysis/reaction";
import { formatDate } from "@/lib/analysis/format";
import { parseYoutubeId } from "@/lib/youtube";
import type { SpeedAnalysis } from "@/lib/analysis/types";

function sourceFromStoredUrl(url: string): VideoSource {
  const videoId = parseYoutubeId(url);
  return videoId ? { kind: "youtube", videoId } : { kind: "upload", url };
}

export function ReactionWorkspace() {
  const [analyses, setAnalyses] = useState<SpeedAnalysis[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [active, setActive] = useState<SpeedAnalysis | null>(null);
  const [creating, setCreating] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [videoSource, setVideoSource] = useState<VideoSource | null>(null);
  const urlRef = useRef<string | null>(null);
  const openToken = useRef(0);

  const replaceSource = useCallback((source: VideoSource | null) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = source?.kind === "upload" && source.url.startsWith("blob:") ? source.url : null;
    setVideoSource(source);
  }, []);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const rows = await listSpeedAnalyses();
      setAnalyses(rows);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
      setAnalyses([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(analysis: SpeedAnalysis) {
    const token = ++openToken.current;
    setCreating(false);
    setActive(analysis);
    replaceSource(null);
    if (analysis.video_url) {
      replaceSource(sourceFromStoredUrl(analysis.video_url));
      return;
    }
    if (!analysis.video_stored) return;
    try {
      const blob = await getVideo(analysis.id);
      if (token !== openToken.current) return;
      if (blob) replaceSource({ kind: "upload", url: URL.createObjectURL(blob) });
      else toast.warning("The stored video is missing from this browser. Load the file again to review it.");
    } catch (e) {
      if (token === openToken.current) toast.error((e as Error).message);
    }
  }

  function closeEditor() {
    openToken.current += 1;
    setDetailsOpen(false);
    setActive(null);
    replaceSource(null);
  }

  function persist(next: SpeedAnalysis) {
    setActive(next);
    setAnalyses((prev) => (prev ? prev.map((analysis) => (analysis.id === next.id ? next : analysis)) : prev));
    void saveSpeedAnalysis(next).catch((e: Error) => toast.error(`Could not save locally: ${e.message}`));
  }

  async function attachVideo(file: File, keep: boolean) {
    if (!active) return;
    const target = active;
    replaceSource({ kind: "upload", url: URL.createObjectURL(file) });
    let stored = false;
    if (keep) {
      try {
        await putVideo(target.id, file);
        stored = true;
      } catch (e) {
        toast.warning(`Couldn't keep the video (${(e as Error).message}). It plays now, but reattach it next time.`);
      }
    }
    persist({
      ...target,
      video_name: file.name,
      video_url: null,
      video_stored: stored,
      updated_at: new Date().toISOString(),
    });
  }

  async function remove(analysis: SpeedAnalysis) {
    if (!window.confirm(`Delete "${analysis.title}" and its rounds from this device? This cannot be undone.`)) return;
    try {
      await deleteSpeedAnalysis(analysis.id);
      setAnalyses((prev) => (prev ? prev.filter((item) => item.id !== analysis.id) : prev));
      if (active?.id === analysis.id) closeEditor();
      toast.success("Speed analysis deleted.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const rows = useMemo(() => analyses ?? [], [analyses]);
  const dateRows = useMemo(
    () => [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)),
    [rows],
  );
  const summaries = useMemo(() => new Map(rows.map((analysis) => [analysis.id, summarizeReactions(analysis.rounds, analysis.fps)])), [rows]);
  const totals = useMemo(() => {
    let rounds = 0;
    let complete = 0;
    let gaps = 0;
    let gapSum = 0;
    for (const analysis of rows) {
      const summary = summaries.get(analysis.id)!;
      rounds += summary.total;
      complete += summary.complete;
      for (const round of summary.rounds) {
        if (round.gap === null) continue;
        gaps += 1;
        gapSum += round.gap;
      }
    }
    return { rounds, complete, avgGap: gaps ? gapSum / gaps : null };
  }, [rows, summaries]);

  if (active) {
    return (
      <>
        <ReactionEditor
          key={active.id}
          analysis={active}
          source={videoSource}
          onChange={persist}
          onClose={closeEditor}
          onEditDetails={() => setDetailsOpen(true)}
          onDelete={() => void remove(active)}
          onAttachVideo={attachVideo}
        />
        <ReactionDetailsDialog open={detailsOpen} analysis={active} onOpenChange={setDetailsOpen} onSave={persist} />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Performance analysis</p>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Speed analysis</h1>
          <p className="text-sm text-muted-foreground">
            Every round start gets measured: stamp the referee&apos;s go, then both pullers&apos; first moves. A start counts
            once both reactions are timed, and you see who moved first and by how many milliseconds.
          </p>
        </div>
        {!creating && (
          <Button className="font-semibold" onClick={() => setCreating(true)}>
            <Plus /> New analysis
          </Button>
        )}
      </header>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Timer className="size-3.5 shrink-0" />
        Reaction times are calculated locally from your frame stamps. Nothing is uploaded and no AI is called.
      </p>

      {creating && (
        <ReactionSetup
          onCreated={(analysis, source) => {
            setAnalyses((prev) => [analysis, ...(prev ?? [])]);
            setActive(analysis);
            replaceSource(source);
            setCreating(false);
          }}
          onCancel={() => setCreating(false)}
        />
      )}

      {loadError && (
        <Card className="border-bad/40">
          <CardHeader>
            <CardTitle className="text-base">Local storage unavailable</CardTitle>
            <CardDescription>{loadError}</CardDescription>
          </CardHeader>
        </Card>
      )}

      {analyses === null && !creating && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Reading local analyses…
        </div>
      )}

      {analyses !== null && rows.length === 0 && !creating && (
        <div className="grid place-items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <Timer className="size-10 text-muted-foreground" />
          <div>
            <p className="font-semibold">No speed analyses yet</p>
            <p className="text-sm text-muted-foreground">Load a match, mark each go and stamp both first moves to compare reactions.</p>
          </div>
          <Button variant="outline" onClick={() => setCreating(true)}>
            <Timer /> Analyse your first match
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card size="sm">
              <CardHeader>
                <CardDescription>Matches analysed</CardDescription>
                <CardTitle className="font-display text-2xl">{rows.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Starts measured</CardDescription>
                <CardTitle className="font-display text-2xl">
                  {totals.complete}
                  <span className="text-base font-normal text-muted-foreground"> / {totals.rounds}</span>
                </CardTitle>
              </CardHeader>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Average start gap</CardDescription>
                <CardTitle className="font-display text-2xl">
                  {totals.avgGap === null ? "—" : formatReaction(totals.avgGap)}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Head-to-head starts</CardTitle>
              <CardDescription>Rounds each puller moved first, across every saved analysis.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 pr-3 font-medium">Match</th>
                    <th className="py-1 pr-3 font-medium">Date</th>
                    <th className="py-1 pr-3 text-right font-medium">Rounds</th>
                    <th className="py-1 pr-3 text-right font-medium">Measured</th>
                    <th className="py-1 pr-3 font-medium">First moves</th>
                    <th className="py-1 text-right font-medium">Avg gap</th>
                  </tr>
                </thead>
                <tbody>
                  {dateRows.map((analysis) => {
                    const summary = summaries.get(analysis.id)!;
                    const left = analysis.left_puller || "Left";
                    const right = analysis.right_puller || "Right";
                    return (
                      <tr key={analysis.id} className="border-t border-border">
                        <td className="max-w-64 truncate py-1.5 pr-3">
                          <button type="button" className="text-left hover:text-brand" onClick={() => void open(analysis)}>
                            {analysis.title}
                          </button>
                          <span className="text-muted-foreground">
                            {" "}
                            · {left} vs {right}
                          </span>
                        </td>
                        <td className="py-1.5 pr-3 text-muted-foreground">{formatDate(analysis.date)}</td>
                        <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{summary.total}</td>
                        <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{summary.complete}</td>
                        <td className="py-1.5 pr-3">
                          <span className="text-brand">
                            {left} {summary.left.starts}
                          </span>
                          <span className="text-muted-foreground"> – </span>
                          <span>
                            {summary.right.starts} {right}
                          </span>
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums">
                          {summary.avg_gap === null ? "—" : formatReaction(summary.avg_gap)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((analysis) => {
              const summary = summaries.get(analysis.id)!;
              const left = analysis.left_puller || "Left puller";
              const right = analysis.right_puller || "Right puller";
              return (
                <Card key={analysis.id} className="flex flex-col">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base leading-snug">{analysis.title}</CardTitle>
                      <Badge variant="outline" className="shrink-0">
                        {analysis.fps} fps
                      </Badge>
                    </div>
                    <CardDescription>
                      {formatDate(analysis.date)}
                      {analysis.event_name ? ` · ${analysis.event_name}` : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-3">
                    <p className="text-sm">
                      {left} <span className="text-muted-foreground">vs</span> {right}
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{summary.total} rounds</span>
                      <span className={summary.complete < summary.total ? "text-brand" : undefined}>
                        {summary.complete} / {summary.total} measured
                      </span>
                      <span>
                        starts {summary.left.starts}–{summary.right.starts}
                      </span>
                      {summary.avg_gap !== null && <span>avg gap {formatReaction(summary.avg_gap)}</span>}
                    </div>
                    <div className="mt-auto flex items-center gap-2">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => void open(analysis)}>
                        Open
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Delete ${analysis.title}`}
                        onClick={() => void remove(analysis)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}