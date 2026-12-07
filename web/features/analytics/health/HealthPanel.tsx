"use client";
import { useEffect, useState } from "react";
import { ErrorNote } from "../../../components/ui";
import { useRealtimeTopics } from "../../../hooks/useRealtimeTopics";
import { get } from "../../../lib/api";
import type { HealthData } from "../../../lib/health";
import type { RealtimeTopic } from "../../../lib/realtimeBus";
import { BudgetWatchCard } from "./BudgetWatchCard";
import { CategoryGroupsCard } from "./CategoryGroupsCard";
import { ForecastCard } from "./ForecastCard";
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

/** Tab "Kesehatan": live financial-health ratios, 50/30/20 split, 30-day cash forecast and behavioural patterns. */
export function HealthPanel({
    refreshKey,
    isCurrentCycle = true,
    selectedMonthLabel,
    onGoCurrentCycle,
}: {
    refreshKey?: string;
    isCurrentCycle?: boolean;
    selectedMonthLabel?: string;
    onGoCurrentCycle?: () => void;
}) {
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
            {!isCurrentCycle && (
                <section className="card health-live-notice" role="status">
                    <span>
                        Kesehatan &amp; proyeksi 30 hari selalu dihitung dari posisi saldo hari ini
                        {selectedMonthLabel ? ` (header sedang menampilkan ${selectedMonthLabel})` : ""}.
                    </span>
                    {onGoCurrentCycle && (
                        <button type="button" className="btn sm" onClick={onGoCurrentCycle}>
                            Ke Siklus Ini
                        </button>
                    )}
                </section>
            )}
            <HealthScoreCard health={health} />
            <BudgetWatchCard budgets={health.budgets} />
            <NeedsWantsCard split={health.needs_wants} />
            <CategoryGroupsCard groups={health.category_groups} />
            <ForecastCard forecast={health.forecast} />
            <PatternsCard patterns={health.patterns} />
        </div>
    );
}
