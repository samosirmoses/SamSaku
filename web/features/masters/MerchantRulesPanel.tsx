"use client";
import { useState, type FormEvent } from "react";
import { BookOpen, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { del, patch, post } from "../../lib/api";
import type { Data, MerchantRule } from "../../lib/domain";

export function MerchantRulesPanel({
    data,
    onDone,
}: {
    data: Data;
    onDone: (msg?: string) => void;
}) {
    const rules = data.merchants || [];
    const activeCategories = data.categories.filter(c => !c.archived);

    const [query, setQuery] = useState("");
    const [editing, setEditing] = useState<MerchantRule | null | undefined>(undefined);
    const [name, setName] = useState("");
    const [categoryId, setCategoryId] = useState("");
    const [aliasesText, setAliasesText] = useState("");
    const [busyId, setBusyId] = useState<string | null>(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [busyModal, setBusyModal] = useState(false);
    const [error, setError] = useState("");
    const [modalError, setModalError] = useState("");

    const filtered = query.trim()
        ? rules.filter(r => {
              const q = query.trim().toLowerCase();
              return (
                  r.name.toLowerCase().includes(q) ||
                  (r.category_name || "").toLowerCase().includes(q) ||
                  r.aliases.some(a => a.toLowerCase().includes(q))
              );
          })
        : rules;

    function openCreate() {
        setName("");
        setCategoryId(activeCategories.find(c => c.kind === "expense")?.id || activeCategories[0]?.id || "");
        setAliasesText("");
        setModalError("");
        setConfirmDeleteId(null);
        setEditing(null);
    }

    function openEdit(rule: MerchantRule) {
        setName(rule.name);
        setCategoryId(rule.default_category_id || activeCategories[0]?.id || "");
        setAliasesText(rule.aliases.filter(a => a.toLowerCase() !== rule.name.trim().toLowerCase()).join(", "));
        setModalError("");
        setConfirmDeleteId(null);
        setEditing(rule);
    }

    async function saveRule(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim() || !categoryId) {
            setModalError("Isi nama merchant / kata kunci dan pilih kategori default.");
            return;
        }
        const aliases = aliasesText
            .split(",")
            .map(s => s.trim())
            .filter(Boolean);
        setBusyModal(true);
        setModalError("");
        try {
            if (editing) {
                await patch(`/merchants/${editing.id}`, {
                    name: name.trim(),
                    default_category_id: categoryId,
                    aliases,
                });
                onDone(`Kamus "${name.trim()}" diperbarui.`);
            } else {
                await post("/merchants", {
                    name: name.trim(),
                    default_category_id: categoryId,
                    aliases,
                });
                onDone(`Aturan kamus "${name.trim()}" disimpan.`);
            }
            setEditing(undefined);
        } catch (err) {
            setModalError(err instanceof Error ? err.message : "Gagal menyimpan kamus merchant.");
        } finally {
            setBusyModal(false);
        }
    }

    async function quickChangeCategory(rule: MerchantRule, nextCatId: string) {
        if (!nextCatId || nextCatId === rule.default_category_id) return;
        setBusyId(rule.id);
        setError("");
        try {
            await patch(`/merchants/${rule.id}`, { default_category_id: nextCatId });
            onDone(`Kategori default ${rule.name} diperbarui.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal memperbarui kategori default.");
        } finally {
            setBusyId(null);
        }
    }

    async function removeRule(rule: MerchantRule) {
        setBusyId(rule.id);
        setError("");
        try {
            await del(`/merchants/${rule.id}`);
            setConfirmDeleteId(null);
            onDone(`Aturan kamus "${rule.name}" dihapus.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus aturan kamus.");
        } finally {
            setBusyId(null);
        }
    }

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>
                        <BookOpen size={16} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                        Kamus Merchant (Auto-Learn)
                    </h2>
                    <small className="muted">
                        Diprioritaskan otomatis saat scan struk AI, chat Telegram, tab Tinjauan, dan ketik cepat.
                        Koreksi kategori Anda akan tersimpan otomatis di sini.
                    </small>
                </div>
                <button type="button" className="btn sm" onClick={openCreate}>
                    <Plus size={14} /> Tambah Aturan
                </button>
            </div>

            {rules.length > 4 && (
                <div style={{ marginBottom: 12 }}>
                    <input
                        type="search"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Cari nama merchant, alias, atau kategori…"
                        aria-label="Cari kamus merchant"
                    />
                </div>
            )}

            <ErrorNote message={error} />

            {filtered.length > 0 ? (
                <div className="flat-list">
                    {filtered.map(r => {
                        const isBusy = busyId === r.id;
                        const extraAliases = r.aliases.filter(a => a.toLowerCase() !== r.name.trim().toLowerCase());
                        return (
                            <div key={r.id} className="flat-row bill-row">
                                <div className="bill-row-main">
                                    <div className="bill-row-head">
                                        <strong>{r.name}</strong>
                                        <span className="bill-badge auto">
                                            <Sparkles size={11} /> {r.category_name || "Belum dipetakan"}
                                        </span>
                                    </div>
                                    {extraAliases.length > 0 && (
                                        <small className="muted">Alias: {extraAliases.join(" · ")}</small>
                                    )}
                                </div>
                                <div className="btns bill-row-actions">
                                    {confirmDeleteId === r.id ? (
                                        <div className="inline-confirm-row">
                                            <span className="inline-confirm-label">Hapus?</span>
                                            <button
                                                type="button"
                                                className="btn sm"
                                                disabled={isBusy}
                                                onClick={() => setConfirmDeleteId(null)}
                                            >
                                                Batal
                                            </button>
                                            <button
                                                type="button"
                                                className="btn sm danger"
                                                disabled={isBusy}
                                                onClick={() => removeRule(r)}
                                            >
                                                Hapus
                                            </button>
                                        </div>
                                    ) : (
                                        <>
                                            <select
                                                aria-label={`Kategori default ${r.name}`}
                                                value={r.default_category_id || ""}
                                                disabled={isBusy}
                                                onChange={e => quickChangeCategory(r, e.target.value)}
                                                style={{ maxWidth: 165, fontSize: 12.5, padding: "5px 8px" }}
                                            >
                                                {activeCategories.map(c => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.name} ({c.kind === "income" ? "Masuk" : "Keluar"})
                                                    </option>
                                                ))}
                                            </select>
                                            <button
                                                type="button"
                                                className="icon-btn sm-icon"
                                                title="Ubah nama / alias"
                                                aria-label={`Ubah aturan ${r.name}`}
                                                disabled={isBusy}
                                                onClick={() => openEdit(r)}
                                            >
                                                <Pencil size={14} />
                                            </button>
                                            <button
                                                type="button"
                                                className="icon-btn sm-icon"
                                                title="Hapus dari kamus"
                                                aria-label={`Hapus aturan ${r.name}`}
                                                disabled={isBusy}
                                                onClick={() => setConfirmDeleteId(r.id)}
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p className="empty">
                    {rules.length === 0
                        ? "Kamus masih kosong. Setiap kali Anda mengganti kategori di Telegram, Tinjauan, atau setelah scan struk AI, SamSaku otomatis mengingat polanya di sini."
                        : "Tidak ada merchant yang cocok dengan pencarian."}
                </p>
            )}

            {editing !== undefined && (
                <Modal
                    title={editing ? `Ubah Kamus · ${editing.name}` : "Tambah Aturan Kamus Merchant"}
                    onClose={() => setEditing(undefined)}
                >
                    <form className="form" onSubmit={saveRule}>
                        <Field label="Nama merchant atau kata kunci utama">
                            <input
                                value={name}
                                onChange={e => setName(e.target.value)}
                                placeholder="Misal: Kopi Tuku atau Warung Bu Siti"
                                required
                            />
                        </Field>
                        <Field label="Kategori default">
                            <select value={categoryId} onChange={e => setCategoryId(e.target.value)} required>
                                <option value="">Pilih kategori…</option>
                                {activeCategories.map(c => (
                                    <option key={c.id} value={c.id}>
                                        {c.name} ({c.kind === "income" ? "Pemasukan" : "Pengeluaran"})
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="Alias tambahan (opsional, pisahkan dengan koma)">
                            <input
                                value={aliasesText}
                                onChange={e => setAliasesText(e.target.value)}
                                placeholder="tuku, toko kopi tuku"
                            />
                        </Field>
                        <ErrorNote message={modalError} />
                        <div className="btns">
                            <button type="submit" className="btn primary" disabled={busyModal}>
                                {busyModal ? "Menyimpan…" : "Simpan Aturan"}
                            </button>
                            <button type="button" className="btn" onClick={() => setEditing(undefined)}>
                                Batal
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </section>
    );
}
