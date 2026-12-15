"use client";
import { ArrowDownLeft, ArrowUpRight, History, Pencil, RefreshCw } from "lucide-react";
import { Modal } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, accountKindLabels } from "../../lib/domain";

/** Sheet aksi per aset di balik tombol `⋯`: setiap aksi dinamai jelas. */
export function AssetActionsSheet({
    account,
    onClose,
    onBuy,
    onSell,
    onValue,
    onHistory,
    onEdit,
}: {
    account: Account;
    onClose: () => void;
    onBuy: () => void;
    onSell: () => void;
    onValue: () => void;
    onHistory: () => void;
    onEdit: () => void;
}) {
    const { fmtBalance } = usePrivacy();
    const run = (fn: () => void) => () => {
        onClose();
        fn();
    };
    const mv = account.market_value ?? account.balance ?? 0;
    const kindLabel = accountKindLabels[account.kind || "investment"] || "Aset";
    const subtitle = `${kindLabel} · Nilai ${fmtBalance(mv)}`;

    return (
        <Modal title={account.name} subtitle={subtitle} onClose={onClose}>
            <div className="flat-list quick-action-list">
                <button type="button" className="list-action quick-action-row" onClick={run(onBuy)}>
                    <span className="cat-squircle"><ArrowDownLeft size={18} /></span>
                    <span>
                        <strong>Beli / Top-up</strong>
                        <small>Catat pembelian atau setor modal dari dompet kas</small>
                    </span>
                </button>
                <button type="button" className="list-action quick-action-row" onClick={run(onSell)}>
                    <span className="cat-squircle"><ArrowUpRight size={18} /></span>
                    <span>
                        <strong>Jual / Tarik</strong>
                        <small>Cairkan hasil penjualan kembali ke dompet kas</small>
                    </span>
                </button>
                <button type="button" className="list-action quick-action-row" onClick={run(onValue)}>
                    <span className="cat-squircle"><RefreshCw size={18} /></span>
                    <span>
                        <strong>Update nilai pasar</strong>
                        <small>Perbarui harga pasar terkini (mark-to-market)</small>
                    </span>
                </button>
                <button type="button" className="list-action quick-action-row" onClick={run(onHistory)}>
                    <span className="cat-squircle"><History size={18} /></span>
                    <span>
                        <strong>Riwayat mutasi</strong>
                        <small>Lihat transaksi keluar-masuk dan riwayat valuasi</small>
                    </span>
                </button>
                <button type="button" className="list-action quick-action-row" onClick={run(onEdit)}>
                    <span className="cat-squircle"><Pencil size={18} /></span>
                    <span>
                        <strong>Ubah aset</strong>
                        <small>Nama, jenis aset, dan saldo awal</small>
                    </span>
                </button>
            </div>
        </Modal>
    );
}
