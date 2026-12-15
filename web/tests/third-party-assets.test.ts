import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { WEB_DIR } from "./cssTestHelper";

function sourceFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(path.join(WEB_DIR, dir), { withFileTypes: true })) {
        const rel = path.join(dir, entry.name).replace(/\\/g, "/");
        if (entry.isDirectory()) out.push(...sourceFiles(rel));
        else if (/\.tsx?$/.test(entry.name)) out.push(rel);
    }
    return out;
}

const APP_SOURCES = ["app", "components", "features", "hooks", "lib"].flatMap(sourceFiles);
const read = (rel: string) => fs.readFileSync(path.join(WEB_DIR, rel), "utf8").replace(/\r\n/g, "\n");

describe("Aset dan pustaka pihak ketiga (UI_UX_RULES §11)", () => {
    it("memuat fitur Motion secara lambat dan menghormati kurangi gerakan", () => {
        const provider = read("components/ui/MotionProvider.tsx");
        assert.match(provider, /<LazyMotion features=\{loadFeatures\} strict>/);
        assert.match(provider, /import\("\.\/motionFeatures"\)/);
        assert.match(provider, /reducedMotion="user"/);
        assert.match(provider, /MOTION_EASE_OUT = \[0\.22, 1, 0\.36, 1\]/);
        assert.match(read("app/layout.tsx"), /<MotionProvider>\{children\}<\/MotionProvider>/);
    });

    it("hanya memakai komponen m.* (bukan motion.*), tanpa pegas, dan durasi Motion ≤ 0,7 detik", () => {
        for (const rel of APP_SOURCES) {
            const src = read(rel);
            if (!src.includes('"motion/react"')) continue;
            assert.doesNotMatch(src, /<motion\./, `${rel}: pakai m.* di dalam LazyMotion`);
            assert.doesNotMatch(src, /type:\s*"spring"|bounce:/, `${rel}: pegas/pantul dilarang (§9.4)`);
            for (const m of src.matchAll(/duration:\s*([\d.]+)/g)) {
                assert.ok(Number(m[1]) <= 0.7, `${rel}: durasi ${m[1]} detik melebihi 0,7`);
            }
        }
    });

    it("hanya memakai Phosphor lewat glyph duotone yang dibuat skrip, bukan impor saat jalan", () => {
        for (const rel of APP_SOURCES) {
            assert.doesNotMatch(read(rel), /@phosphor-icons/, `${rel}: Phosphor hanya dipakai skrip pembuat glyph`);
        }
        const glyphs = read("components/ui/categoryGlyphs.ts");
        assert.match(glyphs, /scripts\/gen-category-glyphs\.mjs/);
        assert.match(glyphs, /\n    default: "/);
        assert.ok(Buffer.byteLength(glyphs) <= 60 * 1024, "categoryGlyphs.ts melebihi 60 KB (§11)");
    });

    it("mencatat setiap pustaka dependensi di register §11", () => {
        const rules = fs.readFileSync(path.join(WEB_DIR, "..", "docs", "UI_UX_RULES.md"), "utf8");
        const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
        const uiLibs = ["lucide-react", "@fontsource/dm-sans", "@number-flow/react", "motion", "@visx/scale", "@visx/shape", "@visx/group", "@visx/curve"];
        for (const lib of uiLibs) {
            assert.ok(pkg.dependencies[lib], `${lib} tidak ada di dependencies`);
            assert.ok(rules.includes(`\`${lib}\``), `${lib} belum tercatat di register UI_UX_RULES §11`);
        }
        assert.ok(rules.includes("`@phosphor-icons/react`"), "Phosphor belum tercatat di register §11");
    });

    it("menggambar grafik dengan visx pada lebar wadah dan warna seri --chart-* (UI_UX_RULES §1 butir 8)", () => {
        const tokens = read("styles/tokens.css");
        const dark = tokens.slice(tokens.indexOf('[data-theme="dark"]'));
        for (let i = 1; i <= 5; i++) {
            assert.match(tokens, new RegExp(`--chart-${i}:\\s*#[0-9a-f]{6};`), `--chart-${i} terang`);
            assert.match(dark, new RegExp(`--chart-${i}:\\s*#[0-9a-f]{6};`), `--chart-${i} gelap`);
        }
        const charts = [
            "features/analytics/TrendCashflowCard.tsx",
            "features/analytics/NetWorthTrendCard.tsx",
            "features/analytics/SpendingPaceChart.tsx",
            "components/charts/MonthBars.tsx",
        ];
        for (const rel of charts) {
            const src = read(rel);
            assert.match(src, /useChartWidth/, `${rel}: grafik wajib memakai lebar wadah`);
            assert.doesNotMatch(src, /viewBox=/, `${rel}: jangan memakai viewBox tetap`);
            // Laju memakai --expense-fg sebagai warna status (lewat batas), bukan warna seri.
            if (!rel.includes("SpendingPace")) assert.doesNotMatch(src, /--income-fg|--expense-fg/, `${rel}: seri grafik memakai --chart-*`);
        }
        for (const rel of APP_SOURCES) {
            if (!read(rel).includes("@visx/")) continue;
            assert.ok(/^(components\/charts|features\/(analytics|assets))\//.test(rel), `${rel}: visx hanya di grafik Analisa/Aset yang dimuat lambat`);
        }
    });

    it("memakai komponen momen merek dengan satu sumber (UI_UX_RULES §4.6)", () => {
        assert.match(read("features/savings/SavingsPage.tsx"), /<Medallion/);
        assert.match(read("features/analytics/health/HealthScoreCard.tsx"), /<Medallion/);
        assert.match(read("features/savings/GoalCard.tsx"), /<Stamp>Tercapai<\/Stamp>/);
        assert.match(read("features/bills/BillsPage.tsx"), /<Stamp>Lunas<\/Stamp>/);
        assert.match(read("features/bills/BillsPage.tsx"), /<BillCalendarStrip/);
        assert.match(read("features/auth/AuthScreen.tsx"), /auth-guilloche/);
        const art = read("components/ui/EngravedArt.tsx");
        for (const name of ["receipt", "envelope", "wallet", "chart", "calendar"]) {
            assert.match(art, new RegExp(`\\b${name}: hatch =>`), `ilustrasi ${name} wajib ada`);
        }
        assert.doesNotMatch(art, /#[0-9a-fA-F]{3,6}\b/, "ilustrasi memakai token, bukan hex");
        const motion = read("styles/motion.css");
        assert.match(motion, /\.stamp \{\r?\n\s+animation: none;/);
    });
});
