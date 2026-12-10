/** Sandbox (demo) analytics helpers kept separate from demo.ts (< 400 lines per file). */
import { FEE_KEY, NONE_KEY, dailySpend, expenseParts, incomeParts } from "./analyticsCycle";
import { childrenMap, descendantIds } from "./categoryTree";
import {
    type BudgetHistoryData,
    type Category,
    type CategoryTrendNode,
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
    samePeriodDays?: number | null,
): {
    income_same_period: number;
    expense_same_period: number;
    daily_expense: number[];
    by_category_id: Record<string, number>;
    by_category_id_same_period: Record<string, number>;
    income_by_category_id: Record<string, number>;
} {
    const daily_expense = dailySpend(prevTxs, prevStart, prevEnd, null);
    const spanDays = daily_expense.length;
    const cutoffDays =
        samePeriodDays == null ? spanDays : Math.max(0, Math.min(samePeriodDays, spanDays));
    const startMs = new Date(prevStart + "T12:00:00").getTime();
    const by_category_id: Record<string, number> = {};
    const by_category_id_same_period: Record<string, number> = {};
    const income_by_category_id: Record<string, number> = {};
    let income_same_period = 0;
    let expense_same_period = 0;
    for (const t of prevTxs) {
        const dayIdx = Math.round((new Date(t.date.slice(0, 10) + "T12:00:00").getTime() - startMs) / 86400000);
        const inSamePeriod = dayIdx >= 0 && dayIdx < cutoffDays;
        for (const [key, amt] of expenseParts(t)) {
            by_category_id[key] = (by_category_id[key] || 0) + amt;
            if (inSamePeriod) {
                expense_same_period += amt;
                by_category_id_same_period[key] = (by_category_id_same_period[key] || 0) + amt;
            }
        }
        for (const [key, amt] of incomeParts(t)) {
            income_by_category_id[key] = (income_by_category_id[key] || 0) + amt;
            if (inSamePeriod) income_same_period += amt;
        }
    }
    return {
        income_same_period,
        expense_same_period,
        daily_expense,
        by_category_id,
        by_category_id_same_period,
        income_by_category_id,
    };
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

export function computeDemoTrendsAverages(
    series: TrendsCyclePoint[],
    todayIso: string,
): TrendsData["averages"] {
    const completed = series.filter(c => c.end < todayIso && (c.income > 0 || c.expense > 0));
    const cyclesCounted = completed.length;
    if (cyclesCounted === 0) {
        return { income: 0, expense: 0, saving_rate: 0, cycles_counted: 0 };
    }
    const income = Math.round(completed.reduce((a, b) => a + b.income, 0) / cyclesCounted);
    const expense = Math.round(completed.reduce((a, b) => a + b.expense, 0) / cyclesCounted);
    const withInc = completed.filter(c => c.income > 0);
    let savingRate = 0;
    if (withInc.length > 0) {
        const totalInc = withInc.reduce((a, b) => a + b.income, 0);
        const totalNet = withInc.reduce((a, b) => a + (b.income - b.expense), 0);
        savingRate = Math.round((100 * totalNet) / totalInc);
    }
    return {
        income,
        expense,
        saving_rate: savingRate,
        cycles_counted: cyclesCounted,
    };
}

function trendStats(
    series: number[],
    completeIndices?: number[],
): { total: number; average: number; change_percent: number | null } {
    const total = series.reduce((a, b) => a + b, 0);
    const average = Math.round(total / Math.max(1, series.length));
    const cmp = completeIndices ? completeIndices.map(i => series[i]) : series;
    const half = Math.floor(cmp.length / 2);
    if (half <= 0) return { total, average, change_percent: null };
    const oldSum = cmp.slice(0, half).reduce((a, b) => a + b, 0);
    const newSum = cmp.slice(cmp.length - half).reduce((a, b) => a + b, 0);
    return {
        total,
        average,
        change_percent: oldSum > 0 ? Math.round((100 * (newSum - oldSum)) / oldSum) : null,
    };
}

export function buildDemoCategoryTrends(
    categories: Category[],
    transactions: Transaction[],
    ranges: { start: string; end: string }[],
    todayIso?: string,
): CategoryTrendNode[] {
    const span = ranges.length;
    const completeIndices = todayIso
        ? ranges.map((r, i) => (r.end < todayIso ? i : -1)).filter(i => i >= 0)
        : undefined;
    const byKey = new Map<string, number[]>();
    for (let idx = 0; idx < span; idx++) {
        const { start, end } = ranges[idx];
        for (const t of transactions) {
            if (t.date < start || t.date > end) continue;
            for (const [key, amt] of expenseParts(t)) {
                const arr = byKey.get(key) || Array<number>(span).fill(0);
                arr[idx] += amt;
                byKey.set(key, arr);
            }
        }
    }

    const expenseCats = categories.filter(c => c.kind === "expense");
    const byId = new Map(expenseCats.map(c => [c.id, c]));
    const kidsMap = childrenMap(expenseCats);

    const buildNode = (cat: Category, depth: number): CategoryTrendNode | null => {
        const own = [...(byKey.get(cat.id) || Array<number>(span).fill(0))];
        const children: CategoryTrendNode[] = [];
        for (const kid of kidsMap.get(cat.id) || []) {
            const node = buildNode(kid, depth + 1);
            if (node) children.push(node);
        }
        const rolled = [...own];
        for (const ch of children) {
            for (let i = 0; i < span; i++) rolled[i] += ch.series[i];
        }
        const stats = trendStats(rolled, completeIndices);
        if (!rolled.some(v => v !== 0)) return null;
        const ownStats = trendStats(own, completeIndices);
        if (children.length > 0 && own.some(v => v !== 0)) {
            children.push({
                category_id: `${cat.id}:own`,
                parent_id: cat.id,
                depth: depth + 1,
                name: `${cat.name} (umum)`,
                icon: cat.icon ?? null,
                ...ownStats,
                series: own,
                children: [],
            });
        }
        children.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "id"));
        return {
            category_id: cat.id,
            parent_id: cat.parent_id ?? null,
            depth,
            name: cat.name,
            icon: cat.icon ?? null,
            ...stats,
            series: rolled,
            children,
        };
    };

    const roots: CategoryTrendNode[] = [];
    for (const c of expenseCats) {
        if (!c.parent_id || !byId.has(c.parent_id)) {
            const node = buildNode(c, 0);
            if (node) roots.push(node);
        }
    }
    for (const [key, name] of [
        [NONE_KEY, "Belum dikategorikan"],
        [FEE_KEY, "Biaya admin"],
    ] as const) {
        const ser = byKey.get(key);
        if (!ser || !ser.some(v => v !== 0)) continue;
        const stats = trendStats(ser, completeIndices);
        roots.push({
            category_id: key,
            parent_id: null,
            depth: 0,
            name,
            icon: null,
            ...stats,
            series: [...ser],
            children: [],
        });
    }
    return roots.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "id"));
}
