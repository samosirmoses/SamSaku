"use client";
import { type TrendsCyclePoint, compactMoney, money } from "../../lib/domain";
import { type TrendHighlight, isRunningCycle, shortMonthLabel } from "../../lib/trendHighlights";

export function TrendCashflowCard({
    series,
    avgExpense,
    cycles,
    onChangeCycles,
    selectedIdx,
    onSelectIdx,
    todayIso,
    highlights,
    chartW,
}: {
    series: TrendsCyclePoint[];
    avgExpense: number;
    cycles: 6 | 12;
    onChangeCycles: (next: 6 | 12) => void;
    selectedIdx: number;
    onSelectIdx: (idx: number) => void;
    todayIso: string;
    highlights: TrendHighlight[];
    chartW: number;
}) {
    const activePoint = series[selectedIdx] ?? series[series.length - 1];
    const activeIsRunning = activePoint ? isRunningCycle(activePoint, todayIso) : false;
    const maxBar = Math.max(1, avgExpense, ...series.flatMap(p => [p.income, p.expense]));
    const chartH = 172;
    const plotH = 122;
    const avgExpY = plotH + 8 - Math.round((avgExpense / maxBar) * plotH);

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Tren Arus Kas &amp; Rasio Tabungan</h2>
                    <small className="muted">
                        Klik kolom untuk buka siklus · garis putus-putus menandai rata-rata pengeluaran (
                        {compactMoney(avgExpense)}/siklus).
                    </small>
                </div>
                <div className="segmented-pills scope-toggle" role="tablist" aria-label="Rentang siklus">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={cycles === 6}
                        className={cycles === 6 ? "active" : ""}
                        onClick={() => onChangeCycles(6)}
                    >
                        6 Siklus
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={cycles === 12}
                        className={cycles === 12 ? "active" : ""}
                        onClick={() => onChangeCycles(12)}
                    >
                        12 Siklus
                    </button>
                </div>
            </div>

            {highlights.length > 0 && (
                <ul className="trend-highlights" aria-label="Sorotan tren">
                    {highlights.map(item => (
                        <li key={item.id} className={`trend-highlight-item tone-${item.tone}`}>
                            <span className="trend-highlight-dot" aria-hidden="true" />
                            <span>{item.text}</span>
                        </li>
                    ))}
                </ul>
            )}

            {activePoint && (
                <div className="trend-selected-strip">
                    <strong>
                        {shortMonthLabel(activePoint.month)}
                        {activeIsRunning ? " · berjalan" : ""}
                    </strong>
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
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="trend-svg" role="img" aria-label="Grafik arus kas bulanan">
                    <line x1="8" y1={plotH + 8} x2={chartW - 8} y2={plotH + 8} className="trend-axis" />
                    {avgExpense > 0 && (
                        <line
                            x1="8"
                            y1={avgExpY}
                            x2={chartW - 8}
                            y2={avgExpY}
                            stroke="var(--brass)"
                            strokeWidth="1.5"
                            strokeDasharray="4 4"
                        />
                    )}
                    {series.map((p, idx) => {
                        const colW = (chartW - 16) / Math.max(1, series.length);
                        const x0 = 8 + idx * colW;
                        const barW = Math.min(14, Math.max(7, colW * 0.28));
                        const incH = Math.max(2, Math.round((p.income / maxBar) * plotH));
                        const expH = Math.max(2, Math.round((p.expense / maxBar) * plotH));
                        const isSel = idx === selectedIdx;
                        const running = isRunningCycle(p, todayIso);
                        return (
                            <g
                                key={p.month}
                                className={`trend-col-group${running ? " is-running" : ""}`}
                                onClick={() => onSelectIdx(idx)}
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
                                    className={`trend-bar-inc${running ? " is-running" : ""}`}
                                />
                                <rect
                                    x={x0 + colW / 2 + 1.5}
                                    y={plotH + 8 - expH}
                                    width={barW}
                                    height={expH}
                                    rx={3}
                                    className={`trend-bar-exp${running ? " is-running" : ""}`}
                                />
                                <text x={x0 + colW / 2} y={plotH + 24} textAnchor="middle" className="trend-label">
                                    {shortMonthLabel(p.month)}
                                </text>
                                {running && (
                                    <text x={x0 + colW / 2} y={plotH + 37} textAnchor="middle" className="trend-sublabel">
                                        berjalan
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </svg>
            </div>
        </section>
    );
}
