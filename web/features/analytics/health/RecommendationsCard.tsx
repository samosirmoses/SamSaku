"use client";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Info } from "lucide-react";
import { Fragment } from "react";
import { groupHealthInsights, type HealthInsight } from "../../../lib/health";

const SEVERITY_ICON = {
    action: AlertCircle,
    warning: AlertTriangle,
    info: Info,
    positive: CheckCircle2,
} as const;

/** "Rekomendasi": all health insights in a single flat divided list grouped by priority. */
export function RecommendationsCard({
    insights,
    onNav,
}: {
    insights: HealthInsight[];
    onNav?: (page: string, tab?: string) => void;
}) {
    const groups = groupHealthInsights(insights);

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Rekomendasi</h2>
                    <small className="muted">Langkah prioritas dari kondisi keuangan hari ini</small>
                </div>
            </div>

            {groups.length === 0 ? (
                <p className="muted">
                    Belum ada rekomendasi khusus. Catat transaksi beberapa hari agar diagnosis makin lengkap.
                </p>
            ) : (
                <div className="flat-list health-rec-list">
                    {groups.map(group => (
                        <Fragment key={group.key}>
                            <h3 className="health-rec-group">{group.label}</h3>
                            {group.items.map(item => {
                                const Icon = SEVERITY_ICON[item.severity];
                                const clickable = Boolean(item.action_page && onNav);
                                if (clickable) {
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            className="flat-row health-action-row"
                                            onClick={() => onNav?.(item.action_page!, item.action_tab)}
                                        >
                                            <span className="insight-line-copy">
                                                <Icon size={15} className={`insight-ico-${item.severity}`} />
                                                <span>
                                                    <strong>{item.title}</strong>
                                                    <small>{item.detail}</small>
                                                </span>
                                            </span>
                                            <span className="health-row-cta">
                                                {item.action_label || "Buka"} <ChevronRight size={14} />
                                            </span>
                                        </button>
                                    );
                                }
                                return (
                                    <div key={item.id} className="flat-row">
                                        <span className="insight-line-copy">
                                            <Icon size={15} className={`insight-ico-${item.severity}`} />
                                            <span>
                                                <strong>{item.title}</strong>
                                                <small>{item.detail}</small>
                                            </span>
                                        </span>
                                    </div>
                                );
                            })}
                        </Fragment>
                    ))}
                </div>
            )}
        </section>
    );
}
