"use client";
import { useMemo } from "react";
import { compactMoney, money } from "../../lib/domain";

export type DailyPoint = {
    label: string;
    fullLabel: string;
    expense: number;
};

/** Build cumulative daily expense curve so big salary income NEVER flattens daily spending charts. */
export function buildCumulativeSpending(dailySeries: DailyPoint[]): { label: string; fullLabel: string; cumulative: number }[] {
    let running = 0;
    return dailySeries.map(d => {
        running += Math.max(0, d.expense);
        return { label: d.label, fullLabel: d.fullLabel, cumulative: running };
    });
}

export function SpendingPaceChart({
    dailySeries,
    referenceTotal,
    referenceLabel,
}: {
    dailySeries: DailyPoint[];
    referenceTotal: number;
    referenceLabel: string;
}) {
    const points = useMemo(() => buildCumulativeSpending(dailySeries), [dailySeries]);
    const finalSpent = points.length ? points[points.length - 1].cumulative : 0;
    const maxY = Math.max(1, finalSpent, referenceTotal);

    const w = 640;
    const h = 190;
    const padL = 12;
    const padR = 12;
    const padT = 18;
    const padB = 26;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;
    const n = Math.max(2, points.length);

    const coords = points.map((p, idx) => {
        const x = padL + (idx / (n - 1)) * innerW;
        const y = padT + innerH - (p.cumulative / maxY) * innerH;
        return { x, y, ...p };
    });

    const linePath = coords.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
    const areaPath = coords.length
        ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`
        : "";

    const refStartY = padT + innerH;
    const refEndY = padT + innerH - (Math.max(0, referenceTotal) / maxY) * innerH;
    const isOverRef = referenceTotal > 0 && finalSpent > referenceTotal;

    return (
        <section className="card">
            <div className="section-title" style={{ marginBottom: 10 }}>
                <div>
                    <h2>Laju Pengeluaran Kumulatif</h2>
                    <small className="muted">
                        Akumulasi belanja <b>{money(finalSpent)}</b>
                        {referenceTotal > 0 ? ` vs patokan ${referenceLabel} (${compactMoney(referenceTotal)})` : ""}
                    </small>
                </div>
            </div>

            <svg viewBox={`0 0 ${w} ${h}`} className="pace-svg" role="img" aria-label="Grafik laju pengeluaran kumulatif">
                <defs>
                    <linearGradient id="paceFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={isOverRef ? "var(--expense-fg)" : "var(--pine)"} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={isOverRef ? "var(--expense-fg)" : "var(--pine)"} stopOpacity="0.01" />
                    </linearGradient>
                </defs>

                {/* Subtle horizontal guides */}
                {[0.25, 0.5, 0.75, 1].map(frac => {
                    const y = padT + innerH * (1 - frac);
                    return (
                        <line
                            key={frac}
                            x1={padL}
                            y1={y}
                            x2={w - padR}
                            y2={y}
                            stroke="var(--line)"
                            strokeWidth="1"
                        />
                    );
                })}

                {/* Ideal reference pace dashed line */}
                {referenceTotal > 0 && (
                    <line
                        x1={padL}
                        y1={refStartY}
                        x2={w - padR}
                        y2={refEndY}
                        stroke="var(--brass)"
                        strokeWidth="2"
                        strokeDasharray="5 5"
                    />
                )}

                {areaPath && <path d={areaPath} fill="url(#paceFill)" />}
                {linePath && (
                    <path
                        d={linePath}
                        fill="none"
                        stroke={isOverRef ? "var(--expense-fg)" : "var(--pine)"}
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                )}

                {coords.length > 0 && (
                    <circle
                        cx={coords[coords.length - 1].x}
                        cy={coords[coords.length - 1].y}
                        r="4.5"
                        fill={isOverRef ? "var(--expense-fg)" : "var(--pine)"}
                        stroke="var(--paper)"
                        strokeWidth="2"
                    />
                )}

                {/* Start, mid, end day labels */}
                {coords.length > 0 && (
                    <>
                        <text x={padL} y={h - 6} fontSize="11" fill="var(--muted)">
                            {coords[0].label}
                        </text>
                        <text x={w / 2} y={h - 6} fontSize="11" fill="var(--muted)" textAnchor="middle">
                            {coords[Math.floor(coords.length / 2)]?.label}
                        </text>
                        <text x={w - padR} y={h - 6} fontSize="11" fill="var(--muted)" textAnchor="end">
                            {coords[coords.length - 1].label}
                        </text>
                    </>
                )}
            </svg>
        </section>
    );
}
