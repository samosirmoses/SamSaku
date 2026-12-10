import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const STYLES_DIR = path.resolve(__dirname, "../../styles");

const FORBIDDEN_COLOR_PATTERNS: Array<{ label: string; regex: RegExp }> = [
    { label: "#dc2626", regex: /#dc2626\b/gi },
    { label: "#b91c1c", regex: /#b91c1c\b/gi },
    { label: "rgba(15,23,42", regex: /rgba\(\s*15\s*,\s*23\s*,\s*42\b/gi },
    { label: "#0f172a", regex: /#0f172a\b/gi },
    { label: "#1e293b", regex: /#1e293b\b/gi },
    { label: "#f4f6f9", regex: /#f4f6f9\b/gi },
    { label: "#f8fafc", regex: /#f8fafc\b/gi },
    { label: "#e2e8f0", regex: /#e2e8f0\b/gi },
];

const REQUIRED_TOKENS = [
    "--danger-bg",
    "--danger-bg-hover",
    "--danger-fg",
    "--shadow-control",
];

function readCssFiles(): Array<{ name: string; content: string }> {
    const entries = fs.readdirSync(STYLES_DIR).filter((file) => file.endsWith(".css")).sort();
    assert.ok(entries.length > 0, "Tidak ada file CSS di web/styles/");
    return entries.map((name) => ({
        name,
        content: fs.readFileSync(path.join(STYLES_DIR, name), "utf8"),
    }));
}

function extractCssBlock(css: string, selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, "m"));
    assert.ok(match, `Blok CSS untuk "${selector}" tidak ditemukan`);
    return match[1];
}

describe("Design tokens & kontrol CSS (UI_UX_RULES.md)", () => {
    it("tidak mengandung warna hardcode Tailwind Slate / merah generik di web/styles/*.css", () => {
        const files = readCssFiles();
        const violations: string[] = [];

        for (const file of files) {
            const lines = file.content.split(/\r?\n/);
            lines.forEach((line, index) => {
                for (const pattern of FORBIDDEN_COLOR_PATTERNS) {
                    pattern.regex.lastIndex = 0;
                    if (pattern.regex.test(line)) {
                        violations.push(`${file.name}:${index + 1} mengandung ${pattern.label}`);
                    }
                }
            });
        }

        assert.deepEqual(violations, [], `Warna terlarang ditemukan:\n${violations.join("\n")}`);
    });

    it("mendefinisikan token danger dan shadow-control di tema terang dan gelap", () => {
        const tokensCss = fs.readFileSync(path.join(STYLES_DIR, "tokens.css"), "utf8");
        const lightBlock = extractCssBlock(tokensCss, ":root");
        const darkBlock = extractCssBlock(tokensCss, '[data-theme="dark"]');

        for (const token of REQUIRED_TOKENS) {
            const tokenRegex = new RegExp(`${token}\\s*:`);
            assert.match(lightBlock, tokenRegex, `Token ${token} wajib ada di :root`);
            assert.match(darkBlock, tokenRegex, `Token ${token} wajib ada di [data-theme="dark"]`);
        }
    });

    it("menyeragamkan radius tombol, token danger/shadow, judul h1, dan target sentuh 44px di <=768px", () => {
        const files = readCssFiles();
        const componentsCss = fs.readFileSync(path.join(STYLES_DIR, "components.css"), "utf8");
        const baseCss = fs.readFileSync(path.join(STYLES_DIR, "base.css"), "utf8");

        const btnBaseMatches = files.flatMap(({ name, content }) => {
            const matches = content.match(/(?:^|\n)\s*\.btn(?:\s*,\s*\.month-btn)?\s*\{[^}]*border-radius\s*:[^}]*\}/g);
            return (matches ?? []).map((block) => ({ name, block }));
        });
        assert.equal(
            btnBaseMatches.length,
            1,
            `Selektor .btn dasar harus punya tepat 1 deklarasi border-radius, ditemukan ${btnBaseMatches.length}`,
        );
        assert.match(btnBaseMatches[0].block, /border-radius\s*:\s*var\(--radius-control\)\s*;/);
        assert.match(btnBaseMatches[0].block, /box-shadow\s*:\s*var\(--shadow-control\)\s*;/);

        const btnPrimaryBlock = extractCssBlock(componentsCss, ".btn.primary");
        assert.match(btnPrimaryBlock, /box-shadow\s*:\s*var\(--shadow-control\)\s*;/);

        const btnSmBlock = extractCssBlock(componentsCss, ".btn.sm");
        assert.match(btnSmBlock, /border-radius\s*:\s*12px\s*;/);

        const btnDangerBlock = extractCssBlock(componentsCss, ".btn.danger");
        assert.match(btnDangerBlock, /background\s*:\s*var\(--danger-bg\)\s*;/);
        assert.match(btnDangerBlock, /border-color\s*:\s*var\(--danger-bg\)\s*;/);
        assert.match(btnDangerBlock, /color\s*:\s*var\(--danger-fg\)\s*;/);

        const btnDangerHoverBlock = extractCssBlock(componentsCss, ".btn.danger:hover");
        assert.match(btnDangerHoverBlock, /background\s*:\s*var\(--danger-bg-hover\)\s*;/);
        assert.match(btnDangerHoverBlock, /border-color\s*:\s*var\(--danger-bg-hover\)\s*;/);

        const headingBlock = extractCssBlock(baseCss, ".page-heading h1");
        assert.match(headingBlock, /clamp\(20px,\s*2\.2vw,\s*24px\)/);

        const mobileMediaMatch = componentsCss.match(/@media\s*\(max-width:\s*768px\)\s*\{([\s\S]*?)\n\}/);
        assert.ok(mobileMediaMatch, "Blok @media (max-width: 768px) tidak ditemukan di components.css");
        const mobileBlock = mobileMediaMatch[1];
        assert.match(mobileBlock, /\.btn[\s\S]*?\.month-btn[\s\S]*?\{[^}]*min-height\s*:\s*44px\s*;/);
        assert.match(mobileBlock, /\.icon-btn\s*\{[^}]*min-width\s*:\s*44px\s*;[^}]*min-height\s*:\s*44px\s*;/);
    });
});
