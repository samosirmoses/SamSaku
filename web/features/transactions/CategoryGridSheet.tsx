"use client";
import { buildTree, descendantIds, flattenTree, sortCategories } from "../../lib/categoryTree";
import { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { CatIcon, Modal } from "../../components/ui";
import { post } from "../../lib/api";
import type { Category } from "../../lib/domain";

export function CategoryGridSheet({
    categories,
    kind,
    value,
    onSelect,
    onCreated,
    onClose,
    onError,
}: {
    categories: Category[];
    kind: "expense" | "income";
    value: string;
    onSelect: (id: string) => void;
    onCreated: (cat: Category) => void;
    onClose: () => void;
    onError: (msg: string) => void;
}) {
    const [search, setSearch] = useState("");
    const [focusedParentId, setFocusedParentId] = useState<string>("");
    const [newName, setNewName] = useState("");
    const [creating, setCreating] = useState(false);
    // On phones the keyboard would pop up and push the grid away: focus search only with a mouse/trackpad.
    const [focusSearch] = useState(
        () => typeof window !== "undefined" && !window.matchMedia?.("(pointer: coarse)").matches
    );

    const activeCats = useMemo(
        () => categories.filter(c => !c.archived && c.kind === kind),
        [categories, kind]
    );

    const parents = useMemo(() => {
        const needle = search.trim().toLowerCase();
        if (needle) {
            return activeCats.filter(c => c.name.toLowerCase().includes(needle));
        }
        return sortCategories(activeCats.filter(c => !c.parent_id));
    }, [activeCats, search]);

    // All descendants (up to 3 levels) in tree order; deeper levels carry their parent in the label.
    const subCategories = useMemo(() => {
        if (!focusedParentId) return [];
        const ids = new Set(descendantIds(activeCats, focusedParentId));
        const byId = new Map(activeCats.map(c => [c.id, c]));
        return flattenTree(buildTree(activeCats))
            .filter(n => ids.has(n.id))
            .map(n => ({ ...n, name: n.depth > 1 && n.parent_id ? `${byId.get(n.parent_id)?.name} › ${n.name}` : n.name }));
    }, [activeCats, focusedParentId]);

    const focusedParent = activeCats.find(c => c.id === focusedParentId) || null;

    async function handleCreateQuick() {
        const name = (newName || search).trim();
        if (!name || creating) return;
        setCreating(true);
        try {
            const created = await post<Category>("/categories", {
                name,
                code:
                    name
                        .toUpperCase()
                        .replace(/[^A-Z0-9]+/g, "-")
                        .replace(/^-+|-+$/g, "")
                        .slice(0, 40) || "CAT",
                kind,
            });
            onCreated(created);
            onSelect(created.id);
            onClose();
        } catch (err) {
            onError(err instanceof Error ? err.message : "Gagal membuat kategori.");
        } finally {
            setCreating(false);
        }
    }

    return (
        <Modal
            title={kind === "income" ? "Pilih Kategori Pemasukan" : "Pilih Kategori Pengeluaran"}
            onClose={onClose}
            variant="sheet"
        >
            <div className="form cat-sheet-form">
                <div className="cat-search-bar">
                    <Search size={15} />
                    <input
                        type="text"
                        value={search}
                        onChange={e => {
                            setSearch(e.target.value);
                            setFocusedParentId("");
                        }}
                        placeholder="Cari atau buat kategori baru…"
                        autoFocus={focusSearch}
                    />
                    {search && (
                        <button
                            type="button"
                            className="icon-btn sm-icon"
                            aria-label="Bersihkan"
                            onClick={() => setSearch("")}
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                {focusedParent && subCategories.length > 0 && (
                    <div className="cat-sub-panel">
                        <div className="cat-sub-header">
                            <strong>Subkategori {focusedParent.name}</strong>
                            <button
                                type="button"
                                className="btn sm"
                                onClick={() => {
                                    onSelect(focusedParent.id);
                                    onClose();
                                }}
                            >
                                Pakai {focusedParent.name} (Umum)
                            </button>
                        </div>
                        <div className="cat-grid-4col">
                            {subCategories.map(sub => (
                                <button
                                    key={sub.id}
                                    type="button"
                                    className={"cat-grid-cell" + (value === sub.id ? " active" : "")}
                                    onClick={() => {
                                        onSelect(sub.id);
                                        onClose();
                                    }}
                                >
                                    <CatIcon name={sub.name} icon={sub.icon} size={18} squircle />
                                    <span>{sub.name}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="cat-grid-4col">
                    {parents.map(cat => {
                        const hasSubs = !search.trim() && activeCats.some(c => c.parent_id === cat.id);
                        const isSelected = value === cat.id || focusedParentId === cat.id;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                className={"cat-grid-cell" + (isSelected ? " active" : "")}
                                onClick={() => {
                                    if (hasSubs) {
                                        setFocusedParentId(cat.id);
                                    } else {
                                        onSelect(cat.id);
                                        onClose();
                                    }
                                }}
                            >
                                <CatIcon name={cat.name} icon={cat.icon} size={19} squircle />
                                <span>{cat.name}</span>
                            </button>
                        );
                    })}
                </div>

                <div className="cat-quick-create">
                    <input
                        type="text"
                        className="cat-quick-input"
                        value={newName}
                        onChange={e => setNewName(e.target.value)}
                        placeholder={search ? `Buat "${search}"` : "Nama kategori baru…"}
                    />
                    <button
                        type="button"
                        className="btn primary"
                        disabled={creating || !(newName || search).trim()}
                        onClick={handleCreateQuick}
                    >
                        <Plus size={15} /> Tambah
                    </button>
                </div>
            </div>
        </Modal>
    );
}
