"use client";
import { money } from "../../../lib/domain";
import type { HealthCoverage } from "../../../lib/health";

const STATUS_COPY: Record<HealthCoverage["status"], string> = {
    covered: "Pemasukan menutup semua rencana",
    tight: "Pemasukan pas-pasan",
    deficit: "Rencana melebihi pemasukan",
    no_income: "Belum ada pemasukan tercatat",
};

/** Income → bills → installments → budgets → goals → leftover (does income cover everything?). */
export function CoverageCard({ coverage: c }: { coverage: HealthCoverage }) {
    const steps = [
        { key: "fixed", label: "Tagihan rutin", amount: c.bills_fixed, cls: "hseg-bills" },
        { key: "inst", label: "Cicilan", amount: c.bills_installments, cls: "hseg-installments" },
        { key: "budget", label: "Anggaran kategori", amount: c.budgets_flexible, cls: "hseg-budgets" },
        { key: "goals", label: "Setoran target tabungan", amount: c.goals_monthly, cls: "hseg-goals" },
    ];
    const base = Math.max(1, c.income_planned, c.commitments_total);
    const basisNote =
        c.income_basis === "expected"
            ? `Berdasarkan rencana pemasukan${c.income_expected_source === "template" ? " (template bulan sebelumnya)" : ""}. Tercatat masuk ${money(c.income_actual)}.`
            : c.income_basis === "average"
              ? `Pemasukan siklus ini baru ${money(c.income_actual)}, jadi dipakai rata-rata 3 siklus.`
              : c.income_basis === "actual"
                ? "Berdasarkan pemasukan yang sudah tercatat siklus ini."
                : "Catat pemasukan agar perhitungan bisa dibuat.";

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Apakah pemasukan cukup?</h2>
                    <small className="muted">{basisNote}</small>
                </div>
                <span className={`health-status status-${c.status}`}>{STATUS_COPY[c.status]}</span>
            </div>

            <div className="health-stack-bar" role="img" aria-label="Komposisi rencana terhadap pemasukan">
                {steps.map(s =>
                    s.amount > 0 ? (
                        <span key={s.key} className={s.cls} style={{ width: `${(100 * s.amount) / base}%` }} />
                    ) : null,
                )}
                {c.leftover > 0 && <span className="hseg-free" style={{ width: `${(100 * c.leftover) / base}%` }} />}
            </div>

            <div className="flat-list health-waterfall">
                <div className="flat-row health-wf-row">
                    <span>{c.income_basis === "expected" ? "Rencana pemasukan" : "Pemasukan"}</span>
                    <strong className="income tabular">+{money(c.income_planned)}</strong>
                </div>
                {steps.map(s => (
                    <div key={s.key} className="flat-row health-wf-row">
                        <span>
                            <i className={`health-dot ${s.cls}`} aria-hidden="true" />
                            {s.label}
                        </span>
                        <span className="tabular">−{money(s.amount)}</span>
                    </div>
                ))}
                <div className="flat-row health-wf-row health-wf-total">
                    <span>{c.leftover >= 0 ? "Sisa belum dialokasikan" : "Kekurangan"}</span>
                    <strong className={`tabular ${c.leftover >= 0 ? "income" : "expense-amt"}`}>
                        {c.leftover >= 0 ? "" : "−"}
                        {money(Math.abs(c.leftover))}
                    </strong>
                </div>
            </div>
            <small className="muted">
                Sudah keluar siklus ini {money(c.spent_so_far)}. Tagihan tahunan dihitung per bulan (dibagi 12).
                {c.bills_in_budget > 0
                    ? ` Tagihan ${money(c.bills_in_budget)} sudah termasuk di anggaran kategorinya, jadi tidak dihitung dua kali.`
                    : ""}
            </small>
        </section>
    );
}
