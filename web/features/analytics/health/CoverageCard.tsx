"use client";
import { money } from "../../../lib/domain";
import { COVERAGE_INCOME_BASIS, COVERAGE_STATUS, type HealthCoverage } from "../../../lib/health";

/** "Rencana vs Pemasukan": compares planned income against monthly bills, budgets, and goal contributions. */
export function CoverageCard({
    coverage: c,
    onNav,
}: {
    coverage: HealthCoverage;
    onNav?: (page: string, tab?: string) => void;
}) {
    const statusInfo = COVERAGE_STATUS[c.status];
    const basis = c.income_planned > 0 ? c.income_planned : 0;
    const pct = (v: number) => (basis > 0 && v > 0 ? Math.min(100, (100 * v) / basis) : 0);

    const rows = [
        {
            key: "bills_fixed",
            label: "Tagihan tetap",
            amount: c.bills_fixed,
            dotClass: "hseg-bills",
            sub: c.bills_in_budget > 0 ? `${money(c.bills_in_budget)} sudah masuk anggaran` : undefined,
        },
        {
            key: "bills_installments",
            label: "Cicilan",
            amount: c.bills_installments,
            dotClass: "hseg-installments",
        },
        {
            key: "budgets_flexible",
            label: "Anggaran kategori",
            amount: c.budgets_flexible,
            dotClass: "hseg-budgets",
        },
        {
            key: "goals_monthly",
            label: "Setoran target",
            amount: c.goals_monthly,
            dotClass: "hseg-goals",
        },
    ];

    const leftoverClass =
        c.status === "no_income"
            ? "muted"
            : c.leftover < 0
              ? "expense-amt"
              : c.status === "tight"
                ? "warn"
                : "income";

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Rencana vs Pemasukan</h2>
                    <small className="muted">{statusInfo.summary}</small>
                </div>
                <span className={`health-grade grade-${statusInfo.tone}`}>
                    <i aria-hidden="true" />
                    <strong>{statusInfo.label}</strong>
                </span>
            </div>

            {basis > 0 && (
                <div className="health-stack-bar" role="img" aria-label="Porsi rencana terhadap pemasukan">
                    {rows.map(r =>
                        r.amount > 0 ? (
                            <span key={r.key} className={r.dotClass} style={{ width: `${pct(r.amount)}%` }} />
                        ) : null,
                    )}
                    {c.leftover > 0 && <span className="hseg-free" style={{ width: `${pct(c.leftover)}%` }} />}
                </div>
            )}

            <div className="flat-list">
                <div className="flat-row health-wf-row">
                    <span>
                        Pemasukan rencana
                        <small className="muted health-sub">
                            {COVERAGE_INCOME_BASIS[c.income_basis]}
                            {c.income_basis === "expected" && c.income_expected_source === "template"
                                ? " (template)"
                                : ""}
                        </small>
                    </span>
                    <strong className="tabular">{money(c.income_planned)}</strong>
                </div>

                {rows.map(r => (
                    <div key={r.key} className="flat-row health-wf-row">
                        <span>
                            <i className={`health-dot ${r.dotClass}`} aria-hidden="true" />
                            {r.label}
                            {r.sub && <small className="muted health-sub">{r.sub}</small>}
                        </span>
                        <span className="tabular muted">
                            {r.amount > 0 ? `−${money(r.amount)}` : money(0)}
                        </span>
                    </div>
                ))}

                <div className="flat-row health-wf-row health-cov-total">
                    <span>{c.leftover < 0 ? "Kekurangan rencana" : "Sisa belum dialokasikan"}</span>
                    <strong className={`tabular ${leftoverClass}`}>
                        {c.leftover < 0 ? `−${money(Math.abs(c.leftover))}` : money(c.leftover)}
                    </strong>
                </div>
            </div>

            {onNav && (
                <div className="health-card-footer">
                    <button type="button" className="text-btn" onClick={() => onNav("budgets")}>
                        Atur di Anggaran →
                    </button>
                </div>
            )}
        </section>
    );
}
