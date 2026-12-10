import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
    type FormActionDescriptor,
    getBusyButtonState,
    orderFormActions,
    splitFormActions,
} from "../lib/formActions";

const WEB_DIR = path.resolve(__dirname, "../..");

describe("formActions logic (T6 / #70)", () => {
    it("mengurutkan aksi destruktif → sekunder → utama secara stabil", () => {
        const input: FormActionDescriptor[] = [
            { id: "save", slot: "primary", label: "Simpan" },
            { id: "cancel", slot: "secondary", label: "Batal" },
            { id: "delete", slot: "destructive", label: "Hapus" },
            { id: "preview", slot: "secondary", label: "Pratinjau" },
        ];

        const ordered = orderFormActions(input);
        assert.deepEqual(
            ordered.map((item) => item.id),
            ["delete", "cancel", "preview", "save"],
        );
    });

    it("memisahkan aksi destruktif ke leading dan sekunder → utama ke trailing", () => {
        const input: FormActionDescriptor[] = [
            { id: "primary", slot: "primary", label: "Simpan" },
            { id: "destructive", slot: "destructive", label: "Hapus" },
            { id: "sec-1", slot: "secondary", label: "Ubah" },
            { id: "sec-2", slot: "secondary", label: "Jeda" },
        ];

        const { leading, trailing } = splitFormActions(input);
        assert.deepEqual(
            leading.map((item) => item.id),
            ["destructive"],
        );
        assert.deepEqual(
            trailing.map((item) => item.id),
            ["sec-1", "sec-2", "primary"],
        );
    });

    it("mendukung tombol tunggal tanpa destruktif atau sekunder", () => {
        const { leading, trailing } = splitFormActions([
            { id: "save", slot: "primary", label: "Simpan Skema" },
        ]);
        assert.deepEqual(leading, []);
        assert.deepEqual(
            trailing.map((item) => item.id),
            ["save"],
        );
    });

    it("menjaga label tetap stabil saat busy dengan aria-busy, disabled, dan spinner", () => {
        const idle = getBusyButtonState("Simpan", false, false);
        assert.deepEqual(idle, {
            label: "Simpan",
            disabled: false,
            ariaBusy: undefined,
            showSpinner: false,
        });

        const busy = getBusyButtonState("Simpan", true, false);
        assert.deepEqual(busy, {
            label: "Simpan",
            disabled: true,
            ariaBusy: true,
            showSpinner: true,
        });

        const disabledOnly = getBusyButtonState("Geser Dana", false, true);
        assert.deepEqual(disabledOnly, {
            label: "Geser Dana",
            disabled: true,
            ariaBusy: undefined,
            showSpinner: false,
        });
    });

    it("tidak lagi memakai label Menyimpan… atau Yakin hapus? di folder budgets, bills, assets", () => {
        const dirs = [
            path.join(WEB_DIR, "features/budgets"),
            path.join(WEB_DIR, "features/bills"),
            path.join(WEB_DIR, "features/assets"),
        ];

        for (const dir of dirs) {
            for (const file of fs.readdirSync(dir)) {
                if (!file.endsWith(".tsx")) continue;
                const content = fs.readFileSync(path.join(dir, file), "utf8");
                assert.doesNotMatch(
                    content,
                    /Menyimpan…/,
                    `File ${file} masih mengandung label tombol 'Menyimpan…'`,
                );
                assert.doesNotMatch(
                    content,
                    /Yakin hapus\?/,
                    `File ${file} masih mengandung label tombol 'Yakin hapus?'`,
                );
            }
        }
    });
});
