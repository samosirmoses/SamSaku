"use client";
import type { ReactNode } from "react";
import { BalancePrivacyToggle } from "./Money";

export type PageSummaryItem = {
    label: string;
    value: ReactNode;
    /** Colour the value only when the sign carries meaning (gain/loss); everything else stays `--ink`. */
    tone?: "pos" | "neg";
};

/**
 * Light page summary on the canvas (Tagihan, Dompet, Aset, Tabungan). The dark pine Hero is reserved for
 * Beranda (UI_UX_RULES §1 Panduan, §5.2); other pages open with this quieter block: label, one big number,
 * an optional action on the right, an optional progress line, then up to three supporting figures.
 */
export function PageSummary({
    label,
    amount,
    privacy = false,
    action,
    progress,
    items,
}: {
    label: string;
    amount: ReactNode;
    privacy?: boolean;
    action?: ReactNode;
    progress?: { pct: number; caption: string; ariaLabel: string };
    items: PageSummaryItem[];
}) {
    return (
        <section className="page-summary" aria-label={label}>
            <div className="ps-head">
                <div className="ps-balance">
                    <div className="ps-label-row">
                        <p className="ps-label">{label}</p>
                        {privacy && <BalancePrivacyToggle variant="card" />}
                    </div>
                    <p className="ps-amount">
                        {/* Kunci ikut nilai: saat bulan/saldo berganti, angka baru naik halus (motion.css §8). */}
                        <span key={typeof amount === "string" ? amount : undefined} className="figure-swap">
                            {amount}
                        </span>
                    </p>
                </div>
                {action && <div className="ps-action">{action}</div>}
            </div>
            {progress && (
                <div className="bar-line ps-progress" role="img" aria-label={progress.ariaLabel}>
                    <span className="bar-track">
                        <span className="bar bar-safe" style={{ width: `${Math.max(2, progress.pct)}%` }} />
                    </span>
                    <small>{progress.caption}</small>
                </div>
            )}
            <dl className="ps-items">
                {items.map(item => (
                    <div key={item.label} className="ps-item">
                        <dt>{item.label}</dt>
                        <dd className={item.tone ? `is-${item.tone}` : undefined}>{item.value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
