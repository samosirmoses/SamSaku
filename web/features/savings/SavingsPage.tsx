"use client";
import { BalancePrivacyToggle } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Data, heroAmountClass, money } from "../../lib/domain";
import { GoalsPanel } from "../budgets/GoalsPanel";

/** Tabungan: savings envelopes with a summary of what is set aside and what this month should add. */
export function SavingsPage({ data, onDone }: { data: Data; onDone: (msg?: string) => void }) {
    const { hideBalances, fmtBalance } = usePrivacy();
    const goals = data.goals || [];
    const reserved = goals.reduce((s, g) => s + g.reserved, 0);
    const target = goals.reduce((s, g) => s + g.target, 0);
    const monthly = goals.reduce((s, g) => s + ((g.remaining_target || 0) > 0 ? g.monthly_suggestion || 0 : 0), 0);
    const pct = target > 0 ? Math.min(100, Math.round((100 * reserved) / target)) : 0;
    const s = data.summary;
    const savedThisMonth = Math.max(0, s.income - s.expense);
    const rate = s.income > 0 ? Math.round((100 * (s.income - s.expense)) / s.income) : 0;
    const heroFormatted = fmtBalance(reserved);

    return (
        <div className="stack" style={{ gap: 20 }}>
            <section className="hero clean-hero">
                <div className="clean-hero-main">
                    <div className="hero-balance-col">
                        <div className="hero-eyebrow-row">
                            <p className="hero-eyebrow">Terkumpul di amplop tabungan</p>
                            <BalancePrivacyToggle variant="hero" />
                        </div>
                        <h2 className={heroAmountClass(heroFormatted, hideBalances)}>{heroFormatted}</h2>
                    </div>
                </div>
                <div className="hero-cashflow-bar">
                    <div className="hero-cf-item">
                        <span>Total target</span>
                        <strong>{money(target)}</strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Setoran disarankan / bulan</span>
                        <strong>{money(monthly)}</strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Sisa kas bulan ini</span>
                        <strong className={savedThisMonth > 0 ? "cf-in" : ""}>
                            {money(savedThisMonth)} {s.income > 0 ? `(${rate}%)` : ""}
                        </strong>
                    </div>
                </div>
                {target > 0 && (
                    <div className="bar-line hero-progress" aria-label={`${pct}% dari total target`}>
                        <span className="bar-track">
                            <span className="bar bar-safe" style={{ width: `${Math.max(2, pct)}%` }} />
                        </span>
                        <small>{pct}% tercapai</small>
                    </div>
                )}
            </section>
            <GoalsPanel data={data} onDone={onDone} />
        </div>
    );
}
