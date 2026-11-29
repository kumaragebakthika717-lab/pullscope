import type { Metadata } from "next";
import { EnduranceWorkspace } from "@/components/analysis/endurance/endurance-workspace";

export const metadata: Metadata = { title: "Endurance" };

export default function EndurancePage() {
  return <EnduranceWorkspace />;
}