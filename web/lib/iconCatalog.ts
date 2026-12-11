/** Curated 42-icon category catalog & Indonesian bank/e-wallet brand identities (Warm Quiet Luxury). */

export type IconTone = "sage" | "terra" | "ochre" | "teal" | "plum" | "brass";

export type CategoryIconSpec = {
    key: string;
    label: string;
    tone: IconTone;
    keywords: RegExp;
    kind?: "expense" | "income";
};

export const CATEGORY_ICON_CATALOG: CategoryIconSpec[] = [
    { key: "food", label: "Makan", tone: "ochre", keywords: /makan|kuliner|resto|warung|nasi|sarapan|siang|malam|lauk/i, kind: "expense" },
    { key: "coffee", label: "Kopi & Minum", tone: "brass", keywords: /kopi|cafe|kafe|minum|boba|\bteh\b|matcha|starbucks|kenangan/i, kind: "expense" },
    { key: "snack", label: "Jajanan", tone: "ochre", keywords: /jajan|snack|cemil|roti|kue|martabak|es krim/i, kind: "expense" },
    { key: "groceries", label: "Belanja Harian", tone: "sage", keywords: /grocer|sembako|supermarket|alfamart|indomaret|superindo|harian|kebutuhan/i, kind: "expense" },
    { key: "market", label: "Pasar & Sayur", tone: "sage", keywords: /pasar|sayur|buah|daging|ikan|dapur|masak/i, kind: "expense" },
    { key: "shopping", label: "Belanja", tone: "plum", keywords: /belanja|shop|tokopedia|shopee|lazada|mall|online/i, kind: "expense" },
    { key: "fashion", label: "Pakaian", tone: "plum", keywords: /baju|pakaian|sepatu|fashion|sandal|\btas\b|celana/i, kind: "expense" },
    { key: "transport", label: "Transportasi", tone: "teal", keywords: /transport|ojek|gojek|grab|taxi|taksi|\bbus\b|transjakarta|angkutan/i, kind: "expense" },
    { key: "fuel", label: "Bensin", tone: "terra", keywords: /bensin|\bbbm\b|pertamina|shell|pertamax|pertalite|solar/i, kind: "expense" },
    { key: "parking", label: "Parkir & Tol", tone: "teal", keywords: /parkir|\btol\b|e-toll|etoll|flazz/i, kind: "expense" },
    { key: "train", label: "Kereta & KRL", tone: "teal", keywords: /kereta|\bkrl\b|\bmrt\b|\blrt\b|commuter|\bkai\b|tiket/i, kind: "expense" },
    { key: "vehicle", label: "Servis Kendaraan", tone: "brass", keywords: /servis|bengkel|\boli\b|\bban\b|cuci motor|cuci mobil|\bstnk\b/i, kind: "expense" },
    { key: "electricity", label: "Listrik", tone: "ochre", keywords: /listrik|\bpln\b|token listrik/i, kind: "expense" },
    { key: "water", label: "Air & PDAM", tone: "teal", keywords: /\bair\b|\bpdam\b|galon|aqua/i, kind: "expense" },
    { key: "wifi", label: "Internet & WiFi", tone: "teal", keywords: /wifi|internet|indihome|biznet|myrepublic|firstmedia/i, kind: "expense" },
    { key: "phone", label: "Pulsa & Paket", tone: "teal", keywords: /pulsa|kuota|paket data|telkomsel|\bxl\b|indosat|by\.u/i, kind: "expense" },
    { key: "subscription", label: "Langganan", tone: "plum", keywords: /langganan|netflix|spotify|youtube|icloud|chatgpt|disney|subscrip/i, kind: "expense" },
    { key: "bills", label: "Tagihan", tone: "terra", keywords: /tagih|bill|iuran|\bipl\b|kebersihan|keamanan/i, kind: "expense" },
    { key: "home", label: "Rumah & Kos", tone: "brass", keywords: /\bkos\b|\bkost\b|kontrak|sewa|rumah|\bkpr\b|apartemen/i, kind: "expense" },
    { key: "furniture", label: "Perabot & Alat", tone: "brass", keywords: /perabot|furnitur|elektronik|ikea|lampu|alat rumah/i, kind: "expense" },
    { key: "health", label: "Kesehatan", tone: "terra", keywords: /kesehatan|dokter|rumah sakit|klinik|gigi|medis|bpjs/i, kind: "expense" },
    { key: "medicine", label: "Obat & Vitamin", tone: "terra", keywords: /obat|apotek|vitamin|suplemen|halodoc/i, kind: "expense" },
    { key: "fitness", label: "Olahraga", tone: "sage", keywords: /olahraga|\bgym\b|\blari\b|renang|badminton|futsal|fitness|sepeda/i, kind: "expense" },
    { key: "selfcare", label: "Perawatan Diri", tone: "plum", keywords: /skincare|salon|potong rambut|barber|kosmetik|sabun|laundry/i, kind: "expense" },
    { key: "education", label: "Pendidikan", tone: "teal", keywords: /pendidik|kursus|kuliah|sekolah|\bspp\b|pelatihan|\bles\b/i, kind: "expense" },
    { key: "books", label: "Buku & Alat Tulis", tone: "brass", keywords: /buku|gramedia|alat tulis|\batk\b|kindle/i, kind: "expense" },
    { key: "entertainment", label: "Hiburan", tone: "plum", keywords: /hiburan|bioskop|nonton|film|konser|rekreasi|hangout/i, kind: "expense" },
    { key: "music", label: "Musik & Hobi", tone: "plum", keywords: /musik|hobi|gitar|kamera|fotografi/i, kind: "expense" },
    { key: "gaming", label: "Game", tone: "plum", keywords: /game|steam|playstation|nintendo|topup game|mlbb/i, kind: "expense" },
    { key: "travel", label: "Liburan & Travel", tone: "teal", keywords: /liburan|travel|hotel|pesawat|tiket pesawat|wisata|staycation/i, kind: "expense" },
    { key: "family", label: "Keluarga", tone: "ochre", keywords: /keluarga|orang tua|ortu|istri|suami|saudara|bulanan ortu/i, kind: "expense" },
    { key: "kids", label: "Anak", tone: "ochre", keywords: /\banak\b|bayi|popok|susu|mainan/i, kind: "expense" },
    { key: "pets", label: "Hewan Peliharaan", tone: "brass", keywords: /kucing|anjing|\bpets?\b|hewan|pakan|\bvet\b/i, kind: "expense" },
    { key: "gift", label: "Hadiah & Kado", tone: "plum", keywords: /hadiah|kado|ulang tahun|kondangan|nikah|bingkisan/i, kind: "expense" },
    { key: "charity", label: "Donasi & Zakat", tone: "sage", keywords: /donasi|zakat|sedekah|infaq|amal|sosial|gereja|masjid/i, kind: "expense" },
    { key: "installment", label: "Cicilan & Hutang", tone: "terra", keywords: /cicilan|kredit|paylater|hutang|utang|pinjaman|kartu kredit/i, kind: "expense" },
    { key: "insurance", label: "Asuransi", tone: "teal", keywords: /asuransi|premi|proteksi/i, kind: "expense" },
    { key: "fee", label: "Biaya Admin & Pajak", tone: "brass", keywords: /admin|biaya|pajak|materai|transfer fee|denda/i, kind: "expense" },
    { key: "salary", label: "Gaji", tone: "sage", keywords: /gaji|salary|payroll|upah|penghasilan utama/i, kind: "income" },
    { key: "bonus", label: "Bonus & THR", tone: "brass", keywords: /bonus|\bthr\b|insentif|komisi|tunjangan|cashback/i, kind: "income" },
    { key: "freelance", label: "Freelance & Proyek", tone: "teal", keywords: /freelance|proyek|project|jasa|sampingan|honor/i, kind: "income" },
    { key: "investment", label: "Investasi & Dividen", tone: "sage", keywords: /invest|dividen|bunga|deposito|saham|reksa|emas|kupon|profit|bisnis|usaha/i, kind: "income" },
];

