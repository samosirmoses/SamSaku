"use client";
import { Pencil, Plus } from "lucide-react";
import { useMemo } from "react";
import { CatIcon, FormActions, Modal, TxList } from "../../components/ui";
import { MAX_CATEGORY_DEPTH, categoryPath, descendantIds } from "../../lib/categoryTree";
import { type Budget, type Category, type Data, type Transaction, money } from "../../lib/domain";
import { NATURE_LABELS } from "../../lib/planTypes";
import {
    type CategoryStat,
    categoryBudgetBar,
    categoryCycleDelta,
    categoryTransactions,
    rollupStat,
} from "./categoryStats";

function budgetBarClass(status: Budget["status"]): string {
    if (status === "over") return "cat-tree-bar-over";
    if (status === "warning") return "cat-tree-bar-warn";
    if (status === "safe") return "cat-tree-bar-safe";
    return "cat-tree-bar-neutral";
}

type CategoryDetailSheetProps = {
    category: Category;
    depth: number;
    data: Data;
    kidsMap: Map<string, Category[]>;
    stats: Map<string, CategoryStat>;
    budget?: Budget;
    prevAmount?: number;
    onClose: () => void;
    onEditCategory: (c: Category) => void;
    onAddChild: (parentId: string) => void;
    onOpenTx: (t: Transaction) => void;
};

/** In-place detail sheet for a category on the Categories page: rolled-up stats, delta, budget, actions & transactions. */
export function CategoryDetailSheet({
    category,
    depth,
    data,
    kidsMap,
    stats,
    budget,
    prevAmount,
    onClose,
    onEditCategory,
    onAddChild,
    onOpenTx,
}: CategoryDetailSheetProps) {
    const descendants = useMemo(
        () => descendantIds(data.categories, category.id, kidsMap),
        [data.categories, category.id, kidsMap],
    );
    const stat = useMemo(() => rollupStat(category.id, stats, descendants), [category.id, stats, descendants]);
    const delta = useMemo(
        () => categoryCycleDelta(stat.amount, prevAmount, category.kind),
        [stat.amount, prevAmount, category.kind],
    );
    const transactions = useMemo(
        () => categoryTransactions(data.transactions, category.id, descendants),
        [data.transactions, category.id, descendants],
    );
    const parentPath = useMemo(
        () => (category.parent_id ? categoryPath(data.categories, category.parent_id) : undefined),
        [data.categories, category.parent_id],
    );

    const metaParts: string[] = [];
    if (category.nature) metaParts.push(NATURE_LABELS[category.nature]);
    if (category.archived) metaParts.push("Diarsipkan");
    if (stat.count > 0) metaParts.push(`${stat.count} transaksi`);

    const budgetBar = budget ? categoryBudgetBar(budget) : null;
    const canAddChild = depth + 1 < MAX_CATEGORY_DEPTH && !category.archived;

    return (
        <Modal title={category.name} subtitle={parentPath} onClose={onClose} variant="sheet">
            <div className="cat-detail-sheet">
                <div className="cat-detail-head">
                    <div className="cat-detail-identity">
                        <CatIcon name={category.name} icon={category.icon} size={20} squircle />
                        <div className="cat-detail-title">
                            <strong>{category.name}</strong>
                            {metaParts.length > 0 && <small className="muted">{metaParts.join(" · ")}</small>}
                        </div>
                    </div>
                    <div className="cat-detail-total-block">
                        <span className="cat-detail-label muted">
                            {descendants.length > 0 ? "Total siklus ini · termasuk subkategori" : "Total siklus ini"}
                        </span>
                        <div className="cat-detail-total-row">
                            <strong className={"cat-detail-total" + (category.kind === "income" ? " income" : "")}>
                                {money(stat.amount)}
                            </strong>
                            {delta && (
                                <span className={`cat-tree-delta cat-tree-delta-${delta.tone}`}>
                                    {delta.label === "baru" ? "baru" : `${delta.label} vs siklus lalu`}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {budget && budgetBar && (
                    <div className="cat-detail-budget">
                        <div className="cat-detail-budget-row">
                            <span className="muted">Anggaran siklus ini</span>
                            <strong className="cat-detail-num">{money(budget.amount)}</strong>
                        </div>
                        <span className="cat-tree-bar" aria-hidden="true">
                            <span
                                className={`cat-tree-bar-fill ${budgetBarClass(budgetBar.status)}`}
                                style={{ width: `${budgetBar.percent}%` }}
                            />
                        </span>
                        <div className="cat-detail-budget-meta">
                            <span className="muted">
                                Terpakai <strong className="cat-detail-num">{money(budget.spent)}</strong> ({budget.percent}%)
                            </span>
                            <span
                                className={
                                    "cat-detail-num " +
                                    (budget.status === "over" || budget.remaining < 0 ? "cat-detail-over" : "muted")
                                }
                            >
                                {budget.status === "paused"
                                    ? "Dijeda"
                                    : budget.remaining < 0
                                      ? `Lewat ${money(-budget.remaining)}`
                                      : `Sisa ${money(budget.remaining)}`}
                            </span>
                        </div>
                    </div>
                )}

                <FormActions
                    className="cat-detail-actions"
                    secondary={
                        canAddChild
                            ? {
                                  label: "Tambah subkategori",
                                  icon: <Plus size={14} />,
                                  className: "sm",
                                  onClick: () => {
                                      onClose();
                                      onAddChild(category.id);
                                  },
                              }
                            : null
                    }
                    primary={{
                        label: "Ubah kategori",
                        icon: <Pencil size={14} />,
                        variant: "default",
                        className: "sm",
                        onClick: () => {
                            onClose();
                            onEditCategory(category);
                        },
                    }}
                />

                <div className="cat-detail-txs">
                    <div className="cat-detail-txs-head">
                        <span className="muted">Transaksi siklus ini</span>
                        {transactions.length > 0 && (
                            <span className="cat-detail-num muted">{transactions.length}</span>
                        )}
                    </div>
                    {transactions.length === 0 ? (
                        <p className="empty cat-detail-empty">Belum ada transaksi siklus ini</p>
                    ) : (
                        <TxList
                            rows={transactions}
                            accounts={data.accounts}
                            categories={data.categories}
                            open={t => {
                                onClose();
                                onOpenTx(t);
                            }}
                        />
                    )}
                </div>
            </div>
        </Modal>
    );
}
