"use client";

import { ArrowUpRight, Info } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDeg } from "@/lib/tracker/geometry";
import type { TrackerSummary } from "@/lib/tracker/types";
import { cn } from "@/lib/utils";

const SIZE = 190;
const CENTER = SIZE / 2;
const RADIUS = 66;

type Arrow = { deg: number | null; color: string; dashed: boolean };

function tip(deg: number, radius = RADIUS) {
  const rad = (deg * Math.PI) / 180;
  return { x: CENTER + Math.cos(rad) * radius, y: CENTER + Math.sin(rad) * radius };
}

function Dial({ arrows, label }: { arrows: Arrow[]; label: string }) {
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} className="h-[190px] w-[190px]">
      <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth={1} />
      <circle cx={CENTER} cy={CENTER} r={RADIUS / 2} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
      <line x1={CENTER - RADIUS} y1={CENTER} x2={CENTER + RADIUS} y2={CENTER} stroke="rgba(255,255,255,0.08)" />
      <line x1={CENTER} y1={CENTER - RADIUS} x2={CENTER} y2={CENTER + RADIUS} stroke="rgba(255,255,255,0.08)" />
      <text x={CENTER} y={14} textAnchor="middle" fontSize={8} fill="rgba(255,255,255,0.45)">
        up
      </text>
      <text x={CENTER} y={SIZE - 4} textAnchor="middle" fontSize={8} fill="rgba(255,255,255,0.45)">
        down
      </text>
      {arrows.map(({ deg, color, dashed }, index) => {
        if (deg === null) return null;
        const end = tip(deg);
        const base = tip(deg, RADIUS * 0.16);
        const dx = end.x - CENTER;
        const dy = end.y - CENTER;
        const length = Math.hypot(dx, dy) || 1;
        const ux = dx / length;
        const uy = dy / length;
        const head = 7;
        const left = { x: end.x - ux * head - uy * head * 0.55, y: end.y - uy * head + ux * head * 0.55 };
        const right = { x: end.x - ux * head + uy * head * 0.55, y: end.y - uy * head - ux * head * 0.55 };
        return (
          <g key={index} opacity={dashed ? 0.4 : 1}>
            <line
              x1={base.x}
              y1={base.y}
              x2={end.x}
              y2={end.y}
              stroke={color}
              strokeWidth={dashed ? 1.5 : 2.5}
              strokeDasharray={dashed ? "3 3" : undefined}
              strokeLinecap="round"
            />
            <polygon
              points={`${end.x},${end.y} ${left.x},${left.y} ${right.x},${right.y}`}
              fill={color}
            />
          </g>
        );
      })}
      <circle cx={CENTER} cy={CENTER} r={2.5} fill="rgba(255,255,255,0.6)" />
    </svg>
  );
}

export function TrackerVectorPanel({ summary, names }: { summary: TrackerSummary; names: { a: string; b: string } }) {
  const pullers = [
    { key: "a" as const, name: names.a },
    { key: "b" as const, name: names.b },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ArrowUpRight className="size-4 text-brand" /> Resultant vectors
        </CardTitle>
        <CardDescription>
          Direction of two equal-weight resultants, measured in the camera plane from the tracked landmarks. Dashed =
          start of the round, solid = end.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {pullers.map(({ key, name }) => {
            const side = summary[key];
            const start = side.start;
            const end = side.end;
            return (
              <div key={key} className="space-y-2 rounded-lg border bg-muted/20 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{name}</p>
                  <span className="font-mono text-[10px] text-muted-foreground">{side.samples} samples</span>
                </div>
                <div className="flex justify-center">
                  <Dial
                    label={`${name} resultant vectors`}
                    arrows={[
                      { deg: start?.back_deg ?? null, color: "#f59e0b", dashed: true },
                      { deg: end?.back_deg ?? null, color: "#f59e0b", dashed: false },
                      { deg: start?.press_deg ?? null, color: "#22d3ee", dashed: true },
                      { deg: end?.press_deg ?? null, color: "#22d3ee", dashed: false },
                    ]}
                  />
                </div>
                <dl className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-brand" /> Back pressure + IR
                    </dt>
                    <dd className="font-mono tabular-nums text-muted-foreground">
                      {formatDeg(start?.back_deg ?? null, 0)} → {formatDeg(end?.back_deg ?? null, 0)}
                      <span className={cn("ml-1.5", deltaTone(side.delta?.back_deg))}>
                        ({formatDeg(side.delta?.back_deg ?? null, 0)})
                      </span>
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-cyan-400" /> Front pressure + IR
                    </dt>
                    <dd className="font-mono tabular-nums text-muted-foreground">
                      {formatDeg(start?.press_deg ?? null, 0)} → {formatDeg(end?.press_deg ?? null, 0)}
                      <span className={cn("ml-1.5", deltaTone(side.delta?.press_deg))}>
                        ({formatDeg(side.delta?.press_deg ?? null, 0)})
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
        <p className="flex items-start gap-2 rounded-md bg-muted/60 px-3 py-2 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          These are kinematic proxies: video gives the direction the hand–elbow–shoulder linkage turns, not newtons.
          Internal rotation is estimated as a forearm-perpendicular direction, and both components are weighted equally
          because the footage carries no force magnitude.
        </p>
      </CardContent>
    </Card>
  );
}

function deltaTone(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || Math.abs(value) < 2) {
    return "text-muted-foreground";
  }
  return value > 0 ? "text-good" : "text-brand";
}
