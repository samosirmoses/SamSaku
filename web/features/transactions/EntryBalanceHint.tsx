"use client";
import { AlertTriangle, Eye, EyeOff } from "lucide-react";
import { MASKED_FULL } from "../../lib/privacy";
import { money } from "../../lib/domain";

/**
 * Baris sisa saldo di form transaksi. Selalu dirender dengan tinggi tetap (anti layout shift) dan
 * angka disamarkan secara default; user mengetuk ikon mata untuk mengintip. Peringatan saldo kurang
 * tetap muncul walau angka disamarkan, tanpa membuka nominalnya.
 */
export function EntryBalanceHint({
    label,
    value,
    revealed,
    onToggle,
}: {
    label: string;
    value: number | null;
    revealed: boolean;
    onToggle: () => void;
}) {
    const negative = value !== null && value < 0;
    return (
        <div className={"entry-balance-hint" + (negative ? " negative" : "")} aria-live="polite">
            {value === null ? (
                <span className="muted">&nbsp;</span>
            ) : (
                <>
                    {negative && <AlertTriangle size={13} aria-hidden="true" />}
                    <span className="entry-balance-text">
                        {negative ? "Saldo tidak cukup · " : ""}{label}:{" "}
                        <b>{revealed ? money(value) : MASKED_FULL}</b>
                    </span>
                    <button
                        type="button"
                        className="entry-balance-eye"
                        onClick={onToggle}
                        aria-pressed={revealed}
                        aria-label={revealed ? "Sembunyikan saldo" : "Tampilkan saldo"}
                    >
                        {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                </>
            )}
        </div>
    );
}
