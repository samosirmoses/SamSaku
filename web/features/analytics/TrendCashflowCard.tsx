"use client";
import type { CSSProperties } from "react";
import { scaleBand, scaleLinear } from "@visx/scale";
import { Bar, BarRounded } from "@visx/shape";
import { CHART_SERIES, ChartBox, ChartLegend, GridRows, tickMoney } from "../../components/charts/chartKit";
import { useChartWidth } from "../../components/charts/useChartWidth";
import { type TrendsCyclePoint, compactMoney, money } from "../../lib/domain";
import { type TrendHighlight, isRunningCycle, shortMonthLabel } from "../../lib/trendHighlights";

const HEIGHT = 210;
const M = { top: 12, right: 8, bottom: 38, left: 44 };
const INCOME = CHART_SERIES[0];
const EXPENSE = CHART_SERIES[1];

/** Masuk vs keluar per siklus (visx). Kolom dipilih dengan ketuk, atau cukup diarahkan dengan mouse. */
export function TrendCashflowCard({
    series,
    avgExpense,
    cycles,
    onChangeCycles,
    selectedIdx,
    onSelectIdx,
    todayIso,
    highlights,
}: {
    series: TrendsCyclePoint[];
    avgExpense: number;
    cycles: 6 | 12;
    onChangeCycles: (next: 6 | 12) => void;
    selectedIdx: number;
    onSelectIdx: (idx: number) => void;
    todayIso: string;
    highlights: TrendHighlight[];
}) {
    const { ref, width } = useChartWidth();
    const activePoint = series[selectedIdx] ?? series[series.length - 1];
    const activeIdx = series[selectedIdx] ? selectedIdx : series.length - 1;
    const activeIsRunning = activePoint ? isRunningCycle(activePoint, todayIso) : false;

    const innerW = Math.max(0, width - M.left - M.right);
    const innerH = HEIGHT - M.top - M.bottom;
    const maxY = Math.max(1, avgExpense, ...series.flatMap(p => [p.income, p.expense]));
    const x = scaleBand<string>({ domain: series.map(p => p.month), range: [0, innerW], paddingInner: 0.3, paddingOuter: 0.15 });
    const inner = scaleBand<"income" | "expense">({ domain: ["income", "expense"], range: [0, x.bandwidth()], paddingInner: 0.12 });
    const y = scaleLinear<number>({ domain: [0, maxY], range: [innerH, 0], nice: 3 });
    const ticks = y.ticks(3);
    const barW = Math.min(18, inner.bandwidth());
    const narrow = x.step() < 34;

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Tren Arus Kas &amp; Rasio Tabungan</h2>
                    <small className="muted">Ketuk kolom untuk melihat siklusnya.</small>
                </div>
                <div className="segmented-pills scope-toggle" role="tablist" aria-label="Rentang siklus">
                    {([6, 12] as const).map(n => (
                        <button key={n} type="button" role="tab" aria-selected={cycles === n} className={cycles === n ? "active" : ""} onClick={() => onChangeCycles(n)}>
                            {n} Siklus
                        </button>
                    ))}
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
                    <span>Masuk +{money(activePoint.income)}</span>
                    <span>Keluar −{money(activePoint.expense)}</span>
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

            <ChartLegend
                items={[
                    { label: "Masuk", color: INCOME },
                    { label: "Keluar", color: EXPENSE },
                    ...(avgExpense > 0 ? [{ label: `Rata-rata keluar ${compactMoney(avgExpense)}`, color: "var(--muted)", dashed: true }] : []),
                ]}
            />

            <ChartBox boxRef={ref} height={HEIGHT}>
                {width > 0 && (
                    <svg width={width} height={HEIGHT} role="img" aria-label="Grafik uang masuk dan keluar per siklus">
                        <g transform={`translate(${M.left},${M.top})`}>
                            <GridRows ticks={ticks} y={v => y(v)} left={0} right={innerW} format={tickMoney} />
                            {series.map((p, idx) => {
                                const x0 = x(p.month) ?? 0;
                                const running = isRunningCycle(p, todayIso);
                                const empty = p.income <= 0 && p.expense <= 0;
                                const isSel = idx === activeIdx;
                                const label = shortMonthLabel(p.month);
                                return (
                                    <g key={p.month} className={`chart-col${running ? " is-running" : ""}`} style={{ "--i": idx } as CSSProperties}>
                                        {isSel && <rect x={x0 - x.step() * 0.12} y={-6} width={x.bandwidth() + x.step() * 0.24} height={innerH + 6} rx={8} className="chart-col-active" />}
                                        {(["income", "expense"] as const).map(key => {
                                            const v = p[key];
                                            if (v <= 0) return null;
                                            const h = Math.max(2, innerH - y(v));
                                            const bx = x0 + (inner(key) ?? 0) + (inner.bandwidth() - barW) / 2;
                                            return (
                                                <BarRounded
                                                    key={key}
                                                    x={bx}
                                                    y={innerH - h}
                                                    width={barW}
                                                    height={h}
                                                    radius={Math.min(4, barW / 2)}
                                                    top
                                                    fill={key === "income" ? INCOME : EXPENSE}
                                                    className="chart-bar chart-rise"
                                                />
                                            );
                                        })}
                                        {empty && (
                                            <text x={x0 + x.bandwidth() / 2} y={innerH - 6} textAnchor="middle" className="chart-tick">
                                                {x.step() < 60 ? "–" : "kosong"}
                                            </text>
                                        )}
                                        <text x={x0 + x.bandwidth() / 2} y={innerH + 16} textAnchor="middle" className={`chart-x-label${isSel ? " is-active" : ""}`}>
                                            {narrow ? label.slice(0, 3) : label}
                                        </text>
                                        {running && (
                                            <text x={x0 + x.bandwidth() / 2} y={innerH + 30} textAnchor="middle" className="chart-tick">
                                                berjalan
                                            </text>
                                        )}
                                        <Bar
                                            x={x0 - (x.step() - x.bandwidth()) / 2}
                                            y={-M.top}
                                            width={x.step()}
                                            height={HEIGHT}
                                            fill="transparent"
                                            className="chart-hit"
                                            aria-label={`${label}: masuk ${money(p.income)}, keluar ${money(p.expense)}`}
                                            onClick={() => onSelectIdx(idx)}
                                            onPointerEnter={e => e.pointerType === "mouse" && onSelectIdx(idx)}
                                        />
                                    </g>
                                );
                            })}
                            {avgExpense > 0 && <line x1={0} x2={innerW} y1={y(avgExpense)} y2={y(avgExpense)} className="chart-ref-line" />}
                            <line x1={0} x2={innerW} y1={innerH} y2={innerH} className="chart-baseline" />
                        </g>
                    </svg>
                )}
            </ChartBox>
        </section>
    );
}
