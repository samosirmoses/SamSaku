import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { budgetBarClass, budgetTone } from "../lib/budgetTone";

import {
    activeCategoryCount,
    categoryBudgetBar,
    categoryCycleDelta,
    categorySharePercent,
    categoryStats,
    categoryTransactions,
    hasPreviousCycleData,
    rollupStat,
} from "../features/categories/categoryStats";
import { rollupPreviousByCategory } from "../lib/analyticsCycle";
import { childrenMap, descendantIds } from "../lib/categoryTree";
import type { Category, Transaction } from "../lib/domain";

describe("categorySharePercent", () => {
    it("mengembalikan 0 bila total jenis 0, negatif, atau tidak berhingga (tanpa NaN/Infinity)", () => {
        assert.equal(categorySharePercent(500_000, 0), 0);
        assert.equal(categorySharePercent(500_000, -100), 0);
        assert.equal(categorySharePercent(0, 0), 0);
        assert.equal(categorySharePercent(Number.NaN, 100_000), 0);
        assert.equal(categorySharePercent(100_000, Number.POSITIVE_INFINITY), 0);
    });

    it("menghitung porsi persen bulat dan membatasi ke rentang 0–100", () => {
        assert.equal(categorySharePercent(250_000, 1_000_000), 25);
        assert.equal(categorySharePercent(1_500_000, 1_000_000), 100);
        assert.equal(categorySharePercent(-50_000, 1_000_000), 0);
    });
});

describe("budgetTone", () => {
    it("memakai satu arti warna untuk status, laju, dan proyeksi", () => {
        assert.equal(budgetTone({ status: "paused" }), "muted");
        assert.equal(budgetTone({ status: "over" }), "over");
        assert.equal(budgetTone({ status: "safe", remaining: -1 }), "over");
        assert.equal(budgetTone({ status: "safe", overrun_state: "over" }), "over");
        assert.equal(budgetTone({ status: "warning" }), "warn");
        assert.equal(budgetTone({ status: "safe", pace: "fast" }), "warn");
        assert.equal(budgetTone({ status: "safe", overrun_state: "will_overrun" }), "warn");
        assert.equal(budgetTone({ status: "safe", pace: "on_track", overrun_state: "ok" }), "ok");
        assert.equal(budgetBarClass({ status: "safe", pace: "fast" }), "bar-warn");
        assert.equal(budgetBarClass({ status: "safe" }), "bar-safe");
        assert.equal(budgetBarClass({ status: "over" }), "bar-over");
    });
});

describe("categoryBudgetBar", () => {
    it("menandai kategori yang lajunya cepat sebagai warning, sama seperti Anggaran", () => {
        assert.deepEqual(
            categoryBudgetBar({ amount: 1_000_000, percent: 77, status: "safe", pace: "fast" }),
            { percent: 77, status: "warning" },
        );
    });

    it("mengembalikan persen 0 bila nominal anggaran 0 sambil mempertahankan status", () => {
        assert.deepEqual(categoryBudgetBar({ amount: 0, percent: 80, status: "paused" }), {
            percent: 0,
            status: "paused",
        });
    });

    it("membatasi persen terlampaui (>100) menjadi 100 sambil mempertahankan status over", () => {
        assert.deepEqual(categoryBudgetBar({ amount: 500_000, percent: 145, status: "over" }), {
            percent: 100,
            status: "over",
        });
    });

    it("mempertahankan persen normal dan status safe/warning", () => {
        assert.deepEqual(categoryBudgetBar({ amount: 1_000_000, percent: 62, status: "safe" }), {
            percent: 62,
            status: "safe",
        });
        assert.deepEqual(categoryBudgetBar({ amount: 1_000_000, percent: 88, status: "warning" }), {
            percent: 88,
            status: "warning",
        });
        assert.deepEqual(categoryBudgetBar({ amount: 1_000_000, percent: -5, status: "safe" }), {
            percent: 0,
            status: "safe",
        });
    });
});

