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
