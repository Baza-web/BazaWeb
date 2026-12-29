import "server-only";
import { MAX_PHOTOS } from "./pieceForm";
import { saveUploadedFile } from "./uploads";

/** What PhotoField sends, in the order the photos were put: `keep:<address>` for one the piece has already, `new:<n>` for the n-th file sent. */
export async function photosFrom(formData: FormData, had: string[]): Promise<string[] | { error: string }> {
  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const order = formData.getAll("photo").map(String).slice(0, MAX_PHOTOS);
  const photos: string[] = [];
  for (const entry of order) {
    const [kind, ...rest] = entry.split(":");
    const value = rest.join(":");
    if (kind === "keep") {
      if (had.includes(value)) photos.push(value);
      continue;
    }
    const file = files[Number(value)];
    if (!file) continue;
    const saved = file.type.startsWith("image/") ? await saveUploadedFile(file, "inventory") : null;
    if (!saved) return { error: "One of the photos couldn't be used. Take it out and try another." };
    photos.push(saved);
  }
  return photos;
}
