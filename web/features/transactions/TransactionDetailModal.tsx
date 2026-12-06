"use client";
import { useState } from "react";
import { CalendarClock, Clock, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { del } from "../../lib/api";
import { type Data, type Transaction, kindLabels, money } from "../../lib/domain";
import { BillFormModal } from "../budgets/BillFormModal";
import { BILL_FREQUENCY_LABELS, billDraftFromTx, findMatchingBill } from "./recurringFromTx";

export function TransactionDetailModal({
    doc,
    data,
    onEdit,
    onDeleted,
    onRetryPending,
    onRemovePending,
    onError,
    onBillCreated,
}: {
    doc: Transaction;
    data: Data;
    onEdit: () => void;
    onDeleted: () => void;
    onRetryPending?: () => Promise<void>;
    onRemovePending?: (id: string) => Promise<void>;
    onError: (msg: string) => void;
    onBillCreated?: (msg?: string) => void;
}) {
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [retrying, setRetrying] = useState(false);
    const [billOpen, setBillOpen] = useState(false);
    const canMakeBill = doc.kind === "expense" && !doc.pending && !!onBillCreated;
    const matchingBill = canMakeBill ? findMatchingBill(data.recurring_bills, doc) : null;

    async function deleteCurrentTx() {
        setDeleting(true);
        try {
            await del("/transactions/" + doc.id);
            onDeleted();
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
                          : "expense-amt")
                }
            >
                {doc.kind === "income" || doc.kind === "refund" ? "+" : doc.kind === "transfer" ? "⇄ " : "−"}
                {money(doc.amount)}
            </div>
            <h3>{doc.description || kindLabels[doc.kind]}</h3>
            {[
                ["Tanggal", doc.date],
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
                ["Sumber", doc.source],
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
                    <p className="muted" style={{ fontSize: 12.5 }}>
                        {doc.pending_error
                            ? `Kendala sinkron terakhir: ${doc.pending_error}`
                            : "Transaksi ini tersimpan aman di perangkat Anda dengan Idempotency-Key anti-duplikat dan akan dikirim otomatis saat online."}
                    </p>
                    <div className="btns" style={{ marginTop: 10 }}>
                        {onRetryPending && (
                            <button
                                type="button"
                                className="btn primary sm"
                                disabled={retrying || deleting}
                                onClick={async () => {
                                    setRetrying(true);
                                    try {
                                        await onRetryPending();
                                    } finally {
                                        setRetrying(false);
                                    }
                                }}
                            >
                                <RefreshCw size={14} className={retrying ? "spin-icon" : ""} />{" "}
                                {retrying ? "Mengirim…" : "Kirim ulang sekarang"}
                            </button>
                        )}
                        {onRemovePending && (
                            <button
                                type="button"
                                className="btn danger-outline sm"
                                disabled={deleting || retrying}
                                onClick={async () => {
                                    setDeleting(true);
                                    try {
                                        await onRemovePending(doc.id);
                                    } finally {
                                        setDeleting(false);
                                    }
                                }}
                            >
                                <Trash2 size={14} /> Batalkan dari antrean
                            </button>
                        )}
                    </div>
                </div>
            ) : (
                <div className="detail-actions">
                    <div className="btns">
                        <button type="button" className="btn primary" onClick={onEdit}>
                            <Pencil size={15} /> Ubah transaksi
                        </button>
                        {!confirmDelete && (
                            <button
                                type="button"
                                className="btn danger-outline"
                                onClick={() => setConfirmDelete(true)}
                            >
                                <Trash2 size={15} /> Hapus
                            </button>
                        )}
                    </div>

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

                    {confirmDelete && (
                        <div className="danger-box" style={{ marginTop: 12 }}>
                            <strong>Hapus transaksi ini?</strong>
                            <p className="muted">Tindakan ini akan menghapus transaksi dan memperbarui saldo dompet.</p>
                            <div className="btns">
                                <button
                                    type="button"
                                    className="btn danger"
                                    disabled={deleting}
                                    onClick={deleteCurrentTx}
                                >
                                    {deleting ? "Menghapus…" : "Ya, hapus"}
                                </button>
                                <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
                                    Batal
                                </button>
                            </div>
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
