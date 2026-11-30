import type { Metadata } from "next";
import { TrackerLabWorkspace } from "@/components/tracker-lab/tracker-lab-workspace";

export const metadata: Metadata = { title: "Tracker Lab" };

export default function TrackerLabPage() {
  return <TrackerLabWorkspace />;
}
