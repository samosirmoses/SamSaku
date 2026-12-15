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
    canSearchAll = false,
    defaultDate,
    onOpenTx,
    onAddAtDate,
    onClearFilters,
    onSearchAllTime,
}: {
    groups: DailyGroup[];
    accounts: Account[];
    categories?: Category[];
    highlightIds?: Set<string>;
    hasFilters: boolean;
    canSearchAll?: boolean;
    defaultDate: string;
    onOpenTx: (t: Transaction) => void;
    onAddAtDate: (date: string) => void;
    onClearFilters: () => void;
    onSearchAllTime?: () => void;
}) {
    if (!groups.length) {
        const showCrossCycleCta = canSearchAll && Boolean(onSearchAllTime);
        return (
            <section className="card empty-state-card">
                <EmptyState
                    compact
                    icon={<ReceiptText size={20} />}
                    art={hasFilters ? undefined : "receipt"}
                    title={hasFilters ? "Tidak ada transaksi yang cocok" : "Siklus ini masih bersih"}
                    description={
                        showCrossCycleCta
                            ? "Tidak ditemukan pada siklus ini. Cari langsung di seluruh waktu atau reset filter."
                            : hasFilters
                              ? "Coba longgarkan kata kunci atau reset filter untuk melihat seluruh riwayat."
                              : "Belum ada transaksi tercatat pada periode ini. Mulai catat satu pengeluaran atau pemasukan untuk membuka ringkasan harian."
                    }
                    actionLabel={
                        showCrossCycleCta
                            ? "Cari di seluruh waktu"
                            : hasFilters
                              ? "Reset Filter"
                              : "Catat Transaksi"
                    }
                    onAction={
                        showCrossCycleCta
                            ? onSearchAllTime
                            : hasFilters
                              ? onClearFilters
                              : () => onAddAtDate(defaultDate)
                    }
                />
                {showCrossCycleCta && (
                    <button type="button" className="btn sm" onClick={onClearFilters}>
                        Reset Filter
                    </button>
                )}
            </section>
        );
    }

    return (
        // One continuous card; each day's header sticks under the topbar while its rows scroll.
        <section className="card daily-ledger">
            {groups.map(group => {
                const net = group.inc - group.exp;
                return (
                    <div key={group.date} className="daily-group">
                        <div className="daily-header">
                            <div className="daily-header-title">
                                <strong className="daily-date-long">{fullDate(group.date)}</strong>
                                <strong className="daily-date-short">{compactDayDate(group.date)}</strong>
                            </div>
                            <div className="daily-header-right">
                                {/* A one-row day already shows its amount in the row; only multi-row days get a net. */}
                                {group.items.length > 1 && (
                                    <span className={"daily-pill" + (net > 0 ? " income" : "")}>
                                        {net > 0 ? "+" : net < 0 ? "−" : ""}
                                        {money(Math.abs(net))}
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
                    </div>
                );
            })}
        </section>
    );
}