describe("hasPreviousCycleData & categoryCycleDelta", () => {
    it("mendeteksi data siklus lalu kosong atau undefined", () => {
        assert.equal(hasPreviousCycleData(undefined), false);
        assert.equal(hasPreviousCycleData(null), false);
        assert.equal(hasPreviousCycleData({}), false);
        assert.equal(hasPreviousCycleData({ makan: 0 }), false);
        assert.equal(hasPreviousCycleData({ makan: 150_000 }), true);
    });

    it("mengembalikan null bila data siklus lalu tidak tersedia atau tidak berubah", () => {
        assert.equal(categoryCycleDelta(200_000, undefined, "expense"), null);
        assert.equal(categoryCycleDelta(200_000, null, "income"), null);
        assert.equal(categoryCycleDelta(0, 0, "expense"), null);
        assert.equal(categoryCycleDelta(200_000, 200_000, "expense"), null);
    });

    it("menandai 'baru' bila nilai siklus lalu 0 dan sekarang > 0", () => {
        assert.deepEqual(categoryCycleDelta(125_000, 0, "expense"), {
            kind: "new",
            delta: 125_000,
            label: "baru",
            tone: "neutral",
        });
        assert.deepEqual(categoryCycleDelta(500_000, 0, "income"), {
            kind: "new",
            delta: 500_000,
            label: "baru",
            tone: "neutral",
        });
    });

    it("membalik arah warna (tone) antara jenis expense dan income", () => {
        // Pengeluaran naik -> negative (--expense-fg), turun -> positive (--income-fg)
        assert.deepEqual(categoryCycleDelta(650_000, 500_000, "expense"), {
            kind: "change",
            delta: 150_000,
            label: "▲ Rp150rb",
            tone: "negative",
        });
        assert.deepEqual(categoryCycleDelta(350_000, 500_000, "expense"), {
            kind: "change",
            delta: -150_000,
            label: "▼ Rp150rb",
            tone: "positive",
        });

        // Pemasukan naik -> positive (--income-fg), turun -> negative (--expense-fg)
        assert.deepEqual(categoryCycleDelta(6_000_000, 5_000_000, "income"), {
            kind: "change",
            delta: 1_000_000,
            label: "▲ Rp1jt",
            tone: "positive",
        });
        assert.deepEqual(categoryCycleDelta(4_000_000, 5_000_000, "income"), {
            kind: "change",
            delta: -1_000_000,
            label: "▼ Rp1jt",
            tone: "negative",
        });
    });

    it("menghitung rollup induk + subkategori konsisten dengan rollupPreviousByCategory", () => {
        const categories: Category[] = [
            { id: "makan", code: "makan", name: "Makan", kind: "expense" },
            { id: "kopi", code: "kopi", name: "Kopi", kind: "expense", parent_id: "makan" },
            { id: "jajan", code: "jajan", name: "Jajan", kind: "expense", parent_id: "makan" },
        ];
        const txs: Transaction[] = [
            { id: "t1", date: "2026-12-01", kind: "expense", account_id: "a1", amount: 300_000, description: "Warteg", category_id: "makan" },
            { id: "t2", date: "2026-12-02", kind: "expense", account_id: "a1", amount: 150_000, description: "Kopi", category_id: "kopi" },
            { id: "t3", date: "2026-12-03", kind: "expense", account_id: "a1", amount: 100_000, description: "Jajan", category_id: "jajan" },
        ];
        const stats = categoryStats(txs);
        const kids = childrenMap(categories);
        const parentStat = rollupStat("makan", stats, descendantIds(categories, "makan", kids));
        assert.equal(parentStat.amount, 550_000);

        const prevByCat = rollupPreviousByCategory(
            categories,
            { makan: 250_000, kopi: 100_000 }, // total induk lalu = 350_000, jajan lalu = 0
            "expense",
        );
        assert.deepEqual(categoryCycleDelta(parentStat.amount, prevByCat.get("makan") ?? 0, "expense"), {
            kind: "change",
            delta: 200_000,
            label: "▲ Rp200rb",
            tone: "negative",
        });
        assert.deepEqual(categoryCycleDelta(100_000, prevByCat.get("jajan") ?? 0, "expense"), {
            kind: "new",
            delta: 100_000,
            label: "baru",
            tone: "neutral",
        });
    });
});

