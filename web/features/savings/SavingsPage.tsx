"use client";
import { Medallion, PageSummary, RollingMoney } from "../../components/ui";
import { type Data, money } from "../../lib/domain";
import { GoalsBoard } from "./GoalsBoard";

/**
 * Tabungan: savings envelopes with a summary of what is set aside and what this month should add,
 * then one card per target (GoalsBoard).
 * The guilloche medallion on the right is the page's one decorative moment: it doubles as the total progress.
 */
export function SavingsPage({ data, onDone }: { data: Data; onDone: (msg?: string) => void }) {
    const goals = data.goals || [];
    const reserved = goals.reduce((s, g) => s + g.reserved, 0);
    const target = goals.reduce((s, g) => s + g.target, 0);
    const monthly = goals.reduce((s, g) => s + ((g.remaining_target || 0) > 0 ? g.monthly_suggestion || 0 : 0), 0);
    const pct = target > 0 ? Math.min(100, Math.round((100 * reserved) / target)) : 0;
    const s = data.summary;
    const savedThisMonth = Math.max(0, s.income - s.expense);
    const rate = s.income > 0 ? Math.round((100 * (s.income - s.expense)) / s.income) : 0;

    return (
        <div className="stack" style={{ gap: "var(--space-20)" }}>
            <PageSummary
                label="Terkumpul di amplop"
                privacy
                amount={<RollingMoney value={reserved} scope="balance" intro="savings" />}
                action={
                    target > 0 ? (
                        <Medallion className="savings-medallion" value={pct} headline={`${Math.min(100, Math.round(pct))}%`} caption="tercapai" ariaLabel={`${Math.min(100, Math.round(pct))}% dari total target terkumpul`} />
                    ) : undefined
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
            <GoalsBoard data={data} onDone={onDone} />
        </div>
    );
}
