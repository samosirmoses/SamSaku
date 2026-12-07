"use client";
import { useRef, useState, type PointerEvent } from "react";
import { usePrivacy } from "../../../hooks/usePrivacy";
import { money } from "../../../lib/domain";
import { type HealthForecast, shortDate } from "../../../lib/health";

const W = 360;
const H = 130;
const PAD_X = 12;
const PLOT_TOP = 14;
const PLOT_H = 104;

/** 30-day liquid balance projection with touch/pointer scrubbing (`touch-action: pan-y`). */
export function ForecastCard({ forecast: f }: { forecast: HealthForecast }) {
    const { fmtBalance } = usePrivacy();
    const [scrubIdx, setScrubIdx] = useState<number | null>(null);
    const drag = useRef<{ x: number; y: number; locked: boolean } | null>(null);

    const points = [{ date: "", balance: f.start_balance, income: 0, bills: 0 }, ...f.series];
    const values = points.map(p => p.balance);
    const minV = Math.min(...values);
    const hi = Math.max(1, ...values);
    const lo = minV <= 0 ? minV : Math.max(0, minV - Math.max(1, hi - minV) * 0.6);
    const span = Math.max(1, hi - lo);
    const x = (i: number) => PAD_X + (i * (W - 2 * PAD_X)) / Math.max(1, points.length - 1);
    const y = (v: number) => PLOT_TOP + ((hi - v) / span) * PLOT_H;
    const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join(" ");
    const zeroY = y(0);
    const minIdx = values.indexOf(Math.min(...values));
    const events = f.series.map((p, i) => ({ ...p, idx: i + 1 })).filter(p => p.income > 0 || p.bills > 0);

    function idxFromClientX(el: SVGSVGElement, clientX: number): number {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return 0;
        const relX = ((clientX - rect.left) / rect.width) * W;
        const ratio = Math.max(0, Math.min(1, (relX - PAD_X) / (W - 2 * PAD_X)));
        return Math.round(ratio * Math.max(0, points.length - 1));
    }

    function onPointerDown(e: PointerEvent<SVGSVGElement>) {
        drag.current = { x: e.clientX, y: e.clientY, locked: e.pointerType === "mouse" };
        setScrubIdx(idxFromClientX(e.currentTarget, e.clientX));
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
        setScrubIdx(idxFromClientX(e.currentTarget, e.clientX));
    }

    const active = scrubIdx !== null && points[scrubIdx] ? points[scrubIdx] : null;

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Proyeksi saldo 30 hari</h2>
                    <small className="muted">
                        {active ? (
                            <>
                                <b>{active.date ? shortDate(active.date) : "Hari ini"}</b> · Saldo{" "}
                                {fmtBalance(active.balance)}
                                {active.income > 0 ? ` · Gajian +${money(active.income)}` : ""}
                                {active.bills > 0 ? ` · Tagihan −${money(active.bills)}` : ""}
                            </>
                        ) : (
                            <>
                                Laju belanja rata-rata {money(f.avg_daily_spend)}/hari, tagihan terjadwal
                                {f.payday_day ? `, dan gajian sekitar tanggal ${f.payday_day}` : ""}.
                            </>
                        )}
                    </small>
                </div>
                <strong className="tabular">{fmtBalance(active ? active.balance : f.end_balance)}</strong>
            </div>

            <div className="health-forecast-plot">
                <svg
                    viewBox={`0 0 ${W} ${H}`}
                    preserveAspectRatio="none"
                    className="health-forecast-svg"
                    style={{ touchAction: "pan-y" }}
                    role="img"
                    aria-label="Grafik proyeksi saldo kas"
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={() => {
                        drag.current = null;
                    }}
                    onPointerLeave={() => {
                        drag.current = null;
                        setScrubIdx(null);
                    }}
                >
                    {lo < 0 && <line x1={PAD_X} x2={W - PAD_X} y1={zeroY} y2={zeroY} className="health-zero-line" />}
                    <polyline fill="none" points={line} className="health-forecast-line" />
                    {scrubIdx !== null && (
                        <line
                            x1={x(scrubIdx)}
                            x2={x(scrubIdx)}
                            y1={PLOT_TOP}
                            y2={PLOT_TOP + PLOT_H}
                            stroke="var(--ink)"
                            strokeWidth="1"
                            strokeDasharray="2 3"
                            opacity="0.45"
                        />
                    )}
                </svg>
                {events.map(e => (
                    <span
                        key={e.date}
                        className={`health-ev ${e.income > 0 ? "health-ev-income" : "health-ev-bill"}`}
                        style={{ left: `${(100 * x(e.idx)) / W}%`, top: `${(100 * y(e.balance)) / H}%` }}
                        onClick={() => setScrubIdx(e.idx)}
                    />
                ))}
                {minIdx > 0 && (
                    <span
                        className="health-ev health-ev-min"
                        style={{ left: `${(100 * x(minIdx)) / W}%`, top: `${(100 * y(values[minIdx])) / H}%` }}
                        onClick={() => setScrubIdx(minIdx)}
                    />
                )}
            </div>
            <div className="health-forecast-axis">
                <span>Hari ini</span>
                <span>{shortDate(f.series[f.series.length - 1]?.date || "")}</span>
            </div>

            <div className="health-kv-row">
                <span>
                    <small className="muted">Titik terendah</small>
                    <strong className="tabular">{fmtBalance(f.min_balance)}</strong>
                    <small className="muted">{f.min_date === f.series[0]?.date ? "" : shortDate(f.min_date)}</small>
                </span>
                <span>
                    <small className="muted">Status</small>
                    <strong className={f.first_negative_date ? "expense-amt" : "income"}>
                        {f.first_negative_date ? `Minus mulai ${shortDate(f.first_negative_date)}` : "Aman 30 hari"}
                    </strong>
                </span>
            </div>
        </section>
    );
}
