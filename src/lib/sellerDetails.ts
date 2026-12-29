import type { Prisma } from "@prisma/client";

/**
 * Who is behind a shop on the marketplace. The owner of the shop sends it once;
 * the platform owner reads it on Platform Admin → Shops and only then says yes.
 * Buyers never see it. Copies of ID or company papers are looked at outside the
 * system and not kept here.
 */
export const SELLER_KINDS = { COMPANY: "A registered business", PERSON: "One person, not registered" } as const;
export type SellerKind = keyof typeof SELLER_KINDS;

export type SellerDetails = { sellerKind: SellerKind; sellerLegalName: string; sellerRegNumber: string | null; sellerAddress: string; sellerCountry: string };

const line = (data: FormData, name: string, max: number) => String(data.get(name) ?? "").trim().replace(/[ \t]+/g, " ").slice(0, max);

export function typedSellerDetails(data: FormData): SellerDetails | { error: string; field: string } {
  const kind = String(data.get("sellerKind") ?? "");
  if (kind !== "COMPANY" && kind !== "PERSON") return { error: "Choose one of the two.", field: "sellerKind" };
  const sellerLegalName = line(data, "sellerLegalName", 120);
  if (sellerLegalName.length < 3) return { error: kind === "COMPANY" ? "Write the name as it is registered." : "Write your full name.", field: "sellerLegalName" };
  const sellerRegNumber = line(data, "sellerRegNumber", 60) || null;
  if (kind === "COMPANY" && !sellerRegNumber) return { error: "Write the number of your business registration.", field: "sellerRegNumber" };
  const sellerAddress = line(data, "sellerAddress", 300);
  if (sellerAddress.length < 8) return { error: "Write the whole address: street, number and town.", field: "sellerAddress" };
  const sellerCountry = line(data, "sellerCountry", 60);
  if (sellerCountry.length < 2) return { error: "Write the country.", field: "sellerCountry" };
  return { sellerKind: kind, sellerLegalName, sellerRegNumber, sellerAddress, sellerCountry };
}

/** The shops the platform owner has to look at. A business of the full system waits only once it wants to sell to the public. */
export const WAITING_SHOPS = {
  marketStatus: "WAITING",
  practiceFilledAt: null,
  OR: [{ tools: { has: "shop" } }, { storefrontEnabled: true }, { sellerDetailsAt: { not: null } }],
} satisfies Prisma.BusinessWhereInput;
