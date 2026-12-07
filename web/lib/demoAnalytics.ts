/** Sandbox (demo) analytics helpers kept separate from demo.ts (< 400 lines per file). */
import { dailySpend, expenseParts, incomeParts } from "./analyticsCycle";
import { childrenMap, descendantIds } from "./categoryTree";
import {
    type BudgetHistoryData,
    type Category,
    type RecurringBill,
    type Transaction,
    type TrendsCyclePoint,
    type TrendsData,
    cycleMonthForDate,
    period,
    shiftMonth,
} from "./domain";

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

export function buildDemoPreviousExtras(
    prevTxs: Transaction[],
    prevStart: string,
    prevEnd: string,
): {
    daily_expense: number[];
    by_category_id: Record<string, number>;
    income_by_category_id: Record<string, number>;
} {
    const daily_expense = dailySpend(prevTxs, prevStart, prevEnd, null);
    const by_category_id: Record<string, number> = {};
    const income_by_category_id: Record<string, number> = {};
    for (const t of prevTxs) {
        for (const [key, amt] of expenseParts(t)) {
            by_category_id[key] = (by_category_id[key] || 0) + amt;
        }
        for (const [key, amt] of incomeParts(t)) {
            income_by_category_id[key] = (income_by_category_id[key] || 0) + amt;
        }
    }
    return { daily_expense, by_category_id, income_by_category_id };
}

export function buildDemoBudgetHistory({
    categoryId,
    categories,
    transactions,
    budgetSpecs,
    budgetOverrides,
    startDay,
    cycleStart,
    cycles = 3,
}: {
    categoryId: string;
    categories: Category[];
    transactions: Transaction[];
    budgetSpecs: { category_id: string; amount: number }[];
    budgetOverrides?: Record<string, number>;
    startDay: number;
    cycleStart: string;
    cycles?: number;
}): BudgetHistoryData {
    const cat = categories.find(c => c.id === categoryId);
    const span = Math.max(1, Math.min(6, cycles));
    const anchorMonth = cycleMonthForDate(cycleStart, startDay);
    const months = Array.from({ length: span }, (_, i) => shiftMonth(anchorMonth, -(span - i)));
    const subtree = new Set([categoryId, ...descendantIds(categories, categoryId, childrenMap(categories))]);
    const spec = budgetSpecs.find(b => b.category_id === categoryId);

    let budgetedCycles = 0;
    let overCount = 0;
    const items = months.map(m => {
        const range = period(m, startDay);
        let spent = 0;
        for (const t of transactions) {
            if (t.date < range.start || t.date > range.end) continue;
            for (const [key, amt] of expenseParts(t)) {
                if (subtree.has(key)) spent += amt;
            }
        }
        spent = Math.max(0, spent);
        const overrideKey = `${categoryId}|${range.start}`;
        const rawAmt = budgetOverrides && overrideKey in budgetOverrides ? budgetOverrides[overrideKey] : spec?.amount;
        const budgetAmount = rawAmt && rawAmt > 0 ? rawAmt : null;
        if (budgetAmount !== null) {
            budgetedCycles += 1;
            if (spent > budgetAmount) overCount += 1;
        }
        return { month: m, start: range.start, end: range.end, spent, budget_amount: budgetAmount };
    });

    return {
        category_id: categoryId,
        category_name: cat?.name || categoryId,
        cycles: items.length,
        avg_spent: items.length ? Math.floor(items.reduce((s, i) => s + i.spent, 0) / items.length) : 0,
        budgeted_cycles: budgetedCycles,
        over_count: budgetedCycles > 0 ? overCount : null,
        items,
    };
}
