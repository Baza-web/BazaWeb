import "server-only";
import { SPIN_FILES } from "./spin";
import { detectFileKind, saveUploadedFile } from "./uploads";

const LARGEST = 1_500_000;

/** What SpinField sends. Null: nothing about it changes. */
export async function spinFrom(form: FormData): Promise<{ spinFiles: string[]; spinFull: boolean } | { error: string } | null> {
  const what = form.get("spin");
  if (what === "none") return { spinFiles: [], spinFull: false };
  if (what !== "new") return null;
  const files = form.getAll("spinFiles").filter((f): f is File => f instanceof File && f.size > 0);
  const problem = { error: "The turning view couldn't be saved. Take it out, or make it again." };
  if (files.length !== SPIN_FILES || files.some((f) => f.size > LARGEST)) return problem;
  for (const f of files) if (![".webp", ".jpg"].includes(detectFileKind(Buffer.from(await f.slice(0, 16).arrayBuffer()))?.ext ?? "")) return problem;
  const saved = await Promise.all(files.map((f) => saveUploadedFile(f, "inventory")));
  return saved.every((v) => v !== null) ? { spinFiles: saved, spinFull: form.get("spinFull") === "yes" } : problem;
}
