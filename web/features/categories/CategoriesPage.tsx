"use client";
import { Archive, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { CatIcon, ErrorNote } from "../../components/ui";
import { post } from "../../lib/api";
import { type CategoryNode, MAX_CATEGORY_DEPTH, buildTree, childrenMap, descendantIds } from "../../lib/categoryTree";
import { type Category, type Data, compactMoney } from "../../lib/domain";
import { NATURE_LABELS } from "../../lib/planTypes";
import { MerchantRulesPanel } from "../masters/MerchantRulesPanel";
import { AddCategoryModal } from "./AddCategoryModal";
import { categoryRowMeta, categoryStats, rollupStat } from "./categoryStats";

/** Kategori: collapsible tree (max 3 levels) with this-cycle totals, budgets, ordering and quick sub-add. */
export function CategoriesPage({
    data,
    onEditCategory,
    onDone,
}: {
    data: Data;
    onEditCategory: (c: Category) => void;
    onDone: (msg?: string) => void;
}) {
    const [kind, setKind] = useState<Category["kind"]>("expense");
    const [query, setQuery] = useState("");
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
    const [showArchived, setShowArchived] = useState(false);
    const [managing, setManaging] = useState(false);
    const [adding, setAdding] = useState<{ parentId?: string } | null>(null);
    const [error, setError] = useState("");
    const cats = data.categories;
    const stats = useMemo(() => categoryStats(data.transactions), [data.transactions]);
    const kidsMap = useMemo(() => childrenMap(cats), [cats]);
    const budgetByCat = useMemo(() => new Map((data.budgets || []).map(b => [b.category_id, b])), [data.budgets]);

    const tree = useMemo(() => {
        const pool = cats.filter(c => c.kind === kind && (showArchived || !c.archived));
        return buildTree(pool);
    }, [cats, kind, showArchived]);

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

    function renderNode(n: CategoryNode, index: number, siblingCount: number) {
        if (!matches(n)) return null;
        const stat = rollupStat(n.id, stats, descendantIds(cats, n.id, kidsMap));
        const open = needle ? true : !collapsed.has(n.id);
        const budget = budgetByCat.get(n.id);
        const meta = categoryRowMeta({
            count: stat.count,
            budgetAmount: budget?.amount,
            natureLabel: n.nature ? NATURE_LABELS[n.nature] : undefined,
            archived: n.archived,
        });
        return (
            <li key={n.id} className={"cat-tree-item depth-" + n.depth}>
                <div className="cat-tree-row" style={{ paddingLeft: 6 + n.depth * 16 }}>
                    {n.children.length ? (
                        <button type="button" className="icon-btn sm-icon" aria-label={open ? "Lipat" : "Buka"} onClick={() => toggle(n.id)}>
                            {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </button>
                    ) : (
                        <span className="cat-tree-spacer" />
                    )}
                    <button type="button" className="cat-tree-main" onClick={() => onEditCategory(n)}>
                        <CatIcon name={n.name} icon={n.icon} size={16} squircle />
                        <span className="cat-tree-copy">
                            <strong>{n.name}</strong>
                            {meta.length > 0 && <small className="muted">{meta.join(" · ")}</small>}
                        </span>
                        <span className={"cat-tree-amount " + (kind === "income" ? "income" : "")}>
                            {stat.amount ? compactMoney(stat.amount) : ""}
                        </span>
                    </button>
                    {managing && (
                        <span className="cat-tree-actions">
                            {n.depth + 1 < MAX_CATEGORY_DEPTH && !n.archived && (
                                <button type="button" className="icon-btn sm-icon" aria-label={`Tambah subkategori di ${n.name}`} onClick={() => setAdding({ parentId: n.id })}>
                                    <Plus size={14} />
                                </button>
                            )}
                            <button type="button" className="icon-btn sm-icon" aria-label="Naikkan" disabled={index === 0} onClick={() => move(n, -1)}>
                                <ArrowUp size={14} />
                            </button>
                            <button type="button" className="icon-btn sm-icon" aria-label="Turunkan" disabled={index === siblingCount - 1} onClick={() => move(n, 1)}>
                                <ArrowDown size={14} />
                            </button>
                        </span>
                    )}
                </div>
                {open && n.children.length > 0 && (
                    <ul className="cat-tree">{n.children.map((c, i) => renderNode(c, i, n.children.length))}</ul>
                )}
            </li>
        );
    }

    const kindTotal = tree.reduce((s, n) => s + rollupStat(n.id, stats, descendantIds(cats, n.id, kidsMap)).amount, 0);
    const hasMatches = !needle || tree.some(matches);
    const merchantCount = (data.merchants || []).length;

    return (
        <div className="stack" style={{ gap: 20 }}>
            <section className="card">
                <div className="section-title cat-tree-head">
                    <div className="segmented-pills" role="tablist" aria-label="Jenis kategori">
                        <button type="button" className={kind === "expense" ? "active" : ""} onClick={() => setKind("expense")}>
                            Pengeluaran
                        </button>
                        <button type="button" className={kind === "income" ? "active" : ""} onClick={() => setKind("income")}>
                            Pemasukan
                        </button>
                    </div>
                    <span className="cat-tree-total muted">Bulan ini {compactMoney(kindTotal)}</span>
                    <button type="button" className="btn primary sm" onClick={() => setAdding({})}>
                        <Plus size={14} /> Kategori
                    </button>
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
                        className={"btn sm" + (managing ? " primary" : "")}
                        aria-pressed={managing}
                        onClick={() => setManaging(v => !v)}
                    >
                        {managing ? "Selesai" : "Atur"}
                    </button>
                </div>
                <ErrorNote message={error} />
                {needle && !hasMatches ? (
                    <p className="cat-tree-empty muted">Tidak ada kategori yang cocok</p>
                ) : (
                    <ul className="cat-tree root">{tree.map((n, i) => renderNode(n, i, tree.length))}</ul>
                )}
                <small className="cat-tree-footnote muted">
                    Maks. {MAX_CATEGORY_DEPTH} tingkat · total induk termasuk turunannya
                </small>
            </section>

            <details className="cat-merchants">
                <summary className="cat-merchants-summary">
                    <span>Kamus Merchant · {merchantCount} aturan</span>
                    <ChevronRight size={16} className="cat-merchants-summary-chevron" aria-hidden="true" />
                </summary>
                <MerchantRulesPanel data={data} onDone={onDone} />
            </details>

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
