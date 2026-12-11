import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { resolveWalletBrand } from "../lib/iconCatalog";

const STYLES_DIR = path.resolve(__dirname, "../../styles");
const ICONS_TSX = path.resolve(__dirname, "../../components/ui/Icons.tsx");

function srgbChannelToLinear(c: number): number {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
    return (
        0.2126 * srgbChannelToLinear(r) +
        0.7152 * srgbChannelToLinear(g) +
        0.0722 * srgbChannelToLinear(b)
    );
}

function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
    const l1 = relativeLuminance(a);
    const l2 = relativeLuminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseHexRgb(hex: string): [number, number, number] {
    const clean = hex.trim().replace(/^#/, "");
    assert.equal(clean.length, 6, `Hex warna tidak valid: ${hex}`);
    return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
    ];
}

function compositeOverSurface(color: string, surface: [number, number, number]): [number, number, number] {
    if (color.trim().startsWith("#")) return parseHexRgb(color);
    const m = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    assert.ok(m, `Format warna tidak dikenali: ${color}`);
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    return [
        Number(m[1]) * alpha + surface[0] * (1 - alpha),
        Number(m[2]) * alpha + surface[1] * (1 - alpha),
        Number(m[3]) * alpha + surface[2] * (1 - alpha),
    ];
}

