/**
 * The character of each of the owner's own shops: cover, logo (public/market/shops), colour and what it is for. Only
 * for the business that runs the platform: another trader whose shop has the
 * same name never gets them. A logo the owner uploads comes before these.
 * The covers show the shop's logo themselves, so no logo goes on top of one.
 */
const HOUSE = "default-business"; // made by the migration 20261126010000_multi_tenant_business

/** The business that runs the platform, whose jewellery is known to be sterling silver (src/lib/plating.ts). */
export const isHouse = (businessId: string) => businessId === HOUSE;

type Character = {
  /** Its files in public/market/shops. */
  files: string;
  /** What its cover shows beside the logo, for people who can't see it. Large cut stones when left out. */
  beside?: string;
  /** Its own colour, for the light on its page. Read with dark writing on it. */
  colour: string;
  /** What the shop is for, in the owner's words of 25 Dec 2026. Shops without any have none. */
  line?: string;
  /** Over its pieces, instead of "All pieces". */
  pieces?: string;
  /** Makes pieces to order: buyers see their own name as a necklace. */
  personal?: true;
};
const GEM: Character = { files: "ceylon-gem-boutique", colour: "#35d6dd" };
const SHOPS: Record<string, Character> = {
  bazaboutique: { files: "baza-boutique", beside: "gold rings in a green tray", colour: "#e6bd4f", line: "Ready-made jewellery. Choose it and wear it.", pieces: "Ready-made pieces" },
  gemboutique: GEM,
  ceylongemboutique: GEM,
  silverboutique: { files: "silver-boutique", beside: "a silver name necklace", colour: "#cdd7e4", line: "Personalised jewellery, made for you.", personal: true },
  maisondor: { files: "maison-dor", beside: "a diamond necklace with a large pink stone", colour: "#f2b6c0", line: "Gems and high-end jewellery." },
  thailankagems: { files: "thailanka-gems", colour: "#6c9bff" },
  gemlogos: { files: "gemlog-os", colour: "#6c9bff" },
};

export type HouseShop = Omit<Character, "files" | "beside"> & { beside: string; computer: string; phone: string; logo: string };

export function houseShop(businessId: string, shopName: string): HouseShop | null {
  const key = shopName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (businessId !== HOUSE || !Object.hasOwn(SHOPS, key)) return null;
  const { files, ...character } = SHOPS[key];
  const at = `/market/shops/${files}`;
  return { beside: "large cut stones", ...character, computer: `${at}-cover-computer.webp`, phone: `${at}-cover-phone.webp`, logo: `${at}-logo.webp` };
}