describe("activeCategoryCount", () => {
    it("menghitung kategori induk dan subkategori non-arsip sesuai jenis tanpa melihat transaksi", () => {
        const categories: Category[] = [
            { id: "makan", code: "makan", name: "Makan", kind: "expense" },
            { id: "kopi", code: "kopi", name: "Kopi", kind: "expense", parent_id: "makan" },
            { id: "espresso", code: "espresso", name: "Espresso", kind: "expense", parent_id: "kopi" },
            { id: "lama", code: "lama", name: "Lama", kind: "expense", archived: true },
            { id: "sub-lama", code: "sub-lama", name: "Sub Lama", kind: "expense", parent_id: "makan", archived: true },
            { id: "gaji", code: "gaji", name: "Gaji", kind: "income" },
            { id: "bonus", code: "bonus", name: "Bonus", kind: "income", parent_id: "gaji" },
            { id: "hibah-lama", code: "hibah-lama", name: "Hibah Lama", kind: "income", archived: true },
        ];
        assert.equal(activeCategoryCount(categories, "expense"), 3);
        assert.equal(activeCategoryCount(categories, "income"), 2);
    });

    it("mengembalikan 0 bila kosong, semua diarsipkan, atau tidak ada kategori untuk jenis tersebut", () => {
        assert.equal(activeCategoryCount([], "expense"), 0);
        assert.equal(
            activeCategoryCount(
                [
                    { id: "a", code: "a", name: "Arsip", kind: "expense", archived: true },
                    { id: "b", code: "b", name: "Gaji", kind: "income" },
                ],
                "expense",
            ),
            0,
        );
    });
});

