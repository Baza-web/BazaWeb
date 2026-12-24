import type { ItemVisibility } from "@prisma/client";
import { ITEM_VISIBILITIES } from "@/lib/itemVisibility";

/** "Who can see this item?" on the item's edit form, with the two price choices that go with it. */
export function ItemVisibilityFields({
  item,
  showPrices,
  disabled,
}: {
  item: { visibility: ItemVisibility; publicShowPrice: boolean; tradePrice: number | null };
  showPrices: boolean;
  disabled: boolean;
}) {
  return (
    <div className="space-y-3">
      <fieldset disabled={disabled}>
        <legend className="label">Who can see this item?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ITEM_VISIBILITIES.map((option) => (
            <label
              key={option.value}
              className="flex min-h-[44px] cursor-pointer items-start gap-2 rounded-lg border border-stone-300 bg-white p-3 has-[:checked]:border-brand-600 has-[:checked]:ring-1 has-[:checked]:ring-brand-600"
            >
              <input
                type="radio"
                name="visibility"
                value={option.value}
                defaultChecked={item.visibility === option.value}
                className="mt-0.5 h-4 w-4 shrink-0 border-stone-300 text-brand-600"
              />
              <span>
                <span className="block text-sm font-medium text-ink-900">{option.label}</span>
                <span className="mt-0.5 block text-xs text-stone-600">{option.help}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-stone-600">Other people only see it while it is in stock. Cost price and notes are never shown.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            name="publicShowPrice"
            defaultChecked={item.publicShowPrice}
            disabled={disabled}
            className="h-4 w-4 rounded border-stone-300"
          />
          Show the price to the public
        </label>
        {showPrices && (
          <div>
            <label className="label" htmlFor="tradePrice">
              Trade price (optional)
            </label>
            <input
              id="tradePrice"
              className="input"
              type="number"
              step="0.01"
              min="0"
              name="tradePrice"
              defaultValue={item.tradePrice ?? ""}
              disabled={disabled}
              aria-describedby="tradePrice-help"
            />
            <p id="tradePrice-help" className="mt-1 text-xs text-stone-600">
              What approved dealers see, in the price currency chosen above. If empty, they see the public price, or &quot;Price on request&quot; when the public can&apos;t see one.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
