import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    alignPreviousCumulative,
    buildCategoryRows,
    buildIncomeRows,
    computePaceProjection,
    dailySpend,
    incomeByCategory,
    paceOptions,
    rollupPreviousByCategory,
    rollupPreviousSamePeriod,
    spendByCategory,
    topMerchantsForTransactions,
} from "../lib/analyticsCycle";
import { buildDemoCategoryTrends, buildDemoPreviousExtras, buildDemoTrendsProjection } from "../lib/demoAnalytics";
import type { Budget, Category, RecurringBill, Transaction, TrendsCyclePoint } from "../lib/domain";

const cats: Category[] = [
    { id: "makan", name: "Makan", kind: "expense", parent_id: null },
    { id: "luar", name: "Makan di luar", kind: "expense", parent_id: "makan" },
    { id: "kopi", name: "Kopi", kind: "expense", parent_id: "luar" },
    { id: "transport", name: "Transport", kind: "expense", parent_id: null },
    { id: "bensin", name: "Bensin", kind: "expense", parent_id: "transport" },
] as Category[];

const tx = (id: string, date: string, category_id: string, amount: number): Transaction =>
    ({ id, date, kind: "expense", account_id: "a", amount, description: "", category_id }) as Transaction;

const txs = [
    tx("1", "2026-06-02", "makan", 200_000),
    tx("2", "2026-06-03", "luar", 620_000),
    tx("3", "2026-06-04", "kopi", 95_000),
    tx("4", "2026-06-05", "bensin", 300_000),
];

const budget = (category_id: string, amount: number, spent: number, extra: Partial<Budget> = {}): Budget =>
    ({
        id: category_id,
        category_id,
        category_name: category_id,
        amount,
        spent,
        remaining: amount - spent,
        percent: Math.round((100 * spent) / amount),
        status: "safe",
        ...extra,
    }) as Budget;

describe("Analisa Siklus Ini: category tree rows", () => {
    it("rolls children into parents and keeps top-level shares at 100%", () => {
        const rows = buildCategoryRows(cats, spendByCategory(txs), [], 1_215_000);
        const byKey = new Map(rows.map(r => [r.key, r]));
        assert.equal(byKey.get("makan")?.spent, 915_000);
        assert.equal(byKey.get("luar")?.spent, 715_000); // includes Kopi, same basis as the budget %
        assert.equal(byKey.get("luar")?.depth, 1);
        assert.equal(byKey.get("kopi")?.depth, 2);
        assert.equal(byKey.get("makan:own")?.spent, 200_000);
        const shares = rows.filter(r => r.sharePct !== null).reduce((s, r) => s + (r.sharePct || 0), 0);
        assert.equal(shares, 100);
        assert.deepEqual(rows.map(r => r.key).slice(0, 2), ["makan", "luar"]);
    });

    it("offers a pace line per budget plus all budgeted categories", () => {
        const budgets = [
            budget("makan", 1_500_000, 915_000),
            budget("luar", 1_000_000, 715_000, { covered_by_parent: true }),
            budget("transport", 500_000, 300_000),
        ];
        const opts = paceOptions(cats, budgets, 2_000_000);
        assert.equal(opts[0].key, "budgeted");
        assert.equal(opts[0].reference, 2_000_000); // nested Makan di luar not double counted
        const luar = opts.find(o => o.key === "luar")!;
        assert.equal(luar.reference, 1_000_000);
        const daily = dailySpend(txs, "2026-06-01", "2026-06-30", luar.ids);
        assert.equal(
            daily.reduce((a, b) => a + b, 0),
            715_000,
        );
        assert.equal(opts[opts.length - 1].key, "all");
    });
});

