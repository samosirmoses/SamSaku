"use client";
import type { ReactNode } from "react";
import { EngravedArt, type EngravedArtName } from "./EngravedArt";

export function EmptyState({
    icon,
    art,
    title,
    description,
    actionLabel,
    onAction,
    compact = false,
}: {
    icon?: ReactNode;
    /** Ilustrasi garis ukir; bila ada, menggantikan ikon kecil. Hanya untuk keadaan kosong satu halaman penuh atau kartu utama. */
    art?: EngravedArtName;
    title: string;
    description?: string;
    actionLabel?: string;
    onAction?: () => void;
    compact?: boolean;
}) {
    return (
        <div className={"empty-state-box" + (compact ? " compact" : "") + (art ? " has-art" : "")}>
            {art ? <EngravedArt name={art} /> : icon && <span className="empty-state-icon" aria-hidden="true">{icon}</span>}
            <div className="empty-state-copy">
                <strong>{title}</strong>
                {description && <p className="muted">{description}</p>}
            </div>
            {actionLabel && onAction && (
                <button type="button" className="btn primary sm" onClick={onAction}>
                    {actionLabel}
                </button>
            )}
        </div>
    );
}
