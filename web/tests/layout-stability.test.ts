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
