"use client";
import { useEffect, useState } from "react";
import { ErrorNote } from "../../../components/ui";
import { get } from "../../../lib/api";
import type { HealthData } from "../../../lib/health";
import { BillsOverviewCard } from "./BillsOverviewCard";
import { CoverageCard } from "./CoverageCard";
import { ForecastCard } from "./ForecastCard";
import { GoalsHealthCard } from "./GoalsHealthCard";
import { HealthScoreCard } from "./HealthScoreCard";
import { PatternsCard } from "./PatternsCard";

/** Tab "Kesehatan": does income cover bills, budgets and goals, plus ratios, forecast and spending patterns. */
export function HealthPanel({ refreshKey }: { refreshKey?: string }) {
    const [health, setHealth] = useState<HealthData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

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
    }, [refreshKey]);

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
            <ForecastCard forecast={health.forecast} />
            <div className="two-cols">
                <BillsOverviewCard bills={health.bills} />
                <GoalsHealthCard goals={health.goals} />
            </div>
            <PatternsCard patterns={health.patterns} />
        </div>
    );
}
