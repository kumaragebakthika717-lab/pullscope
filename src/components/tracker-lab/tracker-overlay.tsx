"use client";

import { useEffect, useRef } from "react";
import { frameMetrics, nearestFrame } from "@/lib/tracker/geometry";
import type { TimeStore } from "@/lib/time-store";
import type { TrackerFrame, TrackerSide, TrackerTracking, TrackedPoint } from "@/lib/tracker/types";

const POSE_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10],
  [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28],
  [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32],
];

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const COLORS: Record<TrackerSide, { line: string; joint: string; label: string }> = {
  a: { line: "rgba(245, 158, 11, 0.9)", joint: "#fbbf24", label: "#f59e0b" },
  b: { line: "rgba(34, 211, 238, 0.9)", joint: "#67e8f9", label: "#22d3ee" },
};

const PULLING_ARM: Record<TrackerSide, { shoulder: number; elbow: number; wrist: number }> = {
  a: { shoulder: 12, elbow: 14, wrist: 16 },
  b: { shoulder: 11, elbow: 13, wrist: 15 },
};

function drawPoints(
  ctx: CanvasRenderingContext2D,
  points: TrackedPoint[],
  width: number,
  height: number,
  side: TrackerSide,
  hand: TrackedPoint[] | null,
) {
  const color = COLORS[side];
  const xy = (p: TrackedPoint) => ({ x: p.x * width, y: p.y * height });
  const visible = (p: TrackedPoint | undefined) => !!p && (p.v ?? 1) >= 0.3;

  ctx.lineWidth = 2;
  ctx.strokeStyle = color.line;
  for (const [start, end] of POSE_CONNECTIONS) {
    if (!visible(points[start]) || !visible(points[end])) continue;
    const from = xy(points[start]);
    const to = xy(points[end]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  if (hand) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = color.line;
    for (const [start, end] of HAND_CONNECTIONS) {
      const from = xy(hand[start]);
      const to = xy(hand[end]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    ctx.fillStyle = color.joint;
    for (const point of hand) {
      const { x, y } = xy(point);
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = color.joint;
  for (const point of points) {
    if (!visible(point)) continue;
    const { x, y } = xy(point);
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const arm = PULLING_ARM[side];
  if (visible(points[arm.shoulder]) && visible(points[arm.elbow]) && visible(points[arm.wrist])) {
    const shoulder = xy(points[arm.shoulder]);
    const elbow = xy(points[arm.elbow]);
    const wrist = xy(points[arm.wrist]);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = color.label;
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.lineTo(wrist.x, wrist.y);
    ctx.stroke();

    const dx = wrist.x - elbow.x;
    const dy = wrist.y - elbow.y;
    const ox = elbow.x + dx * 0.12;
    const oy = elbow.y + dy * 0.12;
    ctx.font = "600 11px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = color.label;
    ctx.fillText("elbow", ox, oy + 18);

    const ax = wrist.x - shoulder.x;
    const ay = wrist.y - shoulder.y;
    const mx = (shoulder.x + wrist.x) / 2;
    const my = (shoulder.y + wrist.y) / 2;
    const len = Math.hypot(ax, ay) || 1;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y);
    ctx.lineTo(wrist.x, wrist.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color.label;
    ctx.font = "600 10px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("axis", mx + (-ay / len) * 10, my + (ax / len) * 10);
  }
}

function drawAngleTags(
  ctx: CanvasRenderingContext2D,
  frame: TrackerFrame,
  width: number,
  height: number,
  aspect: number,
) {
  (["a", "b"] as const).forEach((side) => {
    const pose = frame[side];
    if (!pose) return;
    const arm = PULLING_ARM[side];
    const elbow = pose.pose[arm.elbow];
    if (!elbow || (elbow.v ?? 1) < 0.3) return;
    const metrics = frameMetrics(pose, side, aspect);
    if (metrics.elbow_deg === null) return;
    const label = `${side === "a" ? "A" : "B"} ${Math.round(metrics.elbow_deg)}°`;
    const x = Math.min(width - 56, Math.max(6, elbow.x * width + 10));
    const y = Math.max(16, elbow.y * height - 10);
    ctx.font = "700 11px Inter, ui-sans-serif, system-ui, sans-serif";
    const textWidth = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
    ctx.fillRect(x - 3, y - 11, textWidth + 6, 15);
    ctx.fillStyle = COLORS[side].label;
    ctx.fillText(label, x, y);
  });
}

export function TrackerOverlay({
  tracking,
  timeStore,
  visible,
}: {
  tracking: TrackerTracking;
  timeStore: TimeStore;
  visible: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackingRef = useRef(tracking);
  trackingRef.current = tracking;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const parent = canvas.parentElement;
    let raf = 0;

    const resize = () => {
      const rect = parent?.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(rect?.width ?? 1));
      const height = Math.max(1, Math.round(rect?.height ?? 1));
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }
    };

    const paint = () => {
      const rect = parent?.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect?.width ?? 1));
      const height = Math.max(1, Math.round(rect?.height ?? 1));
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!visibleRef.current) return;
      const current = trackingRef.current;
      const frame = nearestFrame(current.frames, timeStore.get());
      if (!frame) return;
      for (const side of ["a", "b"] as const) {
        const pose = frame[side];
        if (pose) drawPoints(ctx, pose.pose, width, height, side, pose.hand);
      }
      drawAngleTags(ctx, frame, width, height, current.aspect);
    };

    const loop = () => {
      paint();
      raf = requestAnimationFrame(loop);
    };

    resize();
    const observer = new ResizeObserver(() => {
      resize();
      paint();
    });
    if (parent) observer.observe(parent);
    const unsubscribe = timeStore.subscribe(paint);
    loop();
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
      observer.disconnect();
    };
  }, [timeStore]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 z-10" aria-hidden />;
}
