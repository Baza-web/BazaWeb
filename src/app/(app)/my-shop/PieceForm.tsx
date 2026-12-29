"use client";

import { useState } from "react";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { GemDetailFields } from "@/components/GemDetailFields";
import { PhotoField } from "@/components/PhotoField";
import { HelpProvider, type Help } from "@/components/listing-help/HelpContext";
import { WordsFields } from "@/components/listing-help/WordsFields";
import { SpinField, type Spin } from "@/components/spin/SpinField";
import { SellingPriceFields } from "@/components/custody/SellingPriceFields";
import type { CurrencyCode, Price } from "@/lib/currency";
import type { GemDetails } from "@/lib/gemDetails";
import { MAX_PHOTOS } from "@/lib/pieceForm";
import { savePiece } from "./actions";

const KINDS = [
  ["LOOSE_STONE", "Loose gemstone"],
  ["RING", "Ring"],
  ["NECKLACE", "Necklace"],
  ["PENDANT", "Pendant"],
  ["EARRING", "Earrings"],
  ["BRACELET", "Bracelet"],
  ["BANGLE", "Bangle"],
  ["OTHER", "Something else"],
] as const;

const STONES = ["Sapphire", "Ruby", "Emerald", "Spinel", "Padparadscha sapphire", "Star sapphire", "Star ruby", "Alexandrite", "Chrysoberyl", "Cat's eye", "Garnet", "Tourmaline", "Aquamarine", "Zircon", "Topaz", "Amethyst", "Citrine", "Moonstone", "Peridot", "Tanzanite", "Opal", "Jade", "Pearl", "Diamond"];
const SHAPES = ["Oval", "Cushion", "Round", "Emerald cut", "Pear", "Heart", "Marquise", "Radiant", "Princess", "Octagon", "Trillion", "Cabochon", "Rough"];

export type Piece = GemDetails & {
  id: string;
  category: string;
  name: string;
  gemstoneType: string | null;
  caratWeight: number | null;
  cut: string | null;
  clarity: string | null;
  certification: string | null;
  metalType: string | null;
  metalPurity: string | null;
  grossWeightG: number | null;
  quantity: number;
  sold: boolean;
  images: string[];
  spin: Spin | null;
  publicShowPrice: boolean;
  onlineDescription: string | null;
  price: Price;
};

