"use client";
import { useEffect, useMemo, useState } from "react";
import { Modal, TxList } from "../../components/ui";
import { type CategoryRow, topMerchantsForTransactions } from "../../lib/analyticsCycle";
import { get } from "../../lib/api";
import { budgetTone } from "../../lib/budgetTone";
import {
    type BudgetHistoryData,
    type Data,
    type Transaction,
    compactMoney,
    money,
    shortDate,
} from "../../lib/domain";

/** In-place drill-down sheet for one expense category: budget status + 3-cycle history + top merchants filter + TxList. */
export function CategoryDrillSheet({
    row,
    data,
    transactions,
    cycleStart,
    onClose,
    onEditBudget,
    onOpenTx,
}: {
    row: CategoryRow;
    data: Data;
    transactions: Transaction[];
    cycleStart: string;
    onClose: () => void;
    onEditBudget: (categoryId: string) => void;
    onOpenTx: (t: Transaction) => void;
}) {
    const [history, setHistory] = useState<BudgetHistoryData | null>(null);
    const [merchantKey, setMerchantKey] = useState<string | null>(null);

    useEffect(() => {
        if (!row.categoryId) return;
        let active = true;
        const qs = new URLSearchParams({ cycles: "3" });
        if (cycleStart) qs.set("start", cycleStart);
        get<BudgetHistoryData>(`/budgets/${row.categoryId}/history?${qs.toString()}`)
            .then(res => {
                if (active) setHistory(res);
            })
            .catch(() => {
                if (active) setHistory(null);
            });
        return () => {
            active = false;
        };
    }, [row.categoryId, cycleStart]);

    const topMerchants = useMemo(() => topMerchantsForTransactions(transactions, 5), [transactions]);
    const filteredTxs = useMemo(() => {
        if (!merchantKey) return transactions;
        return transactions.filter(t => {
            const raw = (t.description || "").trim() || "Tanpa catatan";
            return raw.toLowerCase().replace(/\s+/g, " ") === merchantKey;
        });
    }, [transactions, merchantKey]);

    const b = row.budget;
    const tone = b ? budgetTone(b) : "ok";
    const share = row.sharePct ?? Math.round((100 * row.spent) / Math.max(1, data.summary.expense));

    return (
        <Modal
            title={row.name}
            subtitle={`Total ${money(row.spent)} (${share}% belanja siklus)`}
            onClose={onClose}
            variant="drawer"
        >
            <div className="form drill-sheet" style={{ gap: "var(--space-16)" }}>
                <div className="drill-budget-row">
                    <div className="drill-budget-status">
                        <small className="muted">Status Anggaran</small>
                        <div className="drill-budget-value">
                            {b ? (
                                <>
                                    <span>{money(b.spent)}</span> <span>/ {money(b.amount)}</span>{" "}
                                    <span>({b.percent}%)</span>
                                </>
                            ) : (
                                "Belum diatur anggaran"
                            )}
                        </div>
                        {b && b.status !== "paused" && (
                            <small className="muted" style={{ display: "block", marginTop: "var(--space-2)" }}>
                                {tone === "over"
                                    ? b.remaining < 0
                                        ? `Lewat ${money(-b.remaining)}`
                                        : "Batas tercapai"
                                    : tone === "warn"
                                      ? b.overrun_date
                                          ? `Diperkirakan habis ±${shortDate(b.overrun_date)} · jaga ${money(b.daily_allowance || 0)}/hari`
                                          : `Lebih cepat dari rencana · jaga ${money(b.daily_allowance || 0)}/hari`
                                      : `Aman · jatah ${money(b.daily_allowance || 0)}/hari`}
                            </small>
                        )}
                        {history && history.cycles > 0 && (
                            <small className="muted" style={{ display: "block", marginTop: "var(--space-2)" }}>
                                Rata-rata {history.cycles} siklus lalu {money(history.avg_spent)}
                                {history.over_count !== null && history.budgeted_cycles > 0
                                    ? ` · terlewati ${history.over_count}/${history.budgeted_cycles} siklus`
                                    : ""}
                            </small>
                        )}
                    </div>
                    {row.categoryId && (
                        <button
                            type="button"
                            className="btn sm drill-budget-btn"
                            onClick={() => onEditBudget(row.categoryId!)}
                        >
                            {b ? "Ubah Anggaran" : "Atur Anggaran"}
                        </button>
                    )}
                </div>

                {topMerchants.length > 0 && (
                    <div>
                        <small className="muted" style={{ display: "block", marginBottom: "var(--space-6)" }}>
                            Tujuan belanja teratas (ketuk untuk menyaring)
                        </small>
                        <div className="pace-chip-row">
                            {topMerchants.map(m => {
                                const active = merchantKey === m.key;
                                return (
                                    <button
                                        key={m.key}
                                        type="button"
                                        className={`chip ${active ? "active" : ""}`}
                                        onClick={() => setMerchantKey(active ? null : m.key)}
                                    >
                                        {m.label} ({m.count}x · {compactMoney(m.total)})
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <TxList
                    rows={filteredTxs}
                    accounts={data.accounts}
                    categories={data.categories}
                    open={t => {
                        onClose();
                        onOpenTx(t);
                    }}
                />
            </div>
        </Modal>
    );
}
