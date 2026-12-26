"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { createSale, scanOrder, reviewWhatsAppOrder, type ScanOrderResult } from "@/app/(app)/sales/actions";
import { useCurrency } from "@/components/CurrencyProvider";
import { RateField, type KnownRates } from "@/components/RateField";
import { CURRENCY_CODES, CURRENCY_NAMES, isUsableRate, roundMoney, type CurrencyCode, type Price } from "@/lib/currency";
import { ownPriceIn, saleMoney } from "@/lib/saleMoney";
import { formatMoney } from "@/lib/utils";

type InventoryOption = {
  id: string;
  sku: string;
  name: string;
  /** In the books' currency. */
  sellingPrice: number;
  /** What the owner asks, in the currency they set it in. */
  price: Price;
  quantity: number;
  branchId: string;
};

type CustomerOption = { id: string; name: string; branchId: string };
type BranchOption = { id: string; name: string };
type BrandOption = { id: string; name: string };
type TaxRateOption = { id: string; name: string; rate: number };

/** priceEach null = follow the stone's own price; a number = typed for this sale. */
type Line = { inventoryItemId: string; quantity: number; priceEach: number | null };

type MarketOrderForSale = { id: string; number: number; itemId: string; branchId: string; amount: number; currency: CurrencyCode; paid: boolean; buyer: string; phone: string; delivery: string | null };

