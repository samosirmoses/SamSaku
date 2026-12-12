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

/** "Rabu, 30 Des" untuk header grup harian di layar sempit. */
function compactDayDate(d: string): string {
    return new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "short",
    });
}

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
                        <div className="daily-header-title">
                            <strong className="daily-date-long">{fullDate(group.date)}</strong>
                            <strong className="daily-date-short">{compactDayDate(group.date)}</strong>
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
                                className="icon-btn daily-add-btn"
                                title={`Catat transaksi pada ${fullDate(group.date)}`}
                                aria-label={`Catat transaksi pada ${fullDate(group.date)}`}
                                onClick={() => onAddAtDate(group.date)}
                            >
                                <Plus size={16} />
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
