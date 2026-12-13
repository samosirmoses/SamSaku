import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { readOrderedCssFiles, readOrderedStyleNames, STYLES_DIR, WEB_DIR } from "./cssTestHelper";

const MOTION_TOKENS = ["--ease-out", "--ease-in", "--ease-standard", "--dur-fast", "--dur-base", "--dur-slow"];

function reducedMotionBlocks(css: string): string {
    return [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/g)].map(m => m[1]).join("\n");
}

describe("Gerak antarmuka (UI_UX_RULES.md §9.4)", () => {
    it("mendefinisikan token kurva dan durasi gerak di :root", () => {
        const tokensCss = fs.readFileSync(path.join(STYLES_DIR, "tokens.css"), "utf8");
        const root = tokensCss.match(/:root\s*\{([\s\S]*?)\n\}/);
        assert.ok(root, "Blok :root tidak ditemukan di tokens.css");
        for (const token of MOTION_TOKENS) {
            assert.match(root[1], new RegExp(`${token}\\s*:`), `Token ${token} wajib ada di :root`);
        }
    });

    it("mengimpor motion.css paling akhir agar animasi tidak tertimpa", () => {
        const names = readOrderedStyleNames();
        assert.equal(names[names.length - 1], "motion.css");
    });

    it("tidak memakai transition: all di web/styles", () => {
        const violations: string[] = [];
        for (const file of readOrderedCssFiles()) {
            file.content.split(/\r?\n/).forEach((line, i) => {
                if (/transition\s*:\s*all\b/.test(line)) violations.push(`${file.name}:${i + 1}`);
            });
        }
        assert.deepEqual(violations, [], `transition: all ditemukan:\n${violations.join("\n")}`);
    });

    it("tidak memakai kurva pantul (nilai cubic-bezier di luar 0..1 pada sumbu y)", () => {
        for (const file of readOrderedCssFiles()) {
            for (const m of file.content.matchAll(/cubic-bezier\(([^)]*)\)/g)) {
                const [, y1, , y2] = m[1].split(",").map(v => Number(v.trim()));
                assert.ok(y1 >= 0 && y1 <= 1 && y2 >= 0 && y2 <= 1, `${file.name}: kurva pantul ${m[0]}`);
            }
        }
    });

    it("mematikan animasi halaman, dialog, sheet, toast, dan bar progres di prefers-reduced-motion", () => {
        const motionCss = fs.readFileSync(path.join(STYLES_DIR, "motion.css"), "utf8");
        const reduced = reducedMotionBlocks(motionCss);
        for (const selector of [
            ".page-stage",
            ".toast",
            ".bar-track > .bar",
            ".hero-pace-days",
            ".dialog[open]",
            ".dialog.is-closing",
            ".dialog.sheet-dialog[open]",
            ".dialog.sheet-dialog.is-closing",
            ".dialog.drawer-dialog[open]",
            ".dialog.drawer-dialog.is-closing",
            ".dial-arc",
            ".cascade > *",
            ".plan-stack-bar",
            ".wallet-mix-bar",
            ".cashflow-split",
        ]) {
            assert.ok(reduced.includes(selector), `${selector} wajib dimatikan di prefers-reduced-motion`);
        }
        assert.match(reduced, /animation\s*:\s*none\s*;/);
        assert.doesNotMatch(motionCss, /!important/);
        assert.doesNotMatch(motionCss, /infinite/);
    });

    it("membatasi tunda baris .cascade dan durasi gambar cincin progres (UI_UX_RULES §9.4)", () => {
        const motionCss = fs.readFileSync(path.join(STYLES_DIR, "motion.css"), "utf8");
        assert.match(motionCss, /animation-delay:\s*calc\(min\(var\(--i, 0\), 7\) \* 36ms\)/);
        for (const m of motionCss.matchAll(/(\d+)ms/g)) {
            assert.ok(Number(m[1]) <= 700, `durasi ${m[0]} melebihi 700ms`);
        }
        const rolling = fs.readFileSync(path.join(WEB_DIR, "components/ui/RollingMoney.tsx"), "utf8");
        assert.match(rolling, /duration: 640/);
        assert.match(rolling, /cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
        assert.doesNotMatch(rolling, /respectMotionPreference=\{false\}/);
        const vt = fs.readFileSync(path.join(WEB_DIR, "lib/viewTransition.ts"), "utf8");
        assert.match(vt, /prefers-reduced-motion: reduce/);
        assert.match(vt, /startViewTransition/);
    });

    it("menunda unmount Modal untuk animasi keluar dan membungkus konten halaman dengan .page-stage", () => {
        const modalTsx = fs.readFileSync(path.join(WEB_DIR, "components/ui/Modal.tsx"), "utf8");
        assert.match(modalTsx, /export const MODAL_EXIT_MS = \d+;/);
        assert.match(modalTsx, /is-closing/);
        assert.match(modalTsx, /prefers-reduced-motion: reduce/);
        assert.doesNotMatch(modalTsx, /onClick=\{onClose\}/);

        const pageTsx = fs.readFileSync(path.join(WEB_DIR, "app/page.tsx"), "utf8");
        assert.match(pageTsx, /<div className="page-stage" key=\{page\}>/);
    });
});
