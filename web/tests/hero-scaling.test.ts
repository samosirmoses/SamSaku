import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { heroAmountClass } from "../lib/domain";
import { heroAmountClass as heroAmountClassFromFormat, money } from "../lib/format";

describe("heroAmountClass auto-scaling", () => {
    it("is exported identically from format.ts and domain.ts", () => {
        assert.equal(heroAmountClass, heroAmountClassFromFormat);
    });

    it("returns empty class for short strings under 12 characters", () => {
        assert.equal(heroAmountClass(""), "");
        assert.equal(heroAmountClass(money(0)), ""); // "Rp0" (3)
        assert.equal(heroAmountClass(money(999_999)), ""); // "Rp999.999" (9)
        assert.equal(heroAmountClass(money(9_999_999)), ""); // "Rp9.999.999" (11)
    });

    it("returns hero-amt-md for 12 to 14 characters", () => {
        assert.equal(heroAmountClass(money(10_000_000)), "hero-amt-md"); // "Rp10.000.000" (12)
        assert.equal(heroAmountClass(money(999_999_999)), "hero-amt-md"); // "Rp999.999.999" (13)
        assert.equal(heroAmountClass("12345678901234"), "hero-amt-md"); // 14 chars
    });

    it("returns hero-amt-sm for 15 or more characters", () => {
        assert.equal(heroAmountClass(money(1_000_000_000)), "hero-amt-sm"); // "Rp1.000.000.000" (15)
        assert.equal(heroAmountClass(money(12_500_000_000)), "hero-amt-sm"); // "Rp12.500.000.000" (16)
    });

    it("always returns empty class when hidden is true", () => {
        assert.equal(heroAmountClass(money(10_000_000), true), "");
        assert.equal(heroAmountClass(money(1_000_000_000), true), "");
        assert.equal(heroAmountClass("Rp ••••••", true), "");
    });
});
