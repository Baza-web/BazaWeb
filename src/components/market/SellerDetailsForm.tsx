import { saveSellerDetails } from "@/app/(app)/my-shop/sellerActions";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { SELLER_KINDS } from "@/lib/sellerDetails";
import { formatDate } from "@/lib/utils";

export type SellerRow = { marketStatus: string; sellerKind: string | null; sellerLegalName: string | null; sellerRegNumber: string | null; sellerAddress: string | null; sellerCountry: string | null; sellerDetailsAt: Date | null };
export const SELLER_ROW = { marketStatus: true, sellerKind: true, sellerLegalName: true, sellerRegNumber: true, sellerAddress: true, sellerCountry: true, sellerDetailsAt: true } as const;

/** Who is behind the shop, for the owner of the shop to send. Open while we wait for it. */
export function SellerDetailsForm({ seller }: { seller: SellerRow }) {
  const waiting = seller.marketStatus !== "APPROVED";
  const sent = seller.sellerDetailsAt;
  return (
    <details id="business-details" open={waiting && !sent} className="card scroll-mt-4">
      <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center justify-between gap-x-4">
        <span className="section-title">Your business details</span>
        <span className={`text-sm ${sent ? "text-green-800" : "font-medium text-amber-800"}`}>{sent ? `Sent on ${formatDate(sent)}` : "Not sent yet"}</span>
      </summary>
      <p className="mb-4 mt-1 text-sm leading-relaxed text-stone-600">
        {waiting ? "We say yes to a shop when we know who is behind it. " : "So we know who is behind the shop. "}Only our team reads this. Buyers never see it.
      </p>
      <FieldForm key={sent?.getTime() ?? 0} action={saveSellerDetails} submit={sent ? "Send the change" : "Send"} pending="Sending…" className="public-form space-y-4" buttonClassName="btn-primary min-h-[44px]" errorClassName="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        <fieldset aria-describedby="sellerKind-problem">
          <legend className="label">Who sells here?</legend>
          {Object.entries(SELLER_KINDS).map(([value, label]) => (
            <label key={value} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
              <input type="radio" name="sellerKind" value={value} required defaultChecked={seller.sellerKind === value} className="h-5 w-5 shrink-0" />
              {label}
            </label>
          ))}
          <FieldError name="sellerKind" />
        </fieldset>
        <Line name="sellerLegalName" label="Registered name, or your full name" value={seller.sellerLegalName} max={120} autoComplete="organization" required />
        <Line name="sellerRegNumber" label="Business registration number" value={seller.sellerRegNumber} max={60} help="Leave it empty if you are one person without a registration." />
        <Line name="sellerAddress" label="Address" value={seller.sellerAddress} max={300} autoComplete="street-address" required />
        <Line name="sellerCountry" label="Country" value={seller.sellerCountry} max={60} autoComplete="country-name" required />
      </FieldForm>
    </details>
  );
}

function Line({ name, label, value, max, help, autoComplete = "off", required = false }: { name: string; label: string; value: string | null; max: number; help?: string; autoComplete?: string; required?: boolean }) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input id={name} name={name} className="input" maxLength={max} defaultValue={value ?? ""} autoComplete={autoComplete} required={required} aria-describedby={`${name}-problem${help ? ` ${name}-help` : ""}`} />
      {help && (
        <p id={`${name}-help`} className="mt-1 text-sm text-stone-600">
          {help}
        </p>
      )}
      <FieldError name={name} />
    </div>
  );
}
