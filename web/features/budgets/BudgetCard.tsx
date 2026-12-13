"use client";
import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { CatIcon } from "../../components/ui";
import { budgetBarClass, budgetTone, type BudgetTone } from "../../lib/budgetTone";
import { type Budget, type Category, compactMoney, money } from "../../lib/domain";

function paceMessage(b: Budget, daysRemaining: number): { text: string; tone: BudgetTone } {
    const tone = budgetTone(b);
    if (tone === "muted") return { text: "Dijeda bulan ini", tone };
    if (tone === "over") {
        const text = b.remaining < 0 ? `Lewat ${money(-b.remaining)}. Geser dari pos lain bila perlu.` : "Batas tercapai.";
        return { text, tone };
    }
    if (tone === "warn") {
        return {
            text: `Jaga ${compactMoney(b.daily_allowance || 0)}/hari · proyeksi ${compactMoney(b.projected || 0)}`,
            tone: "warn",
        };
    }
    if (daysRemaining <= 0) return { text: `Sisa ${money(b.remaining)}`, tone: "ok" };
    return { text: `Aman ${compactMoney(b.daily_allowance || 0)}/hari · sisa ${compactMoney(b.remaining)}`, tone: "ok" };
}

/** One category budget: spent vs limit, a marker for "where you should be today", and a pace hint. */
export function BudgetCard({
    budget,
    category,
    depth,
    elapsedPercent,
    daysRemaining,
    index = 0,
    onOpen,
}: {
    budget: Budget;
    category?: Category;
    depth: number;
    elapsedPercent: number;
    daysRemaining: number;
    /** Urutan baris untuk animasi .cascade (motion.css §10). */
    index?: number;
    onOpen: () => void;
}) {
    const pct = budget.amount > 0 ? Math.min(100, Math.round((100 * budget.spent) / budget.amount)) : 0;
    const barCls = budgetBarClass(budget);
    const msg = paceMessage(budget, daysRemaining);
    return (
        <button
            type="button"
            className={"budget-card" + (depth ? " nested" : "")}
            style={{ "--i": index, ...(depth ? { paddingLeft: 12 + depth * 18 } : {}) } as CSSProperties}
            onClick={onOpen}
        >
            <span className="budget-card-top">
                <CatIcon name={budget.category_name} icon={category?.icon} size={16} squircle />
                <span className="budget-card-name">
                    <strong>{budget.category_name}</strong>
                    <small className="muted">
                        {money(budget.spent)} dari {compactMoney(budget.amount)}
                        {budget.override_amount != null ? " · khusus bulan ini" : ""}
                        {budget.carry_in ? ` · +${compactMoney(budget.carry_in)} sisa lalu` : ""}
                    </small>
                </span>
                <span className={"budget-card-pct " + msg.tone}>{budget.status === "paused" ? "—" : `${budget.percent}%`}</span>
                <ChevronRight size={15} className="muted" />
            </span>
            <span className="bar-track budget-pace-track">
                <span className={"bar " + barCls} style={{ width: `${Math.max(2, pct)}%` }} />
                {budget.status !== "paused" && elapsedPercent > 0 && elapsedPercent < 100 && (
                    <span className="pace-marker" style={{ left: `${elapsedPercent}%` }} title="Batas wajar sampai hari ini" />
                )}
            </span>
            <small className={"budget-card-msg " + msg.tone} title={msg.text}>
                {msg.text}
            </small>
        </button>
    );
}
