"use client";
import { useState } from "react";
import {
    AlertTriangle,
    ArrowDownLeft,
    ArrowUpRight,
    BarChart3,
    CheckCircle2,
    Info,
    Landmark,
    PieChart,
    TrendingUp,
} from "lucide-react";
import type { StatsTab } from "../../components/layout/navigation";
import { aggregateDailyTransactions, aggregateWeeklySeries } from "../../lib/charts";
import { type Data, compactMoney, money, period, weekdayShort } from "../../lib/domain";
import { CashflowChartCard } from "./CashflowChartCard";
import { DonutChart } from "./DonutChart";
import { NetWorthPanel } from "./NetWorthPanel";

export function StatisticsView({
    data,
    month,
    tab,
    setTab,
    onSelectCategory,
}: {
    data: Data;
    month: string;
    tab: StatsTab;
    setTab: (next: StatsTab) => void;
    onSelectCategory?: (name: string) => void;
}) {
    const [donutKind, setDonutKind] = useState<"expense" | "income">("expense");

    const s = data.summary;
    const startDay = data.settings?.monthly_start_day || 1;
    const weekStart = data.settings?.weekly_start_day ?? 1;
    const fallbackRange = period(month, startDay);
    const range = { start: s.start || fallbackRange.start, end: s.end || fallbackRange.end };

    const dailySeries = aggregateDailyTransactions(data.transactions, range.start, range.end);
    const weeklySeries = aggregateWeeklySeries(dailySeries, weekStart);

    const dowTotals = Array(7).fill(0) as number[];
    for (const d of dailySeries) dowTotals[d.dow] += d.expense;
    const orderedDows = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
    const maxDow = Math.max(1, ...dowTotals.map(v => Math.max(0, v)));

    const incomeCats = s.income_categories || [];
    const prev = s.previous;
    const diagnosticInsights = (data.smart_insights || []).filter(i => i.id !== "pending-reviews");

    return (
        <div className="stack">
            <div className="subtab-bar" role="tablist" aria-label="Submenu Wawasan">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "cycle"}
                    className={tab === "cycle" ? "active" : ""}
                    onClick={() => setTab("cycle")}
                >
                    <PieChart size={15} /> Pola Siklus Ini
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "trends"}
                    className={tab === "trends" ? "active" : ""}
                    onClick={() => setTab("trends")}
                >
                    <TrendingUp size={15} /> Tren 6–12 Bulan
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "networth"}
                    className={tab === "networth" ? "active" : ""}
                    onClick={() => setTab("networth")}
                >
                    <Landmark size={15} /> Kekayaan Bersih
                </button>
            </div>

            {tab === "cycle" && (
                <>
                    <section className="stats-kpi-grid">
                        <div className="card stats-kpi">
                            <span className="stats-kpi-label">
                                <ArrowDownLeft size={16} className="income" /> Total Uang Masuk
                            </span>
                            <strong className="income">+{money(s.income)}</strong>
                            {prev && <small className="muted">Siklus lalu: {money(prev.income)}</small>}
                        </div>
                        <div className="card stats-kpi">
                            <span className="stats-kpi-label">
                                <ArrowUpRight size={16} className="expense-amt" /> Total Uang Keluar
                            </span>
                            <strong className="expense-amt">−{money(s.expense)}</strong>
                            {prev && <small className="muted">Siklus lalu: {money(prev.expense)}</small>}
                        </div>
                        <div className="card stats-kpi">
                            <span className="stats-kpi-label">
                                <TrendingUp size={16} /> Selisih Arus Kas
                            </span>
                            <strong className={s.net >= 0 ? "income" : "expense-amt"}>
                                {s.net > 0 ? "+" : ""}
                                {money(s.net)}
                            </strong>
                            <small className="muted">
                                Rasio tabungan:{" "}
                                {s.income > 0 ? `${Math.round(((s.income - s.expense) / s.income) * 100)}%` : "0%"}
                            </small>
                        </div>
                    </section>

                    {diagnosticInsights.length > 0 && (
                        <section className="card">
                            <div className="section-title compact-title">
                                <h2>Sorotan Wawasan Siklus Ini</h2>
                            </div>
                            <div className="flat-list">
                                {diagnosticInsights.map(item => {
                                    const Icon =
                                        item.severity === "warning"
                                            ? AlertTriangle
                                            : item.severity === "positive"
                                              ? CheckCircle2
                                              : Info;
                                    return (
                                        <div key={item.id} className="paper-line insight-line">
                                            <span className="insight-line-copy">
                                                <Icon size={15} className={`insight-ico-${item.severity}`} />
                                                <span>
                                                    <strong>{item.title}</strong>
                                                    <small>{item.detail}</small>
                                                </span>
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    <div className="two-cols">
                        <section className="card">
                            <div className="section-title">
                                <div>
                                    <h2>Proporsi kategori</h2>
                                    <small className="muted">Klik kategori untuk melihat rincian transaksinya</small>
                                </div>
                                <div className="segmented-pills">
                                    <button
                                        type="button"
                                        className={donutKind === "expense" ? "active expense-pill" : ""}
                                        onClick={() => setDonutKind("expense")}
                                    >
                                        Uang Keluar
                                    </button>
                                    <button
                                        type="button"
                                        className={donutKind === "income" ? "active income-pill" : ""}
                                        onClick={() => setDonutKind("income")}
                                    >
                                        Uang Masuk
                                    </button>
                                </div>
                            </div>
                            <DonutChart
                                items={donutKind === "expense" ? s.categories : incomeCats}
                                total={donutKind === "expense" ? s.expense : s.income}
                                kind={donutKind}
                                onSelectCategory={onSelectCategory}
                            />
                        </section>

                        <div className="stack">
                            <section className="card">
                                <div className="section-title">
                                    <h2>Perbandingan siklus lalu</h2>
                                    <BarChart3 size={18} />
                                </div>
                                {prev ? (
                                    <div className="comparison-bars">
                                        {[
                                            {
                                                label: "Uang Masuk",
                                                curr: s.income,
                                                old: prev.income,
                                                cls: "bar-safe",
                                                textCls: "income",
                                            },
                                            {
                                                label: "Uang Keluar",
                                                curr: s.expense,
                                                old: prev.expense,
                                                cls: "bar-over",
                                                textCls: "expense-amt",
                                            },
                                        ].map(row => {
                                            const safeCurr = Math.max(0, row.curr);
                                            const safeOld = Math.max(0, row.old);
                                            const maxVal = Math.max(1, safeCurr, safeOld);
                                            return (
                                                <div key={row.label} className="comp-group">
                                                    <div className="category-label">
                                                        <strong>{row.label}</strong>
                                                        <b className={row.textCls}>{money(row.curr)}</b>
                                                    </div>
                                                    <div className="bar-line">
                                                        <span className="bar-track" style={{ height: 8 }}>
                                                            <span
                                                                className={"bar " + row.cls}
                                                                style={{
                                                                    width: Math.max(2, (100 * safeCurr) / maxVal) + "%",
                                                                }}
                                                            />
                                                        </span>
                                                        <small>Siklus ini</small>
                                                    </div>
                                                    <div className="bar-line">
                                                        <span className="bar-track" style={{ height: 6 }}>
                                                            <span
                                                                className="bar bar-muted"
                                                                style={{
                                                                    width: Math.max(2, (100 * safeOld) / maxVal) + "%",
                                                                }}
                                                            />
                                                        </span>
                                                        <small>Lalu ({compactMoney(row.old)})</small>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {s.category_deltas && s.category_deltas.length > 0 && (
                                            <div className="delta-list">
                                                <small className="muted">Perubahan kategori terbesar</small>
                                                {s.category_deltas.slice(0, 5).map(d => (
                                                    <div
                                                        key={d.name}
                                                        className="delta-row clickable"
                                                        onClick={() => onSelectCategory?.(d.name)}
                                                    >
                                                        <span>{d.name}</span>
                                                        <strong
                                                            className={
                                                                d.delta > 0
                                                                    ? "expense-amt"
                                                                    : d.delta < 0
                                                                      ? "income"
                                                                      : ""
                                                            }
                                                        >
                                                            {d.delta > 0
                                                                ? `+${compactMoney(d.delta)}`
                                                                : d.delta < 0
                                                                  ? `−${compactMoney(Math.abs(d.delta))}`
                                                                  : "Tetap"}
                                                            {d.previous > 0
                                                                ? ` (${d.delta > 0 ? "+" : ""}${d.percent_change}%)`
                                                                : ""}
                                                        </strong>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <p className="empty">Data siklus sebelumnya belum tersedia.</p>
                                )}
                            </section>

                            <section className="card">
                                <div className="section-title">
                                    <h2>Pola pengeluaran per hari</h2>
                                    <PieChart size={18} />
                                </div>
                                <div className="dow-chart">
                                    {orderedDows.map(dow => {
                                        const val = dowTotals[dow];
                                        const hPct = Math.round((100 * Math.max(0, val)) / maxDow);
                                        const valLabel =
                                            val < 0
                                                ? `+${compactMoney(Math.abs(val))}`
                                                : val > 0
                                                  ? compactMoney(val)
                                                  : "0";
                                        return (
                                            <div
                                                key={dow}
                                                className="dow-col"
                                                title={`${weekdayShort[dow]}: ${money(val)}`}
                                            >
                                                <div className="dow-bar-wrap">
                                                    <span
                                                        className="dow-bar"
                                                        style={{ height: Math.max(4, hPct) + "%" }}
                                                    />
                                                </div>
                                                <strong>{weekdayShort[dow]}</strong>
                                                <small>{valLabel}</small>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        </div>
                    </div>

                    <CashflowChartCard dailySeries={dailySeries} weeklySeries={weeklySeries} />
                </>
            )}

            {tab === "trends" && (
                <section className="card upcoming-panel">
                    <div className="section-title">
                        <div>
                            <h2>Tren 6–12 Siklus &amp; Proyeksi Arus Kas</h2>
                            <small className="muted">
                                Dijadwalkan pada Fase 4 (v3.2.0) — agregasi multi-siklus dalam 1 query SQL.
                            </small>
                        </div>
                        <TrendingUp size={18} />
                    </div>
                    <p className="empty">
                        Tab ini akan menyajikan grafik tren Pemasukan, Pengeluaran, Rasio Tabungan (%) lintas 6–12
                        siklus beserta estimasi proyeksi saldo akhir bulan berdasarkan laju belanja harian.
                    </p>
                </section>
            )}

            {tab === "networth" && <NetWorthPanel data={data} />}
        </div>
    );
}
