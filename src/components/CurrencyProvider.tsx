"use client";

import { createContext, useContext } from "react";
import type { CurrencyCode } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";

const BusinessCurrency = createContext<CurrencyCode | null>(null);

/** Wraps every signed-in page (src/app/(app)/layout.tsx) so browser-side components know which currency this business's amounts are in. */
export function CurrencyProvider({ currency, children }: { currency: CurrencyCode; children: React.ReactNode }) {
  return <BusinessCurrency.Provider value={currency}>{children}</BusinessCurrency.Provider>;
}

export function useCurrency(): CurrencyCode {
  const currency = useContext(BusinessCurrency);
  if (!currency) throw new Error("useCurrency outside CurrencyProvider");
  return currency;
}

/** One amount in the business's own currency — for components used by both server and browser code. */
export function Money({ amount }: { amount: number }) {
  return <>{formatMoney(amount, useCurrency())}</>;
}