describe("Analisa Tren: is_current_cycle projection guard", () => {
    const decCycle: TrendsCyclePoint = {
        month: "2025-12",
        start: "2025-12-01",
        end: "2025-12-31",
        income: 10_000_000,
        expense: 3_100_000,
        net: 6_900_000,
        saving_rate: 69,
    };
    const fakeBill = { active: true, cycle_amount: 450_000 } as RecurringBill;

    it("skips bills lookup and stops projecting on past and future cycles", () => {
        let billsCalled = 0;
        const past = buildDemoTrendsProjection({
            cycle: decCycle,
            todayIso: "2026-02-10",
            liquidBalance: 12_000_000,
            getActiveBills: () => {
                billsCalled += 1;
                return [fakeBill];
            },
        });
        assert.equal(past.is_current_cycle, false);
        assert.equal(past.unpaid_bills_cycle, 0);
        assert.equal(past.projected_expense, 3_100_000);
        assert.equal(past.projected_end_liquid, 12_000_000);
        assert.equal(billsCalled, 0);

        const future = buildDemoTrendsProjection({
            cycle: { ...decCycle, income: 0, expense: 0, net: 0, saving_rate: 0 },
            todayIso: "2025-11-20",
            liquidBalance: 12_000_000,
            getActiveBills: () => {
                billsCalled += 1;
                return [fakeBill];
            },
        });
        assert.equal(future.is_current_cycle, false);
        assert.equal(future.days_elapsed, 0);
        assert.equal(future.days_remaining, 31);
        assert.equal(future.projected_expense, 0);
        assert.equal(billsCalled, 0);
    });

    it("projects remaining days + unpaid bills without double counting today on the active cycle", () => {
        const active = buildDemoTrendsProjection({
            cycle: decCycle,
            todayIso: "2025-12-10",
            liquidBalance: 12_000_000,
            recurringExpense: 600_000,
            getActiveBills: () => [fakeBill],
        });
        assert.equal(active.is_current_cycle, true);
        assert.equal(active.days_elapsed, 10);
        assert.equal(active.days_remaining, 21);
        assert.equal(active.days_elapsed + active.days_remaining, active.days_total);
        // discretionary = 2_500_000 -> 250_000/day * 21 days + 450_000 unpaid = 5_700_000 remaining
        assert.equal(active.avg_daily_expense, 250_000);
        assert.equal(active.projected_expense, 3_100_000 + 5_700_000);
        assert.equal(active.projected_end_liquid, 12_000_000 - 5_700_000);
    });
});

