import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { readCombinedStylesCss, STYLES_DIR, WEB_DIR } from "./cssTestHelper";

function extractCssBlock(css: string, selector: string): string {
    const normalized = css.replace(/\r\n/g, "\n");
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = normalized.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\}`, "m"));
    assert.ok(match, `Blok CSS untuk "${selector}" tidak ditemukan`);
    return match[1];
}

describe("Anti layout shift global (T3 / #67)", () => {
    it("menetapkan scrollbar-gutter: stable hanya pada html di base.css dan tidak di dialog/sheet", () => {
        const baseCss = fs.readFileSync(path.join(STYLES_DIR, "base.css"), "utf8");
        const htmlBlock = extractCssBlock(baseCss, "html");
        assert.match(htmlBlock, /scrollbar-gutter\s*:\s*stable\s*;/);

        const cssFiles = fs.readdirSync(STYLES_DIR).filter((file) => file.endsWith(".css"));
        let gutterCount = 0;
        for (const file of cssFiles) {
            const content = fs.readFileSync(path.join(STYLES_DIR, file), "utf8");
            const matches = content.match(/scrollbar-gutter\s*:/g);
            if (matches) gutterCount += matches.length;
        }
        assert.equal(
            gutterCount,
            1,
            `scrollbar-gutter hanya boleh muncul 1 kali (pada html), ditemukan ${gutterCount}`,
        );
    });

    it("menetapkan min-width tetap pada .syncing-pill di base.css", () => {
        const baseCss = fs.readFileSync(path.join(STYLES_DIR, "base.css"), "utf8");
        const pillBlock = extractCssBlock(baseCss, ".syncing-pill");
        assert.match(pillBlock, /min-width\s*:\s*\d+px\s*;/);
        assert.match(pillBlock, /white-space\s*:\s*nowrap\s*;/);
    });

    it("menetapkan min-height tetap pada .card.loading serta visibility:hidden pada .cycle-today-btn.is-hidden dan .error-note.is-empty", () => {
        const allStylesCss = readCombinedStylesCss();

        const loadingBlock = extractCssBlock(allStylesCss, ".card.loading");
        assert.match(loadingBlock, /min-height\s*:\s*240px\s*;/);

        const hiddenTodayBlock = extractCssBlock(allStylesCss, ".cycle-today-btn.is-hidden");
        assert.match(hiddenTodayBlock, /visibility\s*:\s*hidden\s*;/);
        assert.match(hiddenTodayBlock, /pointer-events\s*:\s*none\s*;/);

        const emptyErrorBlock = extractCssBlock(allStylesCss, ".error-note.is-empty");
        assert.match(emptyErrorBlock, /visibility\s*:\s*hidden\s*;/);
        assert.match(emptyErrorBlock, /pointer-events\s*:\s*none\s*;/);
    });

    it("selalu merender tombol Bulan Ini di CyclePickerControl dengan class tersembunyi, aria-hidden, dan tabIndex=-1", () => {
        const chromeTsx = fs.readFileSync(path.join(WEB_DIR, "components/layout/AppChrome.tsx"), "utf8");
        assert.doesNotMatch(chromeTsx, /\{!isCurrentMonth\s*&&/);
        assert.match(chromeTsx, /cycle-today-btn\$\{isCurrentMonth \? " is-hidden" : ""\}/);
        assert.match(chromeTsx, /aria-hidden=\{isCurrentMonth \? "true" : undefined\}/);
        assert.match(chromeTsx, /tabIndex=\{isCurrentMonth \? -1 : undefined\}/);
    });

    it("menyediakan prop reserveSpace pada ErrorNote untuk memesan ruang tanpa mengubah pemakai lama", () => {
        const controlsTsx = fs.readFileSync(path.join(WEB_DIR, "components/ui/FormControls.tsx"), "utf8");
        assert.match(controlsTsx, /reserveSpace\s*=\s*false/);
        assert.match(controlsTsx, /className="error-note is-empty"/);
        assert.match(controlsTsx, /aria-hidden="true"/);
    });
});

describe("Anti layout shift Beranda, Transaksi, Analisa (T4 / #68)", () => {
    it("menjaga tinggi Hero Beranda: pita jatah harian selalu dirender bila ada pacing, plus label stabil Simpan 1-Klik", () => {
        const dashboardTsx = fs.readFileSync(path.join(WEB_DIR, "features/dashboard/DashboardView.tsx"), "utf8");
        assert.doesNotMatch(dashboardTsx, /showSafeDaily/);
        assert.match(dashboardTsx, /\{pacing && s\.start && s\.end && \(\s*<HeroPace/);

        const paceTsx = fs.readFileSync(path.join(WEB_DIR, "features/dashboard/HeroPace.tsx"), "utf8");
        // The sentence and caption change with the cycle state, but the strip itself is never conditional.
        assert.match(paceTsx, /<span className="hero-pace-days" aria-hidden="true">/);
        assert.doesNotMatch(paceTsx, /&&\s*\(\s*<span className="hero-pace-days"/);
        assert.doesNotMatch(paceTsx, /return null/);

        const stripTsx = fs.readFileSync(path.join(WEB_DIR, "features/dashboard/SmartInsightStrip.tsx"), "utf8");
        assert.doesNotMatch(stripTsx, /Menyimpan…/);
        assert.match(stripTsx, /<FormActions[\s\S]*busy=\{busy\}/);
        assert.match(stripTsx, /Simpan 1-Klik/);

        const allStylesCss = readCombinedStylesCss();
        const days = extractCssBlock(allStylesCss, ".hero-pace-days");
        assert.match(days, /height\s*:\s*14px\s*;/);
    });

    it("menjaga slot tab, tombol hapus pencarian, jumlah transaksi, dan error lintas siklus di Transaksi", () => {
        const toolbarTsx = fs.readFileSync(path.join(WEB_DIR, "features/transactions/TransactionsToolbar.tsx"), "utf8");
        assert.doesNotMatch(toolbarTsx, /\{scope === "cycle"\s*&&\s*\(\s*<>/);
        assert.match(toolbarTsx, /disabled=\{scope !== "cycle"\}/);
        assert.doesNotMatch(toolbarTsx, /\{search\s*&&\s*\(\s*<button/);
        assert.match(toolbarTsx, /tx-search-clear\$\{search \? "" : " is-hidden"\}/);
        assert.match(toolbarTsx, /className="tx-summary-count"/);

        const txViewTsx = fs.readFileSync(path.join(WEB_DIR, "features/transactions/TransactionsView.tsx"), "utf8");
        assert.doesNotMatch(txViewTsx, /\{scope === "all" && globalError &&/);
        // The slot is reserved for the whole "Semua waktu" mode (the only mode that fetches), so an error
        // appearing there never shifts the list; the cycle view has no empty slot at all.
        assert.match(txViewTsx, /\{scope === "all" && \(\s*<p/);
        assert.match(txViewTsx, /tx-global-error\$\{globalError \? "" : " is-empty"\}/);

        const allStylesCss = readCombinedStylesCss();
        assert.match(extractCssBlock(allStylesCss, ".tx-search-clear.is-hidden"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".tx-summary-count"), /min-width\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".tx-global-error"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".tx-global-error.is-empty"), /visibility\s*:\s*hidden\s*;/);
    });

    it("menjaga tinggi loading analitik, strip health-live-notice, dan baris .pace-status di Analisa", () => {
        const trendsTsx = fs.readFileSync(path.join(WEB_DIR, "features/analytics/TrendsPanel.tsx"), "utf8");
        assert.match(trendsTsx, /className="card loading analytics-panel-loading"/);

        const healthTsx = fs.readFileSync(path.join(WEB_DIR, "features/analytics/health/HealthPanel.tsx"), "utf8");
        assert.match(healthTsx, /className="card loading analytics-panel-loading"/);
        assert.doesNotMatch(healthTsx, /\{!isCurrentCycle\s*&&/);
        assert.match(healthTsx, /health-live-notice\$\{isCurrentCycle \? " is-hidden" : ""\}/);

        const paceTsx = fs.readFileSync(path.join(WEB_DIR, "features/analytics/SpendingPaceChart.tsx"), "utf8");
        assert.doesNotMatch(paceTsx, /\{status\s*&&\s*\(\s*<small/);
        assert.match(paceTsx, /className=\{`pace-status /);

        const allStylesCss = readCombinedStylesCss();
        assert.match(extractCssBlock(allStylesCss, ".card.loading.analytics-panel-loading"), /min-height\s*:\s*420px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".health-live-notice"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".health-live-notice.is-hidden"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".pace-status"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".pace-status.is-empty"), /visibility\s*:\s*hidden\s*;/);
    });
});

