"use client";
import { Check, Pause, Pencil, Play, SkipForward, SlidersHorizontal, Trash2 } from "lucide-react";
import { ErrorNote, FormActions, Modal, type FormActionButton } from "../../components/ui";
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

    const secondaryActions: FormActionButton[] = [
        {
            id: "edit",
            label: "Ubah",
            icon: <Pencil size={15} />,
            onClick: onEdit,
        },
        ...(bill.status !== "completed"
            ? [
                  {
                      id: "toggle-active",
                      label: bill.active ? "Jeda" : "Aktifkan",
                      icon: bill.active ? <Pause size={15} /> : <Play size={15} />,
                      onClick: () => {
                          void (async () => (await onToggleActive()) && onClose())();
                      },
                  },
              ]
            : []),
        ...(bill.active
            ? [
                  {
                      id: "pay-custom",
                      label: "Bayar nominal lain",
                      icon: <SlidersHorizontal size={15} />,
                      onClick: onPayCustom,
                  },
                  {
                      id: "skip",
                      label: "Lewati periode ini",
                      icon: <SkipForward size={15} />,
                      onClick: () => {
                          void (async () => (await onSkip()) && onClose())();
                      },
                  },
              ]
            : []),
    ];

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
            <FormActions
                className="bill-detail-actions"
                busy={busy}
                destructive={{
                    label: "Hapus",
                    icon: <Trash2 size={15} />,
                    confirmMessage: "Hapus jadwal tagihan ini? Transaksi yang sudah lunas tetap aman.",
                    confirmLabel: "Ya, hapus",
                    onConfirm: async () => (await onDelete()) && onClose(),
                }}
                secondary={secondaryActions}
                primary={
                    bill.active
                        ? {
                              label: "Tandai lunas",
                              icon: <Check size={15} />,
                              onClick: onPay,
                          }
                        : null
                }
            />
        </Modal>
    );
}
