import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildCategoryRows, dailySpend, paceOptions, spendByCategory } from "../lib/analyticsCycle";
import type { Budget, Category, Transaction } from "../lib/domain";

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
