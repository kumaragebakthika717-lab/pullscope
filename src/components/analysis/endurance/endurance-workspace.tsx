"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Activity, ListChecks, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EnduranceSetup } from "@/components/analysis/endurance/endurance-setup";
import { EnduranceReview } from "@/components/analysis/endurance/endurance-review";
import type { VideoSource } from "@/components/workspace/video-player";
import { deleteEnduranceAnalysis, getVideo, listEnduranceAnalyses, putVideo, saveEnduranceAnalysis } from "@/lib/analysis/store";
import { formatDate, formatSeconds } from "@/lib/analysis/format";
import { plural } from "@/lib/analysis/endurance";
import { parseYoutubeId } from "@/lib/youtube";
import type { EnduranceAnalysis } from "@/lib/analysis/types";

function sourceFromStoredUrl(url: string): VideoSource {
  const videoId = parseYoutubeId(url);
  return videoId ? { kind: "youtube", videoId } : { kind: "upload", url };
}

export function EnduranceWorkspace() {
  const [analyses, setAnalyses] = useState<EnduranceAnalysis[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [active, setActive] = useState<EnduranceAnalysis | null>(null);
  const [creating, setCreating] = useState(false);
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
      const rows = await listEnduranceAnalyses();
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

  async function open(analysis: EnduranceAnalysis) {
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
      else toast.warning("The stored video is missing from this browser. Reattach the file to review it.");
    } catch (e) {
      if (token === openToken.current) toast.error((e as Error).message);
    }
  }

  function closeEditor() {
    openToken.current += 1;
    setActive(null);
    replaceSource(null);
  }

  function persist(next: EnduranceAnalysis) {
    setActive(next);
    setAnalyses((prev) => (prev ? prev.map((analysis) => (analysis.id === next.id ? next : analysis)) : prev));
    void saveEnduranceAnalysis(next).catch((e: Error) => toast.error(`Could not save locally: ${e.message}`));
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

  async function remove(analysis: EnduranceAnalysis) {
    if (!window.confirm(`Delete "${analysis.title}" and its motion metrics from this device? This cannot be undone.`)) return;
    try {
      await deleteEnduranceAnalysis(analysis.id);
      setAnalyses((prev) => (prev ? prev.filter((item) => item.id !== analysis.id) : prev));
      if (active?.id === analysis.id) closeEditor();
      toast.success("Endurance review deleted.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const rows = useMemo(() => analyses ?? [], [analyses]);
  const stats = useMemo(() => {
    const analysed = rows.filter((analysis) => analysis.metrics);
    const work = analysed.reduce((sum, analysis) => sum + (analysis.metrics?.work_ratio ?? 0), 0);
    const decays = analysed
      .map((analysis) => analysis.metrics?.decay_pct)
      .filter((value): value is number => value !== null && value !== undefined);
    return {
      total: rows.length,
      analysed: analysed.length,
      avgWork: analysed.length ? work / analysed.length : null,
      avgDecay: decays.length ? decays.reduce((sum, value) => sum + value, 0) / decays.length : null,
    };
  }, [rows]);

  if (active) {
    return (
      <EnduranceReview
        key={active.id}
        analysis={active}
        source={videoSource}
        onChange={persist}
        onClose={closeEditor}
        onDelete={() => void remove(active)}
        onAttachVideo={attachVideo}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Performance analysis</p>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Endurance</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            How long output holds up: bout load, grip and strap demands, force retention and positional durability. Load a
            pull, analyse motion on this device, then rate the endurance rubric beside the video.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/settings/endurance-rubric">
              <ListChecks /> Endurance rubric
            </Link>
          </Button>
          {!creating && (
            <Button className="font-semibold" onClick={() => setCreating(true)}>
              <Plus /> New review
            </Button>
          )}
        </div>
      </header>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Activity className="size-3.5 shrink-0" />
        Automatic values are on-device motion proxies — visible activity, not force or EMG. Everything stays in this browser.
      </p>

      {creating && (
        <EnduranceSetup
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
          <Loader2 className="size-4 animate-spin" /> Reading local reviews…
        </div>
      )}

      {analyses !== null && rows.length === 0 && !creating && (
        <div className="grid place-items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <Activity className="size-10 text-muted-foreground" />
          <div>
            <p className="font-semibold">No endurance reviews yet</p>
            <p className="text-sm text-muted-foreground">
              Load a match or one round, trim to the pull, and measure how the work is distributed.
            </p>
          </div>
          <Button variant="outline" onClick={() => setCreating(true)}>
            <Plus /> Review your first pull
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card size="sm">
              <CardHeader>
                <CardDescription>Reviews saved</CardDescription>
                <CardTitle className="font-display text-2xl">{stats.total}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">On this device</CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Clips analysed</CardDescription>
                <CardTitle className="font-display text-2xl">
                  {stats.analysed}
                  <span className="text-base font-normal text-muted-foreground"> / {stats.total}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">With motion metrics</CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Average work density</CardDescription>
                <CardTitle className="text-xl tabular-nums">
                  {stats.avgWork === null ? "—" : `${Math.round(stats.avgWork * 100)}%`}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Share of analysed clips with motion</CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Average tempo decay</CardDescription>
                <CardTitle className="text-xl tabular-nums">
                  {stats.avgDecay === null ? "—" : `${stats.avgDecay > 0 ? "+" : ""}${stats.avgDecay.toFixed(0)}%`}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Second half vs first half motion</CardContent>
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((analysis) => {
              const metrics = analysis.metrics;
              const rated = Object.keys(analysis.ratings).length;
              return (
                <Card key={analysis.id} className="flex flex-col">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base leading-snug">{analysis.title}</CardTitle>
                      <Badge variant={metrics ? "outline" : "secondary"} className="shrink-0">
                        {metrics ? "analysed" : "not analysed"}
                      </Badge>
                    </div>
                    <CardDescription>
                      {formatDate(analysis.date)}
                      {analysis.event_name ? ` · ${analysis.event_name}` : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-3">
                    <p className="text-sm">
                      {analysis.left_puller || "Left puller"} <span className="text-muted-foreground">vs</span>{" "}
                      {analysis.right_puller || "Right puller"}
                    </p>
                    {metrics ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{formatSeconds(metrics.analyzed_sec, 1)} clip</span>
                        <span>{Math.round(metrics.work_ratio * 100)}% moving</span>
                        <span>{plural(metrics.burst_count, "burst")}</span>
                        <span>
                          decay{" "}
                          {metrics.decay_pct === null
                            ? "—"
                            : `${metrics.decay_pct > 0 ? "+" : ""}${metrics.decay_pct.toFixed(0)}%`}
                        </span>
                        {rated > 0 && <span>{rated} rated</span>}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {analysis.window
                          ? "Window set — open to analyse motion."
                          : "Open to set the analysis window and run the motion pass."}
                      </p>
                    )}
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