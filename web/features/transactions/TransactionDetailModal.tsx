"use client";
import { useState } from "react";
import { CalendarClock, Clock, Copy, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { FormActions } from "../../components/ui";
import { del } from "../../lib/api";
import { type Data, type Transaction, kindLabels, money } from "../../lib/domain";
import { formatTxSource, humanDate } from "../../lib/format";
import { BillFormModal } from "../budgets/BillFormModal";
import { BILL_FREQUENCY_LABELS, billDraftFromTx, findMatchingBill } from "./recurringFromTx";

export function TransactionDetailModal({
    doc,
    data,
    onEdit,
    onDuplicate,
    onDeleted,
    onRetryPending,
    onRemovePending,
    onError,
    onBillCreated,
}: {
    doc: Transaction;
    data: Data;
    onEdit: () => void;
    onDuplicate?: (tx: Transaction) => void;
    onDeleted: (deletedTx?: Transaction) => void;
    onRetryPending?: () => Promise<void>;
    onRemovePending?: (id: string) => Promise<void>;
    onError: (msg: string) => void;
    onBillCreated?: (msg?: string) => void;
}) {
    const [deleting, setDeleting] = useState(false);
    const [retrying, setRetrying] = useState(false);
    const [billOpen, setBillOpen] = useState(false);
    const canMakeBill = doc.kind === "expense" && !doc.pending && !!onBillCreated;
    const matchingBill = canMakeBill ? findMatchingBill(data.recurring_bills, doc) : null;

    async function deleteCurrentTx() {
        const snapshot = doc;
        setDeleting(true);
        try {
            await del("/transactions/" + snapshot.id);
            onDeleted(snapshot);
        } catch (e) {
            onError(e instanceof Error ? e.message : "Gagal menghapus transaksi.");
        } finally {
            setDeleting(false);
        }
    }

    return (
        <div className="detail">
            <div
                className={
                    "detail-amount " +
                    (doc.kind === "income" || doc.kind === "refund"
                        ? "income"
                        : doc.kind === "transfer"
                          ? "transfer-amt"
                          : "")
                }
            >
                {doc.kind === "income" || doc.kind === "refund" ? "+" : doc.kind === "transfer" ? "⇄ " : "−"}
                {money(doc.amount)}
            </div>
            <h3>{doc.description || kindLabels[doc.kind]}</h3>
            {[
                ["Tanggal", humanDate(doc.date) || doc.date],
                ["Jenis", kindLabels[doc.kind]],
                [
                    doc.kind === "transfer" ? "Dompet asal" : "Dompet",
                    doc.account_name || data.accounts.find(a => a.id === doc.account_id)?.name,
                ],
                [
                    "Dompet tujuan",
                    doc.to_account_name || data.accounts.find(a => a.id === doc.to_account_id)?.name,
                ],
                [
                    "Kategori",
                    doc.category_name || data.categories.find(c => c.id === doc.category_id)?.name,
                ],
                ["Biaya admin", doc.fee ? money(doc.fee) : null],
                ["Sumber", formatTxSource(doc.source)],
            ].map(([key, val]) =>
                val ? (
                    <div className="paper-line" key={key}>
                        <span>{key}</span>
                        <b>{val}</b>
                    </div>
                ) : null
            )}

            {doc.splits && doc.splits.filter(s => s.role !== "fee").length > 1 && (
                <div className="split-detail-box">
                    <strong>Rincian Split Kategori</strong>
                    {doc.splits
                        .filter(s => s.role !== "fee")
                        .map((s, idx) => {
                            const cName =
                                s.category_name ||
                                data.categories.find(c => c.id === s.category_id)?.name ||
                                "Belum dikategorikan";
                            return (
                                <div className="paper-line" key={idx}>
                                    <span>{cName}</span>
                                    <b>{money(Math.abs(s.amount))}</b>
                                </div>
                            );
                        })}
                </div>
            )}

            {doc.pending ? (
                <div className="pending-detail-box">
                    <div className="pending-detail-head">
                        <Clock size={15} />
                        <strong>Menunggu sinkron ke server (Offline Outbox)</strong>
                    </div>
                    <p className="muted" style={{ fontSize: "var(--fs-sm)" }}>
                        {doc.pending_error
                            ? `Kendala sinkron terakhir: ${doc.pending_error}`
                            : "Transaksi ini tersimpan aman di perangkat Anda dengan Idempotency-Key anti-duplikat dan akan dikirim otomatis saat online."}
                    </p>
                    <FormActions
                        className="pending-detail-actions"
                        busy={retrying || deleting}
                        destructive={
                            onRemovePending
                                ? {
                                      label: "Batalkan dari antrean",
                                      icon: <Trash2 size={14} />,
                                      confirmMessage:
                                          "Batalkan transaksi dari antrean offline? Transaksi ini belum tersimpan di server dan akan hilang.",
                                      confirmLabel: "Ya, batalkan",
                                      cancelLabel: "Kembali",
                                      busy: deleting,
                                      onConfirm: async () => {
                                          setDeleting(true);
                                          try {
                                              await onRemovePending(doc.id);
                                          } finally {
                                              setDeleting(false);
                                          }
                                      },
                                  }
                                : null
                        }
                        primary={
                            onRetryPending
                                ? {
                                      label: "Kirim ulang sekarang",
                                      icon: <RefreshCw size={14} />,
                                      className: "sm",
                                      busy: retrying,
                                      onClick: async () => {
                                          setRetrying(true);
                                          try {
                                              await onRetryPending();
                                          } finally {
                                              setRetrying(false);
                                          }
                                      },
                                  }
                                : null
                        }
                    />
                </div>
            ) : (
                <div className="detail-actions">
                    <FormActions
                        busy={deleting}
                        destructive={{
                            label: "Hapus",
                            icon: <Trash2 size={15} />,
                            confirmMessage:
                                "Hapus transaksi ini? Tindakan ini akan menghapus transaksi dan memperbarui saldo dompet.",
                            confirmLabel: "Ya, hapus",
                            cancelLabel: "Batal",
                            busy: deleting,
                            onConfirm: deleteCurrentTx,
                        }}
                        secondary={
                            onDuplicate
                                ? {
                                      id: "duplicate",
                                      label: "Catat lagi",
                                      icon: <Copy size={15} />,
                                      onClick: () => onDuplicate(doc),
                                  }
                                : null
                        }
                        primary={{
                            label: "Ubah transaksi",
                            icon: <Pencil size={15} />,
                            onClick: onEdit,
                        }}
                    />

                    {canMakeBill && (
                        <div className="tx-recurring-row">
                            {matchingBill ? (
                                <small className="muted">
                                    <CalendarClock size={14} /> Sudah ada tagihan rutin “{matchingBill.name}” (
                                    {BILL_FREQUENCY_LABELS[matchingBill.frequency]}, {money(matchingBill.amount)}).
                                </small>
                            ) : (
                                <button type="button" className="btn tx-recurring-btn" onClick={() => setBillOpen(true)}>
                                    <CalendarClock size={15} /> Jadikan tagihan rutin
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}

            {billOpen && onBillCreated && (
                <BillFormModal
                    title="Jadikan Tagihan Rutin"
                    accounts={data.accounts}
                    categories={data.categories}
                    defaultAccountId={data.settings?.default_account_id}
                    initial={billDraftFromTx(doc)}
                    onClose={() => setBillOpen(false)}
                    onDone={msg => onBillCreated(msg)}
                />
            )}
        </div>
    );
}
