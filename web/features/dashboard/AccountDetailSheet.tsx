"use client";
import { ArrowLeftRight, ListFilter, Pencil, Scale } from "lucide-react";
import { Modal } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, accountKindLabels, isAssetAccount, maskAccountNumber, shortDate } from "../../lib/domain";

export function AccountDetailSheet({
    account,
    isDefault = false,
    canTransfer = false,
    onFilterAccount,
    onTransfer,
    onReconcile,
    onEdit,
    onClose,
}: {
    account: Account;
    isDefault?: boolean;
    canTransfer?: boolean;
    onFilterAccount?: () => void;
    onTransfer?: () => void;
    onReconcile?: () => void;
    onEdit?: () => void;
    onClose: () => void;
}) {
    const { fmtBalance } = usePrivacy();
    const assetFlag = isAssetAccount(account);
    const kindLabel = accountKindLabels[account.kind || "wallet"] || "Dompet";
    const maskedNumber = maskAccountNumber(account.account_number);
    const displayVal = assetFlag ? (account.market_value ?? account.balance) : account.balance;
    const gain = assetFlag ? (account.unrealized_gain ?? 0) : 0;

    const facts: [string, string][] = [
        ["Jenis", isDefault ? `${kindLabel} · Utama` : kindLabel],
    ];
    if (maskedNumber) {
        facts.push(["Nomor", maskedNumber]);
    }
    facts.push([
        assetFlag ? "Nilai pasar" : "Saldo saat ini",
        displayVal == null ? "Saldo belum diatur" : fmtBalance(displayVal),
    ]);
    if (account.reserved) {
        facts.push(["Saldo bebas", fmtBalance(account.free_balance ?? 0)]);
        facts.push(["Amplop tabungan", fmtBalance(account.reserved)]);
    }
    if (assetFlag && account.cost_basis != null) {
        facts.push(["Modal ditempatkan", fmtBalance(account.cost_basis)]);
    }
    if (assetFlag && gain !== 0) {
        facts.push(["Imbal hasil", `${gain > 0 ? "+" : "−"}${fmtBalance(Math.abs(gain))}`]);
    }
    if (assetFlag && account.valuation_date) {
        facts.push(["Update nilai", shortDate(account.valuation_date)]);
    }
    if (account.tx_count != null) {
        facts.push(["Total mutasi", `${account.tx_count} transaksi`]);
    }

    return (
        <Modal
            title={account.name}
            subtitle={maskedNumber ? `${kindLabel} · ${maskedNumber}` : kindLabel}
            variant="sheet"
            onClose={onClose}
        >
            <div className="flat-list wallet-detail-facts">
                {facts.map(([k, v]) => (
                    <div key={k} className="paper-line">
                        <span className="muted">{k}</span>
                        <strong>{v}</strong>
                    </div>
                ))}
            </div>

            <div className="btns wallet-detail-actions">
                {onFilterAccount && (
                    <button type="button" className="btn primary" onClick={onFilterAccount}>
                        <ListFilter size={15} /> Lihat Mutasi
                    </button>
                )}
                {onTransfer && canTransfer && (
                    <button type="button" className="btn" onClick={onTransfer}>
                        <ArrowLeftRight size={15} /> Transfer
                    </button>
                )}
                {onReconcile && (
                    <button type="button" className="btn" onClick={onReconcile}>
                        <Scale size={15} /> Sesuaikan Saldo
                    </button>
                )}
                {onEdit && (
                    <button type="button" className="btn" onClick={onEdit}>
                        <Pencil size={15} /> Ubah
                    </button>
                )}
            </div>
        </Modal>
    );
}
