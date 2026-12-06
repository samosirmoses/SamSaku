"use client";
import { money } from "../../../lib/domain";
import { type HealthPatterns, shortDate } from "../../../lib/health";

/** Spending behaviour: small leaks, weekend vs weekday, payday spike, lifestyle creep, subscriptions, anomalies. */
export function PatternsCard({ patterns: p }: { patterns: HealthPatterns }) {
    const creep = p.lifestyle_creep;
    const facts: { key: string; label: string; value: string; note: string; flag: boolean }[] = [
        {
            key: "leaks",
            label: `Belanja kecil ≤ ${money(p.small_leaks.threshold)}`,
            value: `${money(p.small_leaks.monthly_average)}/bln`,
            note: `${p.small_leaks.count} transaksi · ${p.small_leaks.share_percent}% dari belanja 4 siklus`,
            flag: p.small_leaks.share_percent >= 15,
        },
        {
            key: "weekend",
            label: "Akhir pekan vs hari kerja",
            value: p.weekday.weekend_ratio !== null ? `${p.weekday.weekend_ratio}x` : "—",
            note: `${money(p.weekday.avg_weekend_daily)}/hari vs ${money(p.weekday.avg_weekday_daily)}/hari`,
            flag: (p.weekday.weekend_ratio ?? 0) >= 1.5,
        },
        {
            key: "payday",
            label: "7 hari setelah gajian",
            value: p.payday.spike_ratio !== null ? `${p.payday.spike_ratio}x` : "—",
            note: p.payday.payday_day
                ? `${money(p.payday.post_payday_7d_avg)} vs minggu biasa ${money(p.payday.avg_7d)}`
                : "Belum ada pemasukan untuk dibandingkan",
            flag: (p.payday.spike_ratio ?? 0) >= 1.5,
        },
        {
            key: "creep",
            label: "Kenaikan gaya hidup (3 vs 3 siklus)",
            value: creep.available
                ? `${creep.expense_growth_percent > 0 ? "+" : ""}${creep.expense_growth_percent}%`
                : "—",
            note: creep.available
                ? `Pemasukan ${creep.income_growth_percent === null ? "—" : `${creep.income_growth_percent > 0 ? "+" : ""}${creep.income_growth_percent}%`} pada periode yang sama`
                : "Butuh 6 siklus data",
            flag: creep.available && creep.creeping,
        },
    ];

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Pola belanja</h2>
                    <small className="muted">Kebiasaan yang sering tidak terasa, dari 4–6 siklus terakhir</small>
                </div>
            </div>

            <div className="health-ratio-grid">
                {facts.map(f => (
                    <div key={f.key} className="health-ratio">
                        <small className="muted">{f.label}</small>
                        <strong className={`tabular ${f.flag ? "warn" : ""}`}>{f.value}</strong>
                        <small className="muted health-ratio-hint">{f.note}</small>
                    </div>
                ))}
            </div>

            {p.subscriptions.length > 0 && (
                <>
                    <h3 className="health-subhead">Pengeluaran rutin yang belum jadi tagihan</h3>
                    <div className="flat-list">
                        {p.subscriptions.map(s => (
                            <div key={s.last_transaction_id} className="flat-row health-wf-row">
                                <span>
                                    {s.name}
                                    <small className="muted health-sub">
                                        {s.category_name} · {s.occurrences}x · terakhir {shortDate(s.last_date)}
                                    </small>
                                </span>
                                <span className="tabular">{money(s.amount)}/bln</span>
                            </div>
                        ))}
                    </div>
                </>
            )}

            {p.anomalies.length > 0 && (
                <>
                    <h3 className="health-subhead">Transaksi tidak biasa siklus ini</h3>
                    <div className="flat-list">
                        {p.anomalies.map(a => (
                            <div key={a.transaction_id} className="flat-row health-wf-row">
                                <span>
                                    {a.name}
                                    <small className="muted health-sub">
                                        {a.category_name} · {shortDate(a.date)} · biasanya {money(a.typical_amount)}
                                    </small>
                                </span>
                                <span className="tabular expense-amt">
                                    {money(a.amount)} <small className="muted">({a.multiple}x)</small>
                                </span>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </section>
    );
}
