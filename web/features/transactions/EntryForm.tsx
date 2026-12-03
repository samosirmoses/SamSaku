"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ErrorNote } from "../../components/ui";
import { del, get, isNetworkOfflineError, post, postWithHeaders, put } from "../../lib/api";
import { type Data, type Transaction, generateUUID, money, parseDigits, today } from "../../lib/domain";
import { EntryAdvancedSection } from "./EntryAdvancedSection";
import { EntryAmountBox } from "./EntryAmountBox";
import { EntryDescriptionField } from "./EntryDescriptionField";
import { EntryFormFooter } from "./EntryFormFooter";
import { EntryHeaderControls } from "./EntryHeaderControls";
import { EntryNumpad } from "./EntryNumpad";
import { EntryQuickTextBar } from "./EntryQuickTextBar";
import { EntryStandardFields } from "./EntryStandardFields";
import { EntryTransferFields } from "./EntryTransferFields";
import { buildTransactionPayload, computeAfterBalance, extractEditableSplits, resolveEntryDefaults, shiftIsoDays } from "./entryPayload";
import { useEntryCalculator } from "./useEntryCalculator";
import { useReceiptAutoFill } from "./useReceiptAutoFill";
import type { QuickParseResult } from "../../lib/quickParse";

const toErr = (e: unknown) => (e instanceof Error ? e.message : "Gagal menyimpan perubahan.");

type EntryInitial = {
    description?: string; amount?: number; date?: string; kind?: Transaction["kind"];
    account_id?: string; to_account_id?: string; category_id?: string; fee?: number;
};

type EntryFormProps = {
    data: Data;
    onDone: () => void;
    onDeleted?: () => void;
    onSavedKeepOpen?: () => void;
    onQueueOffline?: (id: string, payload: Record<string, unknown>) => Promise<void>;
    tx?: Transaction | null;
    autoScan?: boolean;
    initialFile?: File | null;
    submitPath?: string;
    wrap?: (t: Record<string, unknown>) => unknown;
    initial?: EntryInitial;
};

