"use client";
import { ChevronRight } from "lucide-react";
import { CatIcon } from "../../components/ui";
import { type Budget, type Category, compactMoney, money } from "../../lib/domain";

function paceMessage(b: Budget, daysRemaining: number): { text: string; tone: "ok" | "warn" | "over" | "muted" } {
    if (b.status === "paused") return { text: "Dijeda bulan ini", tone: "muted" };
    if (b.remaining < 0) return { text: `Lewat ${money(-b.remaining)}. Geser dari pos lain bila perlu.`, tone: "over" };
    if (b.pace === "fast") {
        return {
            text: `Lebih cepat dari rencana, proyeksi ${compactMoney(b.projected || 0)}. Jaga ${compactMoney(b.daily_allowance || 0)}/hari.`,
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
    onOpen,
}: {
    budget: Budget;
    category?: Category;
    depth: number;
    elapsedPercent: number;
    daysRemaining: number;
    onOpen: () => void;
}) {
    const pct = budget.amount > 0 ? Math.min(100, Math.round((100 * budget.spent) / budget.amount)) : 0;
    const barCls = budget.status === "over" ? "bar-over" : budget.status === "warning" || budget.pace === "fast" ? "bar-warn" : "bar-safe";
    const msg = paceMessage(budget, daysRemaining);
    return (
        <button
            type="button"
            className={"budget-card" + (depth ? " nested" : "")}
            style={depth ? { paddingLeft: 12 + depth * 18 } : undefined}
            onClick={onOpen}
        >
            <span className="budget-card-top">
                <CatIcon name={budget.category_name} icon={category?.icon} size={16} squircle />
                <span className="budget-card-name">
                    <strong>{budget.category_name}</strong>
                    <small className="muted">
                        {money(budget.spent)} dari {money(budget.amount)}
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
            <small className={"budget-card-msg " + msg.tone}>{msg.text}</small>
        </button>
    );
}
