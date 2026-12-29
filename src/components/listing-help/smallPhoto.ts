/** The first photo made small, for the helper to look at. Null when there is none, or it lives at an address that doesn't allow reading. */
export async function smallPhoto(src: string | null): Promise<File | null> {
  if (!src) return null;
  try {
    const [{ load }, { drawn }] = await Promise.all([import("@/components/photo-editor/cutter"), import("@/components/PhotoField")]);
    return await drawn(await load(src), 768);
  } catch {
    return null;
  }
}
