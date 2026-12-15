"use client";
import { ArrowRight } from "lucide-react";
import { budgetBarClass, budgetTone } from "../../lib/budgetTone";
import { type Data, money, shortDate } from "../../lib/domain";
import { dueLabel } from "../bills/billGroups";

const TONE_RANK = { over: 0, warn: 1, ok: 2, muted: 3 } as const;

/**
 * Beranda right column (desktop >= 1080px only, hidden by CSS below that): bills due within 7 days and the
 * three most critical budgets. On smaller screens the single reminder card (§3.7) covers due bills.
 */
export function DashboardAside({ data, onNavigate }: { data: Data; onNavigate: (page: string) => void }) {
    const due = (data.recurring_bills || [])
        .filter(b => b.active && b.status !== "completed" && b.status !== "paused" && b.days_until_due <= 7)
        .sort((a, b) => a.days_until_due - b.days_until_due);
    const shownBills = due.slice(0, 4);
    const dueTotal = due.reduce((s, b) => s + b.amount, 0);

    const budgets = (data.budgets || [])
        .filter(b => budgetTone(b) !== "muted" && b.amount > 0)
        .sort((a, b) => TONE_RANK[budgetTone(a)] - TONE_RANK[budgetTone(b)] || b.percent - a.percent)
        .slice(0, 3);

    return (
        <aside className="dashboard-aside" aria-label="Ringkasan minggu ini">
            <section className="card aside-card">
                <div className="section-title">
                    <h2>Jatuh tempo 7 hari</h2>
                    <button type="button" className="text-btn" onClick={() => onNavigate("bills")}>
                        Tagihan <ArrowRight size={15} />
                    </button>
                </div>
                {shownBills.length ? (
                    <>
                        <ul className="aside-list">
                            {shownBills.map(b => (
                                <li key={b.id}>
                                    <button type="button" className="aside-row-btn" onClick={() => onNavigate("bills")}>
                                        <span className="aside-row-main">
                                            <strong>{b.name}</strong>
                                            <small className={b.days_until_due < 0 ? "is-late" : undefined}>
                                                {dueLabel(b, shortDate)}
                                            </small>
                                        </span>
                                        <span className="aside-amt">{money(b.amount)}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                        <p className="aside-foot">
                            {due.length > shownBills.length ? `${due.length} tagihan, total ` : "Total "}
                            {money(dueTotal)}
                        </p>
                    </>
                ) : (
                    <p className="aside-empty">Tidak ada tagihan jatuh tempo minggu ini.</p>
                )}
            </section>

            <section className="card aside-card">
                <div className="section-title">
                    <h2>Anggaran rawan</h2>
                    <button type="button" className="text-btn" onClick={() => onNavigate("budgets")}>
                        Anggaran <ArrowRight size={15} />
                    </button>
                </div>
                {budgets.length ? (
                    <ul className="aside-list">
                        {budgets.map(b => {
                            const left = b.remaining;
                            return (
                                <li key={b.id} className="aside-budget">
                                    <button type="button" className="aside-row-btn" onClick={() => onNavigate("budgets")}>
                                        <span className="aside-row-main">
                                            <strong>{b.category_name}</strong>
                                            <small className={left < 0 ? "is-late" : undefined}>
                                                {left < 0 ? `Lewat ${money(-left)}` : `Sisa ${money(left)}`}
                                            </small>
                                        </span>
                                        <span className="bar-track" role="img" aria-label={`${b.percent}% terpakai`}>
                                            <span
                                                className={`bar ${budgetBarClass(b)}`}
                                                style={{ width: `${Math.min(100, Math.max(2, b.percent))}%` }}
                                            />
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <p className="aside-empty">Belum ada anggaran aktif di siklus ini.</p>
                )}
            </section>
        </aside>
    );
}
