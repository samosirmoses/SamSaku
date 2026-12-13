"use client";
import { PageSummary } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Data, money } from "../../lib/domain";
import { GoalsPanel } from "../budgets/GoalsPanel";

/** Tabungan: savings envelopes with a summary of what is set aside and what this month should add. */
export function SavingsPage({ data, onDone }: { data: Data; onDone: (msg?: string) => void }) {
    const { fmtBalance } = usePrivacy();
    const goals = data.goals || [];
    const reserved = goals.reduce((s, g) => s + g.reserved, 0);
    const target = goals.reduce((s, g) => s + g.target, 0);
    const monthly = goals.reduce((s, g) => s + ((g.remaining_target || 0) > 0 ? g.monthly_suggestion || 0 : 0), 0);
    const pct = target > 0 ? Math.min(100, Math.round((100 * reserved) / target)) : 0;
    const s = data.summary;
    const savedThisMonth = Math.max(0, s.income - s.expense);
    const rate = s.income > 0 ? Math.round((100 * (s.income - s.expense)) / s.income) : 0;

    return (
        <div className="stack" style={{ gap: 20 }}>
            <PageSummary
                label="Terkumpul di amplop tabungan"
                privacy
                amount={fmtBalance(reserved)}
                progress={
                    target > 0
                        ? { pct, caption: `${pct}% tercapai`, ariaLabel: `${pct}% dari total target` }
                        : undefined
                }
                items={[
                    { label: "Total target", value: money(target) },
                    { label: "Setoran disarankan / bulan", value: money(monthly) },
                    {
                        label: "Sisa kas bulan ini",
                        value: `${money(savedThisMonth)}${s.income > 0 ? ` (${rate}%)` : ""}`,
                    },
                ]}
            />
            <GoalsPanel data={data} onDone={onDone} />
        </div>
    );
}
