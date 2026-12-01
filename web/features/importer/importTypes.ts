export const ENTITY_FIELDS: Record<string, string[]> = {
    transactions: [
        "date",
        "kind",
        "account",
        "amount",
        "debit",
        "credit",
        "description",
        "category",
        "to_account",
        "fee",
        "reference",
        "merchant",
        "original_ref",
    ],
    accounts: ["code", "name", "kind", "opening_date", "opening_balance"],
    categories: ["code", "name", "kind", "parent"],
    merchants: ["code", "name"],
    aliases: ["name", "merchant"],
};

export const FIELD_LABELS: Record<string, string> = {
    transactions: "Transaksi",
    accounts: "Dompet",
    categories: "Kategori",
    merchants: "Merchant",
    aliases: "Alias merchant",
    date: "Tanggal",
    kind: "Jenis",
    account: "Dompet",
    amount: "Nominal",
    debit: "Debit",
    credit: "Kredit",
    description: "Keterangan",
    category: "Kategori",
    to_account: "Dompet tujuan",
    fee: "Biaya",
    reference: "Referensi",
    merchant: "Merchant",
    original_ref: "Referensi asal",
    code: "Kode",
    name: "Nama",
    opening_date: "Tanggal saldo awal",
    opening_balance: "Saldo awal",
    parent: "Induk",
};

export const STATUS_LABELS: Record<string, string> = {
    new: "Baru",
    update: "Diperbarui",
    duplicate: "Sudah ada",
    similar: "Mirip",
    error: "Periksa",
    done: "Selesai",
    uploaded: "Diunggah",
    preview: "Pratinjau",
    expired: "Kedaluwarsa",
};

export type SheetSample = { name: string; headers: string[]; sample: unknown[][] };
export type SheetConfig = {
    name: string;
    entity: string;
    header_row: number;
    mapping: Record<string, string>;
    date_order: string;
    default_account: string;
    enabled: boolean;
    categories?: Record<string, string>;
};
export type UploadBatch = { id: string; sheets: SheetSample[]; kind: string };
export type PreviewRow = {
    sheet: string;
    row: number;
    status: string;
    message: string;
    changes?: Record<string, { from: string; to: string }>;
    values: Record<string, unknown>;
};
export type PreviewResult = {
    rows: PreviewRow[];
    counts: Record<string, number>;
    income: number;
    expense: number;
    impacts: Record<string, number>;
    date_start?: string;
    date_end?: string;
    revision: string;
};
export type SavedMapping = { mapping_name: string; sheets: SheetConfig[] };
export type ImportHistoryItem = { id: string; kind: string; filename: string; status: string };

export const rowKey = (r: PreviewRow) => `${r.sheet}/${r.row}`;
export const needsAttention = (r: PreviewRow) => ["error", "similar", "conflict"].includes(r.status);
