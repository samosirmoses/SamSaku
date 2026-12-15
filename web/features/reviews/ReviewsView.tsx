"use client";
import { useState } from "react";
import { Check, Inbox, Loader2, Pencil, X } from "lucide-react";
import { EmptyState, ErrorNote, FormActions } from "../../components/ui";
import { post } from "../../lib/api";
import { type Data, type Review, kindLabels, money, shortDate } from "../../lib/domain";
import { buildQuickReviewPayload, sourceLabel } from "./reviewHelpers";

export function ReviewsView({
    data,
    reviews,
    highlightIds,
    onSelect,
    onResolved,
}: {
    data: Data;
    reviews: Review[];
    highlightIds?: Set<string>;
    onSelect: (r: Review) => void;
    onResolved: (msg: string) => void;
}) {
    const [busyState, setBusyState] = useState<{ id: string; action: "post" | "ignore" } | null>(null);
    const [bulkBusy, setBulkBusy] = useState(false);
    const [error, setError] = useState("");
    const readyItems = reviews
        .map(r => ({ review: r, payload: buildQuickReviewPayload(r, data) }))
        .filter((item): item is { review: Review; payload: Record<string, unknown> } => item.payload !== null);

    async function resolveQuick(r: Review, action: "post" | "ignore") {
        if (bulkBusy) return;
        const quickPayload = action === "post" ? buildQuickReviewPayload(r, data) : null;
        setBusyState({ id: r.id, action });
        setError("");
        try {
            if (action === "post" && quickPayload) {
                await post(`/reviews/${r.id}/resolve`, { action: "post", transaction: quickPayload });
                onResolved("Draf berhasil disimpan sebagai transaksi.");
            } else {
                await post(`/reviews/${r.id}/resolve`, { action: "ignore" });
                onResolved("Bukti diabaikan.");
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal memproses bukti.");
        } finally {
            setBusyState(null);
        }
    }

    async function resolveAllReady() {
        if (bulkBusy || busyState !== null || readyItems.length === 0) return;
        setBulkBusy(true);
        setError("");
        let ok = 0;
        let fail = 0;
        let lastErr = "";
        try {
            for (const { review, payload } of readyItems) {
                try {
                    await post(`/reviews/${review.id}/resolve`, { action: "post", transaction: payload });
                    ok += 1;
                } catch (err) {
                    fail += 1;
                    lastErr = err instanceof Error ? err.message : "Gagal memproses bukti.";
                }
            }
            if (fail === 0) {
                onResolved(`${ok} draf berhasil disimpan.`);
            } else {
                const summary = `${ok} disimpan, ${fail} gagal: ${lastErr}`;
                setError(summary);
                if (ok > 0) onResolved(summary);
            }
        } finally {
            setBulkBusy(false);
        }
    }

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Antrean Tinjauan Bukti &amp; Draf</h2>
                    <small className="muted">
                        Pesan dari Telegram, myBCA, atau GoPay yang menunggu persetujuan sebelum masuk ke Buku Kas.
                    </small>
                </div>
                {readyItems.length > 0 ? (
                    <button
                        type="button"
                        className="btn primary sm"
                        disabled={bulkBusy || busyState !== null}
                        aria-busy={bulkBusy || undefined}
                        onClick={resolveAllReady}
                    >
                        {bulkBusy ? (
                            <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                        ) : (
                            <Check size={14} aria-hidden="true" />
                        )}
                        Simpan semua yang siap
                    </button>
                ) : (
                    <Inbox size={18} aria-hidden="true" />
                )}
            </div>

            <ErrorNote message={error} reserveSpace />

            {reviews.length ? (
                <div className="review-cards-stack">
                    {reviews.map(r => {
                        const quickPayload = buildQuickReviewPayload(r, data);
                        const p = r.parsed;
                        const pKind = p?.kind || "expense";
                        const acc = data.accounts.find(
                            a => a.id === ((quickPayload?.account_id as string) || p?.account_id)
                        );
                        const toAcc = p?.to_account_id ? data.accounts.find(a => a.id === p.to_account_id) : null;
                        const cat = p?.category_id ? data.categories.find(c => c.id === p.category_id) : null;
                        const isFresh = highlightIds?.has(r.id);

                        return (
                            <div key={r.id} className={"review-item-card" + (isFresh ? " pulse-new" : "")}>
                                <div className="review-item-top">
                                    <div className="review-source-row">
                                        <span className="review-source-badge">{sourceLabel(r.source)}</span>
                                        {p?.kind && <span className="muted">{kindLabels[pKind]}</span>}
                                        {r.occurred_at && (
                                            <small className="muted">
                                                ·{" "}
                                                {new Date(r.occurred_at).toLocaleString("id-ID", {
                                                    day: "numeric",
                                                    month: "short",
                                                    hour: "2-digit",
                                                    minute: "2-digit",
                                                    timeZone: "Asia/Jakarta",
                                                })}
                                            </small>
                                        )}
                                    </div>
                                    {p?.amount ? (
                                        <strong
                                            className={
                                                pKind === "income" || pKind === "refund"
                                                    ? "income"
                                                    : pKind === "transfer"
                                                      ? "transfer-amt"
                                                      : undefined
                                            }
                                        >
                                            {pKind === "income" || pKind === "refund" ? "+" : pKind === "transfer" ? "⇄ " : "−"}
                                            {money(p.amount)}
                                        </strong>
                                    ) : (
                                        <small className="muted">Nominal perlu dicek</small>
                                    )}
                                </div>

                                <p className="review-item-text">{r.text}</p>

                                {(acc || cat || p?.date) && (
                                    <div className="review-parsed-tags">
                                        {acc && (
                                            <span className="tx-split-pill">
                                                Dompet: {pKind === "transfer" && toAcc ? `${acc.name} → ${toAcc.name}` : acc.name}
                                            </span>
                                        )}
                                        {cat && <span className="tx-split-pill">Kategori: {cat.name}</span>}
                                        {p?.date && <span className="tx-split-pill">Tgl: {shortDate(p.date)}</span>}
                                    </div>
                                )}

                                <FormActions
                                    className="review-item-actions"
                                    busy={bulkBusy || busyState?.id === r.id}
                                    secondary={[
                                        {
                                            id: "ignore",
                                            label: "Abaikan",
                                            icon: <X size={13} />,
                                            className: "sm",
                                            busy: busyState?.id === r.id && busyState.action === "ignore",
                                            onClick: () => resolveQuick(r, "ignore"),
                                        },
                                        ...(quickPayload
                                            ? [
                                                  {
                                                      id: "edit",
                                                      label: "Ubah / Tautkan…",
                                                      icon: <Pencil size={13} />,
                                                      className: "sm",
                                                      onClick: () => onSelect(r),
                                                  },
                                              ]
                                            : []),
                                    ]}
                                    primary={
                                        quickPayload
                                            ? {
                                                  id: "post",
                                                  label: "Simpan 1-Klik",
                                                  icon: <Check size={14} />,
                                                  className: "sm",
                                                  busy: busyState?.id === r.id && busyState.action === "post",
                                                  onClick: () => resolveQuick(r, "post"),
                                              }
                                            : {
                                                  id: "edit",
                                                  label: "Ubah / Tautkan…",
                                                  icon: <Pencil size={13} />,
                                                  variant: "default",
                                                  className: "sm",
                                                  onClick: () => onSelect(r),
                                              }
                                    }
                                />
                            </div>
                        );
                    })}
                </div>
            ) : (
                <EmptyState
                    art="receipt"
                    title="Semua bukti sudah ditinjau"
                    description="Tidak ada pesan atau draf yang menunggu persetujuan saat ini."
                    compact
                />
            )}
        </section>
    );
}