describe("Analisa Siklus Ini Tahap 2: pace projection, prev curve alignment, rollup vs lalu, & top merchants", () => {
    it("excludes paid recurring bills from daily burn, adds unpaid bills, and handles before/after cycle safely", () => {
        const billTx = {
            id: "r1",
            date: "2026-06-02",
            kind: "expense",
            account_id: "a",
            amount: 2_000_000,
            description: "Kos",
            category_id: "makan",
            source: "recurring",
        } as Transaction;
        const flexTx = tx("f1", "2026-06-05", "kopi", 500_000);
        const unpaidBill = { active: true, category_id: "kopi", cycle_amount: 300_000 } as RecurringBill;

        const active = computePaceProjection({
            transactions: [billTx, flexTx],
            bills: [unpaidBill],
            start: "2026-06-01",
            end: "2026-06-30",
            todayIso: "2026-06-10",
            ids: null,
        });
        assert.equal(active.daysElapsed, 10);
        assert.equal(active.daysAfterToday, 20);
        assert.equal(active.daysElapsed + active.daysAfterToday, 30);
        // spent = 2_500_000, flexible = 500_000 -> 50_000/day * 20 = 1_000_000 + 300_000 unpaid = 3_800_000
        assert.equal(active.projected, 3_800_000);

        const before = computePaceProjection({
            transactions: [],
            bills: [unpaidBill],
            start: "2026-06-01",
            end: "2026-06-30",
            todayIso: "2026-05-20",
            ids: null,
        });
        assert.equal(before.daysElapsed, 0);
        assert.equal(before.projected, 300_000);

        const after = computePaceProjection({
            transactions: [billTx, flexTx],
            bills: [unpaidBill],
            start: "2026-06-01",
            end: "2026-06-30",
            todayIso: "2026-07-05",
            ids: null,
        });
        assert.equal(after.daysAfterToday, 0);
        assert.equal(after.unpaidBills, 0);
        assert.equal(after.projected, 2_500_000);
    });

    it("aligns longer previous cycle by cutting naturally and shorter previous cycle by plateauing", () => {
        const shorter = alignPreviousCumulative([100, 200], 4);
        assert.deepEqual(shorter, [100, 300, 300, 300]);
        const longer = alignPreviousCumulative([100, 200, 300, 400], 3);
        assert.deepEqual(longer, [100, 300, 600]);
    });

    it("rolls up previous-cycle spending by category_id, ranks top merchants, and builds income tree", () => {
        const prevMap = rollupPreviousByCategory(cats, { makan: 100_000, luar: 200_000, kopi: 50_000 }, "expense");
        assert.equal(prevMap.get("makan"), 350_000);
        assert.equal(prevMap.get("makan:own"), 100_000);
        assert.equal(prevMap.get("luar"), 250_000);

        const merchants = topMerchantsForTransactions([
            { ...tx("a", "2026-06-01", "kopi", 35_000), description: "Kopi Kenangan" },
            { ...tx("b", "2026-06-02", "kopi", 40_000), description: "kopi kenangan" },
            { ...tx("c", "2026-06-03", "luar", 120_000), description: "Warung Padang" },
        ]);
        assert.equal(merchants[0].label, "Warung Padang");
        assert.equal(merchants[1].count, 2);
        assert.equal(merchants[1].total, 75_000);

        const incCats: Category[] = [{ id: "gaji", name: "Gaji", kind: "income", parent_id: null }] as Category[];
        const incTxs: Transaction[] = [
            { id: "i1", date: "2026-06-01", kind: "income", account_id: "a", amount: 8_000_000, description: "Gaji", category_id: "gaji" } as Transaction,
        ];
        const incRows = buildIncomeRows(incCats, incomeByCategory(incTxs), 8_000_000);
        assert.equal(incRows.length, 1);
        assert.equal(incRows[0].sharePct, 100);
    });

    it("builds nested category_trends tree with synthetic (umum) node matching parent series", () => {
        const tree = buildDemoCategoryTrends(cats, txs, [{ start: "2026-06-01", end: "2026-06-30" }]);
        const makan = tree.find(n => n.category_id === "makan")!;
        assert.equal(makan.total, 915_000);
        assert.ok(makan.children?.some(c => c.category_id === "makan:own" && c.total === 200_000));
        assert.equal(
            makan.children?.reduce((s, c) => s + c.series[0], 0),
            makan.series[0],
        );
    });

    it("rolls up same-period previous categories on active cycles and falls back on past cycles", () => {
        const previous = {
            start: "2026-02-01",
            end: "2026-02-28",
            income: 9_000_000,
            expense: 1_000_000,
            net: 8_000_000,
            income_same_period: 8_000_000,
            expense_same_period: 350_000,
            by_category_id: { makan: 400_000, luar: 450_000, kopi: 150_000 },
            by_category_id_same_period: { makan: 100_000, luar: 200_000, kopi: 50_000 },
        };
        const activeMap = rollupPreviousSamePeriod(cats, previous, true);
        assert.equal(activeMap.get("makan"), 350_000);
        assert.equal(activeMap.get("makan:own"), 100_000);
        assert.equal(activeMap.get("luar"), 250_000);

        const pastMap = rollupPreviousSamePeriod(cats, previous, false);
        assert.equal(pastMap.get("makan"), 1_000_000);
        assert.equal(pastMap.get("luar"), 600_000);

        // Empty same-period map on active cycle must stay 0 (not fall back to full cycle)
        const emptyActive = rollupPreviousSamePeriod(cats, { ...previous, by_category_id_same_period: {} }, true);
        assert.equal(emptyActive.get("makan"), 0);

        // Demo helper computes same-period totals & clamps N > Feb length (28 days)
        const febTxs: Transaction[] = [
            { id: "fi", date: "2026-02-01", kind: "income", account_id: "a", amount: 8_000_000, description: "Gaji", category_id: "gaji" } as Transaction,
            tx("f1", "2026-02-05", "makan", 200_000),
            tx("f2", "2026-02-10", "kopi", 100_000),
            tx("f3", "2026-02-28", "luar", 400_000),
        ];
        const day10 = buildDemoPreviousExtras(febTxs, "2026-02-01", "2026-02-28", 10);
        assert.equal(day10.income_same_period, 8_000_000);
        assert.equal(day10.expense_same_period, 300_000);
        assert.deepEqual(day10.by_category_id_same_period, { makan: 200_000, kopi: 100_000 });
        assert.deepEqual(day10.by_category_id, { makan: 200_000, kopi: 100_000, luar: 400_000 });

        const day30 = buildDemoPreviousExtras(febTxs, "2026-02-01", "2026-02-28", 30);
        assert.equal(day30.expense_same_period, 700_000);
        assert.deepEqual(day30.by_category_id_same_period, day30.by_category_id);

        const nonActive = buildDemoPreviousExtras(febTxs, "2026-02-01", "2026-02-28", null);
        assert.equal(nonActive.expense_same_period, 700_000);
        assert.deepEqual(nonActive.by_category_id_same_period, nonActive.by_category_id);
    });
});
