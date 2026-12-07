/** Sandbox (demo) analytics helpers kept separate from demo.ts (< 400 lines per file). */
import type { RecurringBill, TrendsCyclePoint, TrendsData } from "./domain";

export function buildDemoTrendsProjection({
    cycle,
    todayIso,
    liquidBalance,
    recurringExpense = 0,
    getActiveBills,
}: {
    cycle: TrendsCyclePoint;
    todayIso: string;
    liquidBalance: number;
    recurringExpense?: number;
    getActiveBills: () => RecurringBill[];
}): TrendsData["projection"] {
    const startMs = new Date(cycle.start + "T12:00:00").getTime();
    const endMs = new Date(cycle.end + "T12:00:00").getTime();
    const todayMs = new Date(todayIso + "T12:00:00").getTime();
    const daysTotal = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    const isCurrentCycle = cycle.start <= todayIso && todayIso <= cycle.end;

    const daysElapsed =
        todayIso < cycle.start
            ? 0
            : todayIso > cycle.end
              ? daysTotal
              : Math.max(1, Math.round((todayMs - startMs) / 86400000) + 1);
    const daysRemaining =
        todayIso < cycle.start ? daysTotal : todayIso > cycle.end ? 0 : Math.max(0, daysTotal - daysElapsed);

    const discretionary = Math.max(0, cycle.expense - recurringExpense);

    if (!isCurrentCycle) {
        return {
            month: cycle.month,
            is_current_cycle: false,
            days_total: daysTotal,
            days_elapsed: daysElapsed,
            days_remaining: daysRemaining,
            current_income: cycle.income,
            current_expense: cycle.expense,
            unpaid_bills_cycle: 0,
            avg_daily_expense: todayIso > cycle.end ? Math.floor(discretionary / daysTotal) : 0,
            projected_expense: cycle.expense,
            projected_net: cycle.income - cycle.expense,
            current_liquid_balance: liquidBalance,
            projected_end_liquid: liquidBalance,
        };
    }

    const bills = getActiveBills();
    const unpaid = bills.filter(b => b.active).reduce((s, b) => s + b.cycle_amount, 0);
    const avgDaily = daysElapsed > 0 ? Math.floor(discretionary / daysElapsed) : 0;
    const remExp = avgDaily * daysRemaining + unpaid;
    const projectedExpense = cycle.expense + remExp;

    return {
        month: cycle.month,
        is_current_cycle: true,
        days_total: daysTotal,
        days_elapsed: daysElapsed,
        days_remaining: daysRemaining,
        current_income: cycle.income,
        current_expense: cycle.expense,
        unpaid_bills_cycle: unpaid,
        avg_daily_expense: avgDaily,
        projected_expense: projectedExpense,
        projected_net: cycle.income - projectedExpense,
        current_liquid_balance: liquidBalance,
        projected_end_liquid: liquidBalance - remExp,
    };
}
