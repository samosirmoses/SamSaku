import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

// `npm test` executes compiled JS inside `web/.test-dist/tests/`.
const WEB_ROOT = path.resolve(__dirname, "../..");

function readWeb(relPath: string): string {
    return fs.readFileSync(path.join(WEB_ROOT, relPath), "utf8");
}

function collectSourceFiles(dirs: string[], exts: Set<string>): string[] {
    const out: string[] = [];
    for (const dir of dirs) {
        const absDir = path.join(WEB_ROOT, dir);
        if (!fs.existsSync(absDir)) continue;
        const stack = [absDir];
        while (stack.length > 0) {
            const cur = stack.pop()!;
            for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
                const full = path.join(cur, entry.name);
                if (entry.isDirectory()) {
                    stack.push(full);
                } else if (exts.has(path.extname(entry.name))) {
                    out.push(path.relative(WEB_ROOT, full).replace(/\\/g, "/"));
                }
            }
        }
    }
    return out;
}

function extractMediaBlocks(css: string, mediaQueryPattern: RegExp): string[] {
    const blocks: string[] = [];
    const re = new RegExp(mediaQueryPattern.source, "g");
    let match: RegExpExecArray | null;
    while ((match = re.exec(css)) !== null) {
        const openIdx = css.indexOf("{", match.index);
        if (openIdx === -1) continue;
        let depth = 0;
        for (let i = openIdx; i < css.length; i++) {
            if (css[i] === "{") depth++;
            else if (css[i] === "}") {
                depth--;
                if (depth === 0) {
                    blocks.push(css.slice(openIdx + 1, i));
                    break;
                }
            }
        }
    }
    return blocks;
}

function extractCssRuleBody(css: string, selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = css.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
    return m ? m[1] : "";
}

