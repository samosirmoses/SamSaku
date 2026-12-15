/** Pure helpers for the category tree (max 3 levels). Mirrors backend services/categories.py. */
import type { Category, Transaction } from "./domain";

export const MAX_CATEGORY_DEPTH = 3;

export type CategoryNode = Category & { depth: number; path: string; children: CategoryNode[] };

export function sortCategories<T extends Category>(cats: T[]): T[] {
    return [...cats].sort(
        (a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name, "id", { sensitivity: "base" })
    );
}

export function childrenMap(cats: Category[]): Map<string, Category[]> {
    const map = new Map<string, Category[]>();
    for (const c of sortCategories(cats)) {
        if (!c.parent_id) continue;
        const list = map.get(c.parent_id) || [];
        list.push(c);
        map.set(c.parent_id, list);
    }
    return map;
}

export function descendantIds(cats: Category[], id: string, map = childrenMap(cats)): string[] {
    const out: string[] = [];
    const seen = new Set([id]);
    const stack = [...(map.get(id) || [])];
    while (stack.length) {
        const c = stack.pop()!;
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        out.push(c.id);
        stack.push(...(map.get(c.id) || []));
    }
    return out;
}

export function ancestorIds(cats: Category[], id: string): string[] {
    const byId = new Map(cats.map(c => [c.id, c]));
    const out: string[] = [];
    const seen = new Set([id]);
    let cur = byId.get(id);
    while (cur?.parent_id && !seen.has(cur.parent_id)) {
        out.push(cur.parent_id);
        seen.add(cur.parent_id);
        cur = byId.get(cur.parent_id);
    }
    return out;
}

export function categoryDepth(cats: Category[], id: string): number {
    return ancestorIds(cats, id).length;
}

export function categoryPath(cats: Category[], id: string): string {
    const byId = new Map(cats.map(c => [c.id, c]));
    const chain = [...ancestorIds(cats, id)].reverse().map(a => byId.get(a)?.name).filter(Boolean);
    const self = byId.get(id)?.name;
    return [...chain, self].filter(Boolean).join(" › ");
}

/** Build nested roots → children, sorted by sort_order then name. */
export function buildTree(cats: Category[]): CategoryNode[] {
    const sorted = sortCategories(cats);
    const byId = new Map(sorted.map(c => [c.id, c]));
    const nodes = new Map<string, CategoryNode>();
    for (const c of sorted) nodes.set(c.id, { ...c, depth: 0, path: c.name, children: [] });
    const roots: CategoryNode[] = [];
    for (const c of sorted) {
        const node = nodes.get(c.id)!;
        if (c.parent_id && byId.has(c.parent_id)) nodes.get(c.parent_id)!.children.push(node);
        else roots.push(node);
    }
    const walk = (list: CategoryNode[], depth: number, prefix: string) => {
        for (const n of list) {
            n.depth = depth;
            n.path = prefix ? `${prefix} › ${n.name}` : n.name;
            walk(n.children, depth + 1, n.path);
        }
    };
    walk(roots, 0, "");
    return roots;
}

/** Flatten the tree depth-first (parents before children) for selects and lists. */
export function flattenTree(roots: CategoryNode[]): CategoryNode[] {
    const out: CategoryNode[] = [];
    const walk = (list: CategoryNode[]) => {
        for (const n of list) {
            out.push(n);
            walk(n.children);
        }
    };
    walk(roots);
    return out;
}

function subtreeHeight(cats: Category[], id: string, map = childrenMap(cats)): number {
    const kids = map.get(id) || [];
    return 1 + Math.max(0, ...kids.map(k => subtreeHeight(cats, k.id, map)));
}

/** Valid parents for a category (same kind, active, not itself/descendant, depth limit respected). */
export function eligibleParents(cats: Category[], kind: Category["kind"], selfId?: string): CategoryNode[] {
    const map = childrenMap(cats);
    const blocked = new Set(selfId ? [selfId, ...descendantIds(cats, selfId, map)] : []);
    const ownHeight = selfId ? subtreeHeight(cats, selfId, map) : 1;
    return flattenTree(buildTree(cats.filter(c => c.kind === kind))).filter(
        n => !n.archived && !blocked.has(n.id) && n.depth + 1 + ownHeight <= MAX_CATEGORY_DEPTH
    );
}

/** Sum a per-category amount map over a category and all its descendants. */
export function rollup(cats: Category[], id: string, amounts: Map<string, number>): number {
    return [id, ...descendantIds(cats, id)].reduce((sum, cid) => sum + (amounts.get(cid) || 0), 0);
}

export const FILTER_UNCATEGORIZED = "__uncategorized__";
export const FILTER_ADMIN_FEE = "__fee__";

export function categoryIdMatches(t: Transaction, filterId: string, categories: Category[]): boolean {
    if (!filterId) return true;
    if (filterId === FILTER_UNCATEGORIZED) {
        const nonFeeSplits = t.splits?.filter(s => s.role !== "fee") || [];
        if (nonFeeSplits.length > 0) return nonFeeSplits.some(s => !s.category_id);
        return !t.category_id && t.kind !== "transfer";
    }
    if (filterId === FILTER_ADMIN_FEE) {
        return Boolean(t.splits?.some(s => s.role === "fee") || (t.kind === "transfer" && (t.fee || 0) > 0));
    }
    const allowedIds = new Set([filterId, ...descendantIds(categories, filterId)]);
    if (t.splits?.length) {
        return t.splits.some(s => s.role !== "fee" && !!s.category_id && allowedIds.has(s.category_id));
    }
    return !!t.category_id && allowedIds.has(t.category_id);
}

export function categoryFilterLabel(filterId: string, categories: Category[]): string {
    if (filterId === FILTER_UNCATEGORIZED) return "Belum dikategorikan";
    if (filterId === FILTER_ADMIN_FEE) return "Biaya admin";
    return categories.find(c => c.id === filterId)?.name || filterId;
}
