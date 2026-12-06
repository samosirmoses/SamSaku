"use client";
import { Plus, ReceiptText } from "lucide-react";
import { EmptyState, TxList } from "../../components/ui";
import { type Account, type Category, type Transaction, fullDate, money } from "../../lib/domain";

export type DailyGroup = {
    date: string;
    items: Transaction[];
    inc: number;
    exp: number;
};

export function DailyLedgerView({
    groups,
    accounts,
    categories = [],
    highlightIds,
    hasFilters,
    defaultDate,
    onOpenTx,
    onAddAtDate,
    onClearFilters,
}: {
    groups: DailyGroup[];
    accounts: Account[];
    categories?: Category[];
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
                <EmptyState
                    compact
                    icon={<ReceiptText size={20} />}
                    title={hasFilters ? "Tidak ada transaksi yang cocok" : "Siklus ini masih bersih"}
                    description={
                        hasFilters
                            ? "Coba longgarkan kata kunci atau reset filter untuk melihat seluruh riwayat."
                            : "Belum ada transaksi tercatat pada periode ini. Mulai catat satu pengeluaran atau pemasukan untuk membuka ringkasan harian."
                    }
                    actionLabel={hasFilters ? "Reset Filter" : "Catat Transaksi"}
                    onAction={hasFilters ? onClearFilters : () => onAddAtDate(defaultDate)}
                />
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
                        categories={categories}
                        open={onOpenTx}
                        showDate={false}
                        highlightIds={highlightIds}
                    />
                </section>
            ))}
        </div>
    );
}
