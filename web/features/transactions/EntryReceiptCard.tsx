"use client";
import { Camera, Sparkles } from "lucide-react";
import { money } from "../../lib/domain";

export function EntryReceiptCard({
    inputId,
    scanning,
    usedScan,
    scanInfo,
    receiptPreviewUrl,
    amountOptions,
    numAmount,
    disabled = false,
    onPickAmount,
}: {
    inputId: string;
    scanning: boolean;
    usedScan: boolean;
    scanInfo: string;
    receiptPreviewUrl: string;
    amountOptions: number[];
    numAmount: number;
    disabled?: boolean;
    onPickAmount: (val: number) => void;
}) {
    const busy = scanning || disabled;
    const statusText = scanning
        ? "Sedang mengenali nominal, dompet, & kategori…"
        : scanInfo
          ? scanInfo
          : usedScan
            ? "Foto struk belum terbaca — pilih ulang atau isi manual."
            : "Pilih foto struk atau bukti transfer untuk auto-fill AI";

    return (
        <div className="entry-receipt-card">
            <div className="entry-receipt-main">
                {receiptPreviewUrl && (
                    <img src={receiptPreviewUrl} alt="Pratinjau struk" className="entry-receipt-thumb" />
                )}
                <div className="entry-receipt-body">
                    <strong>
                        <Sparkles size={14} aria-hidden="true" />
                        <span>Auto-Fill Struk AI</span>
                    </strong>
                    <small>{statusText}</small>
                </div>
                <label
                    htmlFor={inputId}
                    aria-disabled={busy}
                    className={"btn primary entry-receipt-cta" + (busy ? " is-disabled" : "")}
                >
                    <Camera size={16} aria-hidden="true" />
                    <span>{scanning ? "Membaca…" : receiptPreviewUrl ? "Ganti Foto" : "Pilih Foto Struk"}</span>
                </label>
            </div>

            {amountOptions.length > 1 && (
                <div className="entry-receipt-amounts">
                    <small>Kandidat total dari struk:</small>
                    <div className="entry-receipt-chips" role="group" aria-label="Kandidat total dari struk">
                        {amountOptions.map(val => (
                            <button
                                key={val}
                                type="button"
                                className={"entry-receipt-chip" + (numAmount === val ? " active" : "")}
                                onClick={() => onPickAmount(val)}
                            >
                                {money(val)}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
