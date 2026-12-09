import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { categoryRowMeta } from "../features/categories/categoryStats";

describe("categoryRowMeta", () => {
    it("mengembalikan array kosong bila count 0 tanpa info lainnya", () => {
        assert.deepEqual(categoryRowMeta({ count: 0 }), []);
    });

    it("menampilkan jumlah transaksi saat count > 0", () => {
        assert.deepEqual(categoryRowMeta({ count: 1 }), ["1 transaksi"]);
    });

    it("tidak menghasilkan teks anggaran saat budgetAmount 0 atau undefined", () => {
        assert.deepEqual(categoryRowMeta({ count: 0, budgetAmount: 0 }), []);
        assert.deepEqual(categoryRowMeta({ count: 0, budgetAmount: undefined }), []);
    });

    it("menampilkan label diarsipkan bila archived true", () => {
        assert.deepEqual(categoryRowMeta({ count: 0, archived: true }), ["diarsipkan"]);
    });

    it("menggabungkan semua bagian sesuai urutan transaksi -> anggaran -> sifat -> diarsipkan", () => {
        assert.deepEqual(
            categoryRowMeta({
                count: 5,
                budgetAmount: 1_500_000,
                natureLabel: "Kebutuhan",
                archived: true,
            }),
            ["5 transaksi", "anggaran Rp1.5jt", "Kebutuhan", "diarsipkan"],
        );
    });
});
