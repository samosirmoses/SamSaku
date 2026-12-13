import type { Budget } from "./domain";

/**
 * One meaning for a budget's colour everywhere (Anggaran, Analisa, Kategori, rincian):
 * - `over`  : already past the limit (`--expense-fg`)
 * - `warn`  : status warning, or the pace/projection says it will pass the limit (`--warn-fg`)
 * - `ok`    : on track
 * - `muted` : paused this month
 */
export type BudgetTone = "ok" | "warn" | "over" | "muted";

type ToneInput = Pick<Budget, "status"> & Partial<Pick<Budget, "remaining" | "pace" | "overrun_state">>;

export function budgetTone(b: ToneInput): BudgetTone {
    if (b.status === "paused") return "muted";
    if (b.status === "over" || b.overrun_state === "over" || (b.remaining ?? 0) < 0) return "over";
    if (b.status === "warning" || b.pace === "fast" || b.overrun_state === "will_overrun") return "warn";
    return "ok";
}

/** Progress-bar class for `.bar` (tx-list.css) matching `budgetTone`. */
export function budgetBarClass(b: ToneInput): "bar-safe" | "bar-warn" | "bar-over" {
    const tone = budgetTone(b);
    return tone === "over" ? "bar-over" : tone === "warn" ? "bar-warn" : "bar-safe";
}
