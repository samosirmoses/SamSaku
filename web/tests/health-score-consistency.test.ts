import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";

import { computeDemoHealth } from "../lib/demoHealth";
import type { Goal, RecurringBill, TrendsData, WealthOverview } from "../lib/domain";

function makeTrends(series: TrendsData["series"]): TrendsData {
    return {
        cycles: series.length,
        anchor_month: series[series.length - 1].month,
        monthly_start_day: 1,
        series,
        averages: { income: 0, expense: 0, saving_rate: 0, cycles_counted: 0 },
        category_trends: [],
        net_worth_series: [],
        projection: {
            month: series[series.length - 1].month,
            is_current_cycle: true,
            days_total: 30,
            days_elapsed: 10,
            days_remaining: 20,
            current_income: 0,
            current_expense: 0,
            unpaid_bills_cycle: 0,
            avg_daily_expense: 0,
            projected_expense: 0,
            projected_net: 0,
            current_liquid_balance: 10_000_000,
            projected_end_liquid: 10_000_000,
        },
    };
}

const BASE_WEALTH: WealthOverview = {
    liquid_balance: 10_000_000,
    asset_balance: 0,
    asset_cost_basis: 0,
    unrealized_gain: 0,
    net_worth: 10_000_000,
    reserved_balance: 0,
    unpaid_bills_cycle: 0,
    free_liquid_balance: 10_000_000,
    unconfigured_accounts: 0,
};

describe("health score, installments, and goal status consistency (SAM-91)", () => {
    it("returns null score when fewer than 2 ratios are known, and computes score when >= 2", () => {
        const oneRatio = computeDemoHealth({
            todayIso: "2026-06-10",
            trends: makeTrends([
                { month: "2026-05", start: "2026-05-01", end: "2026-05-31", income: 0, expense: 1_000_000, net: -1_000_000, saving_rate: 0 },
                { month: "2026-06", start: "2026-06-01", end: "2026-06-30", income: 0, expense: 0, net: 0, saving_rate: 0 },
            ]),
            bills: [],
            goals: [],
            budgets: [],
            wealth: BASE_WEALTH,
            transactions: [],
            categories: [],
        });
        assert.equal(oneRatio.ratios.filter(r => r.grade !== "unknown").length, 1);
        assert.equal(oneRatio.score, null);

        const twoRatios = computeDemoHealth({
            todayIso: "2026-06-10",
            trends: makeTrends([
                { month: "2026-05", start: "2026-05-01", end: "2026-05-31", income: 0, expense: 0, net: 0, saving_rate: 0 },
                { month: "2026-06", start: "2026-06-01", end: "2026-06-30", income: 8_000_000, expense: 0, net: 8_000_000, saving_rate: 100 },
            ]),
            bills: [],
            goals: [],
            budgets: [],
            wealth: BASE_WEALTH,
            transactions: [],
            categories: [],
        });
        assert.equal(twoRatios.ratios.filter(r => r.grade !== "unknown").length, 2);
        assert.equal(twoRatios.score, 100);
    });

    it("excludes paid-off installments (remaining_installments === 0) from bills totals", () => {
        const bills: RecurringBill[] = [
            {
                id: "b1",
                name: "Cicilan Aktif",
                amount: 1_500_000,
                frequency: "monthly",
                due_day: 15,
                next_due_date: "2026-06-15",
                kind: "installment",
                total_installments: 12,
                paid_installments: 10,
                remaining_installments: 2,
                active: true,
                auto_post: false,
                remind_days_before: 3,
                days_until_due: 5,
                due_in_cycle: true,
                cycle_occurrences: 1,
                cycle_amount: 1_500_000,
                monthly_equivalent: 1_500_000,
                status: "upcoming",
            },
            {
                id: "b2",
                name: "Cicilan Lunas",
                amount: 2_000_000,
                frequency: "monthly",
                due_day: 20,
                next_due_date: "2026-06-20",
                kind: "installment",
                total_installments: 6,
                paid_installments: 6,
                remaining_installments: 0,
                active: true,
                auto_post: false,
                remind_days_before: 3,
                days_until_due: 10,
                due_in_cycle: true,
                cycle_occurrences: 0,
                cycle_amount: 0,
                monthly_equivalent: 2_000_000,
                status: "upcoming",
            },
        ];
        const health = computeDemoHealth({
            todayIso: "2026-06-10",
            trends: makeTrends([
                { month: "2026-05", start: "2026-05-01", end: "2026-05-31", income: 10_000_000, expense: 5_000_000, net: 5_000_000, saving_rate: 50 },
                { month: "2026-06", start: "2026-06-01", end: "2026-06-30", income: 10_000_000, expense: 1_000_000, net: 9_000_000, saving_rate: 90 },
            ]),
            bills,
            goals: [],
            budgets: [],
            wealth: BASE_WEALTH,
            transactions: [],
            categories: [],
        });
        assert.equal(health.bills.monthly_installments, 1_500_000);
        assert.equal(health.bills.monthly_total, 1_500_000);
    });

    it("marks 2 unfinished goals as behind when avg net < combined monthly_suggestion", () => {
        const goals: Goal[] = [
            {
                id: "g1",
                name: "Dana A",
                target: 10_000_000,
                reserved: 0,
                remaining_target: 10_000_000,
                percent: 0,
                target_date: "2026-11-10",
                monthly_suggestion: 2_000_000,
            },
            {
                id: "g2",
                name: "Dana B",
                target: 10_000_000,
                reserved: 0,
                remaining_target: 10_000_000,
                percent: 0,
                target_date: "2026-11-10",
                monthly_suggestion: 2_000_000,
            },
        ];
        const health = computeDemoHealth({
            todayIso: "2026-06-10",
            trends: makeTrends([
                { month: "2026-05", start: "2026-05-01", end: "2026-05-31", income: 10_000_000, expense: 7_000_000, net: 3_000_000, saving_rate: 30 },
                { month: "2026-06", start: "2026-06-01", end: "2026-06-30", income: 10_000_000, expense: 1_000_000, net: 9_000_000, saving_rate: 90 },
            ]),
            bills: [],
            goals,
            budgets: [],
            wealth: BASE_WEALTH,
            transactions: [],
            categories: [],
        });
        assert.equal(health.goals[0].status, "behind");
        assert.equal(health.goals[1].status, "behind");
    });

    it("HealthScoreCard renders 'Data belum cukup' when score is null", () => {
        const src = readFileSync(
            resolve(process.cwd(), "features/analytics/health/HealthScoreCard.tsx"),
            "utf8",
        );
        assert.match(src, /health\.score === null/);
        assert.match(src, /Data belum cukup/);
    });
});
