import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { STYLES_DIR, WEB_DIR } from "./cssTestHelper";

function readWeb(rel: string): string {
    return fs.readFileSync(path.join(WEB_DIR, rel), "utf8");
}

describe("Peningkatan UI/UX v5.3.0 (Gelombang 1–3)", () => {
    it("menghapus kode mati legacy (pages.css & 11 file TSX) dan melarang window.confirm()", () => {
        const removed = [
            "styles/pages.css",
            "features/transactions/EntryHeaderControls.tsx",
            "features/transactions/EntryAmountBox.tsx",
            "features/transactions/EntryStandardFields.tsx",
            "features/transactions/EntryDescriptionField.tsx",
            "features/transactions/CategoryPicker.tsx",
            "features/budgets/BudgetsView.tsx",
            "features/budgets/BillsPanel.tsx",
            "features/masters/MastersView.tsx",
            "features/dashboard/AccountsSection.tsx",
            "features/dashboard/WalletMix.tsx",
            "features/dashboard/CategoriesBreakdown.tsx",
        ];
        for (const rel of removed) {
            assert.equal(fs.existsSync(path.join(WEB_DIR, rel)), false, `${rel} harus sudah dihapus`);
        }

        for (const rel of [
            "features/assets/ValuationModal.tsx",
            "features/budgets/SchemeManageTab.tsx",
            "features/masters/MerchantRulesPanel.tsx",
        ]) {
            assert.doesNotMatch(readWeb(rel), /window\.confirm\s*\(/, `${rel} tidak boleh memakai window.confirm()`);
        }
    });

    it("menjaga Transfer punya pemilih tanggal, tombol tukar 44px, dan alur autoScan aktif", () => {
        const entry = readWeb("features/transactions/EntryForm.tsx");
        assert.match(entry, /EntryMetaPills/);
        assert.match(entry, /EntryReceiptBanner/);
        assert.match(entry, /autoTriggerScan/);

        const transfer = readWeb("features/transactions/EntryTransferFields.tsx");
        assert.match(transfer, /aria-label=/);

        const resp = fs.readFileSync(path.join(STYLES_DIR, "responsive.css"), "utf8");
        assert.match(resp, /\.swap-wallets-btn\s*\{[\s\S]*min-width:\s*44px/);
    });

    it("menjaga Toast top-layer, safe-area mobile, skip link, dan AppLockOverlay <dialog>", () => {
        const banners = readWeb("components/layout/AppStatusBanners.tsx");
        assert.match(banners, /popover="manual"/);
        assert.match(banners, /aria-live="polite"/);
        assert.match(banners, /toast-close-btn/);
        assert.doesNotMatch(banners, /Mengirim…/);

        const resp = fs.readFileSync(path.join(STYLES_DIR, "responsive.css"), "utf8");
        assert.match(resp, /\.toast\s*\{[\s\S]*env\(safe-area-inset-bottom\)/);
        assert.match(resp, /\.report-settings\s*\{[\s\S]*order:\s*-1/);

        const lock = readWeb("features/auth/AppLockOverlay.tsx");
        assert.match(lock, /<dialog\b/);
        assert.match(lock, /showModal/);

        const layout = readWeb("app/layout.tsx");
        assert.match(layout, /className="skip-link"/);
        assert.match(readWeb("app/page.tsx"), /id="main-content"/);
    });

    it("menjaga privasi saldo, atribusi §11, skeleton cold-load, dan penyetaraan halaman", () => {
        assert.match(readWeb("features/savings/GoalCard.tsx"), /scope="balance"/);
        assert.match(readWeb("features/assets/AssetAllocation.tsx"), /hideBalances/);
        assert.match(readWeb("features/profile/ProfileView.tsx"), /@fontsource\/dm-sans/);
        assert.match(readWeb("app/page.tsx"), /<PageSkeleton/);
        assert.match(readWeb("app/page.tsx"), /useGlobalShortcuts/);
        assert.match(readWeb("app/page.tsx"), /restoreDeletedTransaction/);
        assert.match(readWeb("features/transactions/DailyLedgerView.tsx"), /Cari di seluruh waktu/);
        assert.match(readWeb("features/assets/AssetsPage.tsx"), /AssetCard/);
        assert.match(readWeb("features/budgets/BudgetsPage.tsx"), /BudgetDetailSheet/);
        assert.match(readWeb("features/reviews/ReviewsView.tsx"), /Simpan semua yang siap/);
        assert.match(readWeb("features/importer/ImporterView.tsx"), /onDrop=/);
        assert.match(readWeb("features/importer/ImportPreviewCard.tsx"), /Hanya butuh perhatian/);
    });
});
