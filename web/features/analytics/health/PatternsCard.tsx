"use client";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { money } from "../../../lib/domain";
import { type HealthPatterns, shortDate } from "../../../lib/health";
import { SmallLeaksSheet } from "./SmallLeaksSheet";

/** Spending behaviour: small leaks (clickable sheet), weekend/weekday, payday spike, creep, subscriptions & anomalies (open TxDetail). */
export function PatternsCard({
    patterns: p,
    onOpenTxId,
}: {
    patterns: HealthPatterns;
    onOpenTxId?: (txId: string) => void;
}) {
    const [leaksOpen, setLeaksOpen] = useState(false);
    const creep = p.lifestyle_creep;
    const leaksCycles = p.small_leaks.cycles || 4;
    const facts: { key: string; label: string; value: string; note: string; flag: boolean; clickable?: boolean }[] = [
        {
            key: "leaks",
            label: `Belanja kecil ≤ ${money(p.small_leaks.threshold)}`,
            value: `${money(p.small_leaks.monthly_average)}/bln`,
            note: `${p.small_leaks.count} transaksi · ${p.small_leaks.share_percent}% dari belanja ${leaksCycles} siklus`,
            flag: p.small_leaks.share_percent >= 15,
            clickable: p.small_leaks.count > 0,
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
                {facts.map(f =>
                    f.clickable ? (
                        <button
                            key={f.key}
                            type="button"
                            className="health-ratio health-ratio-btn"
                            onClick={() => setLeaksOpen(true)}
                        >
                            <small className="muted">
                                {f.label} <ChevronRight size={12} style={{ verticalAlign: "-1px" }} />
                            </small>
                            <strong className={`tabular ${f.flag ? "warn" : ""}`}>{f.value}</strong>
                            <small className="muted health-ratio-hint">{f.note}</small>
                        </button>
                    ) : (
                        <div key={f.key} className="health-ratio">
                            <small className="muted">{f.label}</small>
                            <strong className={`tabular ${f.flag ? "warn" : ""}`}>{f.value}</strong>
                            <small className="muted health-ratio-hint">{f.note}</small>
                        </div>
                    ),
                )}
            </div>

            {p.subscriptions.length > 0 && (
                <>
                    <h3 className="health-subhead">Pengeluaran rutin yang belum jadi tagihan</h3>
                    <div className="flat-list">
                        {p.subscriptions.map(s => (
                            <button
                                key={s.last_transaction_id}
                                type="button"
                                className="flat-row health-action-row"
                                onClick={() => onOpenTxId?.(s.last_transaction_id)}
                            >
                                <span>
                                    {s.name}
                                    <small className="muted health-sub">
                                        {s.category_name} · {s.occurrences}x · terakhir {shortDate(s.last_date)}
                                    </small>
                                </span>
                                <span className="health-row-cta tabular">
                                    {money(s.amount)}/bln <ChevronRight size={14} />
                                </span>
                            </button>
                        ))}
                    </div>
                </>
            )}

            {p.anomalies.length > 0 && (
                <>
                    <h3 className="health-subhead">Transaksi tidak biasa siklus ini</h3>
                    <div className="flat-list">
                        {p.anomalies.map(a => (
                            <button
                                key={a.transaction_id}
                                type="button"
                                className="flat-row health-action-row"
                                onClick={() => onOpenTxId?.(a.transaction_id)}
                            >
                                <span>
                                    {a.name}
                                    <small className="muted health-sub">
                                        {a.category_name} · {shortDate(a.date)} · biasanya {money(a.typical_amount)}
                                    </small>
                                </span>
                                <span className="health-row-cta tabular expense-amt">
                                    {money(a.amount)} <small className="muted">({a.multiple}x)</small>{" "}
                                    <ChevronRight size={14} />
                                </span>
                            </button>
                        ))}
                    </div>
                </>
            )}

            {leaksOpen && (
                <SmallLeaksSheet
                    leaks={p.small_leaks}
                    onClose={() => setLeaksOpen(false)}
                    onOpenTxId={txId => onOpenTxId?.(txId)}
                />
            )}
        </section>
    );
}
