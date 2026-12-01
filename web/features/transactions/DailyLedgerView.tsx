"use client";
import { Plus } from "lucide-react";
import { TxList } from "../../components/ui";
import { type Account, type Transaction, fullDate, money } from "../../lib/domain";

export type DailyGroup = {
    date: string;
    items: Transaction[];
    inc: number;
    exp: number;
};

export function DailyLedgerView({
    groups,
    accounts,
    highlightIds,
    hasFilters,
    defaultDate,
    onOpenTx,
    onAddAtDate,
    onClearFilters,
}: {
    groups: DailyGroup[];
    accounts: Account[];
    highlightIds?: Set<string>;
    hasFilters: boolean;
    defaultDate: string;
    onOpenTx: (t: Transaction) => void;
    onAddAtDate: (date: string) => void;
    onClearFilters: () => void;
}) {
    if (!groups.length) {
        return (
            <section className="card empty-state-card">
                <p className="empty">
                    {hasFilters
                        ? "Tidak ada transaksi yang cocok dengan pencarian/filter ini."
                        : "Belum ada transaksi tercatat pada siklus ini."}
                </p>
                <div className="btns">
                    {hasFilters && (
                        <button type="button" className="btn sm" onClick={onClearFilters}>
                            Reset filter
                        </button>
                    )}
                    <button type="button" className="btn primary sm" onClick={() => onAddAtDate(defaultDate)}>
                        <Plus size={14} /> Catat transaksi
                    </button>
                </div>
            </section>
        );
    }

    return (
        <div className="stack">
            {groups.map(group => (
                <section key={group.date} className="card daily-group-card">
                    <div className="daily-header">
                        <div>
                            <strong>{fullDate(group.date)}</strong>
                            <small className="muted"> · {group.items.length} transaksi</small>
                        </div>
                        <div className="daily-header-right">
                            {group.inc > 0 && <span className="daily-pill income">+{money(group.inc)}</span>}
                            {group.exp !== 0 && (
                                <span className={"daily-pill " + (group.exp < 0 ? "income" : "expense-amt")}>
                                    {group.exp < 0 ? `+${money(Math.abs(group.exp))}` : `−${money(group.exp)}`}
                                </span>
                            )}
                            <button
                                type="button"
                                className="btn sm"
                                title={`Catat transaksi pada ${group.date}`}
                                onClick={() => onAddAtDate(group.date)}
                            >
                                <Plus size={14} /> Catat
                            </button>
                        </div>
                    </div>
                    <TxList
                        rows={group.items}
                        accounts={accounts}
                        open={onOpenTx}
                        showDate={false}
                        highlightIds={highlightIds}
                    />
                </section>
            ))}
        </div>
    );
}