describe("categoryTransactions", () => {
    const categories: Category[] = [
        { id: "makan", code: "makan", name: "Makan", kind: "expense" },
        { id: "kopi", code: "kopi", name: "Kopi", kind: "expense", parent_id: "makan" },
        { id: "espresso", code: "espresso", name: "Espresso", kind: "expense", parent_id: "kopi" },
        { id: "transport", code: "transport", name: "Transport", kind: "expense" },
        { id: "admin", code: "admin", name: "Biaya Admin", kind: "expense" },
    ];

    const txs: Transaction[] = [
        // Pengeluaran langsung di induk
        { id: "t-makan", date: "2026-12-01", kind: "expense", account_id: "a1", amount: 120_000, description: "Warteg", category_id: "makan" },
        // Pengeluaran di anak (depth 1) dan cucu (depth 2)
        { id: "t-kopi", date: "2026-12-02", kind: "expense", account_id: "a1", amount: 45_000, description: "Kopi susu", category_id: "kopi" },
        { id: "t-esp", date: "2026-12-03", kind: "expense", account_id: "a1", amount: 30_000, description: "Double shot", category_id: "espresso" },
        // Refund di subkategori (mengurangi nominal)
        { id: "t-refund", date: "2026-12-04", kind: "refund", account_id: "a1", amount: 15_000, description: "Refund kopi", category_id: "kopi" },
        // Transaksi split: sebagian ke makan, sebagian ke transport, plus fee yang harus diabaikan
        {
            id: "t-split",
            date: "2026-12-05",
            kind: "expense",
            account_id: "a1",
            amount: 105_000,
            description: "Supermarket",
            category_id: null,
            splits: [
                { category_id: "makan", amount: 60_000, role: "item" },
                { category_id: "transport", amount: 40_000, role: "item" },
                { category_id: "admin", amount: 5_000, role: "fee" },
            ],
        },
        // Transaksi split dengan hanya rincian fee ber-category_id makan -> wajib tidak ikut
        {
            id: "t-fee-only",
            date: "2026-12-06",
            kind: "expense",
            account_id: "a1",
            amount: 55_000,
            description: "Ojek + fee",
            category_id: null,
            splits: [
                { category_id: "transport", amount: 50_000, role: "item" },
                { category_id: "makan", amount: 5_000, role: "fee" },
            ],
        },
        // Transfer dengan category_id terisi -> wajib diabaikan
        {
            id: "t-transfer",
            date: "2026-12-07",
            kind: "transfer",
            account_id: "a1",
            to_account_id: "a2",
            amount: 500_000,
            description: "Topup",
            category_id: "makan",
        },
        // Pending -> wajib diabaikan
        {
            id: "t-pending",
            date: "2026-12-08",
            kind: "expense",
            account_id: "a1",
            amount: 99_000,
            description: "Pending makan",
            category_id: "makan",
            pending: true,
        },
    ];

    /** Hitung nominal bersih yang disumbangkan hasil filter ke pohon kategori target. */
    function sumFilteredForTree(filtered: Transaction[], ids: Set<string>): number {
        let total = 0;
        for (const t of filtered) {
            const sign = t.kind === "refund" ? -1 : 1;
            if (t.splits?.length) {
                for (const s of t.splits) {
                    if (s.role !== "fee" && s.category_id && ids.has(s.category_id)) {
                        total += sign * s.amount;
                    }
                }
            } else {
                total += sign * t.amount;
            }
        }
        return total;
    }

    it("menyertakan transaksi induk, subkategori, split non-fee, dan refund, serta mengabaikan fee-only, transfer, dan pending", () => {
        const kids = childrenMap(categories);
        const desc = descendantIds(categories, "makan", kids);
        const filtered = categoryTransactions(txs, "makan", desc);

        assert.deepEqual(
            filtered.map(t => t.id),
            ["t-makan", "t-kopi", "t-esp", "t-refund", "t-split"],
        );

        const allStats = categoryStats(txs);
        const expected = rollupStat("makan", allStats, desc);
        const fromFilteredStats = rollupStat("makan", categoryStats(filtered), desc);
        const directSum = sumFilteredForTree(filtered, new Set(["makan", ...desc]));

        // 120rb + 45rb + 30rb - 15rb + 60rb = 240rb
        assert.equal(expected.amount, 240_000);
        assert.equal(fromFilteredStats.amount, expected.amount);
        assert.equal(directSum, expected.amount);
    });

    it("konsisten dengan rollupStat untuk subkategori (tanpa anak) maupun kategori dengan split", () => {
        const kids = childrenMap(categories);
        const allStats = categoryStats(txs);

        // Subkategori kopi (punya cucu espresso + refund)
        const kopiDesc = descendantIds(categories, "kopi", kids);
        const kopiFiltered = categoryTransactions(txs, "kopi", kopiDesc);
        assert.deepEqual(
            kopiFiltered.map(t => t.id),
            ["t-kopi", "t-esp", "t-refund"],
        );
        assert.equal(
            sumFilteredForTree(kopiFiltered, new Set(["kopi", ...kopiDesc])),
            rollupStat("kopi", allStats, kopiDesc).amount,
        );

        // Kategori daun transport (dari 2 split berbeda)
        const transportFiltered = categoryTransactions(txs, "transport");
        assert.deepEqual(
            transportFiltered.map(t => t.id),
            ["t-split", "t-fee-only"],
        );
        assert.equal(
            sumFilteredForTree(transportFiltered, new Set(["transport"])),
            rollupStat("transport", allStats, []).amount,
        );

        // Kategori admin yang hanya muncul sebagai role: "fee" -> kosong & nominal 0
        const adminFiltered = categoryTransactions(txs, "admin");
        assert.deepEqual(adminFiltered, []);
        assert.equal(rollupStat("admin", allStats, []).amount, 0);
    });
});
