"use client";
import { Pencil, PiggyBank } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ErrorNote, FormActions, Modal, RollingMoney } from "../../components/ui";
import { put } from "../../lib/api";
import { compactMoney, formatDots, money, parseDigits } from "../../lib/domain";
import type { MonthPlan } from "../../lib/planTypes";

/**
 * "Rencana Bulan Ini": income (expected vs actual) minus bills, savings and category budgets.
 * Savings counts what was really set aside this cycle (or the suggested deposit when larger), so setting money
 * aside never makes "Belum dialokasikan" grow.
 */
export function MonthPlanCard({
    plan,
    onOpenSavings,
    onOpenBills,
    onDone,
}: {
    plan: MonthPlan;
    onOpenSavings: () => void;
    onOpenBills: () => void;
    onDone: (msg?: string) => void;
}) {
    const [editing, setEditing] = useState(false);
    const basis = plan.income_basis_amount;
    const pct = (v: number) => (basis > 0 ? Math.min(100, Math.round((100 * v) / basis)) : 0);
    const segments = [
        { key: "bills", label: "Tagihan", value: plan.bills_total, cls: "seg-bills" },
        { key: "savings", label: "Tabungan", value: plan.savings_total, cls: "seg-savings" },
        { key: "budgets", label: "Anggaran kategori", value: plan.budgets_total, cls: "seg-budgets" },
    ];

    return (
        <section className="card month-plan-card">
            <div className="section-title">
                <div>
                    <h2>Rencana Bulan Ini</h2>
                    <small className="muted">Pemasukan dibagi ke tagihan, tabungan, dan anggaran. Sisanya belum punya tujuan.</small>
                </div>
            </div>

            <button type="button" className="plan-income-row" onClick={() => setEditing(true)}>
                <span>
                    <small className="muted">
                        {plan.expected_income == null
                            ? "Pemasukan aktual (belum ada rencana)"
                            : plan.expected_income_source === "template"
                              ? "Pemasukan diharapkan (dari bulan sebelumnya)"
                              : "Pemasukan diharapkan"}
                    </small>
                    <strong className="income">
                        <RollingMoney value={basis} />
                    </strong>
                </span>
                <span className="plan-income-actual">
                    {plan.expected_income != null && (
                        <small className={plan.income_gap != null && plan.income_gap < 0 ? "muted" : "income"}>
                            Masuk {money(plan.actual_income)}
                            {plan.income_gap != null && plan.income_gap < 0 ? ` · kurang ${money(-plan.income_gap)}` : ""}
                        </small>
                    )}
                    <Pencil size={14} className="muted" />
                </span>
            </button>

            <div className="plan-stack-bar" aria-hidden="true">
                {segments.map(s => (
                    s.value > 0 && <span key={s.key} className={"plan-seg " + s.cls} style={{ width: `${pct(s.value)}%` }} />
                ))}
            </div>

            <div className="flat-list plan-lines">
                {segments.map(s => {
                    const note =
                        s.key === "bills" && plan.bills_in_budget > 0
                            ? `${compactMoney(plan.bills_in_budget)} sudah di anggaran kategori`
                            : s.key === "savings" && (plan.savings_set_aside || 0) > 0
                              ? `${compactMoney(plan.savings_set_aside || 0)} sudah disisihkan bulan ini`
                              : s.key === "savings" && s.value > 0
                                ? "Saran setoran target"
                                : "";
                    return (
                        <button
                            key={s.key}
                            type="button"
                            className="paper-line plan-line"
                            onClick={s.key === "bills" ? onOpenBills : s.key === "savings" ? onOpenSavings : undefined}
                        >
                            <span className="plan-line-label">
                                <span>
                                    <i className={"plan-dot " + s.cls} aria-hidden="true" />
                                    {s.label}
                                </span>
                                {note && <small className="muted">{note}</small>}
                            </span>
                            <strong>
                                {s.value > 0 ? "−" : ""}
                                {money(s.value)}
                            </strong>
                        </button>
                    );
                })}
                <div className="paper-line plan-line plan-total">
                    <span>{plan.unallocated < 0 ? "Kurang" : "Belum dialokasikan"}</span>
                    <strong className={plan.unallocated < 0 ? "expense-amt" : "income"}>
                        <RollingMoney value={Math.abs(plan.unallocated)} />
                    </strong>
                </div>
            </div>

            {plan.status === "deficit" && (
                <p className="plan-note warn">
                    Rencana melebihi pemasukan {money(-plan.unallocated)}. Kecilkan anggaran kategori yang paling longgar atau tunda
                    target tabungan supaya tidak menambah utang.
                </p>
            )}
            {plan.status === "surplus" && plan.unallocated > 0 && (
                <p className="plan-note">
                    Ada {money(plan.unallocated)} tanpa tujuan.{" "}
                    <button type="button" className="text-btn" onClick={onOpenSavings}>
                        <PiggyBank size={13} /> Sisihkan ke tabungan
                    </button>
                </p>
            )}

            {editing && <IncomePlanModal plan={plan} onClose={() => setEditing(false)} onDone={onDone} />}
        </section>
    );
}

function IncomePlanModal({ plan, onClose, onDone }: { plan: MonthPlan; onClose: () => void; onDone: (msg?: string) => void }) {
    const [amount, setAmount] = useState(plan.expected_income != null ? String(plan.expected_income) : "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function save(value: number | null) {
        setBusy(true);
        setError("");
        try {
            await put("/month-plan", { cycle_start: plan.start, expected_income: value });
            onDone(value == null ? "Rencana pemasukan bulan ini dihapus." : "Pemasukan diharapkan disimpan.");
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan rencana pemasukan.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title="Pemasukan Diharapkan" subtitle="Berlaku bulan ini dan bulan-bulan berikutnya sampai Anda ubah" onClose={onClose}>
            <form
                className="form"
                onSubmit={(e: FormEvent<HTMLFormElement>) => {
                    e.preventDefault();
                    void save(parseDigits(amount));
                }}
            >
                <div className="amount-hero-box">
                    <span className="amount-hero-label">Gaji + pemasukan rutin per bulan</span>
                    <div className="amount-hero-input-row">
                        <span className="currency-prefix">Rp</span>
                        <input
                            type="text"
                            inputMode="numeric"
                            autoFocus
                            aria-label="Pemasukan diharapkan (Rp)"
                            value={formatDots(amount)}
                            onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                            placeholder="0"
                        />
                    </div>
                    {plan.actual_income > 0 && (
                        <div className="quick-nominal-row">
                            <button type="button" className="nominal-chip" onClick={() => setAmount(String(plan.actual_income))}>
                                Sama dengan yang sudah masuk ({money(plan.actual_income)})
                            </button>
                        </div>
                    )}
                </div>
                <ErrorNote message={error} reserveSpace />
                <FormActions
                    busy={busy}
                    destructive={
                        plan.expected_income_source === "month"
                            ? {
                                  label: "Hapus untuk bulan ini",
                                  onConfirm: () => save(null),
                                  requireConfirm: false,
                              }
                            : null
                    }
                    primary={{ label: "Simpan", type: "submit" }}
                />
            </form>
        </Modal>
    );
}
