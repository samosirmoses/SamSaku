import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
    type FormActionDescriptor,
    getBusyButtonState,
    orderFormActions,
    splitFormActions,
} from "../lib/formActions";

const WEB_DIR = path.resolve(__dirname, "../..");

describe("formActions logic (T6 / #70)", () => {
    it("mengurutkan aksi destruktif → sekunder → utama secara stabil", () => {
        const input: FormActionDescriptor[] = [
            { id: "save", slot: "primary", label: "Simpan" },
            { id: "cancel", slot: "secondary", label: "Batal" },
            { id: "delete", slot: "destructive", label: "Hapus" },
            { id: "preview", slot: "secondary", label: "Pratinjau" },
        ];

        const ordered = orderFormActions(input);
        assert.deepEqual(
            ordered.map((item) => item.id),
            ["delete", "cancel", "preview", "save"],
        );
    });

    it("memisahkan aksi destruktif ke leading dan sekunder → utama ke trailing", () => {
        const input: FormActionDescriptor[] = [
            { id: "primary", slot: "primary", label: "Simpan" },
            { id: "destructive", slot: "destructive", label: "Hapus" },
            { id: "sec-1", slot: "secondary", label: "Ubah" },
            { id: "sec-2", slot: "secondary", label: "Jeda" },
        ];

        const { leading, trailing } = splitFormActions(input);
        assert.deepEqual(
            leading.map((item) => item.id),
            ["destructive"],
        );
        assert.deepEqual(
            trailing.map((item) => item.id),
            ["sec-1", "sec-2", "primary"],
        );
    });

    it("mendukung tombol tunggal tanpa destruktif atau sekunder", () => {
        const { leading, trailing } = splitFormActions([
            { id: "save", slot: "primary", label: "Simpan Skema" },
        ]);
        assert.deepEqual(leading, []);
        assert.deepEqual(
            trailing.map((item) => item.id),
            ["save"],
        );
    });

    it("menjaga label tetap stabil saat busy dengan aria-busy, disabled, dan spinner", () => {
        const idle = getBusyButtonState("Simpan", false, false);
        assert.deepEqual(idle, {
            label: "Simpan",
            disabled: false,
            ariaBusy: undefined,
            showSpinner: false,
        });

        const busy = getBusyButtonState("Simpan", true, false);
        assert.deepEqual(busy, {
            label: "Simpan",
            disabled: true,
            ariaBusy: true,
            showSpinner: true,
        });

        const disabledOnly = getBusyButtonState("Geser Dana", false, true);
        assert.deepEqual(disabledOnly, {
            label: "Geser Dana",
            disabled: true,
            ariaBusy: undefined,
            showSpinner: false,
        });
    });

    it("tidak lagi memakai label Menyimpan… atau Yakin hapus? di folder budgets, bills, assets", () => {
        const dirs = [
            path.join(WEB_DIR, "features/budgets"),
            path.join(WEB_DIR, "features/bills"),
            path.join(WEB_DIR, "features/assets"),
        ];

        for (const dir of dirs) {
            for (const file of fs.readdirSync(dir)) {
                if (!file.endsWith(".tsx")) continue;
                const content = fs.readFileSync(path.join(dir, file), "utf8");
                assert.doesNotMatch(
                    content,
                    /Menyimpan…/,
                    `File ${file} masih mengandung label tombol 'Menyimpan…'`,
                );
                assert.doesNotMatch(
                    content,
                    /Yakin hapus\?/,
                    `File ${file} masih mengandung label tombol 'Yakin hapus?'`,
                );
            }
        }
    });
});

