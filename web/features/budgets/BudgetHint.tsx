"use client";
import { ancestorIds } from "../../lib/categoryTree";
import { type Budget, type Category, compactMoney } from "../../lib/domain";

/** One calm line under the category picker: how much of this category's budget is left after this entry.
 *  Always reserves its height so the form does not jump when a category is picked. */
export function BudgetHint({
    categoryId,
    amount,
    categories,
    budgets,
    editingAmount = 0,
}: {
    categoryId: string;
    amount: number;
    categories: Category[];
    budgets: Budget[];
    /** Amount of the transaction being edited (already counted in spent). */
    editingAmount?: number;
}) {
    const chain = categoryId ? [categoryId, ...ancestorIds(categories, categoryId)] : [];
    const budget = chain.map(id => budgets.find(b => b.category_id === id && b.status !== "paused")).find(Boolean);
    let text = "";
    let tone = "muted";
    if (budget) {
        const after = budget.remaining + editingAmount - amount;
        if (after < 0) {
            text = `Melewati anggaran ${budget.category_name} ${compactMoney(-after)}`;
            tone = "over";
        } else {
            const pct = budget.amount > 0 ? Math.round((100 * (budget.amount - after)) / budget.amount) : 0;
            text = `Sisa anggaran ${budget.category_name} ${compactMoney(after)} setelah ini (${pct}% terpakai)`;
            tone = pct >= 80 ? "warn" : "muted";
        }
    }
    return (
        <small className={"budget-hint " + tone} aria-live="polite">
            {text || " "}
        </small>
    );
}
