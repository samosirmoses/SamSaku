"use client";
import { useMemo } from "react";
import { CatIcon, EmptyState, Modal, TxList } from "../../components/ui";
import {
    buildIncomeRows,
    incomeByCategory,
    incomeParts,
    rollupPreviousByCategory,
} from "../../lib/analyticsCycle";
import { type Data, type Transaction, compactMoney, money } from "../../lib/domain";

/** In-place sheet opened when tapping "Uang Masuk" on the Cashflow Bridge. */
export function IncomeBreakdownSheet({
    data,
    onClose,
    onOpenTx,
}: {
    data: Data;
    onClose: () => void;
    onOpenTx: (t: Transaction) => void;
}) {
    const s = data.summary;
    const rows = useMemo(
        () => buildIncomeRows(data.categories, incomeByCategory(data.transactions), s.income),
        [data.categories, data.transactions, s.income],
    );
    const prevByCat = useMemo(
        () => rollupPreviousByCategory(data.categories, s.previous?.income_by_category_id, "income"),
        [data.categories, s.previous?.income_by_category_id],
    );
    const incomeTxs = useMemo(
        () => data.transactions.filter(t => incomeParts(t).length > 0),
        [data.transactions],
    );

    return (
        <Modal
            title="Rincian Uang Masuk"
            subtitle={`Total +${money(s.income)}${s.previous ? ` · Lalu ${compactMoney(s.previous.income)}` : ""}`}
            onClose={onClose}
            variant="drawer"
        >
            <div className="form drill-sheet" style={{ gap: "var(--space-16)" }}>
                {rows.length === 0 ? (
                    <EmptyState
                        compact
                        title="Belum ada pemasukan di siklus ini"
                        description="Catat gaji, freelance, atau pemasukan lain agar rinciannya tampil di sini."
                    />
                ) : (
                    <div className="flat-list">
                        {rows.map(r => {
                            const prevAmt = s.previous?.income_by_category_id ? (prevByCat.get(r.key) ?? 0) : null;
                            const delta = prevAmt !== null ? r.spent - prevAmt : null;
                            return (
                                <div key={r.key} className={`flat-row analytics-cat-row depth-${Math.min(2, r.depth)}`}>
                                    <CatIcon name={r.name} icon={r.icon} size={18} squircle />
                                    <div className="analytics-cat-body">
                                        <div className="analytics-cat-top">
                                            <strong>{r.name}</strong>
                                            <span className="analytics-cat-amt">
                                                <b className="income">+{money(r.spent)}</b>
                                            </span>
                                        </div>
                                        <div className="analytics-cat-meta">
                                            <span>
                                                {r.sharePct !== null
                                                    ? `${r.sharePct}% dari pemasukan`
                                                    : `bagian dari ${r.parentName}`}
                                            </span>
                                            {delta !== null && delta !== 0 && (
                                                <span className={delta > 0 ? "income" : "expense-amt"}>
                                                    {delta > 0 ? "+" : "−"}
                                                    {compactMoney(Math.abs(delta))} vs lalu
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {incomeTxs.length > 0 && (
                    <TxList
                        rows={incomeTxs}
                        accounts={data.accounts}
                        categories={data.categories}
                        open={t => {
                            onClose();
                            onOpenTx(t);
                        }}
                    />
                )}
            </div>
        </Modal>
    );
}
