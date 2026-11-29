"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ListChecks, Loader2, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RATING_COLORS, RATING_LABELS } from "@/lib/constants";
import {
  ENDURANCE_CATEGORIES,
  ENDURANCE_CATEGORY_ORDER,
  ENDURANCE_MODES,
  autoReadout,
  type EnduranceAttribute,
  type EnduranceMetrics,
} from "@/lib/analysis/endurance";
import { listEnduranceRubric } from "@/lib/analysis/store";
import type { Rating } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE_CLASS = {
  good: "text-good",
  watch: "text-brand",
  neutral: "text-muted-foreground",
} as const;

const RATINGS: Rating[] = ["green", "red", "black"];

export function EnduranceRubricPanel({
  metrics,
  ratings,
  onRate,
}: {
  metrics: EnduranceMetrics | null;
  ratings: Record<string, Rating>;
  onRate: (attributeId: string, rating: Rating | null) => void;
}) {
  const [attributes, setAttributes] = useState<EnduranceAttribute[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listEnduranceRubric()
      .then((rows) => alive && setAttributes(rows))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => {
    const active = (attributes ?? []).filter((attribute) => attribute.is_active);
    return ENDURANCE_CATEGORY_ORDER.map((category) => ({
      category,
      items: active
        .filter((attribute) => attribute.category === category)
        .sort((a, b) => a.display_order - b.display_order),
    })).filter((group) => group.items.length > 0);
  }, [attributes]);

  return (
    <div className="flex flex-col rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
          <ListChecks className="size-3.5" /> Endurance rubric
        </h3>
        <Link
          href="/settings/endurance-rubric"
          className="text-muted-foreground hover:text-foreground"
          title="Edit endurance rubric"
        >
          <Settings2 className="size-3.5" />
        </Link>
      </div>

      <p className="border-b px-3 py-2 text-[11px] text-muted-foreground">
        Auto values are motion proxies from this video — not force, EMG or oxygen. Rate what you see; the rubric is yours
        to edit.
      </p>

      {error && <p className="px-3 py-4 text-xs text-bad">{error}</p>}
      {attributes === null && !error && (
        <p className="flex items-center gap-2 px-3 py-4 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Loading rubric…
        </p>
      )}

      <div className="max-h-[70vh] overflow-y-auto px-3 pb-3">
        {groups.map((group) => (
          <section key={group.category} className="pt-3">
            <h4 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {ENDURANCE_CATEGORIES[group.category].label}
            </h4>
            <ul className="mt-1 divide-y">
              {group.items.map((attribute) => {
                const readout =
                  attribute.mode === "auto" && attribute.metric && metrics
                    ? autoReadout(attribute.metric, metrics)
                    : null;
                const selected = ratings[attribute.id] ?? null;
                return (
                  <li key={attribute.id} className="flex items-start gap-2 py-2">
                    <div className="min-w-0 flex-1" title={`${attribute.description}\n\nWhy: ${attribute.evidence}`}>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                        <span className="truncate">{attribute.name}</span>
                        <Badge variant="outline" className="px-1.5 py-0 text-[9px] font-normal text-muted-foreground">
                          {ENDURANCE_MODES[attribute.mode].label}
                        </Badge>
                      </p>
                      {readout ? (
                        <p className="mt-0.5 text-[11px] leading-snug">
                          <span className={cn("font-mono tabular-nums", TONE_CLASS[readout.tone])}>{readout.label}</span>
                          <span className="text-muted-foreground"> · {readout.detail}</span>
                        </p>
                      ) : (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{attribute.description}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1 pt-0.5" role="group" aria-label={`Rate ${attribute.name}`}>
                      {RATINGS.map((rating) => {
                        const active = selected === rating;
                        return (
                          <button
                            key={rating}
                            type="button"
                            aria-label={`${RATING_LABELS[rating]} ${attribute.name}`}
                            aria-pressed={active}
                            title={active ? `Clear ${RATING_LABELS[rating]}` : RATING_LABELS[rating]}
                            onClick={() => onRate(attribute.id, active ? null : rating)}
                            className={cn(
                              "size-4 rounded-full border transition-transform hover:scale-110",
                              active ? "border-transparent" : "border-border",
                            )}
                            style={{
                              background: active
                                ? rating === "black"
                                  ? "#a1a1aa"
                                  : RATING_COLORS[rating]
                                : "transparent",
                            }}
                          />
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {attributes !== null && groups.length === 0 && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No active attributes. <Link href="/settings/endurance-rubric" className="text-brand underline">Edit the rubric</Link>.
          </p>
        )}
      </div>
    </div>
  );
}