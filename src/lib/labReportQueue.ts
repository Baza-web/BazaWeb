import type { Prisma } from "@prisma/client";
import { PUBLIC_ITEM } from "./storefront";

/** For the platform owner: reports on pieces buyers can see, that nobody has looked up at the lab yet. */
export const REPORTS_TO_LOOK_UP = { checkedAt: null, refusedNote: null, inventoryItem: { is: PUBLIC_ITEM } } satisfies Prisma.StoneReportWhereInput;
