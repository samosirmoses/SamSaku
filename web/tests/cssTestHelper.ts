import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

export const WEB_DIR = path.resolve(__dirname, "../..");
export const STYLES_DIR = path.join(WEB_DIR, "styles");
export const GLOBALS_CSS_PATH = path.join(WEB_DIR, "app", "globals.css");

export interface OrderedCssFile {
    name: string;
    content: string;
}

export function readOrderedStyleNames(): string[] {
    const globalsCss = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
    const names: string[] = [];
    for (const match of globalsCss.matchAll(/@import\s+["']\.\.\/styles\/([^"']+\.css)["']\s*;/g)) {
        names.push(match[1]);
    }
    assert.ok(names.length > 0, "Tidak ada impor CSS ditemukan di web/app/globals.css");
    return names;
}

export function readOrderedCssFiles(): OrderedCssFile[] {
    const names = readOrderedStyleNames();
    const diskFiles = fs.readdirSync(STYLES_DIR).filter((file) => file.endsWith(".css")).sort();
    const importedSorted = [...names].sort();
    assert.deepEqual(
        importedSorted,
        diskFiles,
        "Daftar impor di web/app/globals.css harus sama persis dengan file web/styles/*.css",
    );
    return names.map((name) => ({
        name,
        content: fs.readFileSync(path.join(STYLES_DIR, name), "utf8"),
    }));
}

export function readCombinedStylesCss(): string {
    return readOrderedCssFiles()
        .map((file) => file.content)
        .join("\n");
}