describe("Anti layout shift Rencana, Harta, Kategori, Profil, Login (T5 / #69)", () => {
    it("menjaga slot error, tinggi fallback, dan label busy stabil di Anggaran, Tagihan, Tabungan, Kategori", () => {
        const monthPlanTsx = fs.readFileSync(path.join(WEB_DIR, "features/budgets/MonthPlanCard.tsx"), "utf8");
        assert.match(monthPlanTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);
        assert.doesNotMatch(monthPlanTsx, /Menyimpan…/);
        assert.match(monthPlanTsx, /<FormActions[\s\S]*busy=\{busy\}/);

        const billsTsx = fs.readFileSync(path.join(WEB_DIR, "features/bills/BillsPage.tsx"), "utf8");
        assert.match(billsTsx, /<ErrorNote message=\{actions\.error\} reserveSpace \/>/);
        assert.doesNotMatch(billsTsx, /actions\.busyId === b\.id \? "…" : "Lunas"/);
        assert.match(billsTsx, /aria-busy=\{actions\.busyId === b\.id \|\| undefined\}/);

        const goalFormTsx = fs.readFileSync(path.join(WEB_DIR, "features/savings/GoalFormModal.tsx"), "utf8");
        assert.match(goalFormTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);
        assert.doesNotMatch(goalFormTsx, /Menyimpan…/);
        // Hapus target dua langkah lewat FormActions (UI_UX_RULES §6.3), bukan window.confirm.
        assert.match(goalFormTsx, /destructive=\{/);
        const goalsTsx = fs.readFileSync(path.join(WEB_DIR, "features/savings/GoalsBoard.tsx"), "utf8");
        assert.doesNotMatch(goalsTsx, /window\.confirm/);

        const schemeTsx = fs.readFileSync(path.join(WEB_DIR, "features/budgets/SchemeWizardModal.tsx"), "utf8");
        assert.match(schemeTsx, /className="empty scheme-loading-state"/);

        const catTsx = fs.readFileSync(path.join(WEB_DIR, "features/categories/CategoriesPage.tsx"), "utf8");
        assert.match(catTsx, /cat-manage-btn/);
        assert.match(catTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);

        const allStylesCss = readCombinedStylesCss();
        assert.match(extractCssBlock(allStylesCss, ".cat-manage-btn"), /min-width\s*:\s*\d+px\s*;/);
    });

    it("menjaga slot status, pratinjau laporan, dan label busy di Profil (Laporan, Impor, Backup, Pengaturan, User)", () => {
        const reportsTsx = fs.readFileSync(path.join(WEB_DIR, "features/reports/ReportsView.tsx"), "utf8");
        assert.match(reportsTsx, /className="card report-preview-status"/);
        assert.doesNotMatch(reportsTsx, /Menyiapkan…/);
        assert.match(reportsTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);

        const importerTsx = fs.readFileSync(path.join(WEB_DIR, "features/importer/ImporterView.tsx"), "utf8");
        assert.match(importerTsx, /className="status-feedback-slot"/);
        assert.match(importerTsx, /<ErrorNote message="" reserveSpace \/>/);

        const backupTsx = fs.readFileSync(path.join(WEB_DIR, "features/settings/BackupCard.tsx"), "utf8");
        assert.match(backupTsx, /status-feedback-slot/);
        assert.doesNotMatch(backupTsx, /Mengenkripsi…|Menyiapkan arsip…/);

        const settingsTsx = fs.readFileSync(path.join(WEB_DIR, "features/settings/SettingsView.tsx"), "utf8");
        assert.match(settingsTsx, /className="status-feedback-slot"/);
        assert.doesNotMatch(settingsTsx, /Menyimpan…/);

        const appLockTsx = fs.readFileSync(path.join(WEB_DIR, "features/settings/AppLockSection.tsx"), "utf8");
        assert.match(appLockTsx, /status-feedback-slot/);
        assert.doesNotMatch(appLockTsx, /Menyimpan…/);

        const dangerTsx = fs.readFileSync(path.join(WEB_DIR, "features/settings/DangerZone.tsx"), "utf8");
        assert.match(dangerTsx, /danger-status-slot/);
        assert.match(dangerTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);
        assert.doesNotMatch(dangerTsx, /Memproses…/);

        const userTsx = fs.readFileSync(path.join(WEB_DIR, "features/profile/UserAccessPanel.tsx"), "utf8");
        assert.match(userTsx, /tg-code-box\$\{tgCode \? "" : " is-empty"\}/);
        assert.match(userTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);

        const allStylesCss = readCombinedStylesCss();
        assert.match(extractCssBlock(allStylesCss, ".report-preview-status"), /min-height\s*:\s*360px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".status-feedback-slot"), /min-height\s*:\s*44px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".success.is-empty"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".tg-code-box"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".tg-code-box.is-empty"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".scheme-loading-state"), /min-height\s*:\s*\d+px\s*;/);
    });

    it("menjaga slot error dan label busy di AuthScreen serta AppLockOverlay", () => {
        const authTsx = fs.readFileSync(path.join(WEB_DIR, "features/auth/AuthScreen.tsx"), "utf8");
        assert.match(authTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);
        assert.doesNotMatch(authTsx, /Memeriksa…|Membuat akun…|Mengaktifkan…/);
        assert.match(authTsx, /aria-busy=\{busy \|\| undefined\}/);

        const lockTsx = fs.readFileSync(path.join(WEB_DIR, "features/auth/AppLockOverlay.tsx"), "utf8");
        assert.match(lockTsx, /app-lock-error\$\{lockMessage \? "" : " is-empty"\}/);

        const allStylesCss = readCombinedStylesCss();
        assert.match(extractCssBlock(allStylesCss, ".app-lock-error"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(allStylesCss, ".app-lock-error.is-empty"), /visibility\s*:\s*hidden\s*;/);
    });
});

