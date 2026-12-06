"use client";
import { useEffect, useState } from "react";
import { ErrorNote } from "../../../components/ui";
import { useRealtimeTopics } from "../../../hooks/useRealtimeTopics";
import { get } from "../../../lib/api";
import type { RealtimeTopic } from "../../../lib/realtimeBus";
import type { HealthData } from "../../../lib/health";
import { BillsOverviewCard } from "./BillsOverviewCard";
import { BudgetWatchCard } from "./BudgetWatchCard";
import { CategoryGroupsCard } from "./CategoryGroupsCard";
import { CoverageCard } from "./CoverageCard";
import { ForecastCard } from "./ForecastCard";
import { GoalsHealthCard } from "./GoalsHealthCard";
import { HealthScoreCard } from "./HealthScoreCard";
import { NeedsWantsCard } from "./NeedsWantsCard";
import { PatternsCard } from "./PatternsCard";

const TOPICS: readonly RealtimeTopic[] = [
    "transactions",
    "accounts",
    "budgets",
    "bills",
    "goals",
    "schemes",
    "categories",
    "settings",
];

/** Tab "Kesehatan": does income cover bills, budgets and goals, plus ratios, forecast and spending patterns. */
export function HealthPanel({ refreshKey }: { refreshKey?: string }) {
    const [health, setHealth] = useState<HealthData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [rtTick, setRtTick] = useState(0);
    useRealtimeTopics(TOPICS, () => setRtTick(v => v + 1));

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        get<HealthData>("/analytics/health")
            .then(res => {
                if (active) setHealth(res);
            })
            .catch(err => {
                if (active) setError(err instanceof Error ? err.message : "Gagal memuat kesehatan keuangan.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [refreshKey, rtTick]);

    if (loading && !health) {
        return (
            <div role="status" className="card loading">
                Menghitung kesehatan keuangan…
            </div>
        );
    }
    if (error && !health) {
        return (
            <section className="card">
                <ErrorNote message={error} />
            </section>
        );
    }
    if (!health) return null;

    return (
        <div className="stack" style={{ gap: 20 }}>
            <HealthScoreCard health={health} />
            <CoverageCard coverage={health.coverage} />
            <BudgetWatchCard budgets={health.budgets} />
            <NeedsWantsCard split={health.needs_wants} />
            <CategoryGroupsCard groups={health.category_groups} />
            <ForecastCard forecast={health.forecast} />
            <div className="two-cols">
                <BillsOverviewCard bills={health.bills} />
                <GoalsHealthCard goals={health.goals} />
            </div>
            <PatternsCard patterns={health.patterns} />
        </div>
    );
}
