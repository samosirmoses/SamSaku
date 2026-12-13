"use client";
import { Modal } from "../../components/ui";
import type { Category, RecurringBill } from "../../lib/domain";
import { EntryAdvancedSection } from "./EntryAdvancedSection";
import { BILL_FREQUENCY_LABELS, type BillFrequency } from "./recurringFromTx";

export function EntryOptionsSheet({
    submitPath,
    catId,
    cats,
    canRefund,
    split,
    splitAmount,
    splitCatId,
    onToggleSplit,
    onSplitAmount,
    onSplitCatId,
    onSwitchToRefund,
    canRecurring,
    recurring,
    matchingBill,
    onRecurring,
    onClose,
}: {
    isEdit?: boolean;
    submitPath?: string;
    catId: string;
    cats: Category[];
    canRefund: boolean;
    split: boolean;
    splitAmount: string;
    splitCatId: string;
    onToggleSplit: (next: boolean) => void;
    onSplitAmount: (v: string) => void;
    onSplitCatId: (v: string) => void;
    onSwitchToRefund: () => void;
    canRecurring: boolean;
    /** null = tidak dijadikan tagihan rutin. */
    recurring: BillFrequency | null;
    matchingBill: RecurringBill | null;
    onRecurring: (next: BillFrequency | null) => void;
    onClose: () => void;
}) {
    return (
        <Modal title="Opsi Lanjutan" onClose={onClose} variant="sheet">
            <div className="form" style={{ gap: "var(--space-14)" }}>
                <EntryAdvancedSection
                    showAdvanced={true}
                    onToggleAdvanced={() => {}}
                    split={split}
                    onSplitChange={onToggleSplit}
                    splitAmount={splitAmount}
                    onSplitAmountChange={onSplitAmount}
                    splitCatId={splitCatId}
                    onSplitCatIdChange={onSplitCatId}
                    catId={catId}
                    cats={cats}
                    canRefund={canRefund}
                    onSwitchToRefund={onSwitchToRefund}
                />
                {canRecurring && !submitPath && (
                    <div className="entry-recurring-box">
                        <label className="toggle-row">
                            <input
                                type="checkbox"
                                checked={recurring !== null}
                                onChange={e => onRecurring(e.target.checked ? "monthly" : null)}
                            />
                            <span>
                                <strong>Jadikan tagihan rutin</strong>
                                <small className="muted">
                                    Setelah disimpan, transaksi ini jadi pembayaran periode sekarang dan jadwal
                                    berikutnya otomatis dibuat di Tagihan.
                                </small>
                            </span>
                        </label>
                        {recurring !== null && (
                            <div className="segmented-pills scope-toggle" role="tablist" aria-label="Frekuensi tagihan">
                                {(Object.keys(BILL_FREQUENCY_LABELS) as BillFrequency[]).map(f => (
                                    <button key={f} type="button" role="tab" aria-selected={recurring === f}
                                        className={recurring === f ? "active" : ""} onClick={() => onRecurring(f)}>
                                        {BILL_FREQUENCY_LABELS[f]}
                                    </button>
                                ))}
                            </div>
                        )}
                        {matchingBill && (
                            <small className="muted">
                                Catatan: sudah ada tagihan rutin “{matchingBill.name}”. Pastikan ini bukan duplikat.
                            </small>
                        )}
                    </div>
                )}
                <button type="button" className="btn primary" onClick={onClose}>
                    Selesai
                </button>
            </div>
        </Modal>
    );
}