describe("Catat Transaksi: target sentuh 44px & anti-geser pesan error (T8 / #72)", () => {
    it("menjamin target sentuh 44px di <=768px dan mempertahankan pengecualian numpad 40px di <=780px", () => {
        const entryCss = fs.readFileSync(path.join(STYLES_DIR, "entry.css"), "utf8");

        assert.doesNotMatch(entryCss, /\.entry-v4-segments\s+button\s*\{[^}]*min-height\s*:\s*34px/);

        const mobileMatch = entryCss.match(/@media\s*\(max-width:\s*768px\)\s*\{([\s\S]*?)\n\}/);
        assert.ok(mobileMatch, "Blok @media (max-width: 768px) tidak ditemukan di entry.css");
        const mobileBlock = mobileMatch[1];
        assert.match(mobileBlock, /\.quick-entry-form\s+\.entry-v4-segments\s+button\s*\{[^}]*min-height\s*:\s*44px\s*;/);
        assert.match(mobileBlock, /\.quick-entry-form\s+\.entry-v4-pill\s*\{[^}]*min-height\s*:\s*44px\s*;/);
        assert.match(mobileBlock, /\.quick-entry-form\s+\.icon-btn\s*\{[^}]*min-height\s*:\s*44px\s*;/);

        const shortMatch = entryCss.match(/@media\s*\(max-width:\s*768px\)\s+and\s+\(max-height:\s*780px\)\s*\{([\s\S]*?)\n\}/);
        assert.ok(shortMatch, "Blok @media (max-width: 768px) and (max-height: 780px) tidak ditemukan di entry.css");
        assert.match(shortMatch[1], /\.quick-entry-form\.numpad-open\s+\.numpad-key\s*\{[^}]*min-height\s*:\s*40px\s*;/);

        const allStylesCss = readCombinedStylesCss();
        assert.match(extractCssBlock(allStylesCss, ".quick-entry-form.numpad-open .numpad-key"), /min-height\s*:\s*44px\s*;/);
    });

    it("menampilkan pesan error di baris status tetap, membuat quick-text-bar mengambang, dan menjaga EntryForm < 400 baris", () => {
        const entryCss = fs.readFileSync(path.join(STYLES_DIR, "entry.css"), "utf8");
        const statusBlock = extractCssBlock(entryCss, ".entry-v4-status-line");
        assert.match(statusBlock, /height\s*:\s*36px\s*;/);
        assert.match(statusBlock, /overflow-y\s*:\s*auto\s*;/);
        assert.doesNotMatch(statusBlock, /white-space\s*:\s*nowrap/);
        assert.doesNotMatch(statusBlock, /text-overflow\s*:\s*ellipsis/);
        assert.match(extractCssBlock(entryCss, ".entry-v4-status-line.err"), /color\s*:\s*var\(--expense-fg\)\s*;/);
        assert.match(extractCssBlock(entryCss, ".quick-entry-form .quick-text-bar"), /position\s*:\s*absolute\s*;/);

        const entryTsx = fs.readFileSync(path.join(WEB_DIR, "features/transactions/EntryForm.tsx"), "utf8");
        assert.doesNotMatch(entryTsx, /<ErrorNote\b/);
        assert.match(entryTsx, /entry-v4-status-line/);
        assert.match(entryTsx, /role=\{hasError \? "alert" : undefined\}/);

        const lineCount = entryTsx.split(/\r?\n/).length;
        assert.ok(lineCount < 400, `EntryForm.tsx harus < 400 baris, ditemukan ${lineCount}`);
    });

    it("memadatkan form Catat di HP pendek (<= 700px) tanpa !important baru dan dimuat setelah entry.css", () => {
        const compactCss = fs.readFileSync(path.join(STYLES_DIR, "entry-compact.css"), "utf8");
        assert.doesNotMatch(compactCss, /!important/);
        const shortMatch = compactCss.match(/@media\s*\(max-width:\s*768px\)\s+and\s+\(max-height:\s*700px\)\s*\{([\s\S]*?)\n\}/);
        assert.ok(shortMatch, "Blok @media (max-width: 768px) and (max-height: 700px) tidak ditemukan di entry-compact.css");
        const block = shortMatch[1];
        assert.match(block, /:has\(\.quick-entry-form\)\s*\{[^}]*height\s*:\s*calc\(100dvh - 8px\)\s*;/);
        assert.match(block, /--entry-amount-h\s*:\s*46px\s*;/);
        // Tinggi baris tetap: tidak boleh bergantung pada numpad terbuka/tertutup.
        assert.match(block, /\.quick-entry-form\s+\.cat-grid-cell\s*\{[^}]*min-height\s*:\s*\d+px\s*;/);
        assert.match(block, /\.quick-entry-form\s+\.entry-v4-status-line\s*\{[^}]*height\s*:\s*\d+px\s*;/);
        // Target sentuh pilihan jenis, dompet/tanggal/opsi tidak diturunkan di bawah 44px.
        assert.doesNotMatch(block, /entry-v4-segments button\s*\{[^}]*min-height/);
        assert.doesNotMatch(block, /entry-v4-pill\s*\{[^}]*min-height/);

        const entryCss = fs.readFileSync(path.join(STYLES_DIR, "entry.css"), "utf8");
        assert.match(extractCssBlock(entryCss, ".entry-v4-amount-pill"), /height\s*:\s*var\(--entry-amount-h,\s*56px\)\s*;/);

        const globalsCss = fs.readFileSync(path.join(WEB_DIR, "app", "globals.css"), "utf8");
        assert.ok(
            globalsCss.indexOf("entry-compact.css") > globalsCss.indexOf('styles/entry.css"'),
            "entry-compact.css harus diimpor setelah entry.css",
        );
    });

    it("meringkas Hero di HP (<= 440px) tanpa padding !important", () => {
        const shellCss = fs.readFileSync(path.join(STYLES_DIR, "shell-hero.css"), "utf8");
        const heroBlock = extractCssBlock(shellCss, ".hero,\n.hero.clean-hero");
        assert.doesNotMatch(heroBlock, /padding\s*:[^;]*!important/);
        const mobile = shellCss.match(/@media\s*\(max-width:\s*440px\)\s*\{([\s\S]*?)\n\}/);
        assert.ok(mobile, "Blok Hero @media (max-width: 440px) tidak ditemukan di shell-hero.css");
        assert.match(mobile[1], /\.hero\.clean-hero\s*\{[^}]*padding\s*:\s*var\(--space-18\) var\(--space-18\) var\(--space-16\)\s*;/);
        const summaryCss = fs.readFileSync(path.join(STYLES_DIR, "page-summary.css"), "utf8");
        const summaryMobile = summaryCss.match(/@media\s*\(max-width:\s*440px\)\s*\{([\s\S]*?)\n\}/);
        assert.ok(summaryMobile, "Blok @media (max-width: 440px) tidak ditemukan di page-summary.css");
        assert.match(summaryMobile[1], /\.ps-item:nth-child\(odd\):last-child\s*\{[^}]*grid-column\s*:\s*1 \/ -1\s*;/);
    });
});
