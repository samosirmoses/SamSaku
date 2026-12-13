"use client";
import { ArrowLeftRight, ListFilter, Pencil, Scale } from "lucide-react";
import { Modal } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, money } from "../../lib/domain";

/** Per-wallet actions behind the row's `⋯` button: each action is named, not just an icon. */
export function WalletActionsSheet({
    account,
    onClose,
    onFilter,
    onTransfer,
    onReconcile,
    onEdit,
}: {
    account: Account;
    onClose: () => void;
    onFilter?: () => void;
    onTransfer?: () => void;
    onReconcile?: () => void;
    onEdit?: () => void;
}) {
    const { fmtBalance } = usePrivacy();
    const run = (fn?: () => void) => () => {
        onClose();
        fn?.();
    };
    const subtitle = account.reserved
        ? `Bebas ${fmtBalance(account.free_balance ?? 0)} · Amplop ${money(account.reserved)}`
        : undefined;

    return (
        <Modal title={account.name} subtitle={subtitle} onClose={onClose}>
            <div className="flat-list quick-action-list">
                {onFilter && (
                    <button type="button" className="list-action quick-action-row" onClick={run(onFilter)}>
                        <span className="cat-squircle"><ListFilter size={18} /></span>
                        <span><strong>Lihat mutasi</strong><small>Transaksi yang memakai dompet ini</small></span>
                    </button>
                )}
                {onTransfer && (
                    <button type="button" className="list-action quick-action-row" onClick={run(onTransfer)}>
                        <span className="cat-squircle"><ArrowLeftRight size={18} /></span>
                        <span><strong>Transfer dari dompet ini</strong><small>Pindahkan saldo ke dompet lain</small></span>
                    </button>
                )}
                {onReconcile && (
                    <button type="button" className="list-action quick-action-row" onClick={run(onReconcile)}>
                        <span className="cat-squircle"><Scale size={18} /></span>
                        <span><strong>Sesuaikan saldo</strong><small>Samakan dengan saldo di aplikasi bank atau dompet</small></span>
                    </button>
                )}
                {onEdit && (
                    <button type="button" className="list-action quick-action-row" onClick={run(onEdit)}>
                        <span className="cat-squircle"><Pencil size={18} /></span>
                        <span><strong>Ubah dompet</strong><small>Nama, jenis, nomor rekening, saldo awal</small></span>
                    </button>
                )}
            </div>
        </Modal>
    );
}
