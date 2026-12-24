"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attachAccount, createClient, newConnectionKey, removeClient, saveAccess, setOnlyListed, updateClient, type AccessChange } from "@/lib/clientAccess";
import { CLIENT_SYSTEMS, clientSystem } from "@/lib/clientSystems";
import { setOneLogin } from "@/lib/oneLogin";
import { requirePlatformSuperadmin } from "@/lib/platformAdmin";

type Result = { error?: string };
const refresh = () => revalidatePath("/platform-admin", "layout");

const optional = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const details = z.object({
  name: z.string().trim().min(1, "Write the client's name.").max(120),
  contactName: optional(120),
  email: z.union([z.literal("").transform(() => null), z.string().trim().email("That email address doesn't look right.").max(190)]),
  phone: optional(40),
  notes: optional(2000),
});
const readDetails = (data: FormData) => details.safeParse(Object.fromEntries(["name", "contactName", "email", "phone", "notes"].map((k) => [k, String(data.get(k) ?? "").trim()])));

export async function addClient(data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const read = readDetails(data);
  if (!read.success) return { error: read.error.issues[0].message };
  const { id } = await createClient(read.data);
  refresh();
  redirect(`/platform-admin/clients/${id}`);
}

export async function editClient(id: string, data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  const read = readDetails(data);
  if (!read.success) return { error: read.error.issues[0].message };
  await updateClient(id, read.data);
  refresh();
  return {};
}

export async function deleteClient(id: string): Promise<Result> {
  await requirePlatformSuperadmin();
  const result = await removeClient(id);
  if (result.error) return result;
  refresh();
  redirect("/platform-admin/clients");
}

export async function saveClientAccess(id: string, hasBusiness: boolean, data: FormData): Promise<Result> {
  const session = await requirePlatformSuperadmin();
  const changes: AccessChange[] = CLIENT_SYSTEMS.map(({ key }) => ({ system: key, allowed: data.get(`use:${key}`) === "on", account: String(data.get(`account:${key}`) ?? "") }));
  const result = await saveAccess(id, hasBusiness ? data.get("use:gemlog-os") === "on" : null, changes, session.email);
  refresh();
  return result;
}

export async function putOnList(accessId: string, data: FormData): Promise<Result> {
  const session = await requirePlatformSuperadmin();
  const { error } = await attachAccount(accessId, String(data.get("clientId") ?? "") || null, session.email);
  refresh();
  return { error };
}

export async function makeConnectionKey(system: string): Promise<{ key?: string; error?: string }> {
  const session = await requirePlatformSuperadmin();
  if (!clientSystem(system)) return { error: "That system isn't in the list." };
  const key = await newConnectionKey(system, session.email);
  refresh();
  return { key };
}

export async function saveOnlyListed(system: string, data: FormData): Promise<Result> {
  await requirePlatformSuperadmin();
  await setOnlyListed(system, data.get("onlyListed") === "on");
  refresh();
  return {};
}

export async function saveOneLogin(system: string, data: FormData): Promise<Result> {
  const session = await requirePlatformSuperadmin();
  const result = await setOneLogin(session, system, data.get("oneLogin") === "on");
  refresh();
  return result;
}
