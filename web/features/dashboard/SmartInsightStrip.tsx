"use client";
import { useState } from "react";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Inbox, Info, Loader2 } from "lucide-react";
import { post } from "../../lib/api";
import type { Data, SmartInsight } from "../../lib/domain";
import { buildQuickReviewPayload } from "../reviews/reviewHelpers";

export function SmartInsightStrip({
    data,
    onNavigate,
    onResolved,
    onError,
}: {
    data: Data;
    onNavigate: (page: SmartInsight["action_page"], tab?: string) => void;
    onResolved: (msg: string) => void;
    onError?: (msg: string) => void;
}) {
    const [busy, setBusy] = useState(false);
    const top = data.smart_insights?.[0];
    if (!top) return null;

    const firstReview = top.id === "pending-reviews" ? data.reviews?.[0] : undefined;
    const quickPayload = firstReview ? buildQuickReviewPayload(firstReview, data) : null;

    async function quickApprove() {
        if (!firstReview || !quickPayload) return;
        setBusy(true);
        try {
            await post(`/reviews/${firstReview.id}/resolve`, { action: "post", transaction: quickPayload });
            onResolved("Draf berhasil disimpan ke Transaksi.");
        } catch (err) {
            onError?.(err instanceof Error ? err.message : "Gagal memproses draf.");
        } finally {
            setBusy(false);
        }
    }

    const Icon =
        top.severity === "action"
            ? Inbox
            : top.severity === "warning"
              ? AlertTriangle
              : top.severity === "positive"
                ? CheckCircle2
                : Info;

    return (
        <div className={`smart-insight-strip severity-${top.severity}`} role="status">
            <div className="sis-main">
                <span className="sis-icon">
                    <Icon size={16} />
                </span>
                <div className="sis-copy">
                    <strong>{top.title}</strong>
                    {top.detail && <small>{top.detail}</small>}
                </div>
            </div>
            <div className="sis-actions">
                {quickPayload && (
                    <button
                        type="button"
                        className="btn primary sm"
                        disabled={busy}
                        aria-busy={busy || undefined}
                        onClick={quickApprove}
                    >
                        {busy ? <Loader2 size={13} className="spin-icon" aria-hidden="true" /> : <Check size={13} />}{" "}
                        Simpan 1-Klik
                    </button>
                )}
                {top.action_label && (
                    <button
                        type="button"
                        className="btn sm"
                        disabled={busy}
                        onClick={() => onNavigate(top.action_page, top.action_tab)}
                    >
                        {top.action_label} <ArrowRight size={13} />
                    </button>
                )}
            </div>
        </div>
    );
}
