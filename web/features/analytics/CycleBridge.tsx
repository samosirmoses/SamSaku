"use client";
import { ChevronRight } from "lucide-react";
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
            <div className="section-title" style={{ marginBottom: 14 }}>
                <div>
                    <h2>Arus Kas Siklus Ini</h2>
                    <small className="muted">Pemasukan dikurangi pengeluaran menjadi sisa kas bersih</small>
                </div>
            </div>
            <div className="cashflow-bridge">
                <button type="button" className="bridge-stat bridge-stat-btn" onClick={onOpenIncome}>
                    <span>
                        Uang Masuk <ChevronRight size={13} style={{ verticalAlign: "-2px" }} />
                    </span>
                    <strong className="income">+{money(income)}</strong>
                    {hasPrevious && (
                        <small>
                            {prevLabel}: {compactMoney(prevIncome)}
                        </small>
                    )}
                </button>
                <div className="bridge-stat">
                    <span>Uang Keluar</span>
                    <strong className="expense-amt">−{money(expense)}</strong>
                    {hasPrevious && (
                        <small>
                            {prevLabel}: {compactMoney(prevExpense)}
                        </small>
                    )}
                </div>
                <div className="bridge-stat">
                    <span>Sisa Kas Bersih</span>
                    <strong className={net >= 0 ? "income" : "expense-amt"}>
                        {net > 0 ? "+" : ""}
                        {money(net)}
                    </strong>
                    <small>{income > 0 ? `Rasio ditabung: ${savingsRate}%` : "Belum ada pemasukan"}</small>
                </div>
            </div>
        </section>
    );
}
