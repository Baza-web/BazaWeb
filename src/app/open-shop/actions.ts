"use server";

import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldFormResult } from "@/components/FieldForm";
import { getSession, letIn, toLinkedAccount } from "@/lib/auth";
import { CURRENCY_CODES } from "@/lib/currency";
import { unscopedDb } from "@/lib/db";
import { BusinessSlugTakenError, assertStrongOwnerPassword, provisionBusiness, slugify } from "@/lib/provisioning";
import { isMarketplaceHost } from "@/lib/storefront";
import { tellPlatformOwner } from "@/lib/tellOwner";
import { tooMany, visitor } from "@/lib/visitorLimit";
import { WHATSAPP_HELP, whatsAppDigits } from "@/lib/whatsappNumber";

const LICENCE = { YES: "Yes", NO: "No, or not yet", NOT_NEEDED: "Says it isn't needed where they sell" } as const;
const WAIT = "Too many shops were opened from your network just now. Please try again in an hour.";

const schema = z.object({
  shopName: z.string().trim().min(2, "Write the name of your shop.").max(60),
  ownerName: z.string().trim().min(2, "Write your name.").max(80),
  whatsapp: z.string().max(40).transform((typed, ctx) => whatsAppDigits(typed) ?? (ctx.addIssue({ code: "custom", message: `That number isn't complete. ${WHATSAPP_HELP}` }), z.NEVER)),
  email: z.string().trim().toLowerCase().email("Check your email address.").max(200),
  password: z.string().max(200),
  currency: z.enum(CURRENCY_CODES, { message: "Choose your currency." }),
  licence: z.enum(["YES", "NO", "NOT_NEEDED"], { message: "Choose one of the three answers." }),
  licenceNumber: z.string().trim().max(60),
  honest: z.literal("on", { message: "Tick this to open a shop here." }),
});

/** Opens a free shop and signs its owner in. Buyers see nothing of it until the platform owner approves it (Platform Admin → Shops). */
export async function openShop(formData: FormData): Promise<FieldFormResult> {
  if (!(await isMarketplaceHost())) return { error: "Shops are opened on the marketplace." };
  // A box people never see; only programs fill it in.
  if (formData.get("website")) return { error: WAIT };
  if (await getSession()) return { error: "You are signed in already. Sign out first to open another shop." };

  const parsed = schema.safeParse(Object.fromEntries(["shopName", "ownerName", "whatsapp", "email", "password", "currency", "licence", "licenceNumber", "honest"].map((k) => [k, String(formData.get(k) ?? "")])));
  if (!parsed.success) {
    const { message, path } = parsed.error.issues[0];
    return { error: message, field: String(path[0]) };
  }
  const { shopName, ownerName, whatsapp, email, password, currency, licence, licenceNumber } = parsed.data;
  try {
    assertStrongOwnerPassword(password);
  } catch (err) {
    return { error: (err as Error).message, field: "password" };
  }

  if (tooMany(`open-shop:${await visitor()}`, 8) || tooMany("open-shop", 60)) return { error: WAIT };

  const already = await unscopedDb.staff.findFirst({ where: { email, business: { tools: { equals: ["shop"] } } }, select: { id: true } });
  if (already) return { error: "There is already a shop with this email. Sign in instead.", field: "email" };

  // A name in Thai or Sinhala letters leaves nothing for a web address, so it gets a plain one.
  const latin = slugify(shopName);
  const slug = /[a-z0-9]{2}/i.test(shopName) ? latin : `shop-${crypto.randomBytes(4).toString("hex")}`;

  let made;
  try {
    made = await provisionBusiness({
      businessName: shopName,
      ownerName,
      ownerEmail: email,
      ownerPassword: password,
      branchName: "My shop",
      currency,
      tools: ["shop"],
      freeShop: { slug, whatsappContactNumber: whatsapp, gemLicence: [LICENCE[licence], licence === "YES" ? licenceNumber : ""].filter(Boolean).join(": ") },
    });
  } catch (err) {
    const taken = err instanceof BusinessSlugTakenError || (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002");
    if (!taken) throw err;
    return { error: "Another shop has this name already. Add your town or your own name to it.", field: "shopName" };
  }

  after(() => tellPlatformOwner({ title: "New shop to approve", body: `${shopName} opened a shop on the marketplace.`, link: "/platform-admin/shops" }));
  await letIn([toLinkedAccount({ ...made.owner, business: made.business })]);
  redirect("/my-shop");
}
