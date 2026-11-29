"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SpeedAnalysis } from "@/lib/analysis/types";

export function ReactionDetailsDialog({
  open,
  analysis,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  analysis: SpeedAnalysis | null;
  onOpenChange: (open: boolean) => void;
  onSave: (next: SpeedAnalysis) => void;
}) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [eventName, setEventName] = useState("");
  const [leftName, setLeftName] = useState("");
  const [rightName, setRightName] = useState("");
  const [fpsInput, setFpsInput] = useState("30");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !analysis) return;
    setTitle(analysis.title);
    setDate(analysis.date);
    setEventName(analysis.event_name);
    setLeftName(analysis.left_puller);
    setRightName(analysis.right_puller);
    setFpsInput(String(analysis.fps));
    setError(null);
  }, [open, analysis]);

  function submit() {
    if (!analysis) return;
    if (!title.trim()) {
      setError("Title cannot be empty.");
      return;
    }
    const fps = Number(fpsInput);
    if (!Number.isFinite(fps) || fps < 1 || fps > 480) {
      setError("FPS must be between 1 and 480.");
      return;
    }
    onSave({
      ...analysis,
      title: title.trim(),
      date,
      event_name: eventName.trim(),
      left_puller: leftName.trim(),
      right_puller: rightName.trim(),
      fps,
      fps_source: fps === analysis.fps ? analysis.fps_source : "manual",
      updated_at: new Date().toISOString(),
    });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl uppercase tracking-wide">Analysis details</DialogTitle>
          <DialogDescription>
            Rename the match or pullers, or fix the frame rate. Saved times are unchanged.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="reaction-details-title">Title</Label>
            <Input id="reaction-details-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reaction-details-date">Date</Label>
            <Input id="reaction-details-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reaction-details-fps">Frame rate</Label>
            <Input
              id="reaction-details-fps"
              inputMode="decimal"
              value={fpsInput}
              onChange={(e) => setFpsInput(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reaction-details-left">Left puller</Label>
            <Input id="reaction-details-left" value={leftName} maxLength={80} onChange={(e) => setLeftName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reaction-details-right">Right puller</Label>
            <Input id="reaction-details-right" value={rightName} maxLength={80} onChange={(e) => setRightName(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="reaction-details-event">Event</Label>
            <Input id="reaction-details-event" value={eventName} maxLength={120} onChange={(e) => setEventName(e.target.value)} />
          </div>
        </div>
        {error && (
          <p className="text-sm text-bad" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} className="font-semibold">
            Save details
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}