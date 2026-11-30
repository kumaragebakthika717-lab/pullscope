import Link from "next/link";
import { Activity, ArrowRight, Check, Crosshair, Dumbbell, Gauge, Share2, Swords, Timer, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { ReportCardView } from "@/components/report-card-view";
import { DEMO_CARD } from "@/lib/demo-card";
import { RATING_COLORS } from "@/lib/constants";
import { AUTO_METRICS, DEFAULT_ENDURANCE_ATTRIBUTES, ENDURANCE_CATEGORIES, ENDURANCE_CATEGORY_ORDER } from "@/lib/analysis/endurance";

type Module = {
  icon: LucideIcon;
  title: string;
  body: string;
  points: string[];
  isNew?: boolean;
};

const MODULES: Module[] = [
  {
    icon: Swords,
    title: "Matches & technique rubric",
    body: "Paste a YouTube link or upload a match. Score both pullers on your technique rubric with frame-accurate evidence.",
    points: ["Timestamped green / red / black calls", "16-attribute technique framework, editable", "Public report cards + PNG export"],
  },
  {
    icon: Timer,
    title: "Reaction-time speed analysis",
    isNew: true,
    body: "Every round start gets measured. Stamp the referee's go, then each puller's first move; the gap becomes their reaction time.",
    points: ["One start per round, both pullers required", "Rounds gated until both reactions are stamped", "Computed locally from frame stamps"],
  },
  {
    icon: Activity,
    title: "Endurance module",
    isNew: true,
    body: "A separate 20-attribute endurance rubric, seeded from armwrestling and forearm-endurance research. Eight attributes fill from an on-device motion pass.",
    points: ["Five groups, from bout load to measured capacity", "Automatic motion, pause and tempo metrics", "Its own editable rubric, stored in this browser"],
  },
  {
    icon: Gauge,
    title: "Technicality engine",
    isNew: true,
    body: "Paste or upload card verdicts — or import a report-card photo. The engine applies the blueprint, computes the Technicality Index and explains the tier.",
    points: ["Deterministic scoring, no model inference", "On-device OCR for report-card images", "Preloaded with current rankings to explore"],
  },
  {
    icon: Dumbbell,
    title: "Strength Vault",
    isNew: true,
    body: "Plan and log daily strength sessions from your vault chat context. Edit anything before you confirm it.",
    points: ["Program engine with deload calendar", "Chat context sync and session history", "Export-ready session digests"],
  },
  {
    icon: Crosshair,
    title: "Tracker Lab",
    isNew: true,
    body: "On-device pose and hand tracking over a round. A skeleton replays the pull and measures how far the arm angle moves after the go.",
    points: [
      "Skeleton overlay for both pullers",
      "Automatic riser, pronation and wrist-flexion change",
      "Back-pressure and press resultant shift",
    ],
  },
  {
    icon: Share2,
    title: "Report card exports",
    isNew: true,
    body: "Turn any scored match into a shareable scorecard and a social-ready image, comparing both pullers across the whole rubric.",
    points: ["Public card page per match", "PNG sized for socials", "Every verdict links back to a timestamp"],
  },
];

const ENDURANCE_GROUPS = ENDURANCE_CATEGORY_ORDER.map((key) => ({
  key,
  label: ENDURANCE_CATEGORIES[key].label,
  blurb: ENDURANCE_CATEGORIES[key].blurb,
  count: DEFAULT_ENDURANCE_ATTRIBUTES.filter((attribute) => attribute.category === key).length,
}));

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between p-4 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link href="/login?mode=signup">Sign up free</Link>
          </Button>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-4xl px-4 pt-16 pb-12 text-center sm:pt-24">
          <p className="text-xs font-semibold tracking-[0.25em] text-brand uppercase">
            Arm-wrestling match analysis
          </p>
          <h1 className="mt-4 font-display text-5xl leading-[0.95] font-extrabold uppercase sm:text-7xl">
            Score the pull. <span className="text-brand">Time the go.</span> Track the fade.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
            One workspace for arm-wrestling analysis: timestamped technique scoring with{" "}
            <Dot color={RATING_COLORS.green} /> good, <Dot color={RATING_COLORS.red} /> bad and{" "}
            <Dot color={RATING_COLORS.black} /> neutral calls, reaction-time speed analysis, a research-seeded
            endurance rubric, on-device pose tracking, a Technicality Index engine and a daily Strength Vault.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" asChild>
              <Link href="/login?mode=signup">
                Start analyzing <ArrowRight />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#modules">See what&apos;s inside</a>
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Free: 3 active matches. The analysis modules run in your browser — no uploads, no paid APIs.
          </p>
        </section>

        <section id="modules" className="mx-auto max-w-6xl scroll-mt-8 px-4 pb-20 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-[0.25em] text-brand uppercase">Everything included</p>
              <h2 className="mt-2 font-display text-3xl font-bold uppercase sm:text-4xl">Seven modules, one login</h2>
            </div>
            <p className="max-w-md text-sm text-muted-foreground">
              Video-based analysis stays on your device. Nothing is uploaded and no AI service is called.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map(({ icon: Icon, title, body, points, isNew }) => (
              <div key={title} className="flex flex-col rounded-xl border bg-panel p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="grid size-9 place-items-center rounded-lg border border-brand/30 bg-brand/10">
                    <Icon className="size-4.5 text-brand" />
                  </span>
                  {isNew && (
                    <span className="rounded-full border border-brand/40 bg-brand/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.15em] text-brand uppercase">
                      New
                    </span>
                  )}
                </div>
                <h3 className="mt-3 font-display text-xl font-bold uppercase">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                <ul className="mt-4 space-y-1.5 border-t pt-4">
                  {points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-xs text-muted-foreground">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-brand" />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section id="tracker-lab" className="scroll-mt-8 border-t bg-panel/40 px-4 py-16 sm:px-8">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div className="rounded-xl border bg-background/60 p-5">
              <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
                What the lab reports
              </p>
              <ul className="mt-4 space-y-3">
                {[
                  ["Arm angle", "Elbow flexion from the first 0.6 s after the go to the end of the round."],
                  ["Riser", "Hand-axis angle off the forearm toward the index knuckle."],
                  ["Pronation", "Palm-width ratio from the tracked hand landmarks."],
                  ["Wrist flexion", "Hand angle off the forearm toward the middle knuckle."],
                  ["Back + IR", "Direction of the equal-weight back-pressure and internal-rotation resultant."],
                  ["Press + IR", "Direction of the front-pressure and internal-rotation resultant."],
                ].map(([label, detail]) => (
                  <li key={label} className="flex items-start justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0">
                    <div>
                      <p className="text-sm font-semibold">{label}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
                    </div>
                    <span className="mt-1 size-2 shrink-0 rounded-full bg-brand" />
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold tracking-[0.25em] text-brand uppercase">New · Tracker Lab</p>
              <h2 className="mt-2 font-display text-3xl font-bold uppercase sm:text-4xl">
                Watch the movement, not just the pin
              </h2>
              <p className="mt-3 max-w-xl text-sm text-muted-foreground">
                Pose and hand models run inside this browser on about three frames per second. The skeleton replays the
                pull over the video, and the deltas are computed from the tracked joints — no upload and no paid API.
              </p>
              <ul className="mt-5 space-y-2 text-sm">
                {[
                  "Mark the round start and end; every delta is measured against the start.",
                  "Skeleton overlay for both pullers, colour-coded, with hand landmarks when visible.",
                  "Riser, pronation and wrist-flexion changes fill in automatically.",
                  "Back-pressure and front-pressure resultants are drawn as direction arrows, start vs end.",
                  "Honest limits: video gives kinematics, not newtons — force still needs a dynamometer.",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2 text-muted-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand" />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="endurance" className="scroll-mt-8 border-y bg-panel/40 px-4 py-16 sm:px-8">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
            <div>
              <p className="text-xs font-semibold tracking-[0.25em] text-brand uppercase">New · Endurance</p>
              <h2 className="mt-2 font-display text-3xl font-bold uppercase sm:text-4xl">
                A separate endurance rubric, seeded from research
              </h2>
              <p className="mt-3 max-w-xl text-sm text-muted-foreground">
                Endurance is not one number. The module splits it into{" "}
                <span className="text-foreground">{DEFAULT_ENDURANCE_ATTRIBUTES.length} attributes</span> across five
                groups, each tied to published armwrestling or forearm-endurance work and its rule sets.
              </p>
              <ul className="mt-5 space-y-2 text-sm">
                {[
                  "Upload a clip, trim the window to one pull, and run the motion pass.",
                  `${AUTO_METRICS.length} attributes fill automatically: bout time, work density, bursts, stalls, tempo decay, settle, rebound and pacing.`,
                  "The rest are assisted or manual — grip holds, slips, position retention, lab-style capacity tests.",
                  "Auto values are motion proxies (pixel change), never force, EMG or oxygen.",
                  "The rubric is yours to edit, and it stays in this browser.",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2 text-muted-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand" />
                    {line}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild>
                  <Link href="/login?mode=signup">
                    Try the endurance module <ArrowRight />
                  </Link>
                </Button>
              </div>
            </div>
            <div className="rounded-xl border bg-background/60 p-5">
              <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
                Five groups · {DEFAULT_ENDURANCE_ATTRIBUTES.length} attributes
              </p>
              <div className="mt-4 space-y-3">
                {ENDURANCE_GROUPS.map(({ key, label, blurb, count }) => (
                  <div key={key} className="flex items-start justify-between gap-4 border-b pb-3 last:border-b-0 last:pb-0">
                    <div>
                      <p className="text-sm font-semibold">{label}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{blurb}</p>
                    </div>
                    <span className="shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs text-muted-foreground">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[11px] text-muted-foreground">
                Automatic metrics read visible motion only. They describe activity, not force or fatigue directly.
              </p>
            </div>
          </div>
        </section>

        <section id="example" className="scroll-mt-8 px-4 py-16 sm:px-8">
          <div className="mx-auto mb-8 max-w-6xl">
            <p className="text-xs font-semibold tracking-[0.25em] text-brand uppercase">Example report card</p>
            <h2 className="mt-2 font-display text-3xl font-bold uppercase sm:text-4xl">
              Every verdict, backed by a timestamp
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Expand any attribute to see the evidence. Every new account starts with this match pre-loaded.
            </p>
          </div>
          <ReportCardView card={DEMO_CARD} preview />
        </section>

        <section className="mx-auto max-w-3xl px-4 py-20 text-center">
          <h2 className="font-display text-4xl font-extrabold uppercase">Analyse the whole match, not just the pin</h2>
          <p className="mt-3 text-muted-foreground">
            Technique, reaction time, endurance, on-device pose tracking, a Technicality Index and your training plan —
            with the technique rubric ready to rename, reorder or extend.
          </p>
          <Button size="lg" className="mt-6" asChild>
            <Link href="/login?mode=signup">
              Score your first match <ArrowRight />
            </Link>
          </Button>
        </section>
      </main>

      <footer className="border-t px-4 py-6 text-center text-xs text-muted-foreground">
        PullScope · Built for arm-wrestling analysts, coaches and fans.
      </footer>
    </div>
  );
}

function Dot({ color }: { color: string }) {
  return <span className="inline-block size-2.5 rounded-full align-middle ring-1 ring-white/20" style={{ background: color }} />;
}