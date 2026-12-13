"use client";
import { ChevronRight } from "lucide-react";
import { EmptyState, Modal } from "../../../components/ui";
import { money } from "../../../lib/domain";
import { type SmallLeaksData, shortDate } from "../../../lib/health";

/** In-place sheet for "Belanja kecil <= Rp50.000" over the last 4 cycles (honest range label + clickable items). */
export function SmallLeaksSheet({
    leaks,
    onClose,
    onOpenTxId,
}: {
    leaks: SmallLeaksData;
    onClose: () => void;
    onOpenTxId: (txId: string) => void;
}) {
    const cycles = leaks.cycles || 4;
    const rangeLabel =
        leaks.window_start && leaks.window_end
            ? `${shortDate(leaks.window_start)} – ${shortDate(leaks.window_end)}`
            : `${cycles} siklus terakhir`;
    const merchants = leaks.top_merchants || [];
    const categories = leaks.top_categories || [];
    const recent = leaks.recent_items || [];

    return (
        <Modal
            title={`Belanja Kecil ≤ ${money(leaks.threshold)}`}
            subtitle={`${cycles} siklus terakhir (${rangeLabel}) · rata-rata ${money(leaks.monthly_average)}/siklus`}
            onClose={onClose}
            variant="drawer"
        >
            <div className="form drill-sheet" style={{ gap: "var(--space-16)" }}>
                <div className="health-kv-row" style={{ margin: 0 }}>
                    <span>
                        <small className="muted">Total {cycles} siklus</small>
                        <strong className="tabular">{money(leaks.total)}</strong>
                    </span>
                    <span>
                        <small className="muted">Frekuensi</small>
                        <strong className="tabular">
                            {leaks.count} transaksi ({leaks.share_percent}%)
                        </strong>
                    </span>
                </div>

                {merchants.length > 0 && (
                    <div>
                        <h3 className="health-subhead" style={{ marginTop: "var(--space-4)" }}>
                            Penyumbang teratas
                        </h3>
                        <div className="flat-list">
                            {merchants.map((m, i) => (
                                <div key={`${m.name}-${i}`} className="flat-row health-wf-row">
                                    <span>
                                        {m.name}
                                        <small className="muted health-sub">{m.count}x transaksi</small>
                                    </span>
                                    <span className="tabular">{money(m.total)}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {categories.length > 0 && (
                    <div>
                        <h3 className="health-subhead" style={{ marginTop: "var(--space-4)" }}>
                            Kategori teratas
                        </h3>
                        <div className="flat-list">
                            {categories.map(c => (
                                <div key={c.category_name} className="flat-row health-wf-row">
                                    <span>
                                        {c.category_name}
                                        <small className="muted health-sub">{c.count}x transaksi</small>
                                    </span>
                                    <span className="tabular">{money(c.total)}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {recent.length > 0 ? (
                    <div>
                        <h3 className="health-subhead" style={{ marginTop: "var(--space-4)" }}>
                            Transaksi terbaru (ketuk untuk detail)
                        </h3>
                        <div className="flat-list">
                            {recent.map(item => (
                                <button
                                    key={item.transaction_id}
                                    type="button"
                                    className="flat-row health-action-row"
                                    onClick={() => {
                                        onClose();
                                        onOpenTxId(item.transaction_id);
                                    }}
                                >
                                    <span>
                                        {item.name}
                                        <small className="muted health-sub">
                                            {item.category_name} · {shortDate(item.date)}
                                        </small>
                                    </span>
                                    <span className="health-row-cta tabular">
                                        {money(item.amount)} <ChevronRight size={14} />
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <EmptyState
                        compact
                        title="Belum ada transaksi kecil"
                        description={`Transaksi ≤ ${money(leaks.threshold)} dalam ${cycles} siklus terakhir akan muncul di sini.`}
                    />
                )}
            </div>
        </Modal>
    );
}
