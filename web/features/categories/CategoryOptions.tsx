"use client";
import { buildTree, flattenTree } from "../../lib/categoryTree";
import type { Category } from "../../lib/domain";

/** <option> list in tree order with indentation, for any category <select>. */
export function CategoryOptions({
    categories,
    kind,
    includeArchived = false,
}: {
    categories: Category[];
    kind?: Category["kind"];
    includeArchived?: boolean;
}) {
    const nodes = flattenTree(buildTree(categories.filter(c => (!kind || c.kind === kind) && (includeArchived || !c.archived))));
    return (
        <>
            {nodes.map(n => (
                <option key={n.id} value={n.id}>
                    {" ".repeat(n.depth)}
                    {n.depth ? "↳ " : ""}
                    {n.name}
                </option>
            ))}
        </>
    );
}
