"use client";

import { useState } from "react";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { SpinField, type Spin } from "@/components/spin/SpinField";
import { saveSpin } from "../actions";

/** The turning view of a piece in stock. On its own, because a piece that follows a Shopify shop can have one too. */
export function SpinForm({ id, had, shopify }: { id: string; had: Spin | null; shopify: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <FieldForm action={saveSpin.bind(null, id)} submit="Save the view" pending="Saving…" className="public-form" buttonClassName={busy ? "hidden" : "btn-primary mt-4 w-full sm:w-auto sm:px-8"} errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      <section className="card" aria-labelledby="listing-spin">
        <h2 id="listing-spin" className="section-title mb-2">
          A view buyers can turn
        </h2>
        <SpinField had={had} fromShop={shopify ? `/api/listing-help/${id}/shop-media?video` : undefined} onBusy={setBusy} />
        <FieldError name="spin" />
      </section>
    </FieldForm>
  );
}
