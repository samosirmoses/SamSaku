import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const WEB_DIR = path.resolve(__dirname, "../..");
const STYLES_DIR = path.join(WEB_DIR, "styles");

function extractCssBlock(css: string, selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\}`, "m"));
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
        const componentsCss = fs.readFileSync(path.join(STYLES_DIR, "components.css"), "utf8");

        const loadingBlock = extractCssBlock(componentsCss, ".card.loading");
        assert.match(loadingBlock, /min-height\s*:\s*240px\s*;/);

        const hiddenTodayBlock = extractCssBlock(componentsCss, ".cycle-today-btn.is-hidden");
        assert.match(hiddenTodayBlock, /visibility\s*:\s*hidden\s*;/);
        assert.match(hiddenTodayBlock, /pointer-events\s*:\s*none\s*;/);

        const emptyErrorBlock = extractCssBlock(componentsCss, ".error-note.is-empty");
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
    it("menjaga slot hero-safe-pill dan hero-ratio-track di Beranda serta label stabil Simpan 1-Klik", () => {
        const dashboardTsx = fs.readFileSync(path.join(WEB_DIR, "features/dashboard/DashboardView.tsx"), "utf8");
        assert.doesNotMatch(dashboardTsx, /\{showSafeDaily\s*&&\s*pacing\s*&&/);
        assert.match(dashboardTsx, /hero-safe-pill\$\{showSafeDaily && pacing \? "" : " is-hidden"\}/);
        assert.doesNotMatch(dashboardTsx, /\{\(s\.income > 0 \|\| s\.expense > 0\)\s*&&/);
        assert.match(dashboardTsx, /hero-ratio-track\$\{hasFlow \? "" : " is-empty"\}/);

        const stripTsx = fs.readFileSync(path.join(WEB_DIR, "features/dashboard/SmartInsightStrip.tsx"), "utf8");
        assert.doesNotMatch(stripTsx, /Menyimpan…/);
        assert.match(stripTsx, /aria-busy=\{busy \|\| undefined\}/);
        assert.match(stripTsx, /Simpan 1-Klik/);

        const componentsCss = fs.readFileSync(path.join(STYLES_DIR, "components.css"), "utf8");
        const hiddenPill = extractCssBlock(componentsCss, ".hero-safe-pill.is-hidden");
        assert.match(hiddenPill, /visibility\s*:\s*hidden\s*;/);

        const v4Css = fs.readFileSync(path.join(STYLES_DIR, "v4.css"), "utf8");
        const emptyTrack = extractCssBlock(v4Css, ".hero-ratio-track.is-empty");
        assert.match(emptyTrack, /visibility\s*:\s*hidden\s*;/);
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
        assert.match(txViewTsx, /tx-global-error\$\{scope === "all" && globalError \? "" : " is-empty"\}/);

        const pagesCss = fs.readFileSync(path.join(STYLES_DIR, "pages.css"), "utf8");
        assert.match(extractCssBlock(pagesCss, ".tx-search-clear.is-hidden"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(pagesCss, ".tx-summary-count"), /min-width\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(pagesCss, ".tx-global-error"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(pagesCss, ".tx-global-error.is-empty"), /visibility\s*:\s*hidden\s*;/);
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

        const healthCss = fs.readFileSync(path.join(STYLES_DIR, "health.css"), "utf8");
        assert.match(extractCssBlock(healthCss, ".card.loading.analytics-panel-loading"), /min-height\s*:\s*420px\s*;/);
        assert.match(extractCssBlock(healthCss, ".health-live-notice"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(healthCss, ".health-live-notice.is-hidden"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(healthCss, ".pace-status"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(healthCss, ".pace-status.is-empty"), /visibility\s*:\s*hidden\s*;/);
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

        const goalsTsx = fs.readFileSync(path.join(WEB_DIR, "features/budgets/GoalsPanel.tsx"), "utf8");
        assert.match(goalsTsx, /<ErrorNote message=\{!formModal \? error : ""\} reserveSpace \/>/);
        assert.match(goalsTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);
        assert.doesNotMatch(goalsTsx, /Menyimpan…/);

        const schemeTsx = fs.readFileSync(path.join(WEB_DIR, "features/budgets/SchemeWizardModal.tsx"), "utf8");
        assert.match(schemeTsx, /className="empty scheme-loading-state"/);

        const catTsx = fs.readFileSync(path.join(WEB_DIR, "features/categories/CategoriesPage.tsx"), "utf8");
        assert.match(catTsx, /cat-manage-btn/);
        assert.match(catTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);

        const catCss = fs.readFileSync(path.join(STYLES_DIR, "categories.css"), "utf8");
        assert.match(extractCssBlock(catCss, ".cat-manage-btn"), /min-width\s*:\s*\d+px\s*;/);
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

        const pagesCss = fs.readFileSync(path.join(STYLES_DIR, "pages.css"), "utf8");
        assert.match(extractCssBlock(pagesCss, ".report-preview-status"), /min-height\s*:\s*360px\s*;/);

        const componentsCss = fs.readFileSync(path.join(STYLES_DIR, "components.css"), "utf8");
        assert.match(extractCssBlock(componentsCss, ".status-feedback-slot"), /min-height\s*:\s*44px\s*;/);
        assert.match(extractCssBlock(componentsCss, ".success.is-empty"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(componentsCss, ".tg-code-box"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(componentsCss, ".tg-code-box.is-empty"), /visibility\s*:\s*hidden\s*;/);
        assert.match(extractCssBlock(componentsCss, ".scheme-loading-state"), /min-height\s*:\s*\d+px\s*;/);
    });

    it("menjaga slot error dan label busy di AuthScreen serta AppLockOverlay", () => {
        const authTsx = fs.readFileSync(path.join(WEB_DIR, "features/auth/AuthScreen.tsx"), "utf8");
        assert.match(authTsx, /<ErrorNote message=\{error\} reserveSpace \/>/);
        assert.doesNotMatch(authTsx, /Memeriksa…|Membuat akun…|Mengaktifkan…/);
        assert.match(authTsx, /aria-busy=\{busy \|\| undefined\}/);

        const lockTsx = fs.readFileSync(path.join(WEB_DIR, "features/auth/AppLockOverlay.tsx"), "utf8");
        assert.match(lockTsx, /app-lock-error\$\{lockMessage \? "" : " is-empty"\}/);

        const componentsCss = fs.readFileSync(path.join(STYLES_DIR, "components.css"), "utf8");
        assert.match(extractCssBlock(componentsCss, ".app-lock-error"), /min-height\s*:\s*\d+px\s*;/);
        assert.match(extractCssBlock(componentsCss, ".app-lock-error.is-empty"), /visibility\s*:\s*hidden\s*;/);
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

        const v4Css = fs.readFileSync(path.join(STYLES_DIR, "v4.css"), "utf8");
        assert.match(extractCssBlock(v4Css, ".quick-entry-form.numpad-open .numpad-key"), /min-height\s*:\s*44px\s*;/);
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
});
