"use client";
import { money } from "../../../lib/domain";
import { type HealthGoal, shortDate } from "../../../lib/health";

const STATUS: Record<HealthGoal["status"], { label: string; cls: string }> = {
    achieved: { label: "Tercapai", cls: "income" },
    on_track: { label: "Sesuai jalur", cls: "income" },
    behind: { label: "Tertinggal", cls: "warn" },
    overdue: { label: "Lewat tenggat", cls: "expense-amt" },
    no_deadline: { label: "Tanpa tenggat", cls: "muted" },
};

/** Progress of each savings goal, monthly deposit needed and ETA at the current saving pace. */
export function GoalsHealthCard({ goals }: { goals: HealthGoal[] }) {
    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Target tabungan</h2>
                    <small className="muted">Perkiraan memakai rata-rata sisa uang per bulan</small>
                </div>
            </div>
            {goals.length === 0 ? (
                <p className="muted">Belum ada target. Buat target di menu Tabungan.</p>
            ) : (
                <div className="flat-list">
                    {goals.map(g => (
                        <div key={g.id} className="flat-row health-goal">
                            <div className="health-wf-row">
                                <strong>{g.name}</strong>
                                <span className={`health-goal-status ${STATUS[g.status].cls}`}>
                                    {STATUS[g.status].label}
                                </span>
                            </div>
                            <div className="health-progress" aria-hidden="true">
                                <span style={{ width: `${Math.min(100, g.percent)}%` }} />
                            </div>
                            <small className="muted">
                                {money(g.reserved)} dari {money(g.target)} ({g.percent}%)
                                {g.target_date ? ` · tenggat ${shortDate(g.target_date, true)}` : ""}
                                {g.monthly_suggestion ? ` · perlu ${money(g.monthly_suggestion)}/bln` : ""}
                                {g.eta_months && g.status !== "achieved" ? ` · ±${g.eta_months} bln lagi` : ""}
                            </small>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
