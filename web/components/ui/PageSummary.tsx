"use client";
import { ChevronRight } from "lucide-react";
import { isValidElement, type ReactNode } from "react";
import { usePrivacy } from "../../hooks/usePrivacy";
import { money } from "../../lib/format";
import { BalancePrivacyToggle } from "./Money";

/** Warna seri grafik untuk bar komposisi dan penanda di labelnya (UI_UX_RULES §1.8: urutan tetap). */
export type SummarySwatch = 1 | 2 | 3;

export type PageSummaryItem = {
    label: string;
    value: ReactNode;
    /** Colour the value only when the sign carries meaning (gain/loss); everything else stays `--ink`. */
    tone?: "pos" | "neg";
    /** Penanda warna yang menghubungkan angka ini dengan potongannya di bar komposisi. */
    swatch?: SummarySwatch;
    /** Bila ada, nilai menjadi tautan ke halaman yang merinci angka ini. */
    onClick?: () => void;
    /** Nama tujuan tautan untuk pembaca layar, mis. `Buka Tabungan`. */
    linkLabel?: string;
};

export type SummaryComposition = {
    ariaLabel: string;
    parts: { key: string; pct: number; swatch: SummarySwatch }[];
};

/**
 * Light page summary on the canvas (Tagihan, Dompet, Aset, Tabungan). The dark pine Hero is reserved for
 * Beranda (UI_UX_RULES §1 Panduan, §5.2); other pages open with this quieter block: label, one big number,
 * an optional action on the right, an optional progress line or composition bar (whose segments are the
 * supporting figures below it, linked by colour swatches), then up to three supporting figures.
 */
export function PageSummary({
    label,
    amount,
    amountLength,
    privacy = false,
    action,
    progress,
    composition,
    items,
}: {
    label: string;
    amount: ReactNode;
    amountLength?: number;
    privacy?: boolean;
    action?: ReactNode;
    progress?: {
        pct: number;
        caption: string;
        ariaLabel: string;
        /** Warna bar (`budgetTone`): aman, mendekati, atau lewat. Bawaan `safe`. */
        tone?: "safe" | "warn" | "over";
        /** Penanda "batas wajar hari ini" dalam persen lebar bar, mis. persen hari siklus yang sudah lewat. */
        marker?: number;
    };
    composition?: SummaryComposition;
    items: PageSummaryItem[];
}) {
    const { hideBalances } = usePrivacy();
    const amountScope = isValidElement(amount) ? (amount.props as { scope?: string })?.scope : undefined;
    const skipShrink = hideBalances && (privacy || amountScope === "balance");
    const measuredLength = skipShrink
        ? 0
        : typeof amountLength === "number"
          ? amountLength
          : isValidElement(amount) && typeof (amount.props as { value?: unknown })?.value === "number"
            ? money((amount.props as { value: number }).value).length
            : typeof amount === "string"
              ? amount.length
              : 0;
    const amtSizeClass = measuredLength >= 15 ? "ps-amt-sm" : measuredLength >= 12 ? "ps-amt-md" : "";

    return (
        <section className="page-summary" aria-label={label}>
            <div className="ps-head">
                <div className="ps-balance">
                    <div className="ps-label-row">
                        <p className="ps-label">{label}</p>
                        {privacy && <BalancePrivacyToggle variant="card" />}
                    </div>
                    <p className={"ps-amount" + (amtSizeClass ? " " + amtSizeClass : "")}>{amount}</p>
                </div>
                {action && <div className="ps-action">{action}</div>}
            </div>
            {progress && (
                <div className="bar-line ps-progress" role="img" aria-label={progress.ariaLabel}>
                    <span className={"bar-track" + (progress.marker != null ? " ps-progress-track" : "")}>
                        <span className={`bar bar-${progress.tone || "safe"}`} style={{ width: `${Math.max(2, progress.pct)}%` }} />
                        {progress.marker != null && progress.marker > 0 && progress.marker < 100 && (
                            <span className="pace-marker" style={{ left: `${progress.marker}%` }} />
                        )}
                    </span>
                    <small>{progress.caption}</small>
                </div>
            )}
            {composition && composition.parts.length > 0 && (
                <div className="ps-composition" role="img" aria-label={composition.ariaLabel}>
                    {composition.parts.map(p => (
                        <span key={p.key} className={`ps-seg swatch-${p.swatch}`} style={{ flexGrow: Math.max(p.pct, 1.5) }} />
                    ))}
                </div>
            )}
            <dl className="ps-items">
                {items.map(item => (
                    <div key={item.label} className="ps-item">
                        <dt>
                            {item.swatch && <i className={`ps-swatch swatch-${item.swatch}`} aria-hidden="true" />}
                            {item.label}
                        </dt>
                        <dd className={item.tone ? `is-${item.tone}` : undefined}>
                            {item.onClick ? (
                                <button type="button" className="ps-link" onClick={item.onClick} aria-label={item.linkLabel}>
                                    {item.value}
                                    <ChevronRight size={14} aria-hidden="true" />
                                </button>
                            ) : (
                                item.value
                            )}
                        </dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
