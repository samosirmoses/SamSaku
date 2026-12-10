import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import type { CategoryTrendNode, TrendsCyclePoint, TrendsData } from "../lib/domain";
import { buildTrendHighlights, isRunningCycle } from "../lib/trendHighlights";

const WEB_DIR = path.resolve(__dirname, "..", "..");

function makeTrends(overrides: Partial<TrendsData> = {}): TrendsData {
    const series: TrendsCyclePoint[] = [
        { month: "2026-09", start: "2026-09-01", end: "2026-09-30", income: 10_000_000, expense: 4_000_000, net: 6_000_000, saving_rate: 60 },
        { month: "2026-10", start: "2026-10-01", end: "2026-10-31", income: 10_000_000, expense: 4_000_000, net: 6_000_000, saving_rate: 60 },
        { month: "2026-11", start: "2026-11-01", end: "2026-11-30", income: 10_000_000, expense: 5_000_000, net: 5_000_000, saving_rate: 50 },
        { month: "2026-12", start: "2026-12-01", end: "2026-12-31", income: 10_000_000, expense: 1_200_000, net: 8_800_000, saving_rate: 88 },
    ];
    return {
        cycles: 6,
        anchor_month: "2026-12",
        monthly_start_day: 1,
        series,
        category_trends: [
            {
                category_id: "makan",
                parent_id: null,
                depth: 0,
                name: "Makan",
                total: 6_000_000,
                average: 1_500_000,
                change_percent: 24,
                series: [1_200_000, 1_300_000, 1_800_000, 500_000],
            },
            {
                category_id: "transport",
                parent_id: null,
                depth: 0,
                name: "Transport",
                total: 2_000_000,
                average: 500_000,
                change_percent: 12,
                series: [500_000, 500_000, 560_000, 100_000],
            },
            {
                category_id: "hiburan",
                parent_id: null,
                depth: 0,
                name: "Hiburan",
                total: 3_000_000,
                average: 750_000,
                change_percent: 42,
                series: [500_000, 600_000, 1_100_000, 200_000],
            },
        ],
        net_worth_series: [
            { month: "2026-09", liquid_balance: 10_000_000, asset_balance: 5_000_000, net_worth: 15_000_000 },
            { month: "2026-10", liquid_balance: 12_000_000, asset_balance: 6_000_000, net_worth: 18_000_000 },
            { month: "2026-11", liquid_balance: 14_000_000, asset_balance: 6_000_000, net_worth: 20_000_000 },
            { month: "2026-12", liquid_balance: 15_000_000, asset_balance: 6_000_000, net_worth: 21_000_000 },
        ],
        averages: {
            income: 10_000_000,
            expense: 4_333_333,
            saving_rate: 57,
            cycles_counted: 3,
        },
        projection: {
            month: "2026-12",
            is_current_cycle: true,
            days_total: 31,
            days_elapsed: 10,
            days_remaining: 21,
            current_income: 10_000_000,
            current_expense: 1_200_000,
            unpaid_bills_cycle: 0,
            avg_daily_expense: 120_000,
            projected_expense: 3_720_000,
            projected_net: 6_280_000,
            current_liquid_balance: 15_000_000,
            projected_end_liquid: 12_480_000,
        },
        ...overrides,
    };
}

