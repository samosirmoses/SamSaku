"use client";
import { usePrivacy } from "../../../hooks/usePrivacy";
import { money } from "../../../lib/domain";
import { type HealthForecast, shortDate } from "../../../lib/health";

const W = 360;
const H = 130;
const PAD_X = 12;
const PLOT_TOP = 14;
const PLOT_H = 104;

/** 30-day liquid balance projection: average daily spend, scheduled bills and the usual payday. */
export function ForecastCard({ forecast: f }: { forecast: HealthForecast }) {
    const { fmtBalance } = usePrivacy();
    const points = [{ date: "", balance: f.start_balance, income: 0, bills: 0 }, ...f.series];
    const values = points.map(p => p.balance);
    const minV = Math.min(...values);
    const hi = Math.max(1, ...values);
    // Zoom into the range so small daily changes stay readable; include zero only when the balance gets close to it.
    const lo = minV <= 0 ? minV : Math.max(0, minV - Math.max(1, hi - minV) * 0.6);
    const span = Math.max(1, hi - lo);
    const x = (i: number) => PAD_X + (i * (W - 2 * PAD_X)) / Math.max(1, points.length - 1);
    const y = (v: number) => PLOT_TOP + ((hi - v) / span) * PLOT_H;
    const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join(" ");
    const zeroY = y(0);
    const minIdx = values.indexOf(Math.min(...values));
    const events = f.series
        .map((p, i) => ({ ...p, idx: i + 1 }))
        .filter(p => p.income > 0 || p.bills > 0);

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Proyeksi saldo 30 hari</h2>
                    <small className="muted">
                        Laju belanja rata-rata {money(f.avg_daily_spend)}/hari, tagihan terjadwal
                        {f.payday_day ? `, dan gajian sekitar tanggal ${f.payday_day}` : ""}.
                    </small>
                </div>
                <strong className="tabular">{fmtBalance(f.end_balance)}</strong>
            </div>

            <div className="health-forecast-plot">
                <svg
                    viewBox={`0 0 ${W} ${H}`}
                    preserveAspectRatio="none"
                    className="health-forecast-svg"
                    role="img"
                    aria-label="Grafik proyeksi saldo kas"
                >
                    {lo < 0 && <line x1={PAD_X} x2={W - PAD_X} y1={zeroY} y2={zeroY} className="health-zero-line" />}
                    <polyline fill="none" points={line} className="health-forecast-line" />
                </svg>
                {events.map(e => (
                    <span
                        key={e.date}
                        className={`health-ev ${e.income > 0 ? "health-ev-income" : "health-ev-bill"}`}
                        style={{ left: `${(100 * x(e.idx)) / W}%`, top: `${(100 * y(e.balance)) / H}%` }}
                        title={`${shortDate(e.date)}: ${e.income > 0 ? `gajian +${money(e.income)}` : ""}${
                            e.bills > 0 ? ` tagihan −${money(e.bills)}` : ""
                        }`}
                    />
                ))}
                {minIdx > 0 && (
                    <span
                        className="health-ev health-ev-min"
                        style={{ left: `${(100 * x(minIdx)) / W}%`, top: `${(100 * y(values[minIdx])) / H}%` }}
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
