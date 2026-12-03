"use client";
import { Field } from "../../components/ui";
import { type Category, type CategoryHint, type Transaction, matchCategoryClient } from "../../lib/domain";

export function EntryDescriptionField({
    kind,
    description,
    userPickedCat,
    categories,
    transactions,
    categoryHints,
    onFocus,
    onDescriptionChange,
    onAutoCategory,
}: {
    kind: Transaction["kind"];
    description: string;
    userPickedCat: boolean;
    categories: Category[];
    transactions: Transaction[];
    categoryHints: CategoryHint[];
    onFocus: () => void;
    onDescriptionChange: (val: string) => void;
    onAutoCategory: (catId: string) => void;
}) {
    return (
        <Field label="Catatan singkat / Merchant (opsional)">
            <input
                name="description"
                value={description}
                onFocus={onFocus}
                onChange={e => {
                    const val = e.target.value;
                    onDescriptionChange(val);
                    if (!userPickedCat && (kind === "expense" || kind === "income") && val.trim().length >= 3) {
                        const guessed = matchCategoryClient(
                            val,
                            categories,
                            transactions,
                            kind === "income" ? "income" : "expense",
                            categoryHints
                        );
                        if (guessed) onAutoCategory(guessed);
                    }
                }}
                placeholder={
                    kind === "transfer"
                        ? "Contoh: Top up GoPay"
                        : kind === "income"
                          ? "Contoh: Gaji bulanan, Fee proyek"
                          : "Contoh: Kopi Tuku, Makan siang, Indomaret"
                }
            />
        </Field>
    );
}
