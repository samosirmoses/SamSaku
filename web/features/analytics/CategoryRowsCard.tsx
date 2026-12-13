"use client";
import type { CSSProperties } from "react";
import { ArrowLeftRight, ChevronRight, Plus } from "lucide-react";
import { CatIcon, EmptyState } from "../../components/ui";
import type { CategoryRow } from "../../lib/analyticsCycle";
import { budgetBarClass, budgetTone } from "../../lib/budgetTone";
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
                    art="chart"
                    title="Belum ada pengeluaran di siklus ini"
                    description="Pos kategori, progres anggaran, dan perbandingan bulan lalu akan muncul di sini."
                />
            ) : (
                <div className="cascade">
                    {categoryRows.map((row, i) => {
                        const b = row.budget;
                        const delta = hasPrevCatSource
                            ? row.spent - (prevByCat.get(row.key) ?? 0)
                            : row.hasChildren
                              ? null
                              : deltasByName.get(row.name);
                        const base = row.sharePct ?? Math.round((100 * row.spent) / Math.max(1, totalExpense));
                        const pct = b ? Math.min(100, Math.max(2, b.percent)) : Math.min(100, Math.max(2, base));
                        const tone = b ? budgetTone(b) : "ok";
                        const barCls = b ? budgetBarClass(b) : "bar-safe";
                        const share = row.sharePct !== null ? `${row.sharePct}% dari belanja` : `bagian dari ${row.parentName}`;
                        const runsOut = b?.overrun_state === "will_overrun" && b.overrun_date ? `habis ±${shortDate(b.overrun_date)}` : "";
                        return (
                            <button
                                key={row.key}
                                type="button"
                                className={`analytics-cat-row depth-${Math.min(2, row.depth)}`}
                                style={{ "--i": i } as CSSProperties}
                                onClick={() => onDrill(row)}
                            >
                                <CatIcon name={row.name} icon={row.icon} size={18} squircle />
                                <div className="analytics-cat-body">
                                    <div className="analytics-cat-top">
                                        <strong>{row.name}</strong>
                                        <b className={"analytics-cat-amt" + (tone === "over" ? " expense-amt" : "")}>
                                            {money(row.spent)}
                                        </b>
                                    </div>
                                    <div className="bar-line">
                                        <span className="bar-track" style={{ height: 6 }}>
                                            <span className={`bar ${barCls}`} style={{ width: `${pct}%` }} />
                                        </span>
                                    </div>
                                    <div className="analytics-cat-meta">
                                        <span className="analytics-cat-meta-main" title={b ? `${share} · ${b.percent}% anggaran` : share}>
                                            {runsOut && <span className="warn">{runsOut} · </span>}
                                            {b ? `${b.percent}% dari ${compactMoney(b.amount)}` : share}
                                        </span>
                                        {delta !== null && delta !== undefined && delta !== 0 && (
                                            <span className="analytics-cat-delta">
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
