// Membuat web/components/ui/categoryGlyphs.ts dari Phosphor Icons (MIT, https://phosphoricons.com).
// Hanya bobot duotone yang disalin, supaya muatan awal kecil (UI_UX_RULES §11.3).
// Jalankan dari web/: node scripts/gen-category-glyphs.mjs
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const MAP = {
    food: "ForkKnife", coffee: "Coffee", snack: "Cookie", groceries: "ShoppingCart", market: "Basket",
    shopping: "ShoppingBag", fashion: "TShirt", transport: "Car", fuel: "GasPump", parking: "RoadHorizon",
    train: "Train", vehicle: "Wrench", electricity: "Lightning", water: "Drop", wifi: "WifiHigh",
    phone: "DeviceMobile", subscription: "Repeat", bills: "Receipt", home: "House", furniture: "Armchair",
    health: "Stethoscope", medicine: "Pill", fitness: "Barbell", selfcare: "Sparkle", education: "GraduationCap",
    books: "BookOpen", entertainment: "FilmSlate", music: "MusicNotes", gaming: "GameController",
    travel: "AirplaneTilt", family: "UsersThree", kids: "Baby", pets: "PawPrint", gift: "Gift",
    charity: "HandHeart", installment: "CreditCard", insurance: "ShieldCheck", fee: "Tag", salary: "Money",
    bonus: "CurrencyCircleDollar", freelance: "Briefcase", investment: "TrendUp", default: "Wallet",
};

const icons = await import("@phosphor-icons/react/ssr");
const lines = [];
for (const [key, name] of Object.entries(MAP)) {
    const Icon = icons[`${name}Icon`];
    if (!Icon) throw new Error(`Ikon Phosphor tidak ada: ${name}`);
    const svg = renderToStaticMarkup(createElement(Icon, { weight: "duotone" }));
    const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
    lines.push(`    ${key}: ${JSON.stringify(inner)},`);
}
const out = `// Dibuat oleh web/scripts/gen-category-glyphs.mjs; jangan diubah manual.
// Ikon kategori dari Phosphor Icons (MIT, (c) Phosphor Icons), bobot duotone, viewBox 0 0 256 256.
export const CATEGORY_GLYPHS: Record<string, string> = {
${lines.join("\n")}
};
`;
fs.writeFileSync(path.join("components", "ui", "categoryGlyphs.ts"), out);
console.log(`${lines.length} ikon ditulis`);