export const ICON_BY_KEY: Record<string, CategoryIconSpec> = Object.fromEntries(
    CATEGORY_ICON_CATALOG.map(spec => [spec.key, spec])
);

export function resolveCategoryIconSpec(name: string, explicitIcon?: string | null): CategoryIconSpec {
    if (explicitIcon && ICON_BY_KEY[explicitIcon]) {
        return ICON_BY_KEY[explicitIcon];
    }
    const clean = (name || "").trim();
    for (const spec of CATEGORY_ICON_CATALOG) {
        if (spec.keywords.test(clean)) return spec;
    }
    return { key: "default", label: "Lainnya", tone: "brass", keywords: /.*/ };
}

export type WalletBrand = {
    code: string;
    bg: string;
    fg: string;
    darkBg: string;
    darkFg: string;
    kindLabel: string;
};

export function resolveWalletBrand(name: string, kind?: string): WalletBrand {
    const n = (name || "").toLowerCase();
    if (kind === "gold" || /emas|antam|pegadaian/.test(n)) {
        return { code: "AU", bg: "rgba(196, 154, 62, 0.18)", fg: "#826117", darkBg: "rgba(233, 192, 102, 0.18)", darkFg: "#f0cb78", kindLabel: "Emas" };
    }
    if (kind === "investment" || kind === "deposit" || kind === "asset" || /bibit|saham|reksa|deposito|\brdn\b|invest/.test(n)) {
        return { code: "INV", bg: "rgba(27, 122, 78, 0.13)", fg: "#176842", darkBg: "rgba(82, 196, 138, 0.18)", darkFg: "#7ee0ae", kindLabel: "Investasi" };
    }
    if (/\bblu\b/.test(n)) return { code: "blu", bg: "rgba(33, 134, 154, 0.14)", fg: "#1b6f80", darkBg: "rgba(92, 196, 214, 0.18)", darkFg: "#86d7e6", kindLabel: "Bank Digital" };
    if (/bca/.test(n)) return { code: "BCA", bg: "rgba(30, 88, 152, 0.13)", fg: "#1b4e8a", darkBg: "rgba(104, 168, 232, 0.18)", darkFg: "#94c6f7", kindLabel: "Bank" };
    if (/mandiri|livin/.test(n)) return { code: "MDR", bg: "rgba(186, 142, 42, 0.16)", fg: "#8a6614", darkBg: "rgba(232, 190, 96, 0.18)", darkFg: "#f0ca72", kindLabel: "Bank" };
    if (/\bbri\b|brimo/.test(n)) return { code: "BRI", bg: "rgba(30, 92, 146, 0.13)", fg: "#1a5284", darkBg: "rgba(102, 170, 224, 0.18)", darkFg: "#92c8f2", kindLabel: "Bank" };
    if (/\bbni\b|wondr/.test(n)) return { code: "BNI", bg: "rgba(196, 102, 42, 0.14)", fg: "#9a4b19", darkBg: "rgba(238, 152, 94, 0.18)", darkFg: "#f5b282", kindLabel: "Bank" };
    if (/jago/.test(n)) return { code: "JGO", bg: "rgba(196, 132, 34, 0.15)", fg: "#935f10", darkBg: "rgba(236, 178, 86, 0.18)", darkFg: "#f3c16e", kindLabel: "Bank Digital" };
    if (/seabank/.test(n)) return { code: "SEA", bg: "rgba(198, 94, 46, 0.14)", fg: "#9e441c", darkBg: "rgba(240, 146, 98, 0.18)", darkFg: "#f6ae86", kindLabel: "Bank Digital" };
    if (/\bbsi\b|syariah/.test(n)) return { code: "BSI", bg: "rgba(27, 122, 104, 0.14)", fg: "#166556", darkBg: "rgba(82, 198, 176, 0.18)", darkFg: "#7cdcc9", kindLabel: "Bank" };
    if (/cimb|octo/.test(n)) return { code: "CMB", bg: "rgba(176, 56, 58, 0.13)", fg: "#932c2e", darkBg: "rgba(234, 118, 120, 0.18)", darkFg: "#f59ca0", kindLabel: "Bank" };
    if (/gopay|gojek/.test(n)) return { code: "GP", bg: "rgba(27, 136, 108, 0.14)", fg: "#156d56", darkBg: "rgba(82, 204, 172, 0.18)", darkFg: "#7ce0c4", kindLabel: "E-Wallet" };
    if (/\bovo\b/.test(n)) return { code: "OVO", bg: "rgba(116, 74, 150, 0.14)", fg: "#623c82", darkBg: "rgba(184, 142, 222, 0.18)", darkFg: "#d0aef0", kindLabel: "E-Wallet" };
    if (/\bdana\b/.test(n)) return { code: "DNA", bg: "rgba(38, 126, 170, 0.14)", fg: "#1d658a", darkBg: "rgba(102, 188, 232, 0.18)", darkFg: "#8fd0f2", kindLabel: "E-Wallet" };
    if (/shopee|spay/.test(n)) return { code: "SPY", bg: "rgba(198, 86, 48, 0.14)", fg: "#9d3e1e", darkBg: "rgba(240, 140, 102, 0.18)", darkFg: "#f6a98b", kindLabel: "E-Wallet" };
    if (kind === "cash" || /tunai|cash|dompet|\bkas\b/.test(n)) {
        return { code: "RP", bg: "rgba(24, 61, 53, 0.12)", fg: "#183d35", darkBg: "rgba(148, 198, 182, 0.18)", darkFg: "#a7d9c9", kindLabel: "Tunai" };
    }
    if (kind === "bank") {
        return { code: "BNK", bg: "rgba(43, 100, 120, 0.13)", fg: "#24586a", darkBg: "rgba(116, 186, 208, 0.18)", darkFg: "#94cee0", kindLabel: "Bank" };
    }
    return { code: "EWL", bg: "rgba(200, 169, 110, 0.16)", fg: "#826227", darkBg: "rgba(231, 208, 162, 0.18)", darkFg: "#ead5a9", kindLabel: "Dompet" };
}
