"use client";
import type { ChangeEvent } from "react";
import { Camera, Loader2 } from "lucide-react";
import { money } from "../../lib/domain";

export type EntryReceiptBannerProps = {
    scanning: boolean;
    usedScan: boolean;
    scanInfo: string;
    receiptPreviewUrl: string;
    amountOptions: number[];
    currentAmount: number;
    onFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
    onSelectAmount: (val: string) => void;
};

export function EntryReceiptBanner({
    scanning,
    usedScan,
    scanInfo,
    receiptPreviewUrl,
    amountOptions,
    currentAmount,
    onFileChange,
    onSelectAmount,
}: EntryReceiptBannerProps) {
    const pickerLabel = receiptPreviewUrl || usedScan ? "Ganti foto" : "Pilih foto struk";
    return (
        <div className="receipt-banner-wrap">
            <div className={"receipt-autofill" + (scanning || receiptPreviewUrl ? " highlighted" : "")}>
                {receiptPreviewUrl && (
                    <img className="receipt-thumb" src={receiptPreviewUrl} alt="Pratinjau foto struk" />
                )}
                <div className="receipt-autofill-text">
                    <strong>
                        <Camera size={14} aria-hidden="true" />
                        {scanning ? "Memindai foto struk" : usedScan ? "Hasil scan struk AI" : "Scan struk AI"}
                    </strong>
                    <small>
                        {scanInfo ||
                            (scanning
                                ? "Membaca nominal, tanggal, dan kategori…"
                                : "Pilih atau foto struk untuk mengisi otomatis.")}
                    </small>
                </div>
                <label className="btn sm receipt-upload-btn" aria-busy={scanning || undefined}>
                    {scanning && <Loader2 size={14} className="spin-icon" aria-hidden="true" />}
                    <span>{pickerLabel}</span>
                    <input type="file" accept="image/*" disabled={scanning} onChange={onFileChange} />
                </label>
            </div>
            {amountOptions.length > 1 && (
                <div className="amount-options-row" role="group" aria-label="Pilihan nominal dari struk">
                    <span className="amount-options-label">Nominal terdeteksi:</span>
                    {amountOptions.map(opt => (
                        <button
                            key={opt}
                            type="button"
                            className={"nominal-chip" + (currentAmount === opt ? " active" : "")}
                            onClick={() => onSelectAmount(String(opt))}
                        >
                            {money(opt)}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
