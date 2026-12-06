"use client";
import { Modal } from "../../components/ui";
import type { Category } from "../../lib/domain";
import { EntryAdvancedSection } from "./EntryAdvancedSection";

export function EntryOptionsSheet({
    isEdit,
    submitPath,
    catId,
    cats,
    canRefund,
    split,
    splitAmount,
    splitCatId,
    onToggleSplit,
    onSplitAmount,
    onSplitCatId,
    onSwitchToRefund,
    onEnableKeepOpen,
    onClose,
}: {
    isEdit: boolean;
    submitPath?: string;
    catId: string;
    cats: Category[];
    canRefund: boolean;
    split: boolean;
    splitAmount: string;
    splitCatId: string;
    onToggleSplit: (next: boolean) => void;
    onSplitAmount: (v: string) => void;
    onSplitCatId: (v: string) => void;
    onSwitchToRefund: () => void;
    onEnableKeepOpen: () => void;
    onClose: () => void;
}) {
    return (
        <Modal title="Opsi Lanjutan" onClose={onClose} variant="sheet">
            <div className="form" style={{ gap: 14 }}>
                <EntryAdvancedSection
                    showAdvanced={true}
                    onToggleAdvanced={() => {}}
                    split={split}
                    onSplitChange={onToggleSplit}
                    splitAmount={splitAmount}
                    onSplitAmountChange={onSplitAmount}
                    splitCatId={splitCatId}
                    onSplitCatIdChange={onSplitCatId}
                    catId={catId}
                    cats={cats}
                    canRefund={canRefund}
                    onSwitchToRefund={onSwitchToRefund}
                />
                {!isEdit && !submitPath && (
                    <button type="button" className="btn" onClick={onEnableKeepOpen}>
                        Aktifkan “Simpan &amp; Catat Lagi” untuk entri ini
                    </button>
                )}
                <button type="button" className="btn primary" onClick={onClose}>
                    Selesai
                </button>
            </div>
        </Modal>
    );
}
