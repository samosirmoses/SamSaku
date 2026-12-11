"use client";
import { ArrowLeftRight, ChevronRight, Plus } from "lucide-react";
import { CatIcon, EmptyState } from "../../components/ui";
import type { CategoryRow } from "../../lib/analyticsCycle";
import { compactMoney, money, shortDate } from "../../lib/domain";

export function CategoryRowsCard({
    categoryRows,
    totalExpense,
    hasBudgets,
    hasPrevCatSource,
    prevByCat,
    deltasByName,
    onDrill,
    onOpenTransfer,
    onOpenBudget,
}: {
    categoryRows: CategoryRow[];
    totalExpense: number;
    hasBudgets: boolean;
    hasPrevCatSource: boolean;
    prevByCat: Map<string, number>;
    deltasByName: Map<string, number>;
    onDrill: (row: CategoryRow) => void;
    onOpenTransfer: () => void;
    onOpenBudget: () => void;
}) {
    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Pos Pengeluaran &amp; Anggaran</h2>
                    <small className="muted">Ketuk kategori untuk melihat rincian transaksi di tempat</small>
                </div>
                <div className="btns">
                    {hasBudgets && (
                        <button type="button" className="btn sm" onClick={onOpenTransfer}>
                            <ArrowLeftRight size={13} /> Geser Pos
                        </button>
                    )}
                    <button type="button" className="btn primary sm" onClick={onOpenBudget}>
                        <Plus size={14} /> Anggaran
                    </button>
                </div>
            </div>

            {categoryRows.length === 0 ? (
                <EmptyState
                    compact
                    title="Belum ada pengeluaran di siklus ini"
                    description="Pos kategori, progres anggaran, dan perbandingan bulan lalu akan muncul di sini."
                />
            ) : (
                <div>
                    {categoryRows.map(row => {
                        const b = row.budget;
                        const delta = hasPrevCatSource
                            ? row.spent - (prevByCat.get(row.key) ?? 0)
                            : row.hasChildren
                              ? null
                              : deltasByName.get(row.name);
                        const base = row.sharePct ?? Math.round((100 * row.spent) / Math.max(1, totalExpense));
                        const pct = b ? Math.min(100, Math.max(2, b.percent)) : Math.min(100, Math.max(2, base));
                        const barCls = b
                            ? b.status === "over"
                                ? "bar-over"
                                : b.status === "warning" || b.overrun_state === "will_overrun"
                                  ? "bar-warn"
                                  : "bar-safe"
                            : "bar-safe";
                        return (
                            <button
                                key={row.key}
                                type="button"
                                className={`analytics-cat-row depth-${Math.min(2, row.depth)}`}
                                onClick={() => onDrill(row)}
                            >
                                <CatIcon name={row.name} icon={row.icon} size={18} squircle />
                                <div className="analytics-cat-body">
                                    <div className="analytics-cat-top">
                                        <strong>{row.name}</strong>
                                        <span className="analytics-cat-amt">
                                            <b className={b?.status === "over" ? "expense-amt" : ""}>
                                                {money(row.spent)}
                                            </b>
                                            {b && <small className="muted">/ {compactMoney(b.amount)}</small>}
                                        </span>
                                    </div>
                                    <div className="bar-line">
                                        <span className="bar-track" style={{ height: 6 }}>
                                            <span className={`bar ${barCls}`} style={{ width: `${pct}%` }} />
                                        </span>
                                    </div>
                                    <div className="analytics-cat-meta">
                                        <span>
                                            {row.sharePct !== null
                                                ? `${row.sharePct}% dari belanja`
                                                : `bagian dari ${row.parentName}`}
                                            {b ? ` · ${b.percent}% anggaran` : ""}
                                            {b?.overrun_state === "will_overrun" && b.overrun_date ? (
                                                <span className="warn"> · habis ±{shortDate(b.overrun_date)}</span>
                                            ) : null}
                                        </span>
                                        {delta !== null && delta !== undefined && delta !== 0 && (
                                            <span className={delta > 0 ? "expense-amt" : "income"}>
                                                {delta > 0 ? "+" : "−"}
                                                {compactMoney(Math.abs(delta))} vs lalu
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <ChevronRight size={16} className="muted" />
                            </button>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
