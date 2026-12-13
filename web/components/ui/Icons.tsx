"use client";
import type { CSSProperties } from "react";
import { Coins, Landmark, Smartphone, TrendingUp } from "lucide-react";
import { resolveCategoryIconSpec, resolveWalletBrand } from "../../lib/iconCatalog";
import { CATEGORY_GLYPHS } from "./categoryGlyphs";

/**
 * Ikon kategori: Phosphor duotone (MIT) yang disalin sebagai path SVG oleh scripts/gen-category-glyphs.mjs
 * (UI_UX_RULES §4.1, §11). Lapisan belakang 20% dan garis depan sama-sama memakai currentColor = warna tone.
 * Ikon antarmuka lain tetap lucide.
 */
export function CatIcon({
    name,
    icon,
    size = 18,
    squircle = false,
}: {
    name: string;
    icon?: string | null;
    size?: number;
    squircle?: boolean;
}) {
    const spec = resolveCategoryIconSpec(name, icon);
    const glyph = CATEGORY_GLYPHS[spec.key] || CATEGORY_GLYPHS.default;
    const svg = (
        <svg
            className="cat-glyph"
            width={size + 3}
            height={size + 3}
            viewBox="0 0 256 256"
            fill="currentColor"
            aria-hidden="true"
            focusable="false"
            dangerouslySetInnerHTML={{ __html: glyph }}
        />
    );
    if (!squircle) return svg;
    return (
        <span className={`cat-squircle tone-${spec.tone}`} aria-hidden="true">
            {svg}
        </span>
    );
}

export function WalletIcon({
    kind,
    name,
    size = 17,
    badge = false,
}: {
    kind?: string;
    name: string;
    size?: number;
    badge?: boolean;
}) {
    const brand = resolveWalletBrand(name, kind);
    if (badge) {
        return (
            <span
                className="wallet-brand-badge"
                style={
                    {
                        "--wallet-bg": brand.bg,
                        "--wallet-fg": brand.fg,
                        "--wallet-dark-bg": brand.darkBg,
                        "--wallet-dark-fg": brand.darkFg,
                    } as CSSProperties
                }
                aria-hidden="true"
            >
                {brand.code}
            </span>
        );
    }
    const Icon =
        kind === "bank" || /bca|bank|mandiri|bri|bni|jago|cimb|sea|blu|bsi/i.test(name)
            ? Landmark
            : kind === "cash" || /tunai|cash|kas/i.test(name)
              ? Coins
              : kind === "investment" || kind === "gold" || kind === "deposit" || kind === "asset"
                ? TrendingUp
                : Smartphone;
    return <Icon size={size} strokeWidth={1.85} />;
}