function Box({ name, label, help, list, ...rest }: { name: string; label: string; help?: string; list?: readonly string[] } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "list" | "name">) {
  return (
    <div>
      <label className="label" htmlFor={`piece-${name}`}>
        {label}
      </label>
      <input id={`piece-${name}`} name={name} className="input" autoComplete="off" list={list ? `piece-${name}-list` : undefined} aria-describedby={`${help ? `piece-${name}-help ` : ""}${name}-problem`} {...rest} />
      {list && (
        <datalist id={`piece-${name}-list`}>
          {list.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      )}
      {help && (
        <p id={`piece-${name}-help`} className="mt-1 text-sm text-stone-600">
          {help}
        </p>
      )}
      <FieldError name={name} />
    </div>
  );
}

/** Add or change a piece, made for a phone: photos first, then only what fits the kind of piece. */
export function PieceForm({ piece, rates, help }: { piece?: Piece; rates: Partial<Record<CurrencyCode, number>>; help: Help }) {
  const [kind, setKind] = useState(piece?.category ?? "LOOSE_STONE");
  const loose = kind === "LOOSE_STONE";
  return (
    <HelpProvider help={help}>
    <FieldForm action={savePiece.bind(null, piece?.id ?? null)} submit={piece ? "Save changes" : "Put it in my shop"} pending="Saving…" className="public-form space-y-6" buttonClassName="btn-primary w-full sm:w-auto sm:px-8" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {"key" in help.on && <input type="hidden" name="helpKey" value={help.on.key} />}
      <section className="card" aria-labelledby="piece-photos">
        <h2 id="piece-photos" className="section-title">
          Photos
        </h2>
        <p id="piece-photos-help" className="mb-3 text-sm text-stone-600">
          Daylight and a plain background work best. Up to {MAX_PHOTOS}.
        </p>
        <PhotoField had={piece?.images ?? []} max={MAX_PHOTOS} describedBy="piece-photos-help photos-problem" loose={loose} />
        <FieldError name="photos" />
      </section>

      <section className="card" aria-labelledby="piece-spin">
        <h2 id="piece-spin" className="section-title mb-2">
          A view buyers can turn (optional)
        </h2>
        <SpinField had={piece?.spin ?? null} />
        <FieldError name="spin" />
      </section>

      <section className="card space-y-4" aria-labelledby="piece-what">
        <h2 id="piece-what" className="section-title">
          What is it?
        </h2>
        <div>
          <label className="label" htmlFor="piece-category">
            Kind of piece
          </label>
          <select id="piece-category" name="category" className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="card" aria-labelledby="piece-stone">
        <h2 id="piece-stone" className="section-title">
          {loose ? "The stone" : "The stone, if it has one"}
        </h2>
        <p className="mb-4 text-sm text-stone-600">Write only what you know. Buyers see “Not stated” for what a loose stone&apos;s seller leaves out.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Box name="gemstoneType" label={loose ? "Which stone" : "Which stone (optional)"} required={loose} maxLength={60} defaultValue={piece?.gemstoneType ?? ""} placeholder="Sapphire" list={STONES} />
          <Box name="caratWeight" label="Weight in carats" inputMode="decimal" maxLength={12} defaultValue={piece?.caratWeight ?? ""} placeholder="2.35" />
          <Box name="cut" label="Shape and cut" maxLength={60} defaultValue={piece?.cut ?? ""} placeholder="Oval" list={SHAPES} />
          <Box name="clarity" label="Clarity" maxLength={60} defaultValue={piece?.clarity ?? ""} placeholder="Eye clean" />
          <GemDetailFields defaults={piece} idPrefix="piece" />
          <Box name="certification" label="Lab report" maxLength={120} defaultValue={piece?.certification ?? ""} placeholder="Lab and number" help="Only if you have the report. Put a photo of it above too." />
        </div>
        <FieldError name="treatment" />
      </section>

      {!loose && (
        <section className="card" aria-labelledby="piece-metal">
          <h2 id="piece-metal" className="section-title mb-4">
            The metal
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Box name="metalType" label="Metal" maxLength={60} defaultValue={piece?.metalType ?? ""} placeholder="Gold" list={["Gold", "White gold", "Rose gold", "Silver", "Platinum"]} />
            <Box name="metalPurity" label="Purity" maxLength={30} defaultValue={piece?.metalPurity ?? ""} placeholder="18K" list={["24K", "22K", "18K", "14K", "9K", "925", "950"]} />
            <Box name="grossWeightG" label="Weight in grams" inputMode="decimal" maxLength={12} defaultValue={piece?.grossWeightG ?? ""} placeholder="4.2" />
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="piece-words">
        <h2 id="piece-words" className="section-title mb-4">
          What buyers read
        </h2>
        <WordsFields name={piece?.name} about={piece?.onlineDescription ?? ""} example={loose ? "Royal blue sapphire, cushion" : "Gold ring with a ruby"} />
      </section>

      <section className="card space-y-4" aria-labelledby="piece-price">
        <h2 id="piece-price" className="section-title">
          Price
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <SellingPriceFields defaultValue={piece?.price.amount} defaultCarat={piece?.caratWeight} defaultCurrency={piece?.price.currency} rates={rates} hideWithoutCarat />
          {piece?.sold ? <input type="hidden" name="quantity" value={1} /> : <Box name="quantity" label="How many do you have?" type="number" inputMode="numeric" min={1} max={10000} required defaultValue={piece?.quantity ?? 1} />}
        </div>
        <FieldError name="sellingPrice" />
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
          <input type="checkbox" name="hidePrice" defaultChecked={piece ? !piece.publicShowPrice : false} className="h-5 w-5 shrink-0 rounded border-stone-300" />
          Hide the price. Buyers see “Price on request” and ask you.
        </label>
      </section>
    </FieldForm>
    </HelpProvider>
  );
}