export function SaleForm({
  inventory,
  customers,
  branches,
  showBranchSelect,
  defaultBranchId,
  brands,
  taxRates,
  whatsappOrderId,
  marketOrder,
  rates,
  ratesFrom,
}: {
  inventory: InventoryOption[];
  customers: CustomerOption[];
  branches: BranchOption[];
  showBranchSelect: boolean;
  defaultBranchId: string;
  brands: BrandOption[];
  taxRates: TaxRateOption[];
  whatsappOrderId?: string;
  /** The invoice for this marketplace order: filled in from it, and still changeable. */
  marketOrder?: MarketOrderForSale;
  rates: KnownRates;
  ratesFrom: string | null;
}) {
  const book = useCurrency();
  const [currency, setCurrency] = useState<CurrencyCode>(marketOrder?.currency ?? book);
  const [rateText, setRateText] = useState(marketOrder && marketOrder.currency !== book && rates[marketOrder.currency] ? String(rates[marketOrder.currency]) : "");
  const [saving, startSaving] = useTransition();
  const [saveError, setSaveError] = useState<string | null>(null);
  const foreign = currency !== book;
  const rate = foreign ? Number(rateText) : 1;
  const [branchId, setBranchId] = useState(marketOrder?.branchId ?? defaultBranchId);
  const [lines, setLines] = useState<Line[]>(marketOrder ? [{ inventoryItemId: marketOrder.itemId, quantity: 1, priceEach: marketOrder.amount }] : []);
  const [customerId, setCustomerId] = useState("");
  const [discount, setDiscount] = useState(0);
  const [taxRateId, setTaxRateId] = useState("");
  const [manualTax, setManualTax] = useState(0);
  const [amountPaid, setAmountPaid] = useState(marketOrder?.paid ? marketOrder.amount : 0);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD" | "BANK_TRANSFER" | "MOBILE_MONEY" | "OTHER">(marketOrder ? "BANK_TRANSFER" : "CASH");
  const [notes, setNotes] = useState(marketOrder ? [`Marketplace order ${marketOrder.number}`, marketOrder.delivery && `delivery ${marketOrder.delivery}, not in this total`].filter(Boolean).join(", ") : "");

  const scanFileRef = useRef<HTMLInputElement>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [scanning, startScan] = useTransition();
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const branchInventory = useMemo(() => inventory.filter((i) => i.branchId === branchId), [inventory, branchId]);
  const branchCustomers = useMemo(() => customers.filter((c) => c.branchId === branchId), [customers, branchId]);

  function applyScanResult(result: ScanOrderResult) {
    if (result.error) {
      setScanError(result.error);
      return;
    }
    if (result.customerId) setCustomerId(result.customerId);
    if (result.lines.length > 0) {
      setLines(
        result.lines
          .filter((l) => l.inventoryItemId)
          .map((l) => ({ inventoryItemId: l.inventoryItemId!, quantity: l.quantity, priceEach: l.priceEach ?? null })),
      );
    }
    if (result.discount != null) setDiscount(result.discount);
    // A scanned order has no concept of a tax rate pick — anything it finds goes to the free-typed field.
    setTaxRateId("");
    if (result.amountPaid != null) setAmountPaid(result.amountPaid);
    if (result.paymentMethod) setPaymentMethod(result.paymentMethod);
    if (result.notes) setNotes(result.notes);

    const notices: string[] = [];
    if (result.customerNameGuess && !result.customerId) {
      notices.push(`Found customer "${result.customerNameGuess}" but no match in your customer list — add them or pick manually.`);
    }
    if (result.unmatchedItems.length > 0) {
      notices.push(`Couldn't match: ${result.unmatchedItems.join(", ")} — add these manually below.`);
    }
    if (notices.length === 0 && result.lines.length > 0) {
      notices.push("Filled in below — check it over before recording the sale.");
    }
    if (notices.length > 0) setScanNotice(notices.join(" "));
  }

  function runScan() {
    setScanError(null);
    setScanNotice(null);
    const fd = new FormData();
    const file = scanFileRef.current?.files?.[0];
    if (file) {
      fd.set("image", file);
    } else if (pasteText.trim()) {
      fd.set("text", pasteText.trim());
    } else {
      setScanError("Add a screenshot or paste some chat text first.");
      return;
    }

    startScan(async () => {
      let result;
      try {
        result = await scanOrder(branchId, fd);
      } catch {
        setScanError("That screenshot was too large or something went wrong — try a smaller image, or paste the chat text instead.");
        return;
      }
      applyScanResult(result);
    });
  }

  function loadWhatsAppOrder() {
    if (!whatsappOrderId) return;
    setScanError(null);
    setScanNotice(null);
    startScan(async () => {
      let result;
      try {
        result = await reviewWhatsAppOrder(whatsappOrderId, branchId);
      } catch {
        setScanError("Couldn't load that WhatsApp order — someone else may have already reviewed it.");
        return;
      }
      applyScanResult(result);
    });
  }

  function ownPrice(inventoryItemId: string, inCurrency: CurrencyCode, atRate: number): number {
    const item = inventory.find((i) => i.id === inventoryItemId);
    return item ? ownPriceIn(item, inCurrency, atRate, book) : 0;
  }
  const pricedLines = lines.map((l) => ({ ...l, priceEach: l.priceEach ?? ownPrice(l.inventoryItemId, currency, rate) }));

  /** Switching currency carries every typed amount over at the two rates; prices nobody typed follow by themselves. */
  function onCurrencyChange(next: CurrencyCode) {
    const nextRate = next === book ? 1 : (rates[next] ?? NaN);
    const factor = rate / nextRate;
    const convert = (n: number) => (Number.isFinite(factor) ? roundMoney(n * factor, next) : 0);
    setLines((prev) => prev.map((l) => (l.priceEach === null ? l : { ...l, priceEach: Number.isFinite(factor) ? convert(l.priceEach) : null })));
    setDiscount(convert(discount));
    setManualTax(convert(manualTax));
    setAmountPaid(convert(amountPaid));
    setCurrency(next);
    setRateText(next === book || !rates[next] ? "" : String(rates[next]));
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaveError(null);
    startSaving(async () => {
      const result = await createSale(data);
      if (result?.error) setSaveError(result.error);
    });
  }

  const selectedTaxRate = taxRates.find((r) => r.id === taxRateId);
  // A picked rate always wins (and is what the server recomputes from —
  // see createSale); the free-typed field only applies when none is picked.
  const { charged, books } = saleMoney({
    lines: pricedLines,
    discount,
    taxPercent: selectedTaxRate ? selectedTaxRate.rate : null,
    tax: manualTax,
    paid: amountPaid,
    currency,
    book,
    rate: isUsableRate(rate) ? rate : 0,
  });

  function onBranchChange(nextBranchId: string) {
    setBranchId(nextBranchId);
    // Items and the selected customer belong to a specific branch — clear
    // them so a branch switch can never submit another branch's selections.
    setLines([]);
    setCustomerId("");
  }

  function addLine() {
    const first = branchInventory.find((i) => !lines.some((l) => l.inventoryItemId === i.id));
    if (!first) return;
    setLines((prev) => [...prev, { inventoryItemId: first.id, quantity: 1, priceEach: null }]);
  }

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  function removeLine(index: number) {
    setLines((prev) => prev.filter((_, i) => i !== index));
  }

  function onItemChange(index: number, inventoryItemId: string) {
    updateLine(index, { inventoryItemId, priceEach: null });
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-5">
      <input type="hidden" name="itemsJson" value={JSON.stringify(pricedLines)} />
      {whatsappOrderId && <input type="hidden" name="whatsappOrderId" value={whatsappOrderId} />}

      {marketOrder ? (
        <div className="rounded-lg border border-brand-300 bg-brand-50/40 p-3 text-sm">
          <input type="hidden" name="marketOrderId" value={marketOrder.id} />
          {!customerId && <input type="hidden" name="newCustomerName" value={marketOrder.buyer} />}
          {!customerId && <input type="hidden" name="newCustomerPhone" value={marketOrder.phone} />}
          <p className="font-medium text-ink-900">Marketplace order {marketOrder.number}</p>
          <p className="mt-1 text-stone-600">
            {marketOrder.buyer} is saved as a customer with this sale. If they are in your customer list already, choose them below.
          </p>
        </div>
      ) : whatsappOrderId ? (
        <div className="rounded-lg border border-dashed border-brand-300 bg-brand-50/40 p-3">
          <p className="mb-2 text-sm font-medium text-ink-900">This order came from WhatsApp</p>
          <p className="mb-2 text-xs text-stone-500">
            Pick the right branch above, then load it — AI will try to match the customer and items against
            that branch&apos;s records and fill in the form below for you to check before recording the sale.
          </p>
          <button type="button" onClick={loadWhatsAppOrder} disabled={scanning} className="btn-primary text-xs">
            {scanning ? "Reading…" : "Load this WhatsApp order"}
          </button>
          {scanError && <p className="mt-2 text-xs text-red-600">{scanError}</p>}
          {scanNotice && !scanError && <p className="mt-2 text-xs text-amber-700">{scanNotice}</p>}
        </div>
      ) : (
        <details className="rounded-lg border border-dashed border-brand-300 bg-brand-50/40 px-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-brand-700">Fill it in from a WhatsApp order</summary>
          <p className="mb-2 text-xs text-stone-500">
            Upload a screenshot of a WhatsApp order, or paste the chat text — AI will try to match the
            customer and items against your records and fill in the form below for you to check.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <input ref={scanFileRef} className="input text-xs" type="file" accept="image/*" />
            <button type="button" onClick={() => setPasteOpen((v) => !v)} className="btn-secondary text-xs">
              {pasteOpen ? "Hide paste box" : "Paste text instead"}
            </button>
            <button type="button" onClick={runScan} disabled={scanning} className="btn-primary text-xs">
              {scanning ? "Reading…" : "Scan"}
            </button>
          </div>

          {pasteOpen && (
            <textarea
              className="input mt-2 text-xs"
              rows={3}
              placeholder="Paste the WhatsApp chat text here…"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
          )}

          {scanError && <p className="mt-2 text-xs text-red-600">{scanError}</p>}
          {scanNotice && !scanError && <p className="mt-2 text-xs text-amber-700">{scanNotice}</p>}
          <div className="h-3" />
        </details>
      )}

      {showBranchSelect ? (
        <div>
          <label className="label">Branch</label>
          <select
            className="input"
            name="branchId"
            value={branchId}
            onChange={(e) => onBranchChange(e.target.value)}
            required
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <input type="hidden" name="branchId" value={defaultBranchId} />
      )}

      <div>
        <label className="label">Customer (optional — leave blank for walk-in)</label>
        <select
          className="input"
          name="customerId"
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
        >
          <option value="">{marketOrder ? `${marketOrder.buyer} (new)` : "Walk-in customer"}</option>
          {branchCustomers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="sale-currency">
            Currency the customer pays in
          </label>
          <select
            id="sale-currency"
            className="input"
            name="currency"
            value={currency}
            onChange={(e) => onCurrencyChange(e.target.value as CurrencyCode)}
          >
            {[book, ...CURRENCY_CODES.filter((c) => c !== book)].map((c) => (
              <option key={c} value={c}>
                {c} — {CURRENCY_NAMES[c]}
              </option>
            ))}
          </select>
          {foreign && <p className="mt-1 text-xs text-stone-500">Every amount below is in {currency}.</p>}
        </div>
        {foreign && (
          <RateField currency={currency} book={book} known={rates[currency]} ratesFrom={ratesFrom} value={rateText} onChange={setRateText} />
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label className="label mb-0">Items</label>
          <button type="button" onClick={addLine} className="btn-secondary text-xs">
            + Add item
          </button>
        </div>

        <div className="space-y-2">
          {pricedLines.map((line, index) => {
            const item = branchInventory.find((i) => i.id === line.inventoryItemId);
            return (
              <div key={index} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <select
                  className="input w-full min-w-0 sm:w-auto sm:flex-1"
                  aria-label="Piece"
                  value={line.inventoryItemId}
                  onChange={(e) => onItemChange(index, e.target.value)}
                >
                  {branchInventory.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.sku} — {i.name} ({i.quantity} in stock)
                    </option>
                  ))}
                </select>
                <input
                  className="input w-20 shrink-0"
                  type="number"
                  aria-label="Quantity"
                  min={1}
                  max={item?.quantity ?? 1}
                  value={line.quantity}
                  onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
                />
                <input
                  className="input min-w-0 flex-1 sm:w-32 sm:flex-none"
                  type="number"
                  aria-label={`Price each in ${currency}`}
                  step="0.01"
                  value={line.priceEach}
                  onChange={(e) => updateLine(index, { priceEach: Number(e.target.value) })}
                />
                <button
                  type="button"
                  onClick={() => removeLine(index)}
                  className="btn-danger shrink-0 text-xs"
                >
                  Remove
                </button>
              </div>
            );
          })}
          {lines.length === 0 && <p className="text-sm text-stone-400">No items added yet.</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Discount</label>
          <input
            className="input"
            name="discount"
            type="number"
            step="0.01"
            value={discount}
            onChange={(e) => setDiscount(Number(e.target.value))}
          />
        </div>
        <div>
          <label className="label">Tax</label>
          {taxRates.length > 0 ? (
            <>
              <select className="input" name="taxRateId" value={taxRateId} onChange={(e) => setTaxRateId(e.target.value)}>
                <option value="">No tax</option>
                {taxRates.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              {selectedTaxRate && <p className="mt-1 text-xs text-stone-500">{formatMoney(charged.tax, currency)}</p>}
            </>
          ) : (
            <input
              className="input"
              name="tax"
              type="number"
              step="0.01"
              value={manualTax}
              onChange={(e) => setManualTax(Number(e.target.value))}
            />
          )}
        </div>
        <div>
          <label className="label">Amount paid now</label>
          <input
            className="input"
            name="amountPaid"
            type="number"
            step="0.01"
            value={amountPaid}
            onChange={(e) => setAmountPaid(Number(e.target.value))}
          />
          {charged.total > 0 && charged.paid !== charged.total && (
            <button type="button" onClick={() => setAmountPaid(charged.total)} className="min-h-[44px] text-xs font-medium text-brand-700 hover:underline">
              Paid in full ({formatMoney(charged.total, currency)})
            </button>
          )}
        </div>
        <div>
          <label className="label">Payment method</label>
          <select
            className="input"
            name="paymentMethod"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
          >
            <option value="CASH">Cash</option>
            <option value="CARD">Card</option>
            <option value="BANK_TRANSFER">Bank transfer</option>
            <option value="MOBILE_MONEY">Mobile money</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
      </div>

      {brands.length > 0 && (
        <div>
          <label className="label">Brand (optional)</label>
          <select className="input" name="brandId" defaultValue="">
            <option value="">No specific brand</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="label">Notes</label>
        <textarea className="input" name="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <p className="border-t border-stone-100 pt-4 text-sm text-stone-600">
        Subtotal: {formatMoney(charged.subtotal, currency)} · Discount: {formatMoney(charged.discount, currency)} · Tax: {formatMoney(charged.tax, currency)}
      </p>

      {/* On a phone the total and the button stay at the foot of the screen, however long the sale is. */}
      <div className="space-y-3 max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-5 max-sm:-mb-5 max-sm:rounded-b-2xl max-sm:border-t max-sm:border-stone-200 max-sm:bg-white max-sm:px-5 max-sm:pb-[max(12px,env(safe-area-inset-bottom))] max-sm:pt-3">
        {saveError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {saveError}
          </p>
        )}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-lg font-semibold leading-tight">Total: {formatMoney(charged.total, currency)}</p>
            {foreign && isUsableRate(rate) && <p className="text-xs text-stone-500">{formatMoney(books.total, book)} in your books</p>}
          </div>
          <button type="submit" className="btn-primary min-h-[44px] shrink-0" disabled={lines.length === 0 || saving}>
            {saving ? "Saving…" : "Record sale"}
          </button>
        </div>
      </div>
    </form>
  );
}
