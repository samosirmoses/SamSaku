import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildCategoryRows, dailySpend, paceOptions, spendByCategory } from "../lib/analyticsCycle";
import { buildDemoTrendsProjection } from "../lib/demoAnalytics";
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