describe("Analisa Tren: buildTrendHighlights (SAM-95)", () => {
    it("produces up to 3 sentences: last complete cycle vs avg, top rising root >= 15%, and net worth delta", () => {
        const trends = makeTrends();
        const items = buildTrendHighlights(trends);
        assert.equal(items.length, 3);

        // 1. Uses Nov 26 (last complete cycle), not Dec 26 (running)
        assert.equal(items[0].id, "last-cycle-expense");
        assert.equal(items[0].tone, "warn");
        assert.match(items[0].text, /Nov 26/);
        assert.match(items[0].text, /15% lebih tinggi/);

        // 2. Picks Hiburan (+42%) over Makan (+24%) and Transport (+12%)
        assert.equal(items[1].id, "top-rising-category");
        assert.equal(items[1].tone, "warn");
        assert.match(items[1].text, /Hiburan naik 42%/);

        // 3. Net worth delta from Sep 26 (15jt) to Des 26 (21jt) = +6jt (+40%)
        assert.equal(items[2].id, "net-worth-delta");
        assert.equal(items[2].tone, "positive");
        assert.match(items[2].text, /Kekayaan bersih naik/);
        assert.match(items[2].text, /6\.000\.000/);
        assert.match(items[2].text, /\+40%/);
        assert.match(items[2].text, /Sep 26 ke Des 26/);
    });

    it("returns 'Belum ada siklus lengkap untuk dibandingkan' when cycles_counted = 0", () => {
        const trends = makeTrends({
            series: [
                { month: "2026-12", start: "2026-12-01", end: "2026-12-31", income: 8_000_000, expense: 1_500_000, net: 6_500_000, saving_rate: 81 },
            ],
            category_trends: [],
            net_worth_series: [
                { month: "2026-12", liquid_balance: 8_000_000, asset_balance: 0, net_worth: 8_000_000 },
            ],
            averages: { income: 0, expense: 0, saving_rate: 0, cycles_counted: 0 },
        });
        const items = buildTrendHighlights(trends, { todayIso: "2026-12-10" });
        assert.equal(items.length, 1);
        assert.ok(items[0].text.includes("Belum ada siklus lengkap untuk dibandingkan"));
    });

    it("reports lower expense positively and omits category highlight when all < 15% or non-root", () => {
        const nonRoot: CategoryTrendNode = {
            category_id: "kopi",
            parent_id: "makan",
            depth: 1,
            name: "Kopi",
            total: 900_000,
            change_percent: 80,
            series: [200_000, 300_000, 400_000],
        };
        const belowThreshold: CategoryTrendNode = {
            category_id: "makan",
            parent_id: null,
            depth: 0,
            name: "Makan",
            total: 3_000_000,
            change_percent: 14,
            series: [1_000_000, 1_000_000, 1_140_000],
        };
        const trends = makeTrends({
            series: [
                { month: "2026-10", start: "2026-10-01", end: "2026-10-31", income: 10_000_000, expense: 6_000_000, net: 4_000_000, saving_rate: 40 },
                { month: "2026-11", start: "2026-11-01", end: "2026-11-30", income: 10_000_000, expense: 4_000_000, net: 6_000_000, saving_rate: 60 },
            ],
            averages: { income: 10_000_000, expense: 5_000_000, saving_rate: 50, cycles_counted: 2 },
            category_trends: [belowThreshold, nonRoot],
            net_worth_series: [
                { month: "2026-10", liquid_balance: 10_000_000, asset_balance: 0, net_worth: 10_000_000 },
                { month: "2026-11", liquid_balance: 8_000_000, asset_balance: 0, net_worth: 8_000_000 },
            ],
            projection: {
                month: "2026-11",
                is_current_cycle: false,
                days_total: 30,
                days_elapsed: 30,
                days_remaining: 0,
                current_income: 10_000_000,
                current_expense: 4_000_000,
                unpaid_bills_cycle: 0,
                avg_daily_expense: 133_333,
                projected_expense: 4_000_000,
                projected_net: 6_000_000,
                current_liquid_balance: 8_000_000,
                projected_end_liquid: 8_000_000,
            },
        });
        const items = buildTrendHighlights(trends, { todayIso: "2026-12-10" });
        assert.equal(items.length, 2);
        assert.equal(items[0].tone, "positive");
        assert.match(items[0].text, /20% lebih hemat/);
        assert.equal(items[1].id, "net-worth-delta");
        assert.equal(items[1].tone, "warn");
        assert.match(items[1].text, /Kekayaan bersih turun/);
    });

    it("masks net worth delta when privacy mode is enabled", () => {
        const items = buildTrendHighlights(makeTrends(), {
            todayIso: "2026-12-10",
            fmtBalance: () => "Rp ••••••",
            hideBalances: true,
        });
        const nw = items.find(i => i.id === "net-worth-delta");
        assert.ok(nw);
        assert.ok(nw.text.includes("Rp ••••••"));
        assert.ok(nw.text.includes("(••%)"));
    });

    it("detects running cycles accurately", () => {
        const past = { start: "2026-11-01", end: "2026-11-30" };
        const active = { start: "2026-12-01", end: "2026-12-31" };
        const future = { start: "2027-01-01", end: "2027-01-31" };
        assert.equal(isRunningCycle(past, "2026-12-10"), false);
        assert.equal(isRunningCycle(active, "2026-12-10"), true);
        assert.equal(isRunningCycle(future, "2026-12-10"), false);
    });

    it("keeps UI files < 400 lines and renders flat highlights & running cycle markers", () => {
        const files = [
            "lib/trendHighlights.ts",
            "features/analytics/TrendsPanel.tsx",
            "features/analytics/TrendCashflowCard.tsx",
        ];
        for (const rel of files) {
            const src = fs.readFileSync(path.join(WEB_DIR, rel), "utf8");
            const lines = src.split(/\r?\n/).length;
            assert.ok(lines < 400, `${rel} must be < 400 lines (got ${lines})`);
        }

        const cardSrc = fs.readFileSync(path.join(WEB_DIR, "features/analytics/TrendCashflowCard.tsx"), "utf8");
        const hlPos = cardSrc.indexOf("trend-highlights");
        const svgPos = cardSrc.indexOf("trend-svg-wrap");
        assert.ok(hlPos > 0 && svgPos > hlPos, "Sorotan must appear above the Arus Kas chart");
        assert.ok(cardSrc.includes("berjalan"), "Running cycle column must render 'berjalan' sublabel");
        assert.ok(cardSrc.includes("is-running"), "Running cycle bars must use muted 'is-running' styling");
    });
});
