import type { ItemVisibility } from "@prisma/client";

/**
 * The three answers to "who can see this item?", worded for shop staff.
 * Shared by the item form, the Marketplace page and the badges so the same
 * choice is never described two different ways. Safe to import anywhere.
 */
export const ITEM_VISIBILITIES: { value: ItemVisibility; label: string; help: string; badge: string }[] = [
  { value: "SHOP", label: "Only my shop", help: "Private. Only your own staff see it.", badge: "bg-stone-100 text-stone-700" },
  { value: "TRADE", label: "Trade", help: "Approved gem dealers can see it. The public can't.", badge: "bg-blue-100 text-blue-800" },
  { value: "PUBLIC", label: "Public", help: "Anyone can see it on your shop page and the marketplace. Approved dealers too.", badge: "bg-green-100 text-green-800" },
];

export function itemVisibility(value: ItemVisibility) {
  return ITEM_VISIBILITIES.find((v) => v.value === value) ?? ITEM_VISIBILITIES[0];
}

export const PRICE_ON_REQUEST = "Price on request";
