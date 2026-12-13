"use client";
import { useId, useRef, useState, type PointerEvent } from "react";
import { curveMonotoneX } from "@visx/curve";
import { scalePoint, scaleLinear } from "@visx/scale";
import { AreaClosed, LinePath } from "@visx/shape";
import { CHART_SERIES, ChartBox, GridRows, tickMoney } from "../../components/charts/chartKit";
import { useChartWidth } from "../../components/charts/useChartWidth";
import { usePrivacy } from "../../hooks/usePrivacy";
import type { TrendsData } from "../../lib/domain";
import { shortMonthLabel } from "../../lib/trendHighlights";

const HEIGHT = 190;
const M = { top: 14, right: 14, bottom: 26, left: 44 };
const INK = CHART_SERIES[0];

type NwPoint = TrendsData["net_worth_series"][number];

/** Kekayaan bersih per akhir siklus (visx): area + garis, garis bidik mengikuti jari atau mouse. */
export function NetWorthTrendCard({ nwSeries }: { nwSeries: TrendsData["net_worth_series"] }) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const { ref, width } = useChartWidth();
    const [nwIdx, setNwIdx] = useState<number>(-1);
    const drag = useRef<{ x: number; y: number; locked: boolean } | null>(null);
    const gradId = useId().replace(/:/g, "");

    const values = nwSeries.map(p => p.net_worth);
    if (nwSeries.length === 0 || !values.some(v => v !== 0)) return null;

    const innerW = Math.max(0, width - M.left - M.right);
    const innerH = HEIGHT - M.top - M.bottom;
    const x = scalePoint<string>({ domain: nwSeries.map(p => p.month), range: [0, innerW], padding: 0.3 });
    const y = scaleLinear<number>({ domain: [Math.min(0, ...values), Math.max(1, ...values)], range: [innerH, 0], nice: 3 });
    const px = (p: NwPoint) => x(p.month) ?? 0;
    const py = (p: NwPoint) => y(p.net_worth);

    const activeIdx = nwIdx >= 0 && nwIdx < nwSeries.length ? nwIdx : nwSeries.length - 1;
    const active = nwSeries[activeIdx];
    const first = nwSeries[0]?.net_worth ?? 0;
    const last = nwSeries[nwSeries.length - 1]?.net_worth ?? 0;
    const delta = last - first;
    const deltaPct = first > 0 ? Math.round((100 * delta) / first) : null;
    const step = nwSeries.length > 1 ? innerW / nwSeries.length : innerW;
    const labelEvery = step < 40 ? 2 : 1;

    function pick(el: SVGSVGElement, clientX: number) {
        const rect = el.getBoundingClientRect();
        const rel = clientX - rect.left - M.left;
        let best = 0;
        let bestDist = Infinity;
        nwSeries.forEach((p, i) => {
            const d = Math.abs(px(p) - rel);
            if (d < bestDist) {
                bestDist = d;
                best = i;
            }
        });
        setNwIdx(best);
    }

    function onPointerMove(e: PointerEvent<SVGSVGElement>) {
        if (!drag.current && e.pointerType !== "mouse") return;
        if (drag.current && !drag.current.locked) {
            const dx = Math.abs(e.clientX - drag.current.x);
            const dy = Math.abs(e.clientY - drag.current.y);
            if (dx < 6 && dy < 6) return;
            if (dy > dx) {
                drag.current = null;
                return;
            }
            drag.current.locked = true;
        }
        pick(e.currentTarget, e.clientX);
    }

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Pertumbuhan Kekayaan Bersih</h2>
                    <small className="muted">
                        {nwSeries.length > 1 && delta !== 0
                            ? `${delta > 0 ? "+" : "−"}${fmtBalance(Math.abs(delta))}${deltaPct !== null ? (hideBalances ? " (••%)" : ` (${deltaPct > 0 ? "+" : ""}${deltaPct}%)`) : ""} selama periode`
                            : "Kas likuid ditambah nilai pasar aset di akhir tiap siklus."}
                    </small>
                </div>
                <strong>{fmtBalance(last)}</strong>
            </div>
            {active && (
                <div className="trend-selected-strip">
                    <strong>{shortMonthLabel(active.month)}</strong>
                    <span>Kas likuid {fmtBalance(active.liquid_balance)}</span>
                    <span>Aset {fmtBalance(active.asset_balance)}</span>
                    <span>
                        Total <b>{fmtBalance(active.net_worth)}</b>
                    </span>
                </div>
            )}
            <ChartBox boxRef={ref} height={HEIGHT}>
                {width > 0 && (
                    <svg
                        width={width}
                        height={HEIGHT}
                        role="img"
                        aria-label="Grafik kekayaan bersih per siklus"
                        style={{ touchAction: "pan-y" }}
                        onPointerDown={e => {
                            drag.current = { x: e.clientX, y: e.clientY, locked: e.pointerType === "mouse" };
                            pick(e.currentTarget, e.clientX);
                        }}
                        onPointerMove={onPointerMove}
                        onPointerUp={() => {
                            drag.current = null;
                        }}
                    >
                        <defs>
                            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={INK} stopOpacity="0.22" />
                                <stop offset="100%" stopColor={INK} stopOpacity="0" />
                            </linearGradient>
                        </defs>
                        <g transform={`translate(${M.left},${M.top})`}>
                            <GridRows ticks={y.ticks(3)} y={v => y(v)} left={0} right={innerW} format={v => (hideBalances ? "••" : tickMoney(v))} />
                            <AreaClosed data={nwSeries} x={px} y={py} yScale={y} curve={curveMonotoneX} fill={`url(#${gradId})`} className="chart-fill-in" />
                            <LinePath data={nwSeries} x={px} y={py} curve={curveMonotoneX} stroke={INK} strokeWidth={2} strokeLinecap="round" pathLength={1} className="chart-draw" />
                            {active && (
                                <g className="chart-crosshair" aria-hidden="true">
                                    <line x1={px(active)} x2={px(active)} y1={0} y2={innerH} />
                                    <circle cx={px(active)} cy={py(active)} r={5} fill={INK} className="chart-dot" />
                                </g>
                            )}
                            {nwSeries.map((p, i) =>
                                i % labelEvery === (nwSeries.length - 1) % labelEvery ? (
                                    <text key={p.month} x={px(p)} y={innerH + 18} textAnchor="middle" className={`chart-x-label${i === activeIdx ? " is-active" : ""}`}>
                                        {shortMonthLabel(p.month)}
                                    </text>
                                ) : null,
                            )}
                        </g>
                    </svg>
                )}
            </ChartBox>
        </section>
    );
}
