"use client";
import { Check, Pause, Pencil, Play, SkipForward, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { ErrorNote, Modal } from "../../components/ui";
import { type RecurringBill, money, shortDate } from "../../lib/domain";
import { FREQ_LABEL, dueLabel } from "./billGroups";

/** One bill: facts first, then every action (pay, pay differently, skip, edit, pause, delete). */
export function BillDetailSheet({
    bill,
    busy,
    error,
    onPay,
    onPayCustom,
    onSkip,
    onEdit,
    onToggleActive,
    onDelete,
    onClose,
}: {
    bill: RecurringBill;
    busy: boolean;
    error: string;
    onPay: () => void;
    onPayCustom: () => void;
    onSkip: () => Promise<boolean>;
    onEdit: () => void;
    onToggleActive: () => Promise<boolean>;
    onDelete: () => Promise<boolean>;
    onClose: () => void;
}) {
    const [confirmDelete, setConfirmDelete] = useState(false);
    const inst = bill.kind === "installment" && bill.total_installments ? bill : null;
    const remainingDebt = inst ? (bill.remaining_installments || 0) * bill.amount : 0;
    const facts: [string, string][] = [
        ["Nominal", money(bill.amount)],
        ["Frekuensi", FREQ_LABEL[bill.frequency]],
        ["Jatuh tempo berikut", bill.active ? dueLabel(bill, shortDate) : "—"],
        ["Dompet bayar", bill.account_name || "Dipilih saat bayar"],
        ["Kategori", bill.category_name || "Belum dikategorikan"],
        ["Setara per bulan", money(bill.monthly_equivalent ?? bill.amount)],
        ["Dibayar bulan ini", money(bill.paid_cycle_amount || 0)],
        ["Terakhir lunas", bill.last_paid_date ? shortDate(bill.last_paid_date) : "Belum ada"],
    ];
    if (inst) {
        facts.push(["Tenor", `${bill.paid_installments}/${bill.total_installments} terbayar`]);
        facts.push(["Sisa utang cicilan", money(remainingDebt)]);
    }

    return (
        <Modal title={bill.name} subtitle={bill.note || (inst ? "Cicilan tetap" : "Tagihan rutin")} onClose={onClose}>
            <div className="flat-list bill-facts">
                {facts.map(([k, v]) => (
                    <div key={k} className="paper-line">
                        <span className="muted">{k}</span>
                        <strong>{v}</strong>
                    </div>
                ))}
            </div>
            <ErrorNote message={error} />
            {bill.active ? (
                <div className="btns bill-detail-actions">
                    <button type="button" className="btn primary" disabled={busy} onClick={onPay}>
                        <Check size={15} /> Tandai lunas
                    </button>
                    <button type="button" className="btn" disabled={busy} onClick={onPayCustom}>
                        <SlidersHorizontal size={15} /> Bayar nominal lain
                    </button>
                    <button type="button" className="btn" disabled={busy} onClick={async () => (await onSkip()) && onClose()}>
                        <SkipForward size={15} /> Lewati periode ini
                    </button>
                </div>
            ) : null}
            <div className="btns bill-detail-actions secondary">
                <button type="button" className="btn" disabled={busy} onClick={onEdit}>
                    <Pencil size={15} /> Ubah
                </button>
                {bill.status !== "completed" && (
                    <button type="button" className="btn" disabled={busy} onClick={async () => (await onToggleActive()) && onClose()}>
                        {bill.active ? <Pause size={15} /> : <Play size={15} />} {bill.active ? "Jeda" : "Aktifkan"}
                    </button>
                )}
                {confirmDelete ? (
                    <button type="button" className="btn danger" disabled={busy} onClick={async () => (await onDelete()) && onClose()}>
                        <Trash2 size={15} /> Yakin hapus? Transaksi lunas tetap aman
                    </button>
                ) : (
                    <button type="button" className="btn" disabled={busy} onClick={() => setConfirmDelete(true)}>
                        <Trash2 size={15} /> Hapus
                    </button>
                )}
            </div>
        </Modal>
    );
}
