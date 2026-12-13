"use client";
import type { CSSProperties } from "react";
import { scaleBand, scaleLinear } from "@visx/scale";
import { Bar, BarRounded } from "@visx/shape";
import { CHART_SERIES, ChartBox, GridRows, tickMoney } from "./chartKit";
import { useChartWidth } from "./useChartWidth";

const HEIGHT = 170;
const M = { top: 10, right: 8, bottom: 24, left: 44 };

/** Satu seri batang per bulan (visx) dengan garis rata-rata putus-putus. Batang dipilih dengan ketuk. */
export function MonthBars({
    labels,
    values,
    average,
    activeIdx,
    onSelect,
    ariaLabel,
    color = CHART_SERIES[1],
}: {
    labels: string[];
    values: number[];
    average?: number;
    activeIdx: number;
    onSelect: (idx: number) => void;
    ariaLabel: string;
    color?: string;
}) {
    const { ref, width } = useChartWidth();
    const innerW = Math.max(0, width - M.left - M.right);
    const innerH = HEIGHT - M.top - M.bottom;
    const keys = labels.map((l, i) => `${i}`);
    const x = scaleBand<string>({ domain: keys, range: [0, innerW], paddingInner: 0.35, paddingOuter: 0.2 });
    const y = scaleLinear<number>({ domain: [0, Math.max(1, average ?? 0, ...values)], range: [innerH, 0], nice: 3 });
    const barW = Math.min(22, x.bandwidth());
    const narrow = x.step() < 34;

    return (
        <ChartBox boxRef={ref} height={HEIGHT}>
            {width > 0 && (
                <svg width={width} height={HEIGHT} role="img" aria-label={ariaLabel}>
                    <g transform={`translate(${M.left},${M.top})`}>
                        <GridRows ticks={y.ticks(3)} y={v => y(v)} left={0} right={innerW} format={tickMoney} />
                        {values.map((raw, i) => {
                            const v = Math.max(0, raw);
                            const x0 = x(keys[i]) ?? 0;
                            const h = v > 0 ? Math.max(2, innerH - y(v)) : 0;
                            return (
                                <g key={keys[i]} style={{ "--i": i } as CSSProperties}>
                                    {i === activeIdx && <rect x={x0 - x.step() * 0.15} y={-4} width={x.bandwidth() + x.step() * 0.3} height={innerH + 4} rx={8} className="chart-col-active" />}
                                    {h > 0 && <BarRounded x={x0 + (x.bandwidth() - barW) / 2} y={innerH - h} width={barW} height={h} radius={Math.min(4, barW / 2)} top fill={color} className="chart-rise" />}
                                    <text x={x0 + x.bandwidth() / 2} y={innerH + 16} textAnchor="middle" className={`chart-x-label${i === activeIdx ? " is-active" : ""}`}>
                                        {narrow ? labels[i].slice(0, 3) : labels[i]}
                                    </text>
                                    <Bar x={x0 - (x.step() - x.bandwidth()) / 2} y={-M.top} width={x.step()} height={HEIGHT} fill="transparent" className="chart-hit" onClick={() => onSelect(i)} />
                                </g>
                            );
                        })}
                        {average != null && average > 0 && <line x1={0} x2={innerW} y1={y(average)} y2={y(average)} className="chart-ref-line" />}
                        <line x1={0} x2={innerW} y1={innerH} y2={innerH} className="chart-baseline" />
                    </g>
                </svg>
            )}
        </ChartBox>
    );
}
