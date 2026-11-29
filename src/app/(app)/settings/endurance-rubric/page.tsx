import type { Metadata } from "next";
import { EnduranceRubricEditor } from "@/components/endurance-rubric-editor";

export const metadata: Metadata = { title: "Endurance rubric" };

export default function EnduranceRubricPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Endurance rubric</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          A separate rubric for endurance, seeded from armwrestling and forearm-endurance research. Attributes marked
          auto fill from the motion pass in the Endurance section; the rest you rate by hand. Stored in this browser only.
        </p>
      </div>
      <EnduranceRubricEditor />
    </div>
  );
}