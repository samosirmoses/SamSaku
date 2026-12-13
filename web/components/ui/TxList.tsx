"use client";
import { ArrowLeftRight, Clock } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useRef } from "react";
import { type Account, type Category, type Transaction, kindLabels, money, shortDate } from "../../lib/domain";
import { CatIcon } from "./Icons";

/** Perubahan lebih dari ini (ganti bulan, filter) dianggap daftar baru: tampil langsung tanpa gerak per baris. */
const ROW_MOTION_MAX_DIFF = 3;

/** Naik setiap kali isi daftar berganti besar, supaya daftar dipasang ulang tanpa animasi keluar-masuk massal. */
function useListEpoch(ids: string[]): number {
    const prev = useRef<{ ids: Set<string>; epoch: number } | null>(null);
    const current = new Set(ids);
    if (!prev.current) {
        prev.current = { ids: current, epoch: 0 };
        return 0;
    }
    let diff = 0;
    for (const id of current) if (!prev.current.ids.has(id)) diff += 1;
    for (const id of prev.current.ids) if (!current.has(id)) diff += 1;
    if (diff > 0) {
        prev.current = { ids: current, epoch: prev.current.epoch + (diff > ROW_MOTION_MAX_DIFF ? 1 : 0) };
    }
    return prev.current.epoch;
}

export function TxList({
    rows,
    accounts,
    categories = [],
    open,
    showDate = true,
    highlightIds,
}: {
    rows: Transaction[];
    accounts: Account[];
    categories?: Category[];
    open: (t: Transaction) => void;
    showDate?: boolean;
    highlightIds?: Set<string>;
}) {
    const epoch = useListEpoch(rows.map(t => t.id));
    if (!rows.length) return <p className="empty">Belum ada transaksi untuk pilihan ini.</p>;
    const catById = new Map(categories.map(c => [c.id, c]));

    return (
        <div className="tx-list">
            {/* Baris baru masuk dari atas, baris terhapus memudar lalu tetangganya merapat (UI_UX_RULES §9.4). */}
            <AnimatePresence key={epoch} initial={false} mode="popLayout">
            {rows.map(t => {
                const isTransfer = t.kind === "transfer";
                const positive = t.kind === "income" || t.kind === "refund";
                // Spending is the normal case: ink with "−". Red is kept for over-limit, negative balance and errors (§1).
                const amountClass = isTransfer ? "transfer-amt" : positive ? "income" : "";
                const fromName = t.account_name || accounts.find(a => a.id === t.account_id)?.name || "Dompet";
                const toName =
                    t.to_account_name ||
                    (t.to_account_id ? accounts.find(a => a.id === t.to_account_id)?.name : null);
                const walletLabel = isTransfer && toName ? `${fromName} → ${toName}` : fromName;
                const nonFeeSplits = (t.splits || []).filter(s => s.role !== "fee");
                const isSplit = nonFeeSplits.length > 1;
                const catObj = t.category_id ? catById.get(t.category_id) : undefined;
                const catName = t.category_name || catObj?.name || "";

                const metaParts = [walletLabel];
                if (!isTransfer && !isSplit && catName) metaParts.push(catName);
                if (isSplit) metaParts.push(`Split ${nonFeeSplits.length} pos`);
                if (isTransfer && t.fee) metaParts.push(`Admin ${money(t.fee)}`);

                const isFresh = highlightIds?.has(t.id);
                const isPending = Boolean(t.pending);

                return (
                    <m.button
                        type="button"
                        key={t.id}
                        layout="position"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.14 } }}
                        className={"tx" + (isFresh ? " pulse-new" : "") + (isPending ? " tx-pending" : "")}
                        onClick={() => open(t)}
                    >
                        {isTransfer ? (
                            <span className="tx-icon transfer" aria-hidden="true">
                                <ArrowLeftRight size={17} strokeWidth={1.9} />
                            </span>
                        ) : (
                            <CatIcon name={catName || t.description || kindLabels[t.kind]} icon={catObj?.icon} size={18} squircle />
                        )}
                        <span className="tx-main">
                            <strong>
                                {t.description || catName || kindLabels[t.kind]}
                                {isPending && (
                                    <span className="tx-pending-badge">
                                        <Clock size={11} /> Pending
                                    </span>
                                )}
                            </strong>
                            <small>
                                {metaParts.join(" · ")}
                                {isPending ? " · Menunggu sinkron" : ""}
                            </small>
                        </span>
                        <span className="tx-right">
                            <strong className={"amount " + amountClass}>
                                {positive ? "+" : isTransfer ? "⇄ " : "−"}
                                {money(t.amount)}
                            </strong>
                            {/* Date sits under the amount so a long wallet/category line never truncates it. */}
                            {showDate && <small className="tx-date">{shortDate(t.date)}</small>}
                        </span>
                    </m.button>
                );
            })}
            </AnimatePresence>
        </div>
    );
}