describe("SamSaku Web UI/UX production polish contracts (R1–R5)", () => {
    it("resolves web/ root accurately", () => {
        assert.ok(fs.existsSync(path.join(WEB_ROOT, "package.json")));
    });

    it("R1: dead v3 entry files do not exist and are not imported anywhere in web/", () => {
        const deadNames = [
            "EntryHeaderControls",
            "EntryAmountBox",
            "EntryStandardFields",
            "CategoryPicker",
        ];
        for (const name of deadNames) {
            const abs = path.join(WEB_ROOT, "features/transactions", `${name}.tsx`);
            assert.equal(fs.existsSync(abs), false, `Dead v3 file should be deleted: ${name}.tsx`);
        }

        const sourceFiles = collectSourceFiles(
            ["app", "components", "features", "hooks", "lib"],
            new Set([".ts", ".tsx"]),
        );
        for (const rel of sourceFiles) {
            const content = readWeb(rel);
            for (const name of deadNames) {
                assert.equal(
                    new RegExp(`\\b${name}\\b`).test(content),
                    false,
                    `Dead v3 reference ${name} found in ${rel}`,
                );
            }
        }
    });

    it("R1: EntryForm exposes txDate outside kind !== 'transfer' guard and useReceiptAutoFill handles autoScan", () => {
        const entryForm = readWeb("features/transactions/EntryForm.tsx");
        assert.match(entryForm, /type="date"\s+value=\{txDate\}/);
        // Ensure the date pill is not wrapped inside a `kind !== "transfer"` conditional block.
        assert.equal(
            /kind\s*!==\s*"transfer"[\s\S]{0,400}type="date"\s+value=\{txDate\}/.test(entryForm),
            false,
            "Transfer mode must not hide the txDate input inside kind !== 'transfer'",
        );

        const hook = readWeb("features/transactions/useReceiptAutoFill.ts");
        assert.match(hook, /autoScan\s*[?:=]/);
        assert.match(hook, /triggerPicker/);
        assert.match(hook, /fileInputRef\.current\?\.click\(\)/);
    });

    it("R2: .bridge-stat-btn in health.css preserves .bridge-stat background and padding", () => {
        const healthCss = readWeb("styles/health.css");
        const btnBody = extractCssRuleBody(healthCss, ".bridge-stat-btn");
        assert.ok(btnBody.length > 0, ".bridge-stat-btn rule must exist in health.css");
        assert.equal(/background\s*:\s*transparent/i.test(btnBody), false);
        assert.equal(/padding\s*:\s*0\b/i.test(btnBody), false);

        const combinedBody = extractCssRuleBody(healthCss, ".bridge-stat.bridge-stat-btn");
        assert.match(combinedBody, /background\s*:\s*var\(--paper-subtle\)/);
        assert.match(combinedBody, /padding\s*:\s*14px\s+16px/);
    });

    it("R3: zero window.confirm() calls in GoalsPanel, ValuationModal, SchemeManageTab, MerchantRulesPanel", () => {
        const targets = [
            "features/budgets/GoalsPanel.tsx",
            "features/budgets/GoalDetailSheet.tsx",
            "features/assets/ValuationModal.tsx",
            "features/budgets/SchemeManageTab.tsx",
            "features/masters/MerchantRulesPanel.tsx",
        ];
        for (const rel of targets) {
            const src = readWeb(rel);
            assert.equal(/window\.confirm\s*\(/.test(src), false, `window.confirm found in ${rel}`);
        }
    });

    it("R3: balance privacy masking (fmtBalance) and shortDate formatting applied in GoalsPanel, WealthView, AccountsSection", () => {
        const goals = readWeb("features/budgets/GoalsPanel.tsx");
        assert.match(goals, /usePrivacy/);
        assert.match(goals, /fmtBalance\(g\.reserved\)/);
        assert.match(goals, /fmtBalance\(al\.amount\)/);
        assert.match(goals, /shortDate\(g\.target_date\)/);
        assert.equal(/\bmoney\(g\.reserved\)/.test(goals), false);
        assert.equal(/\bmoney\(al\.amount\)/.test(goals), false);

        const goalSheet = readWeb("features/budgets/GoalDetailSheet.tsx");
        assert.match(goalSheet, /fmtBalance\(goal\.reserved\)/);
        assert.match(goalSheet, /fmtBalance\(al\.amount\)/);
        assert.match(goalSheet, /fmtBalance\(remaining\)/);
        assert.equal(/\bmoney\(remaining\)/.test(goalSheet), false);

        const goalAction = readWeb("features/budgets/GoalActionModal.tsx");
        assert.match(goalAction, /usePrivacy/);
        assert.match(goalAction, /fmtBalance\(al\.amount\)/);
        assert.match(goalAction, /fmtBalance\(selectedAvailable\)/);
        assert.match(goalAction, /fmtBalance\(a\.free_balance/);
        assert.equal(/\bmoney\(al\.amount\)/.test(goalAction), false);
        assert.equal(/\bmoney\(selectedAvailable\)/.test(goalAction), false);
        assert.equal(/\bmoney\([^)]*free_balance/.test(goalAction), false);

        const wealth = readWeb("features/wealth/WealthView.tsx");
        assert.match(wealth, /fmtBalance\(wealth\.reserved_balance\)/);
        assert.equal(/\bmoney\(wealth\.reserved_balance\)/.test(wealth), false);

        const accounts = readWeb("features/dashboard/AccountsSection.tsx");
        assert.match(accounts, /fmtBalance\(a\.reserved\)/);
        assert.equal(/\bmoney\(a\.reserved\)/.test(accounts), false);
        assert.match(accounts, /\bdetailAccountId\b/);
        assert.equal(/useState<Account\s*\|\s*null>/.test(accounts), false);
        assert.match(
            accounts,
            /className=["'][^"']*\bwvc-balance-col\b[^"']*["'][\s\S]*?<strong className="wvc-balance">/,
        );
    });

    it("R4: WealthView, AssetsPage, SavingsPage, BillsPage, and DashboardView use heroAmountClass", () => {
        const heroFiles = [
            "features/wealth/WealthView.tsx",
            "features/assets/AssetsPage.tsx",
            "features/savings/SavingsPage.tsx",
            "features/bills/BillsPage.tsx",
            "features/dashboard/DashboardView.tsx",
        ];
        for (const rel of heroFiles) {
            const src = readWeb(rel);
            assert.match(src, /\bheroAmountClass\b/, `${rel} must import and apply heroAmountClass`);
            assert.match(src, /<h2\s+className=\{[^}]*heroAmountClass|<h2\s+className=\{heroSizeClass\}/);
        }
    });

    it("R5: zero inline style= attributes in EntryForm.tsx and CategoryGridSheet.tsx", () => {
        for (const rel of [
            "features/transactions/EntryForm.tsx",
            "features/transactions/CategoryGridSheet.tsx",
        ]) {
            const src = readWeb(rel);
            assert.equal(/\bstyle\s*=/.test(src), false, `Inline style= found in ${rel}`);
        }
    });

    it("R5: zero Tailwind Slate colors, hardcoded hexes, or undefined CSS vars in base.css, components.css, pages.css", () => {
        const forbiddenPatterns: [string, RegExp][] = [
            ["Slate hex #cbd5e1", /#cbd5e1/i],
            ["Slate RGB 148, 163, 184", /148,\s*163,\s*184/],
            ["Slate RGB 15, 23, 42", /15,\s*23,\s*42/],
            ["Dark Slate RGB 9, 13, 22", /9,\s*13,\s*22/],
            ["Undefined var(--border)", /var\(--border\)/],
            ["Undefined var(--surface-muted)", /var\(--surface-muted\)/],
            ["Undefined var(--surface-hover)", /var\(--surface-hover\)/],
            ["Hardcoded hex color", /#[0-9a-fA-F]{3,8}\b/],
        ];
        for (const rel of ["styles/base.css", "styles/components.css", "styles/pages.css"]) {
            const css = readWeb(rel);
            for (const [label, re] of forbiddenPatterns) {
                assert.equal(re.test(css), false, `${label} found in ${rel}`);
            }
        }
    });

    it("R5: mobile @media (max-width: 768px) >= 44px touch targets exist for all 5 controls", () => {
        const cases: [string, string][] = [
            ["styles/components.css", ".privacy-toggle-inline"],
            ["styles/components.css", ".icon-btn.sm-icon"],
            ["styles/components.css", ".btn.sm"],
            ["styles/entry.css", ".entry-balance-eye"],
            ["styles/v4.css", ".profile-avatar-btn"],
        ];
        for (const [cssRel, selector] of cases) {
            const css = readWeb(cssRel);
            const mobileBlocks = extractMediaBlocks(css, /@media\s*\(max-width:\s*768px\)/);
            assert.ok(mobileBlocks.length > 0, `Expected @media (max-width: 768px) in ${cssRel}`);
            const ruleBody = mobileBlocks.map(b => extractCssRuleBody(b, selector)).find(Boolean) || "";
            assert.ok(ruleBody.length > 0, `Missing mobile rule for ${selector} in ${cssRel}`);
            assert.match(ruleBody, /min-height\s*:\s*44px/, `${selector} must have min-height: 44px on mobile`);
            if (selector !== ".btn.sm") {
                assert.match(ruleBody, /min-width\s*:\s*44px/, `${selector} must have min-width: 44px on mobile`);
            }
        }
    });

    it("R5: v4.css keeps .tx-search-filter-row .search inline under @media (max-width: 640px)", () => {
        const v4Css = readWeb("styles/v4.css");
        const mobile640Blocks = extractMediaBlocks(v4Css, /@media\s*\(max-width:\s*640px\)/);
        assert.ok(mobile640Blocks.length > 0, "Expected @media (max-width: 640px) in styles/v4.css");
        const searchBody = mobile640Blocks.map(b => extractCssRuleBody(b, ".tx-search-filter-row .search")).find(Boolean) || "";
        assert.ok(searchBody.length > 0, "Expected .tx-search-filter-row .search rule under @media (max-width: 640px)");
        assert.equal(/flex\s*:\s*1\s+1\s+100%/.test(searchBody), false, ".tx-search-filter-row .search must not use flex: 1 1 100%");
        assert.equal(/(?:^|;|\s)width\s*:\s*100%/.test(searchBody), false, ".tx-search-filter-row .search must not force width: 100%");
    });

    it("R5: all 7 empty-state files use EmptyState instead of .empty-hint-box or <p className='empty'>", () => {
        const emptyFiles = [
            "features/transactions/DailyLedgerView.tsx",
            "features/transactions/CalendarLedgerView.tsx",
            "features/budgets/BudgetsPage.tsx",
            "features/bills/BillsPage.tsx",
            "features/assets/AssetsPage.tsx",
            "features/budgets/GoalsPanel.tsx",
            "features/dashboard/AccountsSection.tsx",
        ];
        for (const rel of emptyFiles) {
            const src = readWeb(rel);
            assert.match(src, /\bEmptyState\b/, `${rel} must import/use EmptyState`);
            assert.match(src, /<EmptyState\b/, `${rel} must render <EmptyState>`);
            assert.equal(/empty-hint-box/.test(src), false, `${rel} must not use .empty-hint-box`);
            assert.equal(/<p\s+className=["']empty["']/.test(src), false, `${rel} must not use <p className="empty">`);
        }
    });

    it("Architecture: all M1–M4 touched and new TSX files remain strictly < 400 lines", () => {
        const tsxFiles = [
            "features/transactions/EntryForm.tsx",
            "features/transactions/EntryTransferFields.tsx",
            "features/transactions/EntryReceiptCard.tsx",
            "features/transactions/CategoryGridSheet.tsx",
            "components/layout/MobileNav.tsx",
            "components/layout/AppDialogs.tsx",
            "features/dashboard/DashboardView.tsx",
            "features/wealth/WealthView.tsx",
            "features/assets/AssetsPage.tsx",
            "features/savings/SavingsPage.tsx",
            "features/bills/BillsPage.tsx",
            "features/dashboard/AccountsSection.tsx",
            "features/dashboard/AccountDetailSheet.tsx",
            "features/budgets/GoalsPanel.tsx",
            "features/budgets/GoalDetailSheet.tsx",
            "features/assets/ValuationModal.tsx",
            "features/budgets/SchemeManageTab.tsx",
            "features/masters/MerchantRulesPanel.tsx",
            "features/budgets/BudgetsPage.tsx",
            "features/transactions/DailyLedgerView.tsx",
            "features/transactions/CalendarLedgerView.tsx",
            "features/transactions/TransactionsToolbar.tsx",
        ];
        for (const rel of tsxFiles) {
            const lines = readWeb(rel).split(/\r?\n/).length;
            assert.ok(lines < 400, `${rel} has ${lines} lines (must be < 400)`);
        }
    });
});
