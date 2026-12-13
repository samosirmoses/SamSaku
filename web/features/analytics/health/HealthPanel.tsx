"use client";
import { useEffect, useState } from "react";
import { ErrorNote } from "../../../components/ui";
import { useRealtimeTopics } from "../../../hooks/useRealtimeTopics";
import { get } from "../../../lib/api";
import type { Transaction } from "../../../lib/domain";
import type { HealthData } from "../../../lib/health";
import type { RealtimeTopic } from "../../../lib/realtimeBus";
import { CoverageCard } from "./CoverageCard";
import { ForecastCard } from "./ForecastCard";
import { HealthScoreCard } from "./HealthScoreCard";
import { NeedsWantsCard } from "./NeedsWantsCard";
import { PatternsCard } from "./PatternsCard";
import { RecommendationsCard } from "./RecommendationsCard";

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

/** Tab "Kesehatan": 6 focused cards (score & ratios, coverage, recommendations, 50/30/20, 30-day forecast, patterns). */
export function HealthPanel({
    refreshKey,
    isCurrentCycle = true,
    selectedMonthLabel,
    transactions = [],
    onNav,
    onOpenTx,
    onGoCurrentCycle,
}: {
    refreshKey?: string;
    isCurrentCycle?: boolean;
    selectedMonthLabel?: string;
    transactions?: Transaction[];
    onNav?: (page: string, tab?: string) => void;
    onOpenTx?: (t: Transaction) => void;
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

    async function openTxById(txId: string) {
        if (!onOpenTx || !txId) return;
        const local = transactions.find(t => t.id === txId);
        if (local) {
            onOpenTx(local);
            return;
        }
        try {
            const fetched = await get<Transaction>(`/transactions/${encodeURIComponent(txId)}`);
            if (fetched) onOpenTx(fetched);
        } catch {
            // Transaction may have been deleted; silently ignore
        }
    }

    if (loading && !health) {
        return (
            <div role="status" className="card loading analytics-panel-loading">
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
        <div className="stack" style={{ gap: "var(--space-20)" }}>
            <section
                className={`card health-live-notice${isCurrentCycle ? " is-hidden" : ""}`}
                role={isCurrentCycle ? undefined : "status"}
                aria-hidden={isCurrentCycle ? "true" : undefined}
            >
                <span>
                    Kesehatan &amp; proyeksi 30 hari selalu dihitung dari posisi saldo hari ini
                    {selectedMonthLabel ? ` (header sedang menampilkan ${selectedMonthLabel})` : ""}.
                </span>
                {onGoCurrentCycle && (
                    <button
                        type="button"
                        className="btn sm"
                        onClick={onGoCurrentCycle}
                        tabIndex={isCurrentCycle ? -1 : undefined}
                        disabled={isCurrentCycle}
                    >
                        Ke Siklus Ini
                    </button>
                )}
            </section>
            <HealthScoreCard health={health} />
            <CoverageCard coverage={health.coverage} onNav={onNav} />
            <RecommendationsCard insights={health.insights} onNav={onNav} />
            <NeedsWantsCard split={health.needs_wants} onOpenCategories={onNav ? () => onNav("categories") : undefined} />
            <ForecastCard forecast={health.forecast} />
            <PatternsCard patterns={health.patterns} onOpenTxId={openTxById} />
        </div>
    );
}
