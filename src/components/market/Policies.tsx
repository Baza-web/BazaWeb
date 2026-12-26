import { payingAt } from "@/lib/marketCheckout";
import { LAW_FIRST, NO_DELIVERY_WORDS, payWords, type ShopPolicies } from "@/lib/shopPolicies";
import { ReturnPromise } from "./Trust";
import { HEADING } from "./look";

/** A shop's own words are always plain text: never a link, never HTML. */
export const ShopWords = ({ children }: { children: string }) => <p className="max-w-prose whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{children}</p>;

export const LawFirst = () => <p className="mt-2 max-w-prose text-[15px] leading-relaxed text-paper-muted">{LAW_FIRST}</p>;

/** All of a shop's policies, on its page. */
export async function PolicySection({ policies }: { policies: ShopPolicies }) {
  const parts = [
    { title: "Paying", text: payWords(await payingAt(policies)) },
    { title: "Sending", text: policies.deliveryPolicy ?? NO_DELIVERY_WORDS },
    { title: "Sending it back", text: null },
    ...(policies.shopTerms ? [{ title: "The shop's terms", text: policies.shopTerms }] : []),
  ];
  return (
    <section id="policies" aria-labelledby="policies-title" className="mt-16 scroll-mt-4">
      <h2 id="policies-title" className={`${HEADING} border-b border-paper-ink pb-3`}>Shop policies</h2>
      <div className="mt-6 grid gap-x-14 gap-y-8 text-[17px] md:grid-cols-2">
        {parts.map((p) => (
          <div key={p.title} className="min-w-0">
            <h3 className="mb-1.5 text-lg font-bold">{p.title}</h3>
            {p.text === null ? <ReturnPromise rules={policies} muted="text-paper-muted" /> : <ShopWords>{p.text}</ShopWords>}
          </div>
        ))}
      </div>
      {(policies.deliveryPolicy || policies.shopTerms) && <div className="mt-6"><LawFirst /></div>}
    </section>
  );
}
