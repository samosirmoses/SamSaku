"use client";
import { Loader2, Plus } from "lucide-react";
import { money } from "../../lib/domain";
import {
    type FormActionSlot,
    getBusyButtonState,
    orderFormActions,
} from "../../lib/formActions";

export interface EntryFormFooterProps {
    isEdit: boolean;
    canKeepOpen: boolean;
    busy: boolean;
    confirmDelete: boolean;
    txAmount?: number;
    onPrimaryClick: () => void;
    onSaveAndAgainClick: () => void;
    onRequestDelete: () => void;
    onCancelDelete: () => void;
    onConfirmDelete: () => void;
}

type FooterActionId = "delete" | "save-again" | "save";

/**
 * Footer submit bar EntryForm sesuai UI_UX_RULES §8 & §10:
 * - Urutan: Hapus (kiri, hanya edit) → + Simpan & Lagi (hanya tambah baru) → Simpan/Simpan Perubahan (paling kanan)
 * - Label tombol tetap stabil saat busy (aria-busy="true", disabled, spinner) via web/lib/formActions.ts
 * - Konfirmasi hapus dua langkah dengan teks peringatan di baris tersendiri di atas baris tombol (Batal & Ya, hapus)
 */
export function EntryFormFooter({
    isEdit,
    canKeepOpen,
    busy,
    confirmDelete,
    txAmount,
    onPrimaryClick,
    onSaveAndAgainClick,
    onRequestDelete,
    onCancelDelete,
    onConfirmDelete,
}: EntryFormFooterProps) {
    if (isEdit && confirmDelete) {
        const deleteState = getBusyButtonState("Ya, hapus", busy);
        return (
            <div className="entry-v4-submit-bar is-confirming">
                <p className="entry-v4-confirm-text" role="alert">
                    {txAmount != null
                        ? `Hapus transaksi ini (${money(txAmount)})? Saldo dompet dan laporan akan otomatis diperbarui.`
                        : "Hapus transaksi ini? Saldo dompet dan laporan akan otomatis diperbarui."}
                </p>
                <div className="entry-v4-confirm-btns">
                    <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={onCancelDelete}
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        className="btn danger"
                        disabled={deleteState.disabled}
                        aria-busy={deleteState.ariaBusy}
                        onClick={onConfirmDelete}
                    >
                        {deleteState.showSpinner && (
                            <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                        )}
                        {deleteState.label}
                    </button>
                </div>
            </div>
        );
    }

    const primaryLabel = isEdit ? "Simpan Perubahan" : "Simpan";
    const primaryState = getBusyButtonState(primaryLabel, busy);

    const actions: Array<{ id: FooterActionId; slot: FormActionSlot }> = [];
    if (isEdit) {
        actions.push({ id: "delete", slot: "destructive" });
    }
    if (canKeepOpen) {
        actions.push({ id: "save-again", slot: "secondary" });
    }
    actions.push({ id: "save", slot: "primary" });

    const ordered = orderFormActions(actions);

    return (
        <div className="entry-v4-submit-bar">
            {ordered.map((action) => {
                if (action.id === "delete") {
                    return (
                        <button
                            key="delete"
                            type="button"
                            className="btn danger-outline entry-v4-delete-btn"
                            disabled={busy}
                            onClick={onRequestDelete}
                        >
                            Hapus
                        </button>
                    );
                }
                if (action.id === "save-again") {
                    return (
                        <button
                            key="save-again"
                            type="submit"
                            disabled={busy}
                            className="btn entry-v4-again-btn"
                            title="Simpan lalu langsung catat transaksi berikutnya"
                            onClick={onSaveAndAgainClick}
                        >
                            <Plus size={15} aria-hidden="true" /> Simpan &amp; Lagi
                        </button>
                    );
                }
                return (
                    <button
                        key="save"
                        type="submit"
                        disabled={primaryState.disabled}
                        aria-busy={primaryState.ariaBusy}
                        className="btn primary entry-v4-submit-btn"
                        onClick={onPrimaryClick}
                    >
                        {primaryState.showSpinner && (
                            <Loader2 size={15} className="spin-icon" aria-hidden="true" />
                        )}
                        {primaryState.label}
                    </button>
                );
            })}
        </div>
    );
}
