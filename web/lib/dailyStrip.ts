import { dailySpend } from "./analyticsCycle";
import type { Budget, CyclePacing, Transaction } from "./domain";

/**
 * One day of the Beranda "pita jatah harian":
 * - `under`  : a past day whose flexible spending stayed at or below the cycle's average daily allowance
 * - `over`   : a past day that went above it
 * - `plain`  : a past day when there is no allowance to compare with (no budget and no income)
 * - `today`  : today
 * - `future` : a day still to come
 */
export type StripDay = "under" | "over" | "plain" | "today" | "future";

export type DailyStrip = {
    days: StripDay[];
    /** Average flexible allowance per day across the whole cycle (0 when there is none). */
    baseline: number;
    /** Past days (before today) that stayed at or below the baseline. */
    underCount: number;
    /** Days before today (the whole cycle once it has ended). */
    pastCount: number;
};

/** Category ids counted by the budget-based allowance: every active budget with its sub-categories. */
export function budgetedCategoryIds(budgets: Budget[] | undefined): Set<string> {
    return new Set(
        (budgets || [])
            .filter(b => b.status !== "paused")
            .flatMap(b => [b.category_id, ...(b.child_category_ids || [])]),
    );
}

/**
 * Lay the cycle out day by day against the safe daily allowance.
 *
 * Bills are left out (paid ones have `source === "recurring"`, unpaid ones are already reserved by the
 * backend), so each day only shows flexible spending. The baseline spreads the whole flexible pot evenly:
 * what was spent up to and including today plus the allowance still available for the remaining days.
 * Pure: the caller passes the backend's `pacing` (which already knows today), no clock reads here.
 */
export function buildDailyStrip({
    transactions,
    start,
    end,
    pacing,
    budgets,
}: {
    transactions: Transaction[];
    start: string;
    end: string;
    pacing: Pick<CyclePacing, "days_elapsed" | "days_remaining" | "safe_daily_allowance" | "allowance_basis">;
    budgets?: Budget[];
}): DailyStrip {
    const ids = pacing.allowance_basis === "budget" ? budgetedCategoryIds(budgets) : null;
    const flexible = transactions.filter(t => t.source !== "recurring");
    const daily = dailySpend(flexible, start, end, ids);
    const total = daily.length;

    const ended = pacing.days_remaining <= 0;
    const hasToday = !ended && pacing.days_elapsed > 0;
    const pastCount = ended ? total : Math.max(0, Math.min(total, pacing.days_elapsed - 1));
    const toDate = daily.slice(0, hasToday ? pastCount + 1 : pastCount).reduce((a, b) => a + b, 0);
    const remainingPot = hasToday ? pacing.safe_daily_allowance * pacing.days_remaining : 0;
    const baseline =
        pacing.allowance_basis === "none" ? 0 : Math.round((Math.max(0, toDate) + remainingPot) / Math.max(1, total));

    let underCount = 0;
    const days: StripDay[] = daily.map((spent, i) => {
        if (i < pastCount) {
            if (pacing.allowance_basis === "none") return "plain";
            if (spent <= baseline) {
                underCount += 1;
                return "under";
            }
            return "over";
        }
        if (hasToday && i === pastCount) return "today";
        return "future";
    });

    return { days, baseline, underCount, pastCount };
}