describe("EntryFormFooter & EntryForm submit bar (T7 / #71)", () => {
    it("EntryForm memakai EntryFormFooter, tetap < 400 baris, dan menjaga keepOpenAfterSubmit", () => {
        const entryFormPath = path.join(WEB_DIR, "features/transactions/EntryForm.tsx");
        const content = fs.readFileSync(entryFormPath, "utf8");
        const lineCount = content.split(/\r?\n/).length;

        assert.ok(lineCount < 400, `EntryForm.tsx harus < 400 baris, saat ini ${lineCount}`);
        assert.match(content, /import\s+\{\s*EntryFormFooter\s*\}\s+from\s+"\.\/EntryFormFooter"/);
        assert.match(content, /<EntryFormFooter\b/);
        assert.doesNotMatch(content, /Menyimpan…/);
        assert.doesNotMatch(content, /Konfirmasi Hapus/);
        assert.match(content, /onPrimaryClick=\{\(\) => \{\s*keepOpenAfterSubmit\.current = false;\s*\}\}/);
        assert.match(content, /onSaveAndAgainClick=\{\(\) => \{\s*keepOpenAfterSubmit\.current = true;\s*\}\}/);
    });

    it("EntryFormFooter memakai formActions.ts untuk urutan tombol, label busy stabil, dan konfirmasi hapus 2-langkah", () => {
        const footerPath = path.join(WEB_DIR, "features/transactions/EntryFormFooter.tsx");
        const content = fs.readFileSync(footerPath, "utf8");

        assert.match(content, /from\s+"\.\.\/\.\.\/lib\/formActions"/);
        assert.match(content, /getBusyButtonState\(/);
        assert.match(content, /orderFormActions\(/);
        assert.doesNotMatch(content, /Menyimpan…/);
        assert.match(content, /aria-busy=\{primaryState\.ariaBusy\}/);
        assert.match(content, /className="spin-icon"/);
        assert.match(content, /className="entry-v4-confirm-text"\s+role="alert"/);
        assert.match(content, />\s*Batal\s*</);
        assert.match(content, /getBusyButtonState\("Ya, hapus",\s*busy\)/);

        // Verifikasi urutan slot: Hapus (kiri) -> + Simpan & Lagi -> Simpan (kanan)
        const createOrder = orderFormActions([
            { id: "save", slot: "primary" },
            { id: "save-again", slot: "secondary" },
        ]);
        assert.deepEqual(createOrder.map((a) => a.id), ["save-again", "save"]);

        const editOrder = orderFormActions([
            { id: "save", slot: "primary" },
            { id: "delete", slot: "destructive" },
        ]);
        assert.deepEqual(editOrder.map((a) => a.id), ["delete", "save"]);
    });
});

describe("Migrasi FormActions: Master, Kategori, Pengaturan, Profil (T9 / #73)", () => {
    const migratedFiles = [
        "features/masters/CategoryEdit.tsx",
        "features/masters/MasterForm.tsx",
        "features/masters/MerchantRulesPanel.tsx",
        "features/masters/ReconcileAccountModal.tsx",
        "features/categories/AddCategoryModal.tsx",
        "features/categories/CategoryDetailSheet.tsx",
        "features/settings/AppLockSection.tsx",
        "features/settings/BackupCard.tsx",
        "features/settings/BackupRestoreSection.tsx",
        "features/settings/DangerZone.tsx",
        "features/settings/SettingsView.tsx",
        "features/profile/UserAccessPanel.tsx",
    ];

    it("memakai FormActions di seluruh footer form/sheet target dan menjaga setiap file < 400 baris", () => {
        for (const rel of migratedFiles) {
            const content = fs.readFileSync(path.join(WEB_DIR, rel), "utf8");
            const lineCount = content.split(/\r?\n/).length;
            assert.match(content, /<FormActions\b/, `File ${rel} belum memakai <FormActions>`);
            assert.doesNotMatch(
                content,
                /justifyContent:\s*"flex-end"/,
                `File ${rel} masih memakai inline justifyContent: "flex-end" pada baris tombol`,
            );
            assert.ok(lineCount < 400, `File ${rel} melebihi 400 baris (${lineCount})`);
        }
    });

    it("tidak lagi memakai label busy berubah lebar di folder masters, categories, settings, profile", () => {
        const dirs = [
            path.join(WEB_DIR, "features/masters"),
            path.join(WEB_DIR, "features/categories"),
            path.join(WEB_DIR, "features/settings"),
            path.join(WEB_DIR, "features/profile"),
        ];

        for (const dir of dirs) {
            for (const file of fs.readdirSync(dir)) {
                if (!file.endsWith(".tsx")) continue;
                const content = fs.readFileSync(path.join(dir, file), "utf8");
                assert.doesNotMatch(
                    content,
                    /Menyimpan…|Menyesuaikan…|Memverifikasi…|Memulihkan…|Memproses…/,
                    `File ${file} masih mengandung label tombol busy yang berubah teks`,
                );
            }
        }
    });
});

describe("Migrasi FormActions: Tinjauan, Transaksi, Beranda, panel sisa (T10 / #74)", () => {
    const migratedFiles = [
        "features/reviews/ReviewModal.tsx",
        "features/reviews/ReviewsView.tsx",
        "features/transactions/TransactionDetailModal.tsx",
        "features/transactions/CategoryPicker.tsx",
        "features/dashboard/SmartInsightStrip.tsx",
        "features/budgets/BillsPanel.tsx",
        "features/budgets/BudgetsView.tsx",
    ];

    it("memakai FormActions, tanpa label busy lama, tanpa inline margin/justifyContent, dan < 400 baris", () => {
        for (const rel of migratedFiles) {
            const content = fs.readFileSync(path.join(WEB_DIR, rel), "utf8");
            const lineCount = content.split(/\r?\n/).length;
            assert.match(content, /<FormActions\b/, `File ${rel} belum memakai <FormActions>`);
            assert.doesNotMatch(
                content,
                /Menyimpan…|Menghapus…|Mengirim…/,
                `File ${rel} masih mengandung label tombol busy yang berubah teks`,
            );
            assert.doesNotMatch(
                content,
                /justifyContent:\s*"flex-end"/,
                `File ${rel} masih memakai inline justifyContent: "flex-end"`,
            );
            assert.doesNotMatch(
                content,
                /className="btns"[^>]*style=\{\{\s*margin/,
                `File ${rel} masih memakai inline margin pada baris tombol`,
            );
            assert.ok(lineCount < 400, `File ${rel} melebihi 400 baris (${lineCount})`);
        }
    });
});
