"use server";

import { cookies } from "next/headers";
import { isCurrencyCode } from "./currency";
import { VIEWER_CURRENCY_COOKIE } from "./viewerCurrencyCookie";

/** Public on purpose: anyone browsing may pick the currency prices are shown beside. It holds a three-letter code and nothing else. */
export async function setViewerCurrency(formData: FormData) {
  const currency = formData.get("currency");
  if (!isCurrencyCode(currency)) return;
  (await cookies()).set(VIEWER_CURRENCY_COOKIE, currency, {
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
