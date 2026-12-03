"use client";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { TxList } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Transaction, shortDate, today } from "../../lib/domain";

export type WeeklyGroup = {
    startDate: string;
    endDate: string;
    inc: number;
    exp: number;
    items: Transaction[];
};

export function WeeklyLedgerView({
    groups,
    openWeekIdx,
    setOpenWeekIdx,
    accounts,
    highlightIds,
    onOpenTx,
    onAddAtDate,
}: {
    groups: WeeklyGroup[];
    openWeekIdx: number | null;
    setOpenWeekIdx: (idx: number | null) => void;
    accounts: Account[];
    highlightIds?: Set<string>;
    onOpenTx: (t: Transaction) => void;
    onAddAtDate: (date: string) => void;
}) {
    const { fmt } = usePrivacy();
    const todayIso = today();

    return (
        <div className="stack">
            {groups.map((w, idx) => {
                const isOpen = openWeekIdx === idx;
                const net = w.inc - w.exp;
                return (
                    <section key={w.startDate} className="card">
                        <div className="weekly-header">
                            <button
                                type="button"
                                className="weekly-toggle"
                                onClick={() => setOpenWeekIdx(isOpen ? null : idx)}
                            >
                                {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                                <div>
                                    <strong>
                                        Minggu {groups.length - idx} ({shortDate(w.startDate)} – {shortDate(w.endDate)})
                                    </strong>
                                    <small className="muted">{w.items.length} transaksi</small>
                                </div>
                            </button>
                            <div className="daily-header-right">
                                <span className="daily-pill income">+{fmt(w.inc)}</span>
                                <span className={"daily-pill " + (w.exp < 0 ? "income" : "expense-amt")}>
                                    {w.exp < 0 ? `+${fmt(Math.abs(w.exp))}` : `−${fmt(w.exp)}`}
                                </span>
                                <span className={"daily-pill " + (net >= 0 ? "income" : "expense-amt")}>
                                    Net {net > 0 ? "+" : ""}
                                    {fmt(net)}
                                </span>
                                <button
                                    type="button"
                                    className="btn sm"
                                    onClick={() => onAddAtDate(w.endDate <= todayIso ? w.endDate : w.startDate)}
                                >
                                    <Plus size={14} /> Catat
                                </button>
                            </div>
                        </div>
                        {isOpen && (
                            <div style={{ marginTop: 12 }}>
                                <TxList
                                    rows={w.items}
                                    accounts={accounts}
                                    open={onOpenTx}
                                    highlightIds={highlightIds}
                                />
                            </div>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
