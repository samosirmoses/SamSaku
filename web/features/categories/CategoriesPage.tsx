"use client";
import { Archive, ChevronRight, Plus, Search } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { ErrorNote, SegInk } from "../../components/ui";
import { rollupPreviousByCategory } from "../../lib/analyticsCycle";
import { post } from "../../lib/api";
import { type CategoryNode, MAX_CATEGORY_DEPTH, buildTree, categoryDepth, childrenMap, descendantIds } from "../../lib/categoryTree";
import { type Category, type Data, type Transaction, money } from "../../lib/domain";
import { MerchantRulesPanel } from "../masters/MerchantRulesPanel";
import { AddCategoryModal } from "./AddCategoryModal";
import { CategoryTreeRow } from "./CategoryTreeRow";
import { activeCategoryCount, categoryCycleDelta, categoryStats, hasPreviousCycleData, rollupStat } from "./categoryStats";

const CategoryDetailSheet = dynamic(() =>
    import("./CategoryDetailSheet").then(m => m.CategoryDetailSheet),
);

/** Kategori: collapsible tree (max 3 levels) with this-cycle totals, budgets, ordering and quick sub-add. */
export function CategoriesPage({
    data,
    onEditCategory,
    onOpenTx,
    onDone,
}: {
    data: Data;
    onEditCategory: (c: Category) => void;
    onOpenTx: (t: Transaction) => void;
    onDone: (msg?: string) => void;
}) {
    const [kind, setKind] = useState<Category["kind"]>("expense");
    const [query, setQuery] = useState("");
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
    const [showArchived, setShowArchived] = useState(false);
    const [managing, setManaging] = useState(false);
    const [adding, setAdding] = useState<{ parentId?: string } | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [error, setError] = useState("");
    const cats = data.categories;
    const selectedCategory = useMemo(
        () => (selectedId ? cats.find(c => c.id === selectedId) ?? null : null),
        [cats, selectedId],
    );
    const stats = useMemo(() => categoryStats(data.transactions), [data.transactions]);
    const kidsMap = useMemo(() => childrenMap(cats), [cats]);
    const budgetByCat = useMemo(() => new Map((data.budgets || []).map(b => [b.category_id, b])), [data.budgets]);

    const tree = useMemo(() => {
        const pool = cats.filter(c => c.kind === kind && (showArchived || !c.archived));
        return buildTree(pool);
    }, [cats, kind, showArchived]);

    const prevSource =
        kind === "income"
            ? data.summary?.previous?.income_by_category_id
            : data.summary?.previous?.by_category_id;
    const prevByCat = useMemo(
        () => (hasPreviousCycleData(prevSource) ? rollupPreviousByCategory(cats, prevSource, kind) : null),
        [cats, prevSource, kind],
    );

    const kindTotal = useMemo(
        () => tree.reduce((s, n) => s + rollupStat(n.id, stats, descendantIds(cats, n.id, kidsMap)).amount, 0),
        [tree, stats, cats, kidsMap],
    );
    const activeCount = useMemo(() => activeCategoryCount(cats, kind), [cats, kind]);
    const prevKindTotal = useMemo(
        () => (prevByCat ? tree.reduce((s, n) => s + (prevByCat.get(n.id) ?? 0), 0) : null),
        [prevByCat, tree],
    );
    const kindDelta = useMemo(
        () => categoryCycleDelta(kindTotal, prevKindTotal, kind),
        [kindTotal, prevKindTotal, kind],
    );

    const needle = query.trim().toLowerCase();
    const matches = (n: CategoryNode): boolean =>
        !needle || n.name.toLowerCase().includes(needle) || n.children.some(matches);

    async function move(node: CategoryNode, dir: -1 | 1) {
        const siblings = (node.parent_id ? kidsMap.get(node.parent_id) || [] : tree.map(t => t as Category)).filter(
            c => c.kind === kind
        );
        const ids = siblings.map(c => c.id);
        const i = ids.indexOf(node.id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        setError("");
        try {
            await post("/categories/reorder", { ids });
            onDone();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mengurutkan kategori.");
        }
    }

    function toggle(id: string) {
        setCollapsed(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    const hasMatches = !needle || tree.some(matches);
    const merchantCount = (data.merchants || []).length;

    return (
        <div className="stack" style={{ gap: "var(--space-20)" }}>
            <section className="card">
                <div className="section-title cat-tree-head">
                    <div className="segmented-pills is-glide" role="tablist" aria-label="Jenis kategori">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={kind === "expense"}
                            className={kind === "expense" ? "active" : ""}
                            onClick={() => setKind("expense")}
                        >
                            {kind === "expense" && <SegInk id="categories-kind" />}
                            Pengeluaran
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={kind === "income"}
                            className={kind === "income" ? "active" : ""}
                            onClick={() => setKind("income")}
                        >
                            {kind === "income" && <SegInk id="categories-kind" />}
                            Pemasukan
                        </button>
                    </div>
                    <button type="button" className="btn primary sm" onClick={() => setAdding({})}>
                        <Plus size={14} /> Kategori
                    </button>
                </div>
                <div className="cat-summary">
                    <div className="cat-summary-primary">
                        <span className="cat-summary-label muted">
                            {kind === "income" ? "Total pemasukan siklus ini" : "Total pengeluaran siklus ini"}
                        </span>
                        <strong className="cat-summary-total">{money(kindTotal)}</strong>
                    </div>
                    <div className="cat-summary-meta">
                        {kindDelta && (
                            <span className={`cat-tree-delta cat-tree-delta-${kindDelta.tone}`}>
                                {kindDelta.label === "baru" ? "baru" : `${kindDelta.label} vs siklus lalu`}
                            </span>
                        )}
                        <span className="cat-summary-count muted">{activeCount} kategori aktif</span>
                    </div>
                </div>
                <div className="cat-tree-toolbar">
                    <label className="search cat-tree-search">
                        <Search size={14} />
                        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari kategori" aria-label="Cari kategori" />
                    </label>
                    <button
                        type="button"
                        className={"icon-btn cat-archive-btn" + (showArchived ? " active-icon" : "")}
                        aria-label="Tampilkan arsip"
                        title="Tampilkan arsip"
                        aria-pressed={showArchived}
                        onClick={() => setShowArchived(v => !v)}
                    >
                        <Archive size={16} />
                    </button>
                    <button
                        type="button"
                        className={"btn sm cat-manage-btn" + (managing ? " primary" : "")}
                        aria-pressed={managing}
                        onClick={() => setManaging(v => !v)}
                    >
                        {managing ? "Selesai" : "Atur"}
                    </button>
                </div>
                <ErrorNote message={error} reserveSpace />
                {tree.length === 0 ? (
                    <div className="cat-empty-state">
                        <strong>Belum ada kategori {kind === "income" ? "pemasukan" : "pengeluaran"}</strong>
                        <p className="muted">
                            Buat kategori pertama agar transaksi {kind === "income" ? "pemasukan" : "pengeluaran"} lebih rapi dipantau per siklus.
                        </p>
                        <button type="button" className="btn primary sm" onClick={() => setAdding({})}>
                            <Plus size={14} /> Tambah kategori
                        </button>
                    </div>
                ) : needle && !hasMatches ? (
                    <p className="cat-tree-empty muted">Tidak ada kategori yang cocok</p>
                ) : (
                    <ul className="cat-tree root">
                        {tree.map((n, i) => (
                            <CategoryTreeRow
                                key={n.id}
                                node={n}
                                index={i}
                                siblingCount={tree.length}
                                kind={kind}
                                kindTotal={kindTotal}
                                categories={cats}
                                kidsMap={kidsMap}
                                stats={stats}
                                budgetByCat={budgetByCat}
                                prevByCat={prevByCat}
                                needle={needle}
                                collapsed={collapsed}
                                managing={managing}
                                matches={matches}
                                onToggle={toggle}
                                onSelect={c => setSelectedId(c.id)}
                                onAddChild={parentId => setAdding({ parentId })}
                                onMove={move}
                            />
                        ))}
                    </ul>
                )}
                {tree.length > 0 && (
                    <small className="cat-tree-footnote muted">
                        Maks. {MAX_CATEGORY_DEPTH} tingkat · total induk termasuk turunannya
                    </small>
                )}
            </section>

            <details className="cat-merchants">
                <summary className="cat-merchants-summary">
                    <span>Kamus Merchant · {merchantCount} aturan</span>
                    <ChevronRight size={16} className="cat-merchants-summary-chevron" aria-hidden="true" />
                </summary>
                <MerchantRulesPanel data={data} onDone={onDone} />
            </details>

            {selectedCategory && (
                <CategoryDetailSheet
                    category={selectedCategory}
                    depth={categoryDepth(cats, selectedCategory.id)}
                    data={data}
                    kidsMap={kidsMap}
                    stats={stats}
                    budget={budgetByCat.get(selectedCategory.id)}
                    prevAmount={prevByCat ? (prevByCat.get(selectedCategory.id) ?? 0) : undefined}
                    onClose={() => setSelectedId(null)}
                    onEditCategory={onEditCategory}
                    onAddChild={parentId => setAdding({ parentId })}
                    onOpenTx={onOpenTx}
                />
            )}

            {adding && (
                <AddCategoryModal
                    categories={cats}
                    kind={kind}
                    parentId={adding.parentId}
                    onClose={() => setAdding(null)}
                    onDone={onDone}
                />
            )}
        </div>
    );
}
