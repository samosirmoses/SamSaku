"use client";
import { money } from "../../../lib/domain";
import { type HealthBudgetWatch, shortDate } from "../../../lib/health";

const STATE: Record<HealthBudgetWatch["state"], { label: (b: HealthBudgetWatch) => string; cls: string }> = {
    over: { label: b => `Lewat ${money(-b.remaining)}`, cls: "expense-amt" },
    will_overrun: { label: b => `Habis ±${shortDate(b.overrun_date || "")}`, cls: "warn" },
    ok: { label: b => `Aman · ${money(b.daily_allowance)}/hari`, cls: "income" },
};

/** Per-category budgets: when each will run out at the current pace, and how often it went over before. */
export function BudgetWatchCard({ budgets }: { budgets: HealthBudgetWatch[] }) {
    const top = budgets.filter(b => !b.covered_by_parent);
    const nested = budgets.filter(b => b.covered_by_parent);
    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Jaga anggaran per kategori</h2>
                    <small className="muted">Perkiraan memakai laju belanja siklus ini</small>
                </div>
            </div>
            {budgets.length === 0 ? (
                <p className="muted">Belum ada anggaran. Atur di menu Anggaran agar tiap kategori bisa dipantau.</p>
            ) : (
                <div className="flat-list">
                    {[...top, ...nested].map(b => {
                        const st = STATE[b.state];
                        const pct = Math.min(100, b.amount > 0 ? Math.round((100 * b.spent) / b.amount) : 0);
                        return (
                            <div key={b.category_id} className="flat-row health-goal">
                                <div className="health-wf-row">
                                    <strong>
                                        {b.covered_by_parent && <span className="muted">↳ </span>}
                                        {b.category_name}
                                    </strong>
                                    <span className={`health-goal-status ${st.cls}`}>{st.label(b)}</span>
                                </div>
                                <div className={`health-progress state-${b.state}`} aria-hidden="true">
                                    <span style={{ width: `${pct}%` }} />
                                </div>
                                <small className="muted">
                                    {money(b.spent)} dari {money(b.amount)}
                                    {b.state !== "over" && b.projected > b.amount
                                        ? ` · akhir siklus ±${money(b.projected)}`
                                        : ""}
                                    {b.history_cycles > 0
                                        ? ` · terlewati ${b.history_over_count}/${b.history_cycles} siklus terakhir`
                                        : ""}
                                </small>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
