"use client";
import { useRef, useState, type PointerEvent } from "react";
import { usePrivacy } from "../../hooks/usePrivacy";
import type { TrendsCyclePoint, TrendsData } from "../../lib/domain";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function shortMonthLabel(ym: string): string {
    const [y, m] = ym.split("-").map(Number);
    const label = SHORT_MONTHS[(m || 1) - 1] || ym;
    return `${label} ${String(y || "").slice(-2)}`;
}

/** Interactive Net Worth trend chart with period delta and touch scrubbing (Kas Likuid vs Nilai Pasar Aset). */
export function NetWorthTrendCard({
    nwSeries,
    series,
    chartW,
}: {
    nwSeries: TrendsData["net_worth_series"];
    series: TrendsCyclePoint[];
    chartW: number;
}) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const [nwIdx, setNwIdx] = useState<number>(-1);
    const nwDrag = useRef<{ x: number; y: number; locked: boolean } | null>(null);

    const nwValues = nwSeries.map(p => p.net_worth);
    if (nwSeries.length === 0 || !nwValues.some(v => v !== 0)) return null;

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
        .map((p, i) => `${nwX(p.month, i).toFixed(1)},${(18 + ((nwMax - p.net_worth) / nwSpan) * 96).toFixed(1)}`)
        .join(" ");

    const activeNwIdx = nwIdx >= 0 && nwIdx < nwSeries.length ? nwIdx : nwSeries.length - 1;
    const activeNw = nwSeries[activeNwIdx];
    const nwFirst = nwSeries[0]?.net_worth ?? 0;
    const nwLast = nwSeries[nwSeries.length - 1]?.net_worth ?? 0;
    const nwDelta = nwLast - nwFirst;
    const nwDeltaPct = nwFirst > 0 ? Math.round((100 * nwDelta) / nwFirst) : null;

    function pickNwFromClientX(el: SVGSVGElement, clientX: number) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return;
        const svgX = ((clientX - rect.left) / rect.width) * chartW;
        let best = 0;
        let bestDist = Infinity;
        nwSeries.forEach((p, i) => {
            const d = Math.abs(nwX(p.month, i) - svgX);
            if (d < bestDist) {
                bestDist = d;
                best = i;
            }
        });
        setNwIdx(best);
    }

    function onNwPointerDown(e: PointerEvent<SVGSVGElement>) {
        nwDrag.current = { x: e.clientX, y: e.clientY, locked: e.pointerType === "mouse" };
        pickNwFromClientX(e.currentTarget, e.clientX);
    }

    function onNwPointerMove(e: PointerEvent<SVGSVGElement>) {
        if (!nwDrag.current && e.pointerType !== "mouse") return;
        if (nwDrag.current && !nwDrag.current.locked) {
            const dx = Math.abs(e.clientX - nwDrag.current.x);
            const dy = Math.abs(e.clientY - nwDrag.current.y);
            if (dx < 6 && dy < 6) return;
            if (dy > dx) {
                nwDrag.current = null;
                return;
            }
            nwDrag.current.locked = true;
        }
        pickNwFromClientX(e.currentTarget, e.clientX);
    }

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Pertumbuhan Kekayaan Bersih</h2>
                    <small className="muted">
                        {nwSeries.length > 1 && nwDelta !== 0
                            ? `${nwDelta > 0 ? "+" : "−"}${fmtBalance(Math.abs(nwDelta))}${nwDeltaPct !== null ? (hideBalances ? " (••%)" : ` (${nwDeltaPct > 0 ? "+" : ""}${nwDeltaPct}%)`) : ""} selama periode · ketuk titik untuk rincian`
                            : "Gabungan Kas Likuid + Nilai Pasar Aset pada akhir tiap siklus."}
                    </small>
                </div>
                <strong>{fmtBalance(nwLast)}</strong>
            </div>
            {activeNw && (
                <div className="trend-selected-strip">
                    <strong>{shortMonthLabel(activeNw.month)}</strong>
                    <span>Kas likuid {fmtBalance(activeNw.liquid_balance)}</span>
                    <span>Aset {fmtBalance(activeNw.asset_balance)}</span>
                    <span>
                        Total <b>{fmtBalance(activeNw.net_worth)}</b>
                    </span>
                </div>
            )}
            <div className="trend-svg-wrap">
                <svg
                    viewBox={`0 0 ${chartW} 140`}
                    className="trend-svg"
                    style={{ touchAction: "pan-y" }}
                    role="img"
                    aria-label="Grafik kekayaan bersih"
                    onPointerDown={onNwPointerDown}
                    onPointerMove={onNwPointerMove}
                    onPointerUp={() => {
                        nwDrag.current = null;
                    }}
                >
                    <polyline fill="none" points={nwPoints} className="trend-nw-line" />
                    {nwSeries.map((p, i) => {
                        const x = nwX(p.month, i);
                        const y = 18 + ((nwMax - p.net_worth) / nwSpan) * 96;
                        const isSel = i === activeNwIdx;
                        return (
                            <g key={p.month} onClick={() => setNwIdx(i)} style={{ cursor: "pointer" }}>
                                <circle cx={x} cy={y} r={isSel ? 5.5 : 3.5} className="trend-nw-dot" />
                                <text x={x} y={132} textAnchor="middle" className="trend-label">
                                    {shortMonthLabel(p.month)}
                                </text>
                            </g>
                        );
                    })}
                </svg>
            </div>
        </section>
    );
}
