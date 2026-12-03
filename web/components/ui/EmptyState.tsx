"use client";
import type { ReactNode } from "react";

export function EmptyState({
    icon,
    title,
    description,
    actionLabel,
    onAction,
    compact = false,
}: {
    icon?: ReactNode;
    title: string;
    description?: string;
    actionLabel?: string;
    onAction?: () => void;
    compact?: boolean;
}) {
    return (
        <div className={"empty-state-box" + (compact ? " compact" : "")}>
            {icon && <span className="empty-state-icon" aria-hidden="true">{icon}</span>}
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
