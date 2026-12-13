import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { readOrderedStyleNames, STYLES_DIR, WEB_DIR } from "./cssTestHelper";

const read = (rel: string) => fs.readFileSync(path.join(WEB_DIR, rel), "utf8");
const css = () => fs.readFileSync(path.join(STYLES_DIR, "choreography.css"), "utf8");

function reducedMotionBlocks(source: string): string {
    return [...source.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/g)].map(m => m[1]).join("\n");
}

describe("Koreografi gerak (UI_UX_RULES §9.4)", () => {
    it("mengimpor choreography.css tepat sebelum motion.css", () => {
        const names = readOrderedStyleNames();
        assert.equal(names[names.length - 2], "choreography.css");
    });

    it("membatasi durasi dan tunda, tanpa pengulangan dan tanpa !important", () => {
        const source = css();
        for (const m of source.matchAll(/(\d+)ms/g)) {
            assert.ok(Number(m[1]) <= 900, `durasi ${m[0]} melebihi 900ms`);
        }
        assert.doesNotMatch(source, /infinite/);
        assert.doesNotMatch(source, /!important/);
        assert.match(source, /animation-delay: calc\(min\(var\(--i, 0\), 12\) \* 45ms \+ 80ms\)/);
        assert.match(source, /animation-delay: calc\(min\(var\(--i, 0\), 31\) \* 14ms \+ 160ms\)/);
    });

    it("mematikan semua koreografi di prefers-reduced-motion", () => {
        const reduced = reducedMotionBlocks(css());
        for (const selector of [
            ".page-stage .reveal:not(.is-in)",
            ".page-stage .reveal.is-in:not(.is-done)",
            ".chart-rise",
            ".chart-draw",
            ".chart-fill-in",
            ".asset-alloc-ring svg",
            ".asset-alloc-arc",
            ".hero-pace-days .pace-day",
            ".hero.is-intro::after",
            ".tx-list .tx:active",
        ]) {
            assert.ok(reduced.includes(selector), `${selector} wajib dimatikan di prefers-reduced-motion`);
        }
    });

    it("PageStage menunda paling banyak 6 langkah × 70ms dan berhenti total di reduced motion", () => {
        const stage = read("components/layout/PageStage.tsx");
        assert.match(stage, /const STEP_MS = 70;/);
        assert.match(stage, /const MAX_STEPS = 6;/);
        assert.match(stage, /prefers-reduced-motion: reduce/);
        assert.match(stage, /classList\.add\("reveal"\)/);
        assert.match(stage, /el\.closest\("dialog"\)/);
    });

    it("gulir pembuka RollingMoney hanya sekali per sesi dan ≤ 900ms", () => {
        const rolling = read("components/ui/RollingMoney.tsx");
        assert.match(rolling, /const INTRO = \{ duration: 900,/);
        assert.match(rolling, /useSessionIntro\(intro\)/);
        const hook = read("hooks/useSessionIntro.ts");
        assert.match(hook, /sessionStorage/);
        assert.match(hook, /prefers-reduced-motion: reduce/);
        assert.match(read("features/dashboard/DashboardView.tsx"), /intro="hero"/);
    });

    it("grafik memberi kelas gambar dan indeks urutan", () => {
        assert.match(read("features/analytics/TrendCashflowCard.tsx"), /chart-bar chart-rise/);
        assert.match(read("components/charts/MonthBars.tsx"), /className="chart-rise"/);
        assert.match(read("features/analytics/NetWorthTrendCard.tsx"), /pathLength=\{1\} className="chart-draw"/);
        assert.match(read("features/analytics/SpendingPaceChart.tsx"), /className="chart-draw"/);
        assert.match(read("features/dashboard/HeroPace.tsx"), /"--i": i/);
        assert.match(read("components/layout/MobileNav.tsx"), /<SegInk id="bottom-nav" \/>/);
    });
});
