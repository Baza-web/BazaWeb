import { letteringFor, lettersOf } from "@/lib/lettering";
import { LONGEST_LETTERING } from "@/lib/nameNecklace";
import { FIELD, PRIMARY, TITLE } from "./look";
import { NamePreview } from "./NamePreview";

const SAMPLE = "Maya";

/**
 * A buyer sees their own name as a necklace and asks the shop for it, with the
 * number the shop's staff find in Name Necklace fonts. For the shop that makes
 * personal pieces (src/lib/houseShops.ts).
 */
export async function MadeForYou({ asked, base, whatsappNumber, shopName }: { asked: string; base: string; whatsappNumber: string; shopName: string }) {
  const { text: wanted, designs: own, problem: why } = await letteringFor(asked);
  const problem = why && (why.startsWith("We can't") ? "We can't draw these letters here. Send us the name on WhatsApp instead." : why);
  return (
    <section id="your-name" aria-labelledby="your-name-title" className="scroll-mt-4 border-b border-paper-line gem-glow">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-x-16 gap-y-6 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.4fr)] lg:items-center lg:py-20">
        <div className="min-w-0">
          <h2 id="your-name-title" className={TITLE}>See your name as a necklace</h2>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-paper-muted">Type a name, choose a design and send it to us. We make it for you.</p>
          <form action={`${base}#your-name`} className="mt-6 max-w-md">
            <label htmlFor="necklace-name" className="mb-1.5 block text-[15px] font-semibold">Name on the necklace</label>
            <span className="flex gap-2">
              <input id="necklace-name" name="name" required maxLength={LONGEST_LETTERING} defaultValue={wanted} autoComplete="off" aria-describedby={problem ? "necklace-problem" : undefined} className={`${FIELD} !h-[52px] min-w-0 flex-1`} />
              <button type="submit" className={`${PRIMARY} shrink-0 !px-5`}>Show it</button>
            </span>
          </form>
          {problem && <p id="necklace-problem" role="alert" className="mt-3 text-[15px] font-semibold text-paper-red">{problem}</p>}
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-paper-muted">Thinking of something else? Initials, a date, a stone you already have: message the shop and tell us.</p>
        </div>
        <NamePreview key={wanted} name={own.length > 0 ? wanted : ""} designs={own.length > 0 ? own : lettersOf(SAMPLE)} whatsappNumber={whatsappNumber} shopName={shopName} />
      </div>
    </section>
  );
}
