"use client";
import { useState, type FormEvent } from "react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { post } from "../../lib/api";
import { categoryPath, eligibleParents } from "../../lib/categoryTree";
import type { Category } from "../../lib/domain";
import { type CategoryNature, NATURE_LABELS } from "../../lib/planTypes";

/** Quick add: name + parent (preset when adding a subcategory) + nature. Icon can be set later in Edit. */
export function AddCategoryModal({
    categories,
    kind,
    parentId,
    onClose,
    onDone,
}: {
    categories: Category[];
    kind: Category["kind"];
    parentId?: string;
    onClose: () => void;
    onDone: (msg?: string) => void;
}) {
    const [name, setName] = useState("");
    const [parent, setParent] = useState(parentId || "");
    const [nature, setNature] = useState<CategoryNature | "">(
        (parentId && categories.find(c => c.id === parentId)?.nature) || ""
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const parents = eligibleParents(categories, kind);

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return setError("Isi nama kategori.");
        setBusy(true);
        setError("");
        try {
            await post("/categories", {
                name: name.trim(),
                kind,
                parent_id: parent || null,
                ...(kind === "expense" && nature ? { nature } : {}),
            });
            onDone(`Kategori ${name.trim()} ditambahkan.`);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menambah kategori.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal
            title={parentId ? "Subkategori Baru" : "Kategori Baru"}
            subtitle={parentId ? `Di bawah ${categoryPath(categories, parentId)}` : undefined}
            onClose={onClose}
        >
            <form className="form" onSubmit={submit}>
                <Field label="Nama">
                    <input autoFocus value={name} maxLength={90} onChange={e => setName(e.target.value)} placeholder="Misal: Makan di luar" />
                </Field>
                <Field label="Induk">
                    <select value={parent} onChange={e => setParent(e.target.value)}>
                        <option value="">Tanpa induk (kategori utama)</option>
                        {parents.map(p => (
                            <option key={p.id} value={p.id}>
                                {" ".repeat(p.depth)}
                                {p.name}
                            </option>
                        ))}
                    </select>
                </Field>
                {kind === "expense" && (
                    <Field label="Sifat pengeluaran">
                        <select value={nature} onChange={e => setNature(e.target.value as CategoryNature | "")}>
                            <option value="">Belum ditentukan</option>
                            {(Object.keys(NATURE_LABELS) as CategoryNature[]).map(k => (
                                <option key={k} value={k}>
                                    {NATURE_LABELS[k]}
                                </option>
                            ))}
                        </select>
                    </Field>
                )}
                <ErrorNote message={error} />
                <div className="btns" style={{ justifyContent: "flex-end" }}>
                    <button type="button" className="btn" onClick={onClose} disabled={busy}>
                        Batal
                    </button>
                    <button type="submit" className="btn primary" disabled={busy}>
                        {busy ? "Menyimpan…" : "Tambah"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}
