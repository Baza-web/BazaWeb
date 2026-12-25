/**
 * Covers and logos made for the owner's own shops (public/market/shops). Only
 * for the business that runs the platform: another trader whose shop has the
 * same name never gets them. A logo the owner uploads comes before these.
 * The covers show the shop's logo themselves, so no logo goes on top of one.
 */
const HOUSE = "default-business"; // made by the migration 20261126010000_multi_tenant_business
const PICTURES: Record<string, string> = {
  bazaboutique: "baza-boutique",
  gemboutique: "ceylon-gem-boutique",
  ceylongemboutique: "ceylon-gem-boutique",
  silverboutique: "silver-boutique",
  maisondor: "maison-dor",
  thailankagems: "thailanka-gems",
  gemlogos: "gemlog-os",
};

export type HouseShop = { computer: string; phone: string; logo: string };

export function houseShop(businessId: string, shopName: string): HouseShop | null {
  const key = shopName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (businessId !== HOUSE || !Object.hasOwn(PICTURES, key)) return null;
  const at = `/market/shops/${PICTURES[key]}`;
  return { computer: `${at}-cover-computer.webp`, phone: `${at}-cover-phone.webp`, logo: `${at}-logo.webp` };
}
