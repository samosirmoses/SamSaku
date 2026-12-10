"use client";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Info } from "lucide-react";
import { usePrivacy } from "../../../hooks/usePrivacy";
import { compactMoney } from "../../../lib/domain";
import { GRADE_LABEL, type HealthData, type HealthRatio } from "../../../lib/health";

const RATIO_LABEL: Record<HealthRatio["id"], { name: string; hint: string }> = {
    saving_rate: { name: "Rasio tabungan", hint: "Bagian pemasukan yang tersisa, rata-rata 3 siklus" },
    debt_ratio: { name: "Cicilan / pemasukan", hint: "Batas aman umum 30%" },
    fixed_cost_ratio: { name: "Biaya tetap / pemasukan", hint: "Seluruh tagihan & cicilan per bulan" },
    emergency_fund: { name: "Dana darurat", hint: "Kas bebas dibagi pengeluaran per bulan" },
};

const SEVERITY_ICON = {
    action: AlertCircle,
    warning: AlertTriangle,
    info: Info,
    positive: CheckCircle2,
} as const;

function ratioValue(r: HealthRatio): string {
    if (r.value === null) return "—";
    return r.unit === "months" ? `${r.value.toLocaleString("id-ID")} bln` : `${r.value}%`;
}

function scoreTone(score: number | null): string {
    if (score === null) return "unknown";
    if (score >= 75) return "good";
    if (score >= 50) return "fair";
    return "poor";
}

export function HealthScoreCard({
    health,
    onNav,
}: {
    health: HealthData;
    onNav?: (page: string, tab?: string) => void;
}) {
    const { fmtBalance } = usePrivacy();
    const tone = scoreTone(health.score);

    function formatBreakdown(r: HealthRatio): string {
        const b = r.breakdown;
        if (!b) return RATIO_LABEL[r.id].hint;
        const num = b.numerator_scope === "balance" ? fmtBalance(b.numerator) : compactMoney(b.numerator);
        const den = compactMoney(b.denominator);
        return r.unit === "months" ? `${num} ÷ ${den}/bln` : `${num} / ${den}`;
    }

    return (
        <section className="card">
            <div className="health-score-head">
                <div
                    className={`health-score-ring tone-${tone}`}
                    aria-label={
                        health.score === null
                            ? "Skor kesehatan: Data belum cukup"
                            : `Skor kesehatan ${health.score} dari 100`
                    }
                >
                    {health.score === null ? (
                        <small className="health-score-empty">Data belum cukup</small>
                    ) : (
                        <>
                            <strong>{health.score}</strong>
                            <small>/100</small>
                        </>
                    )}
                </div>
                <div>
                    <h2>Kesehatan Keuangan</h2>
                    <small className="muted">
                        {health.history_cycles > 0
                            ? `Dihitung dari ${health.history_cycles} siklus terakhir dan siklus berjalan.`
                            : "Catat transaksi beberapa siklus agar skor makin akurat."}
                    </small>
                </div>
            </div>

            <div className="health-ratio-grid">
                {health.ratios.map(r => (
                    <div key={r.id} className="health-ratio">
                        <small className="muted">{RATIO_LABEL[r.id].name}</small>
                        <strong className="tabular">{ratioValue(r)}</strong>
                        <span className={`health-grade grade-${r.grade}`}>
                            <i aria-hidden="true" />
                            {GRADE_LABEL[r.grade]} · target {r.target}
                        </span>
                        <small className="muted health-ratio-hint tabular">{formatBreakdown(r)}</small>
                    </div>
                ))}
            </div>

            {health.insights.length > 0 && (
                <div className="flat-list health-insights">
                    {health.insights.slice(0, 5).map(item => {
                        const Icon = SEVERITY_ICON[item.severity];
                        const sevTone = item.severity === "action" ? "warning" : item.severity;
                        const clickable = Boolean(item.action_page && onNav);
                        if (clickable) {
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    className="flat-row health-action-row"
                                    onClick={() => onNav?.(item.action_page!, item.action_tab)}
                                >
                                    <span className="insight-line-copy">
                                        <Icon size={15} className={`insight-ico-${sevTone}`} />
                                        <span>
                                            <strong>{item.title}</strong>
                                            <small>{item.detail}</small>
                                        </span>
                                    </span>
                                    <span className="health-row-cta">
                                        {item.action_label || "Buka"} <ChevronRight size={14} />
                                    </span>
                                </button>
                            );
                        }
                        return (
                            <div key={item.id} className="flat-row">
                                <span className="insight-line-copy">
                                    <Icon size={15} className={`insight-ico-${sevTone}`} />
                                    <span>
                                        <strong>{item.title}</strong>
                                        <small>{item.detail}</small>
                                    </span>
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
