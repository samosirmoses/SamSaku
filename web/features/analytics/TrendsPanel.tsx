"use client";
import { useEffect, useState } from "react";
import { Landmark, Percent, TrendingUp } from "lucide-react";
import { ErrorNote } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { useRealtimeTopics } from "../../hooks/useRealtimeTopics";
import { get } from "../../lib/api";
import { type TrendsData, compactMoney, money, today } from "../../lib/domain";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function shortMonthLabel(ym: string): string {
    const [y, m] = ym.split("-").map(Number);
    const label = SHORT_MONTHS[(m || 1) - 1] || ym;
    return `${label} ${String(y || "").slice(-2)}`;
}

export function TrendsPanel({ month, refreshKey }: { month: string; refreshKey?: string }) {
    const { fmtBalance } = usePrivacy();
    const [cycles, setCycles] = useState<6 | 12>(6);
    const [trends, setTrends] = useState<TrendsData | null>(null);
    const [selectedIdx, setSelectedIdx] = useState<number>(-1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [rtTick, setRtTick] = useState(0);
    useRealtimeTopics(["transactions", "accounts", "valuations", "categories"], () => setRtTick(v => v + 1));

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        const qs = new URLSearchParams({ cycles: String(cycles) });
        if (month) qs.set("month", month);
        get<TrendsData>(`/analytics/trends?${qs.toString()}`)
            .then(res => {
                if (!active) return;
                setTrends(res);
                setSelectedIdx(Math.max(0, (res.series?.length || 1) - 1));
            })
            .catch(err => {
                if (!active) return;
                setError(err instanceof Error ? err.message : "Gagal memuat tren analitik.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [cycles, month, refreshKey, rtTick]);

    if (loading && !trends) {
        return (
            <div role="status" className="card loading">
                Memuat tren 6–12 siklus…
            </div>
        );
    }

    if (error) {
        return (
            <section className="card">
                <ErrorNote message={error} />
            </section>
        );
    }

    if (!trends) return null;

    const series = trends.series || [];
    const todayIso = today();
    const startByMonth = new Map(series.map(p => [p.month, p.start]));
    const nwSeries = (trends.net_worth_series || []).filter(p => {
        const s = startByMonth.get(p.month);
        return !s || s <= todayIso;
    });
    const proj = trends.projection;
    const avg = trends.averages;
    const activePoint = series[selectedIdx] ?? series[series.length - 1];
    const isCurrentCycle = proj.is_current_cycle !== false;
    const isFutureCycle = !isCurrentCycle && proj.days_elapsed === 0;
    const populatedCount = series.filter(p => p.income > 0 || p.expense > 0).length;
    const expVsAvg = proj.current_expense - avg.expense;

    const maxBar = Math.max(1, ...series.flatMap(p => [p.income, p.expense]));
    const chartW = Math.max(340, series.length * 54);
    const chartH = 160;
    const plotH = 122;

    const nwValues = nwSeries.map(p => p.net_worth);
    const nwMin = Math.min(0, ...nwValues);
    const nwMax = Math.max(1, ...nwValues);
    const nwSpan = Math.max(1, nwMax - nwMin);
    const seriesIdxByMonth = new Map(series.map((p, idx) => [p.month, idx]));
    const nwColW = (chartW - 16) / Math.max(1, series.length);
    const nwX = (monthKey: string, fallbackIdx: number) => {
        const idx = seriesIdxByMonth.get(monthKey);
        if (idx !== undefined) return 8 + idx * nwColW + nwColW / 2;
        return nwSeries.length <= 1 ? chartW / 2 : 24 + (fallbackIdx * (chartW - 48)) / (nwSeries.length - 1);
    };
    const nwPoints = nwSeries
        .map((p, i) => {
            const x = nwX(p.month, i);
            const y = 18 + ((nwMax - p.net_worth) / nwSpan) * 96;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");

    return (
        <div className="stack">
            <section className="stats-kpi-grid">
                {isCurrentCycle ? (
                    <>
                        <div className="card stats-kpi">
                            <span className="stats-kpi-label">
                                <TrendingUp size={15} /> Proyeksi Pengeluaran Siklus Ini
                            </span>
                            <strong className="expense-amt">−{money(proj.projected_expense)}</strong>
                            <small className="muted">
                                Rata-rata {money(proj.avg_daily_expense)}/hr ({proj.days_remaining} hr tersisa
                                {proj.unpaid_bills_cycle > 0 ? ` + tagihan ${compactMoney(proj.unpaid_bills_cycle)}` : ""})
                            </small>
                        </div>
                        <div className="card stats-kpi">
                            <span className="stats-kpi-label">
                                <Landmark size={15} /> Proyeksi Kas Akhir Siklus
                            </span>
                            <strong className={proj.projected_end_liquid >= 0 ? "income" : "expense-amt"}>
                                {fmtBalance(proj.projected_end_liquid)}
                            </strong>
                            <small className="muted">Kas likuid saat ini: {fmtBalance(proj.current_liquid_balance)}</small>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="card stats-kpi">
                            <span className="stats-kpi-label">
                                <TrendingUp size={15} />{" "}
                                {isFutureCycle ? "Pengeluaran Tercatat" : `Pengeluaran ${shortMonthLabel(proj.month)}`}
                            </span>
                            <strong className="expense-amt">−{money(proj.current_expense)}</strong>
                            <small className="muted">
                                {isFutureCycle
                                    ? `Siklus belum berjalan (${proj.days_total} hari)`
                                    : populatedCount >= 2 && avg.expense > 0
                                      ? expVsAvg === 0
                                          ? `Sama dengan rata-rata ${compactMoney(avg.expense)}/siklus`
                                          : `${expVsAvg > 0 ? "+" : "−"}${compactMoney(Math.abs(expVsAvg))} vs rata-rata ${compactMoney(avg.expense)}`
                                      : `Rata-rata ${money(Math.round(proj.current_expense / Math.max(1, proj.days_total)))}/hr`}
                            </small>
                        </div>
                        <div className="card stats-kpi">
                            <span className="stats-kpi-label">
                                <Landmark size={15} />{" "}
                                {isFutureCycle ? "Kas Likuid Saat Ini" : `Kas Likuid Akhir ${shortMonthLabel(proj.month)}`}
                            </span>
                            <strong className={proj.current_liquid_balance >= 0 ? "income" : "expense-amt"}>
                                {fmtBalance(proj.current_liquid_balance)}
                            </strong>
                            <small className="muted">
                                {isFutureCycle
                                    ? "Posisi kas likuid saat ini"
                                    : `Arus kas bersih siklus: ${proj.projected_net > 0 ? "+" : ""}${money(proj.projected_net)}`}
                            </small>
                        </div>
                    </>
                )}
                <div className="card stats-kpi">
                    <span className="stats-kpi-label">
                        <Percent size={15} /> Rata-rata Rasio Tabungan ({cycles} Siklus)
                    </span>
                    <strong className={avg.saving_rate >= 0 ? "income" : "expense-amt"}>{avg.saving_rate}%</strong>
                    <small className="muted">
                        Masuk {compactMoney(avg.income)} · Keluar {compactMoney(avg.expense)} / siklus
                    </small>
                </div>
            </section>

            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Tren Arus Kas &amp; Rasio Tabungan</h2>
                        <small className="muted">
                            Klik kolom siklus untuk melihat detail pemasukan, pengeluaran, dan rasio tabungan.
                        </small>
                    </div>
                    <div className="segmented-pills scope-toggle" role="tablist" aria-label="Rentang siklus">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={cycles === 6}
                            className={cycles === 6 ? "active" : ""}
                            onClick={() => setCycles(6)}
                        >
                            6 Siklus
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={cycles === 12}
                            className={cycles === 12 ? "active" : ""}
                            onClick={() => setCycles(12)}
                        >
                            12 Siklus
                        </button>
                    </div>
                </div>

                {activePoint && (
                    <div className="trend-selected-strip">
                        <strong>{shortMonthLabel(activePoint.month)}</strong>
                        <span className="income">Masuk +{money(activePoint.income)}</span>
                        <span className="expense-amt">Keluar −{money(activePoint.expense)}</span>
                        <span>
                            Selisih{" "}
                            <b className={activePoint.net >= 0 ? "income" : "expense-amt"}>
                                {activePoint.net > 0 ? "+" : ""}
                                {money(activePoint.net)}
                            </b>{" "}
                            ({activePoint.saving_rate}%)
                        </span>
                    </div>
                )}

                <div className="trend-svg-wrap">
                    <svg
                        viewBox={`0 0 ${chartW} ${chartH}`}
                        className="trend-svg"
                        role="img"
                        aria-label="Grafik arus kas bulanan"
                    >
                        <line x1="8" y1={plotH + 8} x2={chartW - 8} y2={plotH + 8} className="trend-axis" />
                        {series.map((p, idx) => {
                            const colW = (chartW - 16) / Math.max(1, series.length);
                            const x0 = 8 + idx * colW;
                            const barW = Math.min(14, Math.max(7, colW * 0.28));
                            const incH = Math.max(2, Math.round((p.income / maxBar) * plotH));
                            const expH = Math.max(2, Math.round((p.expense / maxBar) * plotH));
                            const isSel = idx === selectedIdx;
                            return (
                                <g
                                    key={p.month}
                                    className="trend-col-group"
                                    onClick={() => setSelectedIdx(idx)}
                                    style={{ cursor: "pointer" }}
                                >
                                    {isSel && (
                                        <rect
                                            x={x0 + 2}
                                            y={4}
                                            width={colW - 4}
                                            height={chartH - 8}
                                            rx={8}
                                            className="trend-col-highlight"
                                        />
                                    )}
                                    <rect
                                        x={x0 + colW / 2 - barW - 1.5}
                                        y={plotH + 8 - incH}
                                        width={barW}
                                        height={incH}
                                        rx={3}
                                        className="trend-bar-inc"
                                    />
                                    <rect
                                        x={x0 + colW / 2 + 1.5}
                                        y={plotH + 8 - expH}
                                        width={barW}
                                        height={expH}
                                        rx={3}
                                        className="trend-bar-exp"
                                    />
                                    <text x={x0 + colW / 2} y={chartH - 12} textAnchor="middle" className="trend-label">
                                        {shortMonthLabel(p.month)}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                </div>
            </section>

            {nwSeries.length > 0 && nwValues.some(v => v !== 0) && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>Pertumbuhan Kekayaan Bersih</h2>
                            <small className="muted">
                                Gabungan Kas Likuid + Nilai Pasar Aset pada akhir tiap siklus.
                            </small>
                        </div>
                        <strong>{fmtBalance(nwSeries[nwSeries.length - 1]?.net_worth ?? 0)}</strong>
                    </div>
                    <div className="trend-svg-wrap">
                        <svg viewBox={`0 0 ${chartW} 140`} className="trend-svg" role="img" aria-label="Grafik kekayaan bersih">
                            <polyline fill="none" points={nwPoints} className="trend-nw-line" />
                            {nwSeries.map((p, i) => {
                                const x = nwX(p.month, i);
                                const y = 18 + ((nwMax - p.net_worth) / nwSpan) * 96;
                                return (
                                    <g key={p.month}>
                                        <circle cx={x} cy={y} r={3.5} className="trend-nw-dot">
                                            <title>{`${shortMonthLabel(p.month)}: ${fmtBalance(p.net_worth)}`}</title>
                                        </circle>
                                        <text x={x} y={132} textAnchor="middle" className="trend-label">
                                            {shortMonthLabel(p.month)}
                                        </text>
                                    </g>
                                );
                            })}
                        </svg>
                    </div>
                </section>
            )}

            {trends.category_trends.length > 0 && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>Tren 5 Kategori Pengeluaran Terbesar</h2>
                            <small className="muted">Akumulasi selama {cycles} siklus terakhir.</small>
                        </div>
                    </div>
                    <div className="flat-list">
                        {trends.category_trends.map(cat => {
                            const maxCat = Math.max(1, ...cat.series);
                            const avgCat = Math.round(cat.total / Math.max(1, series.length));
                            return (
                                <div key={cat.name} className="flat-row trend-cat-row">
                                    <div>
                                        <strong>{cat.name}</strong>
                                        <small className="muted" style={{ display: "block" }}>
                                            Total {money(cat.total)} · Rata-rata {compactMoney(avgCat)}/siklus
                                        </small>
                                    </div>
                                    <div className="trend-spark-bars" aria-label={`Sparkline ${cat.name}`}>
                                        {cat.series.map((v, i) => (
                                            <span
                                                key={i}
                                                className="trend-spark-bar"
                                                style={{ height: `${Math.max(12, Math.round((100 * v) / maxCat))}%` }}
                                                title={`${shortMonthLabel(series[i]?.month || "")}: ${money(v)}`}
                                            />
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}
        </div>
    );
}
