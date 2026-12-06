"use client";
import { money } from "../../../lib/domain";
import { type HealthBills, shortDate } from "../../../lib/health";

/** Total obligations per month, outstanding installments and the next 30 days of due dates. */
export function BillsOverviewCard({ bills: b }: { bills: HealthBills }) {
    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Kewajiban tagihan</h2>
                    <small className="muted">{b.active_count} tagihan & cicilan aktif</small>
                </div>
            </div>
            {b.active_count === 0 ? (
                <p className="muted">Belum ada tagihan rutin. Tambahkan di menu Dompet → Tagihan.</p>
            ) : (
                <>
                    <div className="health-kv-row">
                        <span>
                            <small className="muted">Total per bulan</small>
                            <strong className="tabular">{money(b.monthly_total)}</strong>
                        </span>
                        <span>
                            <small className="muted">Sisa utang cicilan</small>
                            <strong className="tabular">{money(b.installment_outstanding)}</strong>
                        </span>
                    </div>
                    {b.yearly_sinking_monthly > 0 && (
                        <small className="muted">
                            Sisihkan {money(b.yearly_sinking_monthly)}/bulan untuk tagihan tahunan.
                        </small>
                    )}
                    {b.installment_payoffs.length > 0 && (
                        <div className="flat-list">
                            {b.installment_payoffs.map(p => (
                                <div key={p.bill_id} className="flat-row health-wf-row">
                                    <span>
                                        {p.name}
                                        <small className="muted health-sub">
                                            {p.remaining_installments}x lagi · lunas {shortDate(p.payoff_date, true)}
                                        </small>
                                    </span>
                                    <span className="tabular">{money(p.remaining_amount)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                    <h3 className="health-subhead">
                        30 hari ke depan · {money(b.upcoming_30d_total)}
                    </h3>
                    <div className="flat-list">
                        {b.upcoming_30d.length === 0 && <small className="muted">Tidak ada jatuh tempo.</small>}
                        {b.upcoming_30d.slice(0, 8).map(o => (
                            <div key={`${o.bill_id}-${o.date}`} className="flat-row health-wf-row">
                                <span>
                                    <span className={`health-date ${o.overdue ? "expense-amt" : ""}`}>
                                        {o.overdue ? "Terlewat" : shortDate(o.date)}
                                    </span>
                                    {o.name}
                                </span>
                                <span className="tabular">{money(o.amount)}</span>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </section>
    );
}
