"use client";
import { ChevronRight } from "lucide-react";
import { RollingMoney } from "../../components/ui";
import type { CycleStatus } from "../../lib/cycleStatus";
import { compactMoney, money } from "../../lib/domain";

export function CycleBridge({
    status,
    income,
    expense,
    net,
    savingsRate,
    hasPrevious,
    prevLabel,
    prevIncome,
    prevExpense,
    onOpenIncome,
}: {
    status: CycleStatus;
    income: number;
    expense: number;
    net: number;
    savingsRate: number;
    hasPrevious: boolean;
    prevLabel: string;
    prevIncome: number;
    prevExpense: number;
    onOpenIncome: () => void;
}) {
    return (
        <section className="card">
            <div className={`cycle-status-line tone-${status.tone}`}>
                <strong>{status.title}</strong>
                <span>{status.detail}</span>
            </div>
            <div className="section-title" style={{ marginBottom: "var(--space-6)" }}>
                <div>
                    <h2>Arus Kas Siklus Ini</h2>
                </div>
            </div>
            <div className="cash-ledger">
                <button type="button" className="ledger-line ledger-link" onClick={onOpenIncome}>
                    <span className="ledger-label">
                        Uang masuk <ChevronRight size={13} aria-hidden="true" />
                    </span>
                    <strong className="income">
                        <RollingMoney value={income} signed intro="bridge-in" />
                    </strong>
                    {hasPrevious && (
                        <small>
                            {prevLabel}: {compactMoney(prevIncome)}
                        </small>
                    )}
                </button>
                <div className="ledger-line">
                    <span className="ledger-label">Uang keluar</span>
                    <strong className="expense-amt">
                        <RollingMoney value={-expense} intro="bridge-out" />
                    </strong>
                    {hasPrevious && (
                        <small>
                            {prevLabel}: {compactMoney(prevExpense)}
                        </small>
                    )}
                </div>
                <div className="ledger-line ledger-total">
                    <span className="ledger-label">Sisa kas bersih</span>
                    <strong className={net >= 0 ? "income" : "expense-amt"}>
                        <RollingMoney value={net} signed intro="bridge-net" />
                    </strong>
                    <small>{income > 0 ? `Rasio ditabung ${savingsRate}%` : "Belum ada pemasukan"}</small>
                </div>
            </div>
            {income > 0 && <CashflowSplit income={income} expense={expense} />}
        </section>
    );
}

/** Satu bar dari Uang masuk (100%): bagian yang terpakai lalu bagian yang tersisa. */
function CashflowSplit({ income, expense }: { income: number; expense: number }) {
    const outPct = Math.min(100, Math.round((100 * expense) / income));
    const leftPct = 100 - outPct;
    const over = expense > income;
    return (
        <div className="cashflow-split-wrap">
            <div
                className="cashflow-split"
                role="img"
                aria-label={over ? "Pengeluaran melebihi pemasukan" : `${outPct}% pemasukan terpakai, ${leftPct}% tersisa`}
            >
                <span className="split-out" style={{ width: `${outPct}%` }} />
                {leftPct > 0 && <span className="split-left" style={{ width: `${leftPct}%` }} />}
            </div>
            <div className="cashflow-split-legend" aria-hidden="true">
                <span>
                    <i className="split-dot split-out" /> Terpakai {outPct}%
                </span>
                <span>
                    {over ? (
                        `Lewat ${money(expense - income)}`
                    ) : (
                        <>
                            <i className="split-dot split-left" /> Tersisa {leftPct}%
                        </>
                    )}
                </span>
            </div>
        </div>
    );
}
