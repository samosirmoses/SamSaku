"use client";
import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { MonthBars } from "../../components/charts/MonthBars";
import { CatIcon, Modal } from "../../components/ui";
import { useBackLayer } from "../../hooks/useBackStack";
import { type CategoryTrendNode, type TrendsCyclePoint, compactMoney, money } from "../../lib/domain";
import { shortMonthLabel } from "../../lib/trendHighlights";


/** In-place sheet displaying an interactive 6-12 cycle bar chart for any selected category and its subcategories. */
export function CategoryTrendSheet({
    root,
    series,
    onClose,
}: {
    root: CategoryTrendNode;
    series: TrendsCyclePoint[];
    onClose: () => void;
}) {
    const [stack, setStack] = useState<CategoryTrendNode[]>([root]);
    const current = stack[stack.length - 1];
    const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, current.series.length - 1));

    useBackLayer(stack.length > 1, () => {
        setStack(s => (s.length > 1 ? s.slice(0, -1) : s));
        return true;
    });

    function openSub(ch: CategoryTrendNode) {
        setStack(s => [...s, ch]);
        setActiveIdx(Math.max(0, ch.series.length - 1));
    }

    function goUp() {
        setStack(s => (s.length > 1 ? s.slice(0, -1) : s));
    }

    const vals = current.series;
    const avgVal = current.average ?? Math.round(current.total / Math.max(1, vals.length));
    const safeIdx = Math.max(0, Math.min(vals.length - 1, activeIdx));
    const selMonth = series[safeIdx]?.month || "";
    const selAmt = vals[safeIdx] || 0;
    const kids = current.children || [];

    return (
        <Modal
            title={current.name}
            subtitle={`Total ${money(current.total)} · Rata-rata ${compactMoney(avgVal)}/siklus`}
            onClose={onClose}
            variant="drawer"
        >
            <div className="form drill-sheet" style={{ gap: "var(--space-16)" }}>
                {stack.length > 1 && (
                    <button
                        type="button"
                        className="btn sm"
                        style={{ alignSelf: "flex-start" }}
                        onClick={goUp}
                    >
                        <ChevronLeft size={14} /> Kembali ke {stack[stack.length - 2].name}
                    </button>
                )}

                <div className="trend-selected-strip">
                    <strong>{shortMonthLabel(selMonth)}</strong>
                    <span className={selAmt < 0 ? "income" : "expense-amt"}>
                        {selAmt < 0 ? `+${money(-selAmt)}` : `−${money(selAmt)}`}
                    </span>
                    {current.change_percent != null && (
                        <span className={current.change_percent > 0 ? "expense-amt" : "income"}>
                            Tren {current.change_percent > 0 ? "+" : ""}
                            {current.change_percent}%
                        </span>
                    )}
                </div>

                <MonthBars
                    labels={vals.map((_, idx) => shortMonthLabel(series[idx]?.month || ""))}
                    values={vals}
                    average={avgVal}
                    activeIdx={safeIdx}
                    onSelect={setActiveIdx}
                    ariaLabel={`Grafik tren ${current.name}`}
                />

                {kids.length > 0 && (
                    <div>
                        <small className="muted" style={{ display: "block", marginBottom: "var(--space-6)" }}>
                            Rincian subkategori (ketuk untuk lihat trennya)
                        </small>
                        <div className="flat-list">
                            {kids.map(ch => {
                                const share = Math.round((100 * ch.total) / Math.max(1, current.total));
                                return (
                                    <button
                                        key={ch.category_id || ch.name}
                                        type="button"
                                        className="flat-row analytics-cat-row"
                                        onClick={() => openSub(ch)}
                                    >
                                        <CatIcon name={ch.name} icon={ch.icon} size={16} squircle />
                                        <div className="analytics-cat-body">
                                            <div className="analytics-cat-top">
                                                <strong>{ch.name}</strong>
                                                <span className="tabular">{money(ch.total)}</span>
                                            </div>
                                            <div className="analytics-cat-meta">
                                                <span>
                                                    {share}% · rata-rata {compactMoney(ch.average ?? Math.round(ch.total / Math.max(1, vals.length)))}/siklus
                                                </span>
                                                {ch.change_percent != null && ch.change_percent !== 0 && (
                                                    <span className={ch.change_percent > 0 ? "expense-amt" : "income"}>
                                                        {ch.change_percent > 0 ? "+" : ""}
                                                        {ch.change_percent}%
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}
