"use client";

import { FieldError, FieldForm } from "@/components/FieldForm";
import { PhotoField } from "@/components/PhotoField";
import { WordsFields } from "@/components/listing-help/WordsFields";
import { MAX_PHOTOS } from "@/lib/pieceForm";
import type { ListingFacts } from "@/lib/listingWords";
import { saveListing } from "../actions";

/** Photos and words of a piece that is in stock already. The facts are changed on the item itself, so they only travel along. */
export function ListingForm({ id, images, name, about, facts }: { id: string; images: string[]; name: string; about: string | null; facts: Omit<ListingFacts, "note"> }) {
  return (
    <FieldForm action={saveListing.bind(null, id)} submit="Save" pending="Saving…" className="public-form space-y-6" buttonClassName="btn-primary w-full sm:w-auto sm:px-8" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {Object.entries(facts).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value ?? ""} />
      ))}
      <section className="card" aria-labelledby="listing-photos">
        <h2 id="listing-photos" className="section-title">
          Photos
        </h2>
        <p id="listing-photos-help" className="mb-3 text-sm text-stone-600">
          The first one is what buyers see in the list. Up to {MAX_PHOTOS}.
        </p>
        <PhotoField had={images} max={MAX_PHOTOS} describedBy="listing-photos-help photos-problem" loose={facts.category === "LOOSE_STONE"} />
        <FieldError name="photos" />
      </section>
      <section className="card" aria-labelledby="listing-words">
        <h2 id="listing-words" className="section-title mb-4">
          What buyers read
        </h2>
        <WordsFields name={name} about={about ?? ""} example="Royal blue sapphire, cushion" />
      </section>
    </FieldForm>
  );
}
