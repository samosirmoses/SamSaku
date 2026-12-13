import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildDailyStrip, budgetedCategoryIds } from "../lib/dailyStrip";
import type { Budget, Transaction } from "../lib/domain";

const tx = (date: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
    ({
        id: date + amount,
        date,
        kind: "expense",
        account_id: "a",
        amount,
        description: "",
        category_id: "makan",
        ...extra,
    }) as Transaction;

const pacing = (
    days_elapsed: number,
    days_remaining: number,
    safe: number,
    basis: "budget" | "income" | "none" = "income",
) => ({
    days_elapsed,
    days_remaining,
    safe_daily_allowance: safe,
    allowance_basis: basis,
});

describe("buildDailyStrip (pita jatah harian Beranda)", () => {
    it("membagi siklus menjadi hari lalu, hari ini, dan hari mendatang", () => {
        // 5-day cycle, today = day 3 (elapsed 3, remaining 3 incl. today)
        const strip = buildDailyStrip({
            transactions: [tx("2026-06-01", 40_000), tx("2026-06-02", 160_000), tx("2026-06-03", 20_000)],
            start: "2026-06-01",
            end: "2026-06-05",
            pacing: pacing(3, 3, 60_000),
        });
        // pot = 40k + 160k + 20k (to date) + 60k × 3 = 400k → 80k/day
        assert.equal(strip.baseline, 80_000);
        assert.deepEqual(strip.days, ["under", "over", "today", "future", "future"]);
        assert.equal(strip.pastCount, 2);
        assert.equal(strip.underCount, 1);
    });

    it("tidak menghitung pembayaran tagihan (source recurring) sebagai belanja harian", () => {
        const strip = buildDailyStrip({
            transactions: [tx("2026-06-01", 500_000, { source: "recurring" }), tx("2026-06-01", 10_000)],
            start: "2026-06-01",
            end: "2026-06-04",
            pacing: pacing(2, 3, 30_000),
        });
        assert.equal(strip.baseline, Math.round((10_000 + 30_000 * 3) / 4));
        assert.equal(strip.days[0], "under");
    });

    it("dengan basis anggaran hanya menghitung kategori yang dianggarkan beserta sub-kategorinya", () => {
        const budgets = [
            { category_id: "makan", child_category_ids: ["kopi"], status: "safe" },
            { category_id: "hobi", status: "paused" },
        ] as Budget[];
        assert.deepEqual([...budgetedCategoryIds(budgets)].sort(), ["kopi", "makan"]);

        const strip = buildDailyStrip({
            transactions: [
                tx("2026-06-01", 90_000, { category_id: "hobi" }),
                tx("2026-06-01", 20_000, { category_id: "kopi" }),
            ],
            start: "2026-06-01",
            end: "2026-06-02",
            pacing: pacing(2, 1, 40_000, "budget"),
            budgets,
        });
        assert.equal(strip.baseline, 30_000);
        assert.deepEqual(strip.days, ["under", "today"]);
    });

    it("menandai hari lalu netral bila tidak ada jatah, dan seluruh siklus sebagai hari lalu setelah berakhir", () => {
        const none = buildDailyStrip({
            transactions: [],
            start: "2026-06-01",
            end: "2026-06-03",
            pacing: pacing(2, 2, 0, "none"),
        });
        assert.deepEqual(none.days, ["plain", "today", "future"]);
        assert.equal(none.baseline, 0);

        const ended = buildDailyStrip({
            transactions: [tx("2026-06-01", 30_000), tx("2026-06-02", 90_000)],
            start: "2026-06-01",
            end: "2026-06-03",
            pacing: pacing(3, 0, 0),
        });
        assert.equal(ended.baseline, 40_000);
        assert.deepEqual(ended.days, ["under", "over", "under"]);
        assert.equal(ended.pastCount, 3);
    });

    it("siklus yang belum mulai hanya berisi hari mendatang", () => {
        const strip = buildDailyStrip({
            transactions: [],
            start: "2026-07-01",
            end: "2026-07-03",
            pacing: pacing(0, 3, 50_000),
        });
        assert.deepEqual(strip.days, ["future", "future", "future"]);
        assert.equal(strip.underCount, 0);
    });
});
