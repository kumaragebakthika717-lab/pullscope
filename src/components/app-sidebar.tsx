"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Crosshair, Dumbbell, Gauge, LayoutGrid, ListChecks, Timer, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Matches", icon: LayoutGrid },
  { href: "/vault", label: "Vault", icon: Dumbbell },
  { href: "/analysis", label: "Analysis", icon: TrendingUp },
  { href: "/analysis/endurance", label: "Endurance", icon: Activity },
  { href: "/analysis/speed-analysis", label: "Speed analysis", icon: Timer },
  { href: "/analysis/engine", label: "Technicality", icon: Gauge },
  { href: "/tracker-lab", label: "Tracker Lab", icon: Crosshair },
  { href: "/settings/rubric", label: "Rubric", icon: ListChecks },
  { href: "/settings/endurance-rubric", label: "Endurance rubric", icon: ListChecks },
];

export function AppSidebar() {
  const pathname = usePathname();
  // Nested routes such as /analysis/engine belong to their own entry, so only the longest prefix wins.
  const active = NAV.filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0]?.href;
  return (
    <nav className="hidden w-52 shrink-0 flex-col gap-1 border-r bg-panel p-3 md:flex">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            "flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            active === href && "bg-accent text-foreground",
          )}
        >
          <Icon className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
