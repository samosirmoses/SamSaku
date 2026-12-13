import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { readOrderedCssFiles, WEB_DIR } from "./cssTestHelper";

/**
 * Penjaga skala design system (UI_UX_RULES.md §1.3): ukuran huruf, bobot, jarak,
 * radius, dan z-index di web/styles/*.css wajib memakai token dari tokens.css.
 */

const SOURCE_DIRS = ["app", "components", "features"];

function stylesWithoutTokens() {
    return readOrderedCssFiles().filter((file) => file.name !== "tokens.css");
}

function collectDeclarations(prop: RegExp): Array<{ where: string; value: string }> {
    const out: Array<{ where: string; value: string }> = [];
    for (const file of stylesWithoutTokens()) {
        const lines = file.content.split(/\r?\n/);
        lines.forEach((line, idx) => {
            const re = new RegExp(`(?<![\\w-])(${prop.source})\\s*:\\s*([^;{}]+)`, "g");
            for (const m of line.matchAll(re)) {
                out.push({ where: `${file.name}:${idx + 1}`, value: m[2].replace(/\s*!important\s*$/, "").trim() });
            }
        });
    }
    return out;
}

function readTsxSources(): Array<{ name: string; content: string }> {
    const files: Array<{ name: string; content: string }> = [];
    const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith(".tsx")) {
                files.push({ name: path.relative(WEB_DIR, full), content: fs.readFileSync(full, "utf8") });
            }
        }
    };
    for (const dir of SOURCE_DIRS) walk(path.join(WEB_DIR, dir));
    return files;
}

describe("Skala design system (UI_UX_RULES.md §1.3)", () => {
    it("ukuran dan bobot huruf hanya memakai token --fs-* dan --fw-*", () => {
        const bad = [
            ...collectDeclarations(/font-size/).filter(({ value }) => !/^var\(--fs-[\w-]+\)$|^inherit$/.test(value)),
            ...collectDeclarations(/font-weight/).filter(({ value }) => !/^var\(--fw-[\w-]+\)$|^inherit$|^normal$/.test(value)),
            ...collectDeclarations(/font/).filter(
                ({ value }) => value !== "inherit" && !/^(var\(--fw-[\w-]+\)\s+)?var\(--fs-[\w-]+\)\s*\//.test(value),
            ),
        ];
        assert.deepEqual(bad.map((d) => `${d.where} ${d.value}`), []);
    });

    it("padding, margin, dan gap memakai --space-*; nilai px mentah hanya 1px atau di atas 32px", () => {
        const bad: string[] = [];
        for (const { where, value } of collectDeclarations(/(?:padding|margin)(?:-[a-z-]+)?|gap|row-gap|column-gap/)) {
            for (const m of value.matchAll(/(?<![\w.-])(\d+(?:\.\d+)?)px\b/g)) {
                const n = Number(m[1]);
                if (n > 1 && n <= 32) bad.push(`${where} ${value}`);
            }
        }
        assert.deepEqual(bad, []);
    });

    it("radius hanya memakai --radius-*, 0, atau inherit", () => {
        const bad = collectDeclarations(/border(?:-(?:top|bottom)-(?:left|right))?-radius/).filter(({ value }) =>
            value.split(/\s+/).some((part) => !/^var\(--radius-[\w-]+\)$|^0$|^inherit$/.test(part)),
        );
        assert.deepEqual(bad.map((d) => `${d.where} ${d.value}`), []);
    });

    it("z-index hanya memakai lapisan --z-*", () => {
        const bad = collectDeclarations(/z-index/).filter(({ value }) => !/^var\(--z-[\w-]+\)$/.test(value));
        assert.deepEqual(bad.map((d) => `${d.where} ${d.value}`), []);
    });

    it("setiap var(--token) tanpa nilai cadangan terdefinisi", () => {
        const files = readOrderedCssFiles();
        const allCss = files.map((f) => f.content).join("\n");
        const tsx = readTsxSources().map((f) => f.content).join("\n");
        const defined = new Set<string>([
            ...[...allCss.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]),
            ...[...tsx.matchAll(/["'](--[\w-]+)["']\s*:/g)].map((m) => m[1]),
        ]);
        const missing = new Set<string>();
        for (const m of allCss.matchAll(/var\((--[\w-]+)\s*(,)?/g)) {
            if (!m[2] && !defined.has(m[1])) missing.add(m[1]);
        }
        assert.deepEqual([...missing], []);
    });

    it("style inline di TSX tidak memakai angka mentah untuk jarak, huruf, atau radius", () => {
        const bad: string[] = [];
        const prop =
            /\b(gap|rowGap|columnGap|margin(?:Top|Bottom|Left|Right|Inline|Block)?|padding(?:Top|Bottom|Left|Right|Inline|Block)?|fontSize|fontWeight|borderRadius)\s*:\s*("[^"]*"|\d+(?:\.\d+)?)(?=\s*[,}])/g;
        for (const file of readTsxSources()) {
            for (const block of file.content.matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
                for (const m of `${block[1]}}`.matchAll(prop)) {
                    const value = m[2];
                    if (value === "0" || value.includes("var(--")) continue;
                    if (/^"(?:0|auto|\s)+"$/.test(value)) continue;
                    bad.push(`${file.name}: ${m[1]}: ${value}`);
                }
            }
        }
        assert.deepEqual(bad, []);
    });

    it("setiap kelas pada tombol .btn punya gaya di web/styles", () => {
        const allCss = readOrderedCssFiles()
            .map((f) => f.content)
            .join("\n");
        const missing = new Set<string>();
        for (const file of readTsxSources()) {
            for (const m of file.content.matchAll(/className="([^"]*)"/g)) {
                const classes = m[1].split(/\s+/).filter(Boolean);
                if (!classes.includes("btn")) continue;
                for (const cls of classes) {
                    const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                    if (!new RegExp(`\\.${escaped}(?![\\w-])`).test(allCss)) missing.add(`${file.name}: .${cls}`);
                }
            }
        }
        assert.deepEqual([...missing], []);
    });
});
