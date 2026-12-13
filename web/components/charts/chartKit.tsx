"use client";
import type { ReactNode } from "react";

/** Warna seri grafik dalam urutan tetap (tokens.css `--chart-*`). Warna ikut entitas, bukan peringkat. */
export const CHART_SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"] as const;
/** Sisa seri setelah slot kelima dilipat ke "Lainnya" dengan warna netral. */
export const CHART_OTHER = "var(--muted)";

/** Garis bantu mendatar yang samar, dengan label nilai di kiri. */
export function GridRows({
    ticks,
    y,
    left,
    right,
    format,
}: {
    ticks: number[];
    y: (v: number) => number;
    left: number;
    right: number;
    format: (v: number) => string;
}) {
    return (
        <g className="chart-grid" aria-hidden="true">
            {ticks.map(t => (
                <g key={t}>
                    <line x1={left} x2={right} y1={y(t)} y2={y(t)} />
                    <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="chart-tick">
                        {format(t)}
                    </text>
                </g>
            ))}
        </g>
    );
}

/** Legenda untuk grafik ≥2 seri: kotak warna + nama dalam warna teks biasa. */
export function ChartLegend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
    return (
        <ul className="chart-legend">
            {items.map(it => (
                <li key={it.label}>
                    <span
                        className={it.dashed ? "chart-legend-line" : "chart-legend-swatch"}
                        style={{ [it.dashed ? "borderColor" : "background"]: it.color }}
                        aria-hidden="true"
                    />
                    {it.label}
                </li>
            ))}
        </ul>
    );
}

/** Kerangka grafik: tinggi tetap sejak awal agar tidak menggeser isi saat lebar baru terukur (§6.4). */
export function ChartBox({
    boxRef,
    height,
    children,
}: {
    boxRef: React.Ref<HTMLDivElement>;
    height: number;
    children: ReactNode;
}) {
    return (
        <div ref={boxRef} className="chart-box" style={{ height }}>
            {children}
        </div>
    );
}

/** Label sumbu ringkas tanpa "Rp": 0, 500rb, 1,5jt. */
export function tickMoney(v: number): string {
    const abs = Math.abs(v);
    const sign = v < 0 ? "−" : "";
    const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString("id-ID");
    if (abs >= 1_000_000_000) return `${sign}${one(abs / 1_000_000_000)}M`;
    if (abs >= 1_000_000) return `${sign}${one(abs / 1_000_000)}jt`;
    if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`;
    return `${sign}${Math.round(abs)}`;
}