function readTokenValue(block: string, token: string): string {
    const match = block.match(new RegExp(`${token}\\s*:\\s*([^;]+);`));
    assert.ok(match, `Nilai token ${token} tidak ditemukan`);
    return match[1].trim();
}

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

    it("memastikan kontras kode dompet >= 4.5:1 di mode terang dan gelap serta terpasang di [data-theme=dark]", () => {
        const tokensCss = fs.readFileSync(path.join(STYLES_DIR, "tokens.css"), "utf8");
        const lightSurface = parseHexRgb(readTokenValue(extractCssBlock(tokensCss, ":root"), "--bg-surface"));
        const darkSurface = parseHexRgb(readTokenValue(extractCssBlock(tokensCss, '[data-theme="dark"]'), "--bg-surface"));

        const samples: Array<[string, string?]> = [
            ["Emas Antam", "gold"],
            ["Bibit Reksadana", "investment"],
            ["blu by BCA Digital", "bank"],
            ["BCA Utama", "bank"],
            ["Mandiri Livin", "bank"],
            ["BRI BRImo", "bank"],
            ["BNI Wondr", "bank"],
            ["Bank Jago", "bank"],
            ["SeaBank", "bank"],
            ["BSI Syariah", "bank"],
            ["CIMB Octo", "bank"],
            ["GoPay", "ewallet"],
            ["OVO", "ewallet"],
            ["DANA", "ewallet"],
            ["ShopeePay", "ewallet"],
            ["Tunai Dompet", "cash"],
            ["Bank Lain", "bank"],
            ["LinkAja", "ewallet"],
        ];

        const seenCodes = new Set<string>();
        for (const [name, kind] of samples) {
            const brand = resolveWalletBrand(name, kind);
            seenCodes.add(brand.code);
            const lightBg = compositeOverSurface(brand.bg, lightSurface);
            const lightRatio = contrastRatio(parseHexRgb(brand.fg), lightBg);
            assert.ok(
                lightRatio >= 4.5,
                `Kontras mode terang brand ${brand.code} hanya ${lightRatio.toFixed(2)}:1 (< 4.5:1)`,
            );
            const darkBg = compositeOverSurface(brand.darkBg, darkSurface);
            const darkRatio = contrastRatio(parseHexRgb(brand.darkFg), darkBg);
            assert.ok(
                darkRatio >= 4.5,
                `Kontras mode gelap brand ${brand.code} hanya ${darkRatio.toFixed(2)}:1 (< 4.5:1)`,
            );
        }
        assert.equal(seenCodes.size, 18, "Semua 18 kode dompet wajib teruji");

        const iconsSource = fs.readFileSync(ICONS_TSX, "utf8");
        assert.match(iconsSource, /"--wallet-dark-bg"\s*:\s*brand\.darkBg/);
        assert.match(iconsSource, /"--wallet-dark-fg"\s*:\s*brand\.darkFg/);

        const baseCss = fs.readFileSync(path.join(STYLES_DIR, "base.css"), "utf8");
        const darkBadgeBlock = extractCssBlock(baseCss, '[data-theme="dark"] .wallet-brand-badge');
        assert.match(darkBadgeBlock, /background-color\s*:\s*var\(--wallet-dark-bg\)\s*;/);
        assert.match(darkBadgeBlock, /color\s*:\s*var\(--wallet-dark-fg\)\s*;/);
    });

    it("memastikan kontras --danger-bg-hover mode gelap terhadap --danger-fg >= 4.5:1", () => {
        const tokensCss = fs.readFileSync(path.join(STYLES_DIR, "tokens.css"), "utf8");
        const darkBlock = extractCssBlock(tokensCss, '[data-theme="dark"]');
        const dangerHover = parseHexRgb(readTokenValue(darkBlock, "--danger-bg-hover"));
        const dangerFg = parseHexRgb(readTokenValue(darkBlock, "--danger-fg"));
        const ratio = contrastRatio(dangerFg, dangerHover);
        assert.ok(
            ratio >= 4.5,
            `Kontras --danger-bg-hover mode gelap terhadap --danger-fg hanya ${ratio.toFixed(2)}:1 (< 4.5:1)`,
        );
    });

    it("memastikan indikator fokus input nominal, catatan, amount-hero, dan cat-search memakai --focus-ring", () => {
        const v4Css = fs.readFileSync(path.join(STYLES_DIR, "v4.css"), "utf8");
        const componentsCss = fs.readFileSync(path.join(STYLES_DIR, "components.css"), "utf8");
        const entryCss = fs.readFileSync(path.join(STYLES_DIR, "entry.css"), "utf8");

        const amountPillFocus = extractCssBlock(v4Css, ".entry-v4-amount-pill:focus-within");
        assert.match(amountPillFocus, /border-color\s*:\s*var\(--focus-ring\)/);
        assert.doesNotMatch(amountPillFocus, /var\(--brass\)/);

        const noteFocus = extractCssBlock(v4Css, ".quick-entry-form .entry-v4-note-input:focus");
        assert.match(noteFocus, /border-bottom-color\s*:\s*var\(--focus-ring\)/);
        assert.doesNotMatch(noteFocus, /var\(--brass\)/);

        const amountHeroInput = extractCssBlock(componentsCss, ".amount-hero-input-row input");
        assert.doesNotMatch(amountHeroInput, /outline\s*:\s*none/i);

        const catSearchInput = extractCssBlock(componentsCss, ".cat-search-bar input");
        assert.doesNotMatch(catSearchInput, /outline\s*:\s*none/i);

        assert.match(
            entryCss,
            /\.amount-hero-input-row\s+input:focus-visible[\s\S]*?\.cat-search-bar\s+input:focus-visible\s*\{[^}]*outline\s*:\s*2px\s+solid\s+var\(--focus-ring\)/,
        );
    });

    it("mematikan animasi livePulse dan freshHighlight di dalam prefers-reduced-motion: reduce", () => {
        const allCss = readCssFiles().map((f) => f.content).join("\n");
        const reducedBlocks = [...allCss.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/g)]
            .map((m) => m[1])
            .join("\n");

        assert.match(reducedBlocks, /\.dot\.live\s*\{[^}]*animation\s*:\s*none\b/);
        assert.match(reducedBlocks, /\.pulse-new\s*\{[^}]*animation\s*:\s*none\b/);
    });

    it("memakai token permukaan pine untuk gradien dan seluruh blok Hero tanpa warna literal", () => {
        const tokensCss = fs.readFileSync(path.join(STYLES_DIR, "tokens.css"), "utf8");
        const lightBlock = extractCssBlock(tokensCss, ":root");
        const requiredHeroTokens = [
            "--hero-bg",
            "--hero-shadow",
            "--hero-fg",
            "--hero-fg-strong",
            "--hero-pill-fg",
            "--hero-icon-muted",
            "--hero-btn-primary-fg",
            "--hero-btn-primary-hover",
            "--hero-income-fg",
            "--hero-expense-fg",
            "--hero-cf-in-fg",
            "--hero-cf-out-fg",
            "--hero-ratio-in-bg",
            "--surface-muted",
            "--surface-hover",
        ];
        for (const token of requiredHeroTokens) {
            assert.match(lightBlock, new RegExp(`${token}\\s*:`), `Token ${token} wajib ada di :root`);
        }

        const literalColorRe = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/;
        const componentsLines = fs.readFileSync(path.join(STYLES_DIR, "components.css"), "utf8").split(/\r?\n/);
        const compHeroSection = componentsLines.slice(108, 315).join("\n");
        assert.match(compHeroSection, /background\s*:\s*var\(--hero-bg\)\s*;/);
        assert.doesNotMatch(compHeroSection, literalColorRe, "Blok Hero components.css tidak boleh mengandung warna literal");

        const v4Lines = fs.readFileSync(path.join(STYLES_DIR, "v4.css"), "utf8").split(/\r?\n/);
        const v4HeroSection = v4Lines.slice(141, 225).join("\n");
        assert.match(v4HeroSection, /background\s*:\s*var\(--hero-bg\)\s*!important\s*;/);
        assert.doesNotMatch(v4HeroSection, literalColorRe, "Blok Hero v4.css tidak boleh mengandung warna literal");
    });

    it("bebas warna literal dan rgba() di seluruh web/styles/*.css di luar tokens.css dan @media print (UI_UX_RULES.md §1.1)", () => {
        const tokensCss = fs.readFileSync(path.join(STYLES_DIR, "tokens.css"), "utf8");
        const lightBlock = extractCssBlock(tokensCss, ":root");
        const requiredAccentTokens = [
            "--amber-accent",
            "--amber-deep",
            "--amber-deep-fg",
            "--amber-dot",
            "--positive-accent",
            "--brass-base",
            "--shadow-ink",
            "--shadow-pine",
            "--shadow-black",
            "--shadow-dialog-ink",
            "--backdrop-base",
            "--backdrop-deep",
        ];
        for (const token of requiredAccentTokens) {
            assert.match(lightBlock, new RegExp(`${token}\\s*:`), `Token ${token} wajib ada di :root`);
        }

        const literalColorRe = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/;
        const violations: string[] = [];
        for (const file of readCssFiles()) {
            if (file.name === "tokens.css") continue;
            const lines = file.content.split(/\r?\n/);
            let inPrint = false;
            let printDepth = 0;
            lines.forEach((line, idx) => {
                if (!inPrint && /@media\s+print\b/.test(line)) {
                    inPrint = true;
                    printDepth = 0;
                }
                if (inPrint) {
                    for (const ch of line) {
                        if (ch === "{") printDepth += 1;
                        else if (ch === "}") printDepth -= 1;
                    }
                    if (printDepth <= 0 && line.includes("}")) inPrint = false;
                    return;
                }
                if (literalColorRe.test(line)) {
                    violations.push(`${file.name}:${idx + 1}: ${line.trim()}`);
                }
            });
        }
        assert.deepEqual(violations, [], `Warna literal di luar tokens.css / @media print:\n${violations.join("\n")}`);
    });
});
