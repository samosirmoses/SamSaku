import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
    COVERAGE_INCOME_BASIS,
    COVERAGE_STATUS,
    groupHealthInsights,
    type HealthCoverage,
    type HealthInsight,
} from "../lib/health";

const WEB_DIR = path.resolve(__dirname, "..", "..");
const HEALTH_DIR = path.join(WEB_DIR, "features", "analytics", "health");

describe("Kesehatan: CoverageCard, RecommendationsCard & urutan HealthPanel (SAM-97)", () => {
    it("COVERAGE_STATUS menyediakan label, ringkasan, dan tone untuk keempat status coverage", () => {
        const statuses: HealthCoverage["status"][] = ["covered", "tight", "deficit", "no_income"];
        for (const s of statuses) {
            assert.ok(COVERAGE_STATUS[s].label.length > 0, `label kosong untuk ${s}`);
            assert.ok(COVERAGE_STATUS[s].summary.length > 0, `summary kosong untuk ${s}`);
        }
        assert.equal(COVERAGE_STATUS.covered.label, "Tertutup");
        assert.equal(COVERAGE_STATUS.covered.tone, "good");
        assert.equal(COVERAGE_STATUS.tight.label, "Ketat");
        assert.equal(COVERAGE_STATUS.tight.tone, "fair");
        assert.equal(COVERAGE_STATUS.deficit.label, "Defisit");
        assert.equal(COVERAGE_STATUS.deficit.tone, "poor");
        assert.equal(COVERAGE_STATUS.no_income.label, "Belum ada pemasukan");
        assert.equal(COVERAGE_STATUS.no_income.tone, "unknown");

        const bases: HealthCoverage["income_basis"][] = ["expected", "actual", "average", "none"];
        for (const b of bases) {
            assert.ok(COVERAGE_INCOME_BASIS[b].length > 0, `basis label kosong untuk ${b}`);
        }
    });

    it("groupHealthInsights mengelompokkan seluruh insight ke Perlu tindakan, Perhatikan, dan Kabar baik tanpa memotong", () => {
        const insights: HealthInsight[] = [
            { id: "a1", severity: "action", title: "Defisit", detail: "Detail A", action_page: "budgets" },
            { id: "a2", severity: "action", title: "Minus", detail: "Detail B", action_page: "bills" },
            { id: "w1", severity: "warning", title: "Proyeksi", detail: "Detail C", action_page: "budgets" },
            { id: "i1", severity: "info", title: "Info", detail: "Detail D" },
            { id: "i2", severity: "info", title: "Info 2", detail: "Detail E", action_page: "savings" },
            { id: "p1", severity: "positive", title: "Bagus 1", detail: "Detail F" },
            { id: "p2", severity: "positive", title: "Bagus 2", detail: "Detail G" },
        ];
        const groups = groupHealthInsights(insights);
        assert.equal(groups.length, 3);
        assert.equal(groups[0].label, "Perlu tindakan");
        assert.deepEqual(
            groups[0].items.map(i => i.id),
            ["a1", "a2"],
        );
        assert.equal(groups[1].label, "Perhatikan");
        assert.deepEqual(
            groups[1].items.map(i => i.id),
            ["w1", "i1", "i2"],
        );
        assert.equal(groups[2].label, "Kabar baik");
        assert.deepEqual(
            groups[2].items.map(i => i.id),
            ["p1", "p2"],
        );
        const total = groups.reduce((s, g) => s + g.items.length, 0);
        assert.equal(total, insights.length);
    });

    it("groupHealthInsights melewati grup kosong", () => {
        const onlyPositive: HealthInsight[] = [
            { id: "p1", severity: "positive", title: "Aman", detail: "Semua tertutup" },
        ];
        const groups = groupHealthInsights(onlyPositive);
        assert.equal(groups.length, 1);
        assert.equal(groups[0].label, "Kabar baik");
        assert.deepEqual(groupHealthInsights([]), []);
    });

    it("CoverageCard menampilkan seluruh field coverage, status, dan tidak membuat box-in-a-box maupun CRUD", () => {
        const src = fs.readFileSync(path.join(HEALTH_DIR, "CoverageCard.tsx"), "utf8");
        assert.match(src, /c\.income_planned/);
        assert.match(src, /c\.bills_fixed/);
        assert.match(src, /c\.bills_installments/);
        assert.match(src, /c\.budgets_flexible/);
        assert.match(src, /c\.goals_monthly/);
        assert.match(src, /c\.leftover/);
        assert.match(src, /COVERAGE_STATUS\[c\.status\]/);
        assert.match(src, /className="flat-list"/);
        // Single outer card only (no nested cards)
        assert.equal((src.match(/className="card/g) || []).length, 1);
        // No mutation calls (Non-Goal: no CRUD in Kesehatan)
        assert.doesNotMatch(src, /\b(post|put|del|patch)\s*\(/);
    });

    it("RecommendationsCard menampilkan daftar datar bersekat tanpa kartu bersarang dan menjaga baris action_page bisa diketuk", () => {
        const src = fs.readFileSync(path.join(HEALTH_DIR, "RecommendationsCard.tsx"), "utf8");
        assert.match(src, /groupHealthInsights\(insights\)/);
        assert.match(src, /className="flat-list health-rec-list"/);
        assert.match(src, /item\.action_page && onNav/);
        assert.match(src, /onNav\?\.\(item\.action_page!, item\.action_tab\)/);
        assert.doesNotMatch(src, /\.slice\(0,\s*5\)/);
        assert.equal((src.match(/className="card/g) || []).length, 1);
    });

    it("HealthScoreCard tidak lagi merender insights dan tetap memakai fmtBalance", () => {
        const src = fs.readFileSync(path.join(HEALTH_DIR, "HealthScoreCard.tsx"), "utf8");
        assert.doesNotMatch(src, /health\.insights/);
        assert.match(src, /fmtBalance/);
        assert.match(src, /health\.ratios\.map/);
    });

    it("HealthPanel merender 6 kartu dalam urutan kanonik: Skor → Rencana vs Pemasukan → Rekomendasi → 50/30/20 → Proyeksi 30 hari → Pola Belanja", () => {
        const src = fs.readFileSync(path.join(HEALTH_DIR, "HealthPanel.tsx"), "utf8");
        const order = [
            "<HealthScoreCard",
            "<CoverageCard",
            "<RecommendationsCard",
            "<NeedsWantsCard",
            "<ForecastCard",
            "<PatternsCard",
        ];
        const indices = order.map(tag => {
            const idx = src.indexOf(tag);
            assert.ok(idx >= 0, `Tag ${tag} tidak ditemukan di HealthPanel.tsx`);
            return idx;
        });
        for (let i = 1; i < indices.length; i++) {
            assert.ok(
                indices[i] > indices[i - 1],
                `Urutan salah: ${order[i]} harus muncul setelah ${order[i - 1]}`,
            );
        }
    });
});
