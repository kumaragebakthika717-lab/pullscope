"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Loader2, Plus, ScanLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TrackerSetup } from "@/components/tracker-lab/tracker-setup";
import { TrackerReview } from "@/components/tracker-lab/tracker-review";
import type { VideoSource } from "@/components/workspace/video-player";
import { deleteTrackerSession, getVideo, listTrackerSessions, putVideo, saveTrackerSession } from "@/lib/analysis/store";
import { formatDate, formatSeconds } from "@/lib/analysis/format";
import { summarizeTracking } from "@/lib/tracker/geometry";
import type { TrackerSession } from "@/lib/tracker/types";

export function TrackerLabWorkspace() {
  const [sessions, setSessions] = useState<TrackerSession[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [active, setActive] = useState<TrackerSession | null>(null);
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
      setSessions(await listTrackerSessions());
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function open(session: TrackerSession) {
    const token = ++openToken.current;
    setCreating(false);
    setActive(session);
    replaceSource(null);
    if (session.video_url) {
      replaceSource({ kind: "upload", url: session.video_url });
      return;
    }
    if (!session.video_stored) return;
    try {
      const blob = await getVideo(session.id);
      if (token !== openToken.current) return;
      if (blob) replaceSource({ kind: "upload", url: URL.createObjectURL(blob) });
      else toast.warning("The stored video is missing from this browser. Reattach the file to replay the overlay.");
    } catch (e) {
      if (token === openToken.current) toast.error((e as Error).message);
    }
  }

  function closeEditor() {
    openToken.current += 1;
    setActive(null);
    replaceSource(null);
  }

  function persist(next: TrackerSession) {
    setActive(next);
    setSessions((prev) => (prev ? prev.map((session) => (session.id === next.id ? next : session)) : prev));
    void saveTrackerSession(next).catch((e: Error) => toast.error(`Could not save locally: ${e.message}`));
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
        toast.warning(`Couldn't keep the video (${(e as Error).message}). You'll need to reattach it next time.`);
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

  async function remove(session: TrackerSession) {
    if (!window.confirm(`Delete "${session.title}" and its tracking data from this device? This cannot be undone.`)) return;
    try {
      await deleteTrackerSession(session.id);
      setSessions((prev) => (prev ? prev.filter((item) => item.id !== session.id) : prev));
      if (active?.id === session.id) closeEditor();
      toast.success("Tracking session deleted.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const rows = useMemo(() => sessions ?? [], [sessions]);
  const stats = useMemo(() => {
    const tracked = rows.filter((session) => session.tracking && session.window);
    let elbowTotal = 0;
    let elbowCount = 0;
    for (const session of tracked) {
      const summary = summarizeTracking(session.tracking!, session.window!);
      for (const side of [summary.a, summary.b]) {
        const delta = side.delta?.elbow_deg;
        if (delta !== null && delta !== undefined) {
          elbowTotal += Math.abs(delta);
          elbowCount += 1;
        }
      }
    }
    return {
      total: rows.length,
      tracked: tracked.length,
      avgElbow: elbowCount ? elbowTotal / elbowCount : null,
    };
  }, [rows]);

  if (active) {
    return (
      <TrackerReview
        key={active.id}
        session={active}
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
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Movement lab</p>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Tracker Lab</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Pose-track both pullers from a clip: how far the arm angle changes after the &ldquo;go&rdquo;, plus automatic
            riser, pronation and wrist-flexion changes and the direction the back-pressure and press resultants shift.
            Inference runs in this browser.
          </p>
        </div>
        {!creating && (
          <Button className="font-semibold" onClick={() => setCreating(true)}>
            <Plus /> New session
          </Button>
        )}
      </header>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <ScanLine className="size-3.5 shrink-0" />
        MediaPipe pose + hand models run locally on sampled frames. No upload, no paid API — and no force measurement.
      </p>

      {creating && (
        <TrackerSetup
          onCreated={(session, source) => {
            setSessions((prev) => [session, ...(prev ?? [])]);
            setActive(session);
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

      {sessions === null && !creating && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Reading local sessions…
        </div>
      )}

      {sessions !== null && rows.length === 0 && !creating && (
        <div className="grid place-items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <Crosshair className="size-10 text-muted-foreground" />
          <div>
            <p className="font-semibold">No tracking sessions yet</p>
            <p className="text-sm text-muted-foreground">
              Load one round from the side, mark the start, and let the models draw the pull.
            </p>
          </div>
          <Button variant="outline" onClick={() => setCreating(true)}>
            <Plus /> Track your first pull
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card size="sm">
              <CardHeader>
                <CardDescription>Sessions saved</CardDescription>
                <CardTitle className="font-display text-2xl">{stats.total}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">On this device</CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Tracked rounds</CardDescription>
                <CardTitle className="font-display text-2xl">
                  {stats.tracked}
                  <span className="text-base font-normal text-muted-foreground"> / {stats.total}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">With pose data</CardContent>
            </Card>
            <Card size="sm">
              <CardHeader>
                <CardDescription>Average arm-angle shift</CardDescription>
                <CardTitle className="text-xl tabular-nums">
                  {stats.avgElbow === null ? "—" : `${stats.avgElbow.toFixed(1)}°`}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">Per tracked puller, start to end</CardContent>
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((session) => {
              const summary =
                session.tracking && session.window ? summarizeTracking(session.tracking, session.window) : null;
              return (
                <Card key={session.id} className="flex flex-col">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base leading-snug">{session.title}</CardTitle>
                      <Badge variant={summary ? "outline" : "secondary"} className="shrink-0">
                        {summary ? "tracked" : "not tracked"}
                      </Badge>
                    </div>
                    <CardDescription>
                      {formatDate(session.date)}
                      {session.event_name ? ` · ${session.event_name}` : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-3">
                    <p className="text-sm">
                      {session.a_name || "Frame-left puller"} <span className="text-muted-foreground">vs</span>{" "}
                      {session.b_name || "Frame-right puller"}
                    </p>
                    {summary ? (
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <p>
                          {session.window ? `${formatSeconds(session.window.end_sec - session.window.start_sec, 1)} round` : ""} ·{" "}
                          {session.tracking?.frames.length ?? 0} frames
                        </p>
                        <p className="font-mono tabular-nums">
                          <span className="text-brand">A</span>{" "}
                          {summary.a.delta?.elbow_deg === null || summary.a.delta?.elbow_deg === undefined
                            ? "—"
                            : `${summary.a.delta.elbow_deg > 0 ? "+" : ""}${summary.a.delta.elbow_deg.toFixed(0)}°`}{" "}
                          ·{" "}
                          <span className="text-cyan-400">B</span>{" "}
                          {summary.b.delta?.elbow_deg === null || summary.b.delta?.elbow_deg === undefined
                            ? "—"
                            : `${summary.b.delta.elbow_deg > 0 ? "+" : ""}${summary.b.delta.elbow_deg.toFixed(0)}°`}{" "}
                          <span className="text-muted-foreground">elbow</span>
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {session.window
                          ? "Round marked — open to run tracking."
                          : "Open to mark the round and track movement."}
                      </p>
                    )}
                    <div className="mt-auto flex items-center gap-2">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => void open(session)}>
                        Open
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Delete ${session.title}`}
                        onClick={() => void remove(session)}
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
