"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldFormResult } from "@/components/FieldForm";
import { letIn } from "@/lib/auth";
import { makeShopLogin } from "@/lib/shopInvites";
import { tooMany, visitor } from "@/lib/visitorLimit";

const WAIT = "Too many tries just now. Please try again in an hour.";

const schema = z.object({
  name: z.string().trim().min(2, "Write your name.").max(80),
  email: z.string().trim().toLowerCase().email("Check your email address.").max(200),
  password: z.string().max(200),
});

/** Whoever has the link of a shop makes their own login for it, and is signed in. Whoever was signed in on this device before isn't any more. */
export async function firstLogin(token: string, formData: FormData): Promise<FieldFormResult> {
  // A box people never see; only programs fill it in.
  if (formData.get("website")) return { error: WAIT };
  if (tooMany(`first-login:${await visitor()}`, 20) || tooMany("first-login", 300)) return { error: WAIT };
  const parsed = schema.safeParse(Object.fromEntries(["name", "email", "password"].map((k) => [k, String(formData.get(k) ?? "")])));
  if (!parsed.success) {
    const { message, path } = parsed.error.issues[0];
    return { error: message, field: String(path[0]) };
  }
  const done = await makeShopLogin(String(token), parsed.data);
  if ("error" in done) return done;
  await letIn([done.account]);
  redirect("/my-shop");
}
