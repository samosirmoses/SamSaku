import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildDemoCategoryTrends, computeDemoTrendsAverages } from "../lib/demoAnalytics";
import type { Category, Transaction, TrendsCyclePoint } from "../lib/domain";

describe("demo trends averages & complete-cycle category trends (SAM-90)", () => {
    it("computes weighted saving rate and excludes active/future cycles", () => {
        const series: TrendsCyclePoint[] = [
            { month: "2025-10", start: "2025-10-01", end: "2025-10-31", income: 1_000_000, expense: 900_000, net: 100_000, saving_rate: 10 },
            { month: "2025-11", start: "2025-11-01", end: "2025-11-30", income: 10_000_000, expense: 2_000_000, net: 8_000_000, saving_rate: 80 },
            { month: "2025-12", start: "2025-12-01", end: "2025-12-31", income: 500_000_000, expense: 300_000_000, net: 200_000_000, saving_rate: 40 },
        ];
        const avg = computeDemoTrendsAverages(series, "2025-12-10");
        assert.deepEqual(avg, {
            income: 5_500_000,
            expense: 1_450_000,
            saving_rate: 74,
            cycles_counted: 2,
        });
    });

    it("returns zeros when no complete cycles exist", () => {
        const series: TrendsCyclePoint[] = [
            { month: "2025-11", start: "2025-11-01", end: "2025-11-30", income: 0, expense: 0, net: 0, saving_rate: 0 },
            { month: "2025-12", start: "2025-12-01", end: "2025-12-31", income: 8_000_000, expense: 2_000_000, net: 6_000_000, saving_rate: 75 },
        ];
        const avg = computeDemoTrendsAverages(series, "2025-12-10");
        assert.deepEqual(avg, {
            income: 0,
            expense: 0,
            saving_rate: 0,
            cycles_counted: 0,
        });
    });

    it("excludes active cycle from category_trends change_percent", () => {
        const categories: Category[] = [
            { id: "food", code: "MAKAN", name: "Makan", kind: "expense", archived: false },
        ];
        const ranges = [
            { start: "2025-09-01", end: "2025-09-30" },
            { start: "2025-10-01", end: "2025-10-31" },
            { start: "2025-11-01", end: "2025-11-30" },
            { start: "2025-12-01", end: "2025-12-31" },
        ];
        const transactions: Transaction[] = [
            { id: "1", date: "2025-09-05", kind: "expense", amount: 1_000_000, account_id: "bca", category_id: "food", description: "Sep", splits: [] },
            { id: "2", date: "2025-10-05", kind: "expense", amount: 1_000_000, account_id: "bca", category_id: "food", description: "Okt", splits: [] },
            { id: "3", date: "2025-11-05", kind: "expense", amount: 1_500_000, account_id: "bca", category_id: "food", description: "Nov", splits: [] },
            { id: "4", date: "2025-12-05", kind: "expense", amount: 20_000_000, account_id: "bca", category_id: "food", description: "Des", splits: [] },
        ];
        const nodes = buildDemoCategoryTrends(categories, transactions, ranges, "2025-12-10");
        assert.equal(nodes.length, 1);
        assert.equal(nodes[0].change_percent, 50);
    });
});
