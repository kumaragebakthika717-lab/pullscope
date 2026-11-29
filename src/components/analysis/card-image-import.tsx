"use client";

import { useRef, useState } from "react";
import { Check, ImageUp, Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { analyzeCardImage, type CardImportProgress } from "@/lib/analysis/card-image";
import { buildCardExtraction, resolvePullerName, type CardExtraction } from "@/lib/analysis/card-parse";
import { ATTRIBUTES, type AttributeId, type InputRow } from "@/lib/analysis/technicality";
import { cn } from "@/lib/utils";

type Ratings = Partial<Record<AttributeId, number>>;

const LETTER: Record<string, string> = { "1": "G", "0": "B", "-1": "R" };

function chipClass(value: number | undefined): string {
  if (value === 1) return "border-good/50 bg-good/15 text-good";
  if (value === -1) return "border-bad/50 bg-bad/15 text-bad";
  if (value === 0) return "border-border bg-muted text-foreground";
  return "border-dashed border-border text-muted-foreground/60";
}

function cycleRating(ratings: Ratings, id: AttributeId): Ratings {
  const next = { ...ratings };
  const current = next[id];
  if (current === 1) next[id] = 0;
  else if (current === 0) next[id] = -1;
  else if (current === -1) delete next[id];
  else next[id] = 1;
  return next;
}

function SideReview({
  label,
  name,
  onName,
  matchedLabels,
  ratings,
  onCycle,
  existingPullers,
}: {
  label: string;
  name: string;
  onName: (value: string) => void;
  matchedLabels: number;
  ratings: Ratings;
  onCycle: (id: AttributeId) => void;
  existingPullers: readonly string[];
}) {
  const counts = { green: 0, black: 0, red: 0 };
  for (const value of Object.values(ratings)) {
    if (value === 1) counts.green++;
    else if (value === 0) counts.black++;
    else if (value === -1) counts.red++;
  }
  const canonical = resolvePullerName(name, existingPullers);
  return (
    <div className="overflow-hidden rounded-md border border-border/70">
      <div className="space-y-2 border-b border-border/60 bg-muted/30 p-2.5">
        <div className="flex items-center justify-between gap-2 text-[10px] tracking-wide text-muted-foreground uppercase">
          <span>{label} puller</span>
          <span className="font-mono normal-case">
            {matchedLabels}/19 rows · {counts.green}G {counts.black}B {counts.red}R
          </span>
        </div>
        <Input
          value={name}
          onChange={(event) => onName(event.target.value)}
          aria-label={`${label} puller name`}
          className="h-8 text-sm font-medium"
        />
        {canonical && canonical !== name && (
          <button
            type="button"
            onClick={() => onName(canonical)}
            className="text-left text-[10px] text-brand hover:underline"
          >
            Known spelling: {canonical} — merge into this puller
          </button>
        )}
      </div>
      <ul className="max-h-[430px] space-y-0.5 overflow-y-auto p-1.5">
        {ATTRIBUTES.map((attribute) => {
          const value = ratings[attribute.id];
          return (
            <li key={attribute.id}>
              <button
                type="button"
                onClick={() => onCycle(attribute.id)}
                title="Click to change: green → black → red → blank"
                className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left text-[11px] hover:bg-accent"
              >
                <span className="min-w-0 truncate">{attribute.label}</span>
                <span className={cn("w-6 shrink-0 rounded border py-0.5 text-center font-mono text-[10px]", chipClass(value))}>
                  {value === undefined ? "–" : LETTER[String(value)]}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CardImageImport({
  onApply,
  existingPullers,
}: {
  onApply: (rows: InputRow[], mode: "merge" | "replace") => void;
  existingPullers: readonly string[];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CardImportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<CardExtraction | null>(null);
  const [leftName, setLeftName] = useState("");
  const [rightName, setRightName] = useState("");
  const [event, setEvent] = useState("");
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [leftRatings, setLeftRatings] = useState<Ratings>({});
  const [rightRatings, setRightRatings] = useState<Ratings>({});

  const applyFrom = (parsed: CardExtraction) => {
    setLeftName(resolvePullerName(parsed.left.name, existingPullers) ?? parsed.left.name);
    setRightName(resolvePullerName(parsed.right.name, existingPullers) ?? parsed.right.name);
    setLeftRatings({ ...parsed.left.ratings });
    setRightRatings({ ...parsed.right.ratings });
    setEvent(parsed.event);
  };

  async function run(file: File) {
    setBusy(true);
    setError(null);
    setExtraction(null);
    setProgress({ phase: "Loading image", progress: 0 });
    try {
      const ocr = await analyzeCardImage(file, setProgress);
      const parsed = buildCardExtraction(ocr);
      setExtraction(parsed);
      applyFrom(parsed);
      if (parsed.errors.length > 0) setError(parsed.errors.join(" "));
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const leftPuller = leftName.trim();
  const rightPuller = rightName.trim();
  const canApply = Boolean(extraction) && !error && leftPuller.length > 0 && rightPuller.length > 0;
  const verdicts = Object.keys(leftRatings).length + Object.keys(rightRatings).length;

  function apply() {
    if (!canApply) return;
    const prefix = event.trim() || "Card import";
    onApply(
      [
        { puller: leftPuller, match: `${prefix} vs ${rightPuller}`, ratings: { ...leftRatings } },
        { puller: rightPuller, match: `${prefix} vs ${leftPuller}`, ratings: { ...rightRatings } },
      ],
      mode,
    );
    setExtraction(null);
    setError(null);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ImageUp className="size-4" />
              Import a Match Report Card image
            </CardTitle>
            <CardDescription>
              Drop in a card PNG (or screenshot). Verdict chips are read on this device, then both pullers are added to the
              live calculation below.
            </CardDescription>
          </div>
          <Badge variant="outline" className="font-mono">
            local OCR
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(inputEvent) => {
            const file = inputEvent.target.files?.[0];
            if (file) void run(file);
            inputEvent.target.value = "";
          }}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <ImageUp />}
            {busy ? "Reading card…" : "Choose card image"}
          </Button>
          {extraction && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                applyFrom(extraction);
                setError(null);
              }}
            >
              <RotateCcw />
              Reset edits
            </Button>
          )}
          <span className="text-xs text-muted-foreground">
            First import downloads the OCR engine once; the image itself never leaves this browser.
          </span>
        </div>

        {busy && (
          <div className="space-y-1">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-300"
                style={{ width: `${Math.round((progress?.progress ?? 0) * 100)}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {progress?.phase ?? "Working"} · {Math.round((progress?.progress ?? 0) * 100)}%
            </p>
          </div>
        )}

        {error && (
          <p className="flex items-start gap-2 rounded-md border border-bad/40 bg-bad/10 px-2.5 py-2 text-xs text-bad">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {error}
          </p>
        )}

        {extraction && !error && (
          <div className="space-y-3">
            <div className="text-xs text-muted-foreground">
              <span className="text-foreground">{extraction.title || "Card"}</span>
              {extraction.event ? ` · ${extraction.event}` : ""} · {verdicts} verdicts recovered. Click a chip to correct any
              row before applying.
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <SideReview
                label="Left"
                name={leftName}
                onName={setLeftName}
                matchedLabels={extraction.left.matchedLabels}
                ratings={leftRatings}
                onCycle={(id) => setLeftRatings((current) => cycleRating(current, id))}
                existingPullers={existingPullers}
              />
              <SideReview
                label="Right"
                name={rightName}
                onName={setRightName}
                matchedLabels={extraction.right.matchedLabels}
                ratings={rightRatings}
                onCycle={(id) => setRightRatings((current) => cycleRating(current, id))}
                existingPullers={existingPullers}
              />
            </div>

            {extraction.warnings.length > 0 && (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {extraction.warnings.map((warning) => (
                  <li key={warning} className="flex gap-2">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-brand" />
                    {warning}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/70 bg-muted/30 px-2.5 py-2">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Event
                <Input
                  value={event}
                  onChange={(inputEvent) => setEvent(inputEvent.target.value)}
                  placeholder="EVW10"
                  aria-label="Event label for the match rows"
                  className="h-7 w-24 font-mono text-xs"
                />
              </label>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="card-import-mode"
                    className="accent-brand"
                    checked={mode === "merge"}
                    onChange={() => setMode("merge")}
                  />
                  Merge into rankings
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="card-import-mode"
                    className="accent-brand"
                    checked={mode === "replace"}
                    onChange={() => setMode("replace")}
                  />
                  Replace data
                </label>
              </div>
              <Button size="sm" className="ml-auto" onClick={apply} disabled={!canApply}>
                <Check />
                Apply {verdicts} verdicts
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}