export function EntryForm({
    data, onDone, onDeleted, onSavedKeepOpen, onQueueOffline, tx, autoScan = false, initialFile, submitPath, wrap, initial = {},
}: EntryFormProps) {
    const { defaultAccId, secondAccId } = resolveEntryDefaults(data, tx, initial);

    const [kind, setKind] = useState<Transaction["kind"]>(tx?.kind || initial.kind || "expense");
    const [amount, setAmount] = useState<string>(tx?.amount != null ? String(tx.amount) : initial.amount != null ? String(initial.amount) : "");
    const [txDate, setTxDate] = useState<string>(tx?.date || initial.date || today());
    const [description, setDescription] = useState<string>(tx?.description || initial.description || "");
    const [accountId, setAccountId] = useState<string>(defaultAccId);
    const [toAccountId, setToAccountId] = useState<string>(secondAccId);
    const [fee, setFee] = useState<string>(tx?.fee != null ? String(tx.fee) : initial.fee != null ? String(initial.fee) : "0");
    const [originalId, setOriginalId] = useState<string>(tx?.original_id || "");

    const { nonFeeSplits, hasMultiSplits, hasComplexSplits } = extractEditableSplits(tx);
    const [split, setSplit] = useState(hasMultiSplits);
    const [catId, setCatId] = useState<string>(tx?.category_id || (hasMultiSplits ? nonFeeSplits[0]?.category_id || "" : "") || initial.category_id || "");
    const [userPickedCat, setUserPickedCat] = useState<boolean>(!!(tx?.category_id || initial.category_id));
    const [autoSuggestedCat, setAutoSuggestedCat] = useState<boolean>(false);
    const [splitAmount, setSplitAmount] = useState<string>(hasMultiSplits && nonFeeSplits[0] ? String(nonFeeSplits[0].amount) : "");
    const [splitCatId, setSplitCatId] = useState<string>(hasMultiSplits && nonFeeSplits[1] ? nonFeeSplits[1].category_id || "" : "");
    const [showAdvanced, setShowAdvanced] = useState<boolean>(hasMultiSplits || (tx?.kind || initial.kind) === "refund");
    const [categories, setCategories] = useState(data.categories);
    const [expenses, setExpenses] = useState(data.transactions.filter(t => t.kind === "expense" && t.id !== tx?.id));
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [savedFlash, setSavedFlash] = useState<string>("");
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [quickTextOpen, setQuickTextOpen] = useState(false);

    const amountInputRef = useRef<HTMLInputElement>(null);
    const sourceRef = useRef("");
    const keepOpenAfterSubmit = useRef(false);

    const { numpadOpen, setNumpadOpen, calcState, calcExpr, handleNumpadKey, commitBeforeSubmit } = useEntryCalculator({
        amount, autoOpenMobile: !tx && !autoScan && !submitPath, amountInputRef, onAmountChange: setAmount,
    });

    const { scanning, usedScan, scanInfo, receiptPreviewUrl, amountOptions, fileInputRef, handleReceiptFile, resetScan } =
        useReceiptAutoFill({
            accounts: data.accounts, categories, transactions: data.transactions, categoryHints: data.category_hints || [],
            accountId, toAccountId, initialFile,
            onDetectedKind: setKind, onAmount: setAmount, onDate: setTxDate, onDescription: setDescription,
            onAccountId: setAccountId, onToAccountId: setToAccountId, onFee: setFee,
            onSplitOff: () => setSplit(false),
            onCategorySuggested: id => { setCatId(id); setAutoSuggestedCat(!!id); },
            onError: msg => { setError(msg); setSavedFlash(""); },
        });

    useEffect(() => { setCategories(data.categories); }, [data.categories]);

    useEffect(() => {
        let active = true;
        if (kind === "refund") {
            get<Transaction[]>("/transactions?kind=expense&limit=200")
                .then(rows => { if (active) setExpenses(rows.filter(t => t.kind === "expense" && t.id !== tx?.id)); })
                .catch(() => {});
        }
        return () => { active = false; };
    }, [kind, tx?.id]);

    const cats = categories.filter(c => !c.archived && c.kind === (kind === "income" ? "income" : "expense"));

    function applyQuickParse(parsed: QuickParseResult) {
        setKind(parsed.kind);
        setAmount(String(parsed.amount));
        setTxDate(parsed.date);
        setDescription(parsed.description);
        if (parsed.accountId) setAccountId(parsed.accountId);
        if (parsed.kind === "transfer") {
            setSplit(false);
            if (parsed.toAccountId) setToAccountId(parsed.toAccountId);
            setFee(String(parsed.fee || 0));
            setCatId("");
            setUserPickedCat(false);
            setAutoSuggestedCat(false);
        } else {
            setFee("0");
            if (parsed.categoryId) {
                setCatId(parsed.categoryId);
                setUserPickedCat(false);
                setAutoSuggestedCat(true);
            }
        }
        setQuickTextOpen(false);
        setError("");
    }

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        commitBeforeSubmit();
        const wantKeepOpen = keepOpenAfterSubmit.current;
        keepOpenAfterSubmit.current = false;
        if (!sourceRef.current) sourceRef.current = generateUUID();

        const built = buildTransactionPayload({
            isEdit: !!tx, submitPath, sourceRef: sourceRef.current, kind, txDate, description,
            accountId, toAccountId, amount, fee, catId, split, splitAmount, splitCatId, originalId,
            learnMerchant: usedScan && userPickedCat,
            preservedSplits: hasComplexSplits ? nonFeeSplits : undefined,
        });
        if ("error" in built) {
            setError(built.error);
            if (built.focusAmount) amountInputRef.current?.focus();
            return;
        }
        setError("");
        setSavedFlash("");
        setBusy(true);
        try {
            let queuedOffline = false;
            if (tx) {
                await put("/transactions/" + tx.id, built.payload);
            } else if (!submitPath && !wrap) {
                try {
                    await postWithHeaders("/transactions", built.payload, { "Idempotency-Key": sourceRef.current });
                } catch (netErr) {
                    if (isNetworkOfflineError(netErr) && onQueueOffline) {
                        await onQueueOffline(sourceRef.current, built.payload);
                        queuedOffline = true;
                    } else {
                        throw netErr;
                    }
                }
            } else {
                await post(submitPath || "/transactions", wrap ? wrap(built.payload) : built.payload);
            }

            if (wantKeepOpen && !tx && !submitPath) {
                sourceRef.current = generateUUID();
                setAmount(""); setDescription(""); setFee("0"); setSplit(false); setSplitAmount(""); setSplitCatId("");
                resetScan(); setUserPickedCat(false); setAutoSuggestedCat(false);
                setSavedFlash(
                    queuedOffline
                        ? `Disimpan offline/Pending (${money(built.numAmount)}). Lanjut catat transaksi berikutnya!`
                        : `Tersimpan (${money(built.numAmount)}). Lanjut catat transaksi berikutnya!`
                );
                if (!queuedOffline) onSavedKeepOpen?.();
                setTimeout(() => amountInputRef.current?.focus(), 30);
            } else {
                onDone();
            }
        } catch (err) {
            setError(toErr(err));
        } finally {
            setBusy(false);
        }
    }

    async function removeTx() {
        if (!tx) return;
        setBusy(true);
        setError("");
        try {
            await del("/transactions/" + tx.id);
            if (onDeleted) onDeleted();
            else onDone();
        } catch (err) {
            setError(toErr(err));
        } finally {
            setBusy(false);
        }
    }

    if (!data.accounts.length) return <p className="empty">Buat dompet di Master data terlebih dahulu.</p>;

    const numAmount = parseDigits(amount);
    const numFee = parseDigits(fee);
    const todayIso = today();
    const yesterdayIso = shiftIsoDays(todayIso, -1);
    const activeAccountAfterBalance = computeAfterBalance(data.accounts.find(a => a.id === accountId), kind, numAmount, numFee, tx);

    return (
        <form className="form quick-entry-form" onSubmit={submit}>
            <EntryHeaderControls
                isEdit={!!tx}
                autoScan={autoScan}
                kind={kind}
                txDate={txDate}
                todayIso={todayIso}
                yesterdayIso={yesterdayIso}
                busy={busy}
                scanning={scanning}
                scanInfo={scanInfo}
                savedFlash={savedFlash}
                receiptPreviewUrl={receiptPreviewUrl}
                fileInputRef={fileInputRef}
                categories={categories}
                catId={catId}
                canQuickText={!tx && !submitPath}
                quickTextOpen={quickTextOpen}
                onToggleQuickText={() => {
                    setQuickTextOpen(v => {
                        if (!v) setNumpadOpen(false);
                        return !v;
                    });
                }}
                onKindChange={next => {
                    setKind(next);
                    if (next === "transfer") setSplit(false);
                }}
                onClearOriginalId={() => setOriginalId("")}
                onResetCategoryIfInvalid={() => {
                    setCatId("");
                    setUserPickedCat(false);
                    setAutoSuggestedCat(false);
                }}
                onDateChange={setTxDate}
                onReceiptFile={handleReceiptFile}
            />

            {quickTextOpen && !tx && !submitPath && (
                <EntryQuickTextBar
                    accounts={data.accounts}
                    categories={categories}
                    transactions={data.transactions}
                    categoryHints={data.category_hints || []}
                    defaultAccountId={data.settings?.default_account_id}
                    todayIso={todayIso}
                    onApply={applyQuickParse}
                    onClose={() => setQuickTextOpen(false)}
                />
            )}

            <EntryAmountBox
                kind={kind}
                amount={amount}
                numAmount={numAmount}
                amountOptions={amountOptions}
                amountInputRef={amountInputRef}
                numpadOpen={numpadOpen}
                calcExpr={calcExpr}
                onToggleNumpad={() => {
                    setNumpadOpen(prev => {
                        const next = !prev;
                        if (next) setQuickTextOpen(false);
                        else setTimeout(() => amountInputRef.current?.focus(), 30);
                        return next;
                    });
                }}
                onAmountChange={setAmount}
            />

            {kind === "transfer" ? (
                <EntryTransferFields
                    accounts={data.accounts}
                    accountId={accountId}
                    toAccountId={toAccountId}
                    fee={fee}
                    numAmount={numAmount}
                    numFee={numFee}
                    editingTx={tx}
                    onAccountId={setAccountId}
                    onToAccountId={setToAccountId}
                    onFee={setFee}
                />
            ) : (
                <EntryStandardFields
                    kind={kind}
                    accounts={data.accounts}
                    categories={categories}
                    transactions={data.transactions}
                    expenses={expenses}
                    accountId={accountId}
                    catId={catId}
                    originalId={originalId}
                    autoSuggestedCat={autoSuggestedCat}
                    userPickedCat={userPickedCat}
                    busy={busy}
                    activeAccountAfterBalance={activeAccountAfterBalance}
                    onOriginalIdChange={setOriginalId}
                    onAccountIdChange={setAccountId}
                    onCategoryChange={(nextId, manual) => {
                        setCatId(nextId);
                        if (manual) {
                            setUserPickedCat(!!nextId);
                            setAutoSuggestedCat(false);
                        }
                    }}
                    onCategoryCreated={created => {
                        setCategories(prev => [...prev, created]);
                        setUserPickedCat(true);
                        setAutoSuggestedCat(false);
                    }}
                    onError={setError}
                />
            )}

            <EntryDescriptionField
                kind={kind}
                description={description}
                userPickedCat={userPickedCat}
                categories={categories}
                transactions={data.transactions}
                categoryHints={data.category_hints || []}
                onFocus={() => setNumpadOpen(false)}
                onDescriptionChange={setDescription}
                onAutoCategory={guessed => {
                    setCatId(guessed);
                    setAutoSuggestedCat(true);
                }}
            />

            {kind !== "transfer" && kind !== "refund" && (
                <EntryAdvancedSection
                    showAdvanced={showAdvanced}
                    onToggleAdvanced={() => setShowAdvanced(v => !v)}
                    split={split}
                    onSplitChange={setSplit}
                    splitAmount={splitAmount}
                    onSplitAmountChange={setSplitAmount}
                    splitCatId={splitCatId}
                    onSplitCatIdChange={setSplitCatId}
                    catId={catId}
                    cats={cats}
                    canRefund={!tx && !submitPath}
                    onSwitchToRefund={() => {
                        setSplit(false);
                        setKind("refund");
                    }}
                />
            )}

            {numpadOpen && (
                <EntryNumpad state={calcState} onKey={handleNumpadKey} onDone={() => setNumpadOpen(false)} />
            )}

            <ErrorNote message={error} />

            <EntryFormFooter
                isEdit={!!tx}
                kind={kind}
                numAmount={numAmount}
                txAmount={tx?.amount}
                busy={busy}
                scanning={scanning}
                canKeepOpen={!tx && !submitPath && !!onSavedKeepOpen}
                confirmDelete={confirmDelete}
                onKeepOpenClick={() => {
                    keepOpenAfterSubmit.current = true;
                }}
                onRequestDelete={() => setConfirmDelete(true)}
                onCancelDelete={() => setConfirmDelete(false)}
                onConfirmDelete={removeTx}
            />
        </form>
    );
}
