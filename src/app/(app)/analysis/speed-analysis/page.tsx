import type { Metadata } from "next";
import { ReactionWorkspace } from "@/components/analysis/reaction/reaction-workspace";

export const metadata: Metadata = { title: "Speed analysis" };

export default function SpeedReactionPage() {
  return <ReactionWorkspace />;
}