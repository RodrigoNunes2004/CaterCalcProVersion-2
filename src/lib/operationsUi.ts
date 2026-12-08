/**
 * Content-only classes for the authenticated operations screens.
 * These do not change global theme tokens, so the header keeps its current colours.
 *
 * Secondary text uses text-muted-foreground only on bg-background or bg-card.
 * Muted-foreground on a full muted surface is 4.40:1 in light mode, under 4.5:1,
 * so table headers on bg-muted use text-foreground.
 */

export const opsPrimaryButton =
  "bg-orange-700 text-white hover:bg-orange-800 active:bg-orange-900 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export const opsOutlineButton =
  "border-border bg-background text-foreground hover:bg-muted hover:text-foreground";

export const opsIcon = "h-5 w-5 shrink-0 text-foreground";
export const opsIconSm = "h-4 w-4 shrink-0 text-foreground";

export const opsBanner =
  "flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm";

export const opsTableHead =
  "text-[11px] uppercase tracking-wider text-foreground bg-muted border-b border-border";

export const opsTableScroll = "overflow-x-auto";

export const opsCategoryBadge = "border-border bg-muted text-foreground hover:bg-muted";

export const opsNeutralCard = "border-border bg-card text-foreground";

/** Low-stock row. Card surface in both themes so foreground and muted text stay readable. */
export const opsAlertRow =
  "flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card p-4";

export const opsWarningIcon = "h-5 w-5 shrink-0 text-amber-800 dark:text-amber-200";

export const opsWarningBadge =
  "border-amber-800 bg-transparent text-amber-800 shadow-none hover:bg-transparent dark:border-amber-200 dark:text-amber-200";

/** Loss, surplus, or a true zero. Zero stays neutral. */
export function signedVarianceClass(value: number): string {
  if (value < 0) return "text-rose-700 dark:text-rose-300";
  if (value > 0) return "text-emerald-700 dark:text-emerald-300";
  return "text-foreground";
}

/** Non-zero stock or cost alerts. Zero stays neutral. */
export function countAlertClass(count: number): string {
  return count > 0 ? "text-amber-800 dark:text-amber-200" : "text-foreground";
}

export function avtVarianceClass(percent: number): string {
  if (percent > 7) return "text-rose-700 dark:text-rose-300";
  if (percent > 3) return "text-amber-800 dark:text-amber-200";
  return "text-emerald-700 dark:text-emerald-300";
}

export function avtStatusDot(status: "optimal" | "warning" | "alert"): string {
  if (status === "alert") return "bg-rose-700 dark:bg-rose-300";
  if (status === "warning") return "bg-amber-800 dark:bg-amber-200";
  return "bg-emerald-700 dark:bg-emerald-300";
}

export function priorityBadgeClass(priority: string): string {
  if (priority === "high") {
    return "border-rose-700 bg-transparent text-rose-700 dark:border-rose-300 dark:text-rose-300";
  }
  if (priority === "medium") {
    return "border-amber-800 bg-transparent text-amber-800 dark:border-amber-200 dark:text-amber-200";
  }
  if (priority === "low") {
    return "border-emerald-700 bg-transparent text-emerald-700 dark:border-emerald-300 dark:text-emerald-300";
  }
  return "border-border bg-transparent text-foreground";
}
