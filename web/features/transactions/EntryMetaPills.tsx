"use client";
import { CalendarClock, CalendarDays, MoreHorizontal, Wallet as WalletIco } from "lucide-react";
import { type Account, type Transaction, shortDate, today } from "../../lib/domain";
import { shiftIsoDays } from "./entryPayload";
import { BILL_FREQUENCY_LABELS, type BillFrequency } from "./recurringFromTx";

export type EntryMetaPillsProps = {
    kind: Transaction["kind"];
    accounts: Account[];
    accountId: string;
    txDate: string;
    recurring: BillFrequency | null;
    split: boolean;
    onAccountId: (id: string) => void;
    onTxDate: (date: string) => void;
    onOpenOptions: () => void;
};

export function EntryMetaPills({
    kind,
    accounts,
    accountId,
    txDate,
    recurring,
    split,
    onAccountId,
    onTxDate,
    onOpenOptions,
}: EntryMetaPillsProps) {
    const todayIso = today();
    const yesterdayIso = shiftIsoDays(todayIso, -1);
    const activeAcc = accounts.find(a => a.id === accountId);
    const dateLabel = txDate === todayIso ? "Hari ini" : txDate === yesterdayIso ? "Kemarin" : shortDate(txDate);

    return (
        <div className="entry-v4-pills">
            {kind !== "transfer" && (
                <label className="entry-v4-pill" title="Pilih dompet">
                    <WalletIco size={14} aria-hidden="true" />
                    <span className="entry-v4-pill-text">{activeAcc?.name || "Dompet"}</span>
                    <select value={accountId} onChange={e => onAccountId(e.target.value)} aria-label="Dompet">
                        {accounts.map(a => (
                            <option key={a.id} value={a.id}>
                                {a.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <label className="entry-v4-pill" title="Pilih tanggal">
                <CalendarDays size={14} aria-hidden="true" />
                <span>{dateLabel}</span>
                <input
                    type="date"
                    value={txDate}
                    onChange={e => e.target.value && onTxDate(e.target.value)}
                    aria-label="Tanggal transaksi"
                />
            </label>
            {kind !== "transfer" && (
                <button type="button" className="entry-v4-pill" onClick={onOpenOptions} aria-label="Opsi lanjutan">
                    {recurring && kind === "expense" ? (
                        <CalendarClock size={15} aria-hidden="true" />
                    ) : (
                        <MoreHorizontal size={15} aria-hidden="true" />
                    )}
                    <span>
                        {recurring && kind === "expense"
                            ? `Rutin ${BILL_FREQUENCY_LABELS[recurring].toLowerCase()}`
                            : split
                              ? "Split aktif"
                              : "Opsi"}
                    </span>
                </button>
            )}
        </div>
    );
}
