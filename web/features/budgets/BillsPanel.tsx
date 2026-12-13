"use client";
import { useState } from "react";
import {
    CalendarClock,
    Check,
    Loader2,
    Pause,
    Pencil,
    Play,
    Plus,
    Repeat,
    SkipForward,
    SlidersHorizontal,
    Trash2,
} from "lucide-react";
import { ErrorNote, FormActions } from "../../components/ui";
import { del, patch, post } from "../../lib/api";
import { type Data, type RecurringBill, money, shortDate } from "../../lib/domain";
import { BillFormModal } from "./BillFormModal";
import { BillPayModal } from "./BillPayModal";

const FREQ_LABEL: Record<RecurringBill["frequency"], string> = {
    monthly: "Bulanan",
    weekly: "Mingguan",
    yearly: "Tahunan",
};

function dueLabel(b: RecurringBill): string {
    if (b.status === "completed") return "Lunas";
    if (b.status === "paused") return "Dijeda";
    if (b.days_until_due < 0) return `Terlewat ${Math.abs(b.days_until_due)} hr`;
    if (b.days_until_due === 0) return "Hari ini";
    if (b.days_until_due === 1) return "Besok";
    return `H-${b.days_until_due} (${shortDate(b.next_due_date)})`;
}

export function BillsPanel({
    data,
    onDone,
}: {
    data: Data;
    onDone: (msg?: string) => void;
}) {
    const bills = data.recurring_bills || [];
    const activeBills = bills.filter(b => b.active);
    const inactiveBills = bills.filter(b => !b.active);
    const defaultAccId = data.settings?.default_account_id;

    const totalCycleUnpaid = data.wealth_overview?.unpaid_bills_cycle ?? activeBills.reduce((s, b) => s + b.cycle_amount, 0);
    const dueSoonCount = activeBills.filter(b => b.status === "overdue" || b.status === "due_soon").length;
    const activeInstallments = activeBills.filter(b => b.kind === "installment").length;

    const [formBill, setFormBill] = useState<RecurringBill | null | undefined>(undefined);
    const [payBill, setPayBill] = useState<RecurringBill | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState("");

    async function quickPay(bill: RecurringBill) {
        const targetAcc = bill.account_id || defaultAccId;
        if (!targetAcc) {
            setPayBill(bill);
            return;
        }
        setBusyId(bill.id);
        setError("");
        try {
            const res = await post<{ completed?: boolean }>(`/recurring-bills/${bill.id}/pay`, {
                account_id: targetAcc,
                expected_due_date: bill.next_due_date,
            });
            onDone(
                res?.completed
                    ? `Cicilan ${bill.name} lunas seluruhnya!`
                    : `${bill.name} (${money(bill.amount)}) ditandai lunas.`
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mencatat pembayaran tagihan.");
        } finally {
            setBusyId(null);
        }
    }

    async function skipBill(bill: RecurringBill) {
        if (!window.confirm(`Lewati jadwal "${bill.name}" (${bill.next_due_date}) tanpa mencatat transaksi?`)) return;
        setBusyId(bill.id);
        setError("");
        try {
            await post(`/recurring-bills/${bill.id}/skip`, { expected_due_date: bill.next_due_date });
            onDone(`${bill.name} periode ini dilewati.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal melewati tagihan.");
        } finally {
            setBusyId(null);
        }
    }

    async function toggleActive(bill: RecurringBill) {
        setBusyId(bill.id);
        setError("");
        try {
            await patch(`/recurring-bills/${bill.id}`, { active: !bill.active });
            onDone(bill.active ? `${bill.name} dijeda.` : `${bill.name} diaktifkan kembali.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mengubah status tagihan.");
        } finally {
            setBusyId(null);
        }
    }

    async function removeBill(bill: RecurringBill) {
        if (!window.confirm(`Hapus jadwal tagihan "${bill.name}" secara permanen? Transaksi yang sudah lunas tetap aman.`)) {
            return;
        }
        setBusyId(bill.id);
        setError("");
        try {
            await del(`/recurring-bills/${bill.id}`);
            onDone(`Jadwal ${bill.name} dihapus.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus jadwal tagihan.");
        } finally {
            setBusyId(null);
        }
    }

    return (
        <div className="stack">
            <section className="budget-hero card">
                <div className="budget-hero-grid">
                    <div>
                        <small className="muted">Sisa tagihan siklus ini</small>
                        <h2 className={totalCycleUnpaid > 0 ? "expense-amt" : ""}>{money(totalCycleUnpaid)}</h2>
                        <small className="muted">Otomatis mengurangi Uang Bebas &amp; batas harian</small>
                    </div>
                    <div>
                        <small className="muted">Segera jatuh tempo</small>
                        <h2>{dueSoonCount} jadwal</h2>
                        <small className="muted">Termasuk tagihan terlewat &amp; H-3</small>
                    </div>
                    <div>
                        <small className="muted">Cicilan tetap aktif</small>
                        <h2>{activeInstallments} cicilan</h2>
                        <small className="muted">Otomatis selesai saat tenor terpenuhi</small>
                    </div>
                </div>
            </section>

            <ErrorNote message={error} />

            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Tagihan Rutin &amp; Cicilan Tetap</h2>
                        <small className="muted">
                            Konfirmasi 1-klik saat dibayar, atau aktifkan auto-post untuk langganan auto-debit tetap.
                        </small>
                    </div>
                    <button type="button" className="btn primary sm" onClick={() => setFormBill(null)}>
                        <Plus size={14} /> Tambah Jadwal
                    </button>
                </div>

                {activeBills.length > 0 ? (
                    <div className="flat-list">
                        {activeBills.map(b => {
                            const isBusy = busyId === b.id;
                            const instPct =
                                b.kind === "installment" && b.total_installments
                                    ? Math.min(100, Math.round((100 * b.paid_installments) / b.total_installments))
                                    : null;
                            return (
                                <div key={b.id} className="flat-row bill-row">
                                    <div className="bill-row-main">
                                        <div className="bill-row-head">
                                            <strong>{b.name}</strong>
                                            <span className={"bill-badge " + b.status}>{dueLabel(b)}</span>
                                            {b.kind === "installment" && b.total_installments && (
                                                <span className="bill-badge neutral">
                                                    Cicilan {b.paid_installments}/{b.total_installments}
                                                </span>
                                            )}
                                            {b.auto_post && (
                                                <span className="bill-badge auto">
                                                    <Repeat size={11} /> Auto-post
                                                </span>
                                            )}
                                        </div>
                                        <div className="bill-row-meta">
                                            <span>
                                                <b className="expense-amt">{money(b.amount)}</b> ·{" "}
                                                {FREQ_LABEL[b.frequency]} · Jatuh tempo {shortDate(b.next_due_date)}
                                            </span>
                                            <span className="muted">
                                                {[b.account_name || "Pilih dompet saat bayar", b.category_name]
                                                    .filter(Boolean)
                                                    .join(" · ")}
                                            </span>
                                        </div>
                                        {instPct !== null && (
                                            <div className="bar-line" style={{ marginTop: "var(--space-4)" }}>
                                                <span className="bar-track" style={{ height: 5 }}>
                                                    <span className="bar bar-safe" style={{ width: `${Math.max(2, instPct)}%` }} />
                                                </span>
                                                <small className="muted">{instPct}% lunas</small>
                                            </div>
                                        )}
                                    </div>

                                    <div className="btns bill-row-actions">
                                        <button
                                            type="button"
                                            className="btn primary sm"
                                            disabled={isBusy}
                                            aria-busy={isBusy || undefined}
                                            onClick={() => quickPay(b)}
                                            title="Catat lunas 1-klik dengan nominal terjadwal"
                                        >
                                            {isBusy ? (
                                                <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                            ) : (
                                                <Check size={14} />
                                            )}{" "}
                                            Lunas
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-btn sm-icon"
                                            disabled={isBusy}
                                            title="Bayar dengan nominal / dompet berbeda"
                                            onClick={() => setPayBill(b)}
                                        >
                                            <SlidersHorizontal size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-btn sm-icon"
                                            disabled={isBusy}
                                            title="Lewati periode ini"
                                            onClick={() => skipBill(b)}
                                        >
                                            <SkipForward size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-btn sm-icon"
                                            disabled={isBusy}
                                            title="Ubah jadwal"
                                            onClick={() => setFormBill(b)}
                                        >
                                            <Pencil size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-btn sm-icon"
                                            disabled={isBusy}
                                            title="Jeda jadwal"
                                            onClick={() => toggleActive(b)}
                                        >
                                            <Pause size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-btn sm-icon"
                                            disabled={isBusy}
                                            title="Hapus jadwal"
                                            onClick={() => removeBill(b)}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="empty-hint-box">
                        <CalendarClock size={22} />
                        <p className="empty" style={{ margin: 0 }}>
                            Belum ada jadwal tagihan rutin atau cicilan aktif. Tambahkan listrik, internet, langganan,
                            atau cicilan tetap agar sisa uang bebas &amp; batas aman harian selalu akurat.
                        </p>
                    </div>
                )}
            </section>

            {inactiveBills.length > 0 && (
                <section className="card">
                    <div className="section-title">
                        <h2>Selesai &amp; Dijeda</h2>
                    </div>
                    <div className="flat-list">
                        {inactiveBills.map(b => (
                            <div key={b.id} className="paper-line">
                                <span>
                                    <strong>
                                        {b.name}{" "}
                                        <span className={"bill-badge " + b.status}>{dueLabel(b)}</span>
                                    </strong>
                                    <small>
                                        {money(b.amount)} · {FREQ_LABEL[b.frequency]}
                                        {b.kind === "installment" && b.total_installments
                                            ? ` · ${b.paid_installments}/${b.total_installments} terbayar`
                                            : ""}
                                    </small>
                                </span>
                                <FormActions
                                    busy={busyId === b.id}
                                    destructive={{
                                        label: "Hapus",
                                        icon: <Trash2 size={14} />,
                                        requireConfirm: false,
                                        onConfirm: () => removeBill(b),
                                    }}
                                    secondary={
                                        b.status === "paused"
                                            ? {
                                                  label: "Aktifkan",
                                                  icon: <Play size={13} />,
                                                  className: "sm",
                                                  onClick: () => toggleActive(b),
                                              }
                                            : null
                                    }
                                />
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {formBill !== undefined && (
                <BillFormModal
                    bill={formBill}
                    accounts={data.accounts}
                    categories={data.categories}
                    defaultAccountId={defaultAccId}
                    onClose={() => setFormBill(undefined)}
                    onDone={onDone}
                />
            )}

            {payBill && (
                <BillPayModal
                    bill={payBill}
                    accounts={data.accounts}
                    defaultAccountId={defaultAccId}
                    onClose={() => setPayBill(null)}
                    onDone={onDone}
                />
            )}
        </div>
    );
}
