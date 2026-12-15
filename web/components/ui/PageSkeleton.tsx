"use client";

/**
 * Quiet layout skeleton for initial cold load and lazy dynamic view loading.
 * Mirrors the Hero/PageSummary + 2 card blocks without raw inline sizing.
 */
export function PageSkeleton({ label = "Memuat data keuangan" }: { label?: string }) {
    return (
        <div className="page-skeleton" role="status" aria-label={label}>
            <div className="skeleton-hero" aria-hidden="true">
                <span className="skeleton-bone skeleton-eyebrow" />
                <span className="skeleton-bone skeleton-amount" />
                <div className="skeleton-row">
                    <span className="skeleton-bone skeleton-kpi" />
                    <span className="skeleton-bone skeleton-kpi" />
                </div>
            </div>
            <div className="card skeleton-card" aria-hidden="true">
                <span className="skeleton-bone skeleton-heading" />
                <span className="skeleton-bone skeleton-line" />
                <span className="skeleton-bone skeleton-line is-short" />
            </div>
            <div className="card skeleton-card" aria-hidden="true">
                <span className="skeleton-bone skeleton-heading" />
                <span className="skeleton-bone skeleton-line" />
                <span className="skeleton-bone skeleton-line" />
                <span className="skeleton-bone skeleton-line is-short" />
            </div>
        </div>
    );
}
