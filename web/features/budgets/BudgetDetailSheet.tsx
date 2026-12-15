"use client";
import { ArrowLeftRight, Pencil } from "lucide-react";
import { useMemo } from "react";
import { CatIcon, FormActions, Modal, TxList } from "../../components/ui";
import { budgetBarClass, budgetTone, type BudgetTone } from "../../lib/budgetTone";
import { categoryPath, descendantIds } from "../../lib/categoryTree";
import { type Budget, type Data, type Transaction, compactMoney, money } from "../../lib/domain";

function detailStatusText(b: Budget, daysRemaining: number): { text: string; tone: BudgetTone } {
    const tone = budgetTone(b);
    if (tone === "muted") return { text: "Dijeda bulan ini", tone };
    if (tone === "over") {
        const text =
            b.remaining < 0
                ? `Lewat ${money(-b.remaining)}. Geser dari pos lain bila perlu.`
                : "Batas tercapai.";
        return { text, tone };
    }
    if (tone === "warn") {
        return {
            text: `Jaga ${compactMoney(b.daily_allowance || 0)}/hari · proyeksi ${compactMoney(b.projected || 0)}`,
            tone: "warn",
        };
    }
    if (daysRemaining <= 0) return { text: `Sisa ${money(b.remaining)}`, tone: "ok" };
    return {
        text: `Aman ${compactMoney(b.daily_allowance || 0)}/hari · sisa ${compactMoney(b.remaining)}`,
        tone: "ok",
    };
}

/** Sheet rincian anggaran kategori: progres, transaksi penyumbang, Ubah batas, dan Geser pos. */
export function BudgetDetailSheet({
    budget,
    data,
    elapsedPercent,
    daysRemaining,
    canShift,
    onClose,
    onEditLimit,
    onShiftBudget,
    onOpenTx,
}: {
    budget: Budget;
    data: Data;
    elapsedPercent: number;
    daysRemaining: number;
    canShift: boolean;
    onClose: () => void;
    onEditLimit: () => void;
    onShiftBudget: () => void;
    onOpenTx?: (t: Transaction) => void;
}) {
    const category = data.categories.find(c => c.id === budget.category_id);
    const parentPath = useMemo(
        () => (category?.parent_id ? categoryPath(data.categories, category.parent_id) : undefined),
        [data.categories, category?.parent_id],
    );

    const transactions = useMemo(() => {
        const catIds = new Set([budget.category_id, ...descendantIds(data.categories, budget.category_id)]);
        return (data.transactions || []).filter(t => {
            if (t.pending || (t.kind !== "expense" && t.kind !== "refund")) return false;
            if (t.splits?.length) {
                return t.splits.some(s => s.role !== "fee" && Boolean(s.category_id && catIds.has(s.category_id)));
            }
            return Boolean(t.category_id && catIds.has(t.category_id));
        });
    }, [data.transactions, data.categories, budget.category_id]);

    const pct = budget.amount > 0 ? Math.min(100, Math.round((100 * budget.spent) / budget.amount)) : 0;
    const barCls = budgetBarClass(budget);
    const status = detailStatusText(budget, daysRemaining);

    const metaParts: string[] = [];
    metaParts.push(budget.override_amount != null ? "Khusus bulan ini" : "Berlaku tiap bulan");
    if (budget.carry_in) metaParts.push(`+${compactMoney(budget.carry_in)} sisa lalu`);
    if (transactions.length > 0) metaParts.push(`${transactions.length} transaksi`);

    return (
        <Modal title={budget.category_name} subtitle={parentPath} onClose={onClose} variant="sheet">
            <div className="budget-detail-sheet">
                <div className="budget-detail-head">
                    <div className="budget-detail-identity">
                        <CatIcon name={budget.category_name} icon={category?.icon} size={20} squircle />
                        <div className="budget-detail-title">
                            <strong>{budget.category_name}</strong>
                            <small className="muted">{metaParts.join(" · ")}</small>
                        </div>
                        <span className={`budget-detail-pct ${status.tone}`}>
                            {budget.status === "paused" ? "—" : `${budget.percent}%`}
                        </span>
                    </div>

                    <div className="budget-detail-figures">
                        <strong className="budget-detail-spent">{money(budget.spent)}</strong>
                        <span className="budget-detail-limit">dari {money(budget.amount)}</span>
                    </div>

                    <div className="bar-track budget-pace-track">
                        <span className={`bar ${barCls}`} style={{ width: `${Math.max(2, pct)}%` }} />
                        {budget.status !== "paused" && elapsedPercent > 0 && elapsedPercent < 100 && (
                            <span
                                className="pace-marker"
                                style={{ left: `${elapsedPercent}%` }}
                                title="Batas wajar sampai hari ini"
                            />
                        )}
                    </div>

                    <p className={`budget-detail-msg ${status.tone}`}>{status.text}</p>
                </div>

                <FormActions
                    secondary={
                        canShift
                            ? {
                                  label: "Geser pos",
                                  icon: <ArrowLeftRight size={14} />,
                                  className: "sm",
                                  onClick: () => {
                                      onClose();
                                      onShiftBudget();
                                  },
                              }
                            : null
                    }
                    primary={{
                        label: "Ubah batas",
                        icon: <Pencil size={14} />,
                        variant: "default",
                        className: "sm",
                        onClick: () => {
                            onClose();
                            onEditLimit();
                        },
                    }}
                />

                <div className="budget-detail-txs">
                    <div className="budget-detail-txs-head">
                        <span className="muted">Transaksi siklus ini</span>
                        {transactions.length > 0 && <span className="muted">{transactions.length}</span>}
                    </div>
                    {transactions.length === 0 ? (
                        <p className="empty budget-detail-empty">Belum ada transaksi siklus ini.</p>
                    ) : (
                        <TxList
                            rows={transactions}
                            accounts={data.accounts}
                            categories={data.categories}
                            open={t => {
                                if (onOpenTx) {
                                    onClose();
                                    onOpenTx(t);
                                }
                            }}
                        />
                    )}
                </div>
            </div>
        </Modal>
    );
}
