"use client";
import { money } from "../../../lib/domain";
import { GRADE_LABEL, type HealthNeedsWants } from "../../../lib/health";
import { NATURE_LABELS } from "../../../lib/planTypes";

const SEG_CLASS = { need: "hseg-bills", want: "hseg-budgets", saving: "hseg-free" } as const;

/** 50/30/20: needs, wants and savings as a share of income over the last complete cycles. */
export function NeedsWantsCard({
    split,
    onOpenCategories,
}: {
    split: HealthNeedsWants;
    onOpenCategories?: () => void;
}) {
    const income = Math.max(1, split.income_monthly_average);
    const needsLink = (!split.classified || split.unclassified_percent > 0) && Boolean(onOpenCategories);

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Kebutuhan · Keinginan · Tabungan</h2>
                    <small className="muted">
                        Patokan 50/30/20, rata-rata {split.cycles || 0} siklus lengkap terakhir
                    </small>
                </div>
                {needsLink && (
                    <button type="button" className="text-btn" onClick={onOpenCategories}>
                        Atur sifat di Kategori →
                    </button>
                )}
            </div>
            {!split.classified ? (
                <p className="muted">
                    Tandai jenis tiap kategori (Kebutuhan, Keinginan, atau Tabungan/Investasi) di menu Kategori.
                    Subkategori ikut jenis induknya.
                </p>
            ) : (
                <>
                    <div className="health-stack-bar" role="img" aria-label="Porsi kebutuhan, keinginan, dan tabungan">
                        {split.rows.map(r =>
                            r.monthly_average > 0 ? (
                                <span
                                    key={r.nature}
                                    className={SEG_CLASS[r.nature]}
                                    style={{ width: `${Math.min(100, (100 * r.monthly_average) / income)}%` }}
                                />
                            ) : null,
                        )}
                    </div>
                    <div className="flat-list">
                        {split.rows.map(r => (
                            <div key={r.nature} className="flat-row health-wf-row">
                                <span>
                                    <i className={`health-dot ${SEG_CLASS[r.nature]}`} aria-hidden="true" />
                                    {NATURE_LABELS[r.nature]}
                                    <small className="muted health-sub">
                                        {money(r.monthly_average)}/bln · target {r.nature === "saving" ? "≥" : "≤"}{" "}
                                        {r.target_percent}%
                                    </small>
                                </span>
                                <span className={`health-grade grade-${r.status}`}>
                                    <i aria-hidden="true" />
                                    <strong className="tabular">{r.percent ?? "—"}%</strong> {GRADE_LABEL[r.status]}
                                </span>
                            </div>
                        ))}
                    </div>
                    {split.unclassified_percent > 0 && (
                        <small className="muted">
                            {split.unclassified_percent}% belanja ({money(split.unclassified_monthly_average)}/bln)
                            belum punya jenis kategori, jadi belum masuk hitungan.
                        </small>
                    )}
                </>
            )}
        </section>
    );
}
