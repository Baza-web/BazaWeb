import { cleanNecklaceName } from "@/lib/nameNecklace";
import { drawNecklaceDesigns } from "@/lib/nameNecklaceOutlines";
import { tooMany, visitor } from "@/lib/visitorLimit";
import { FIELD, PRIMARY, TITLE } from "./look";
import { NamePreview } from "./NamePreview";

/** Drawing a long name takes the server a second, so a visitor's are shorter than the workshop's. */
const LONGEST = 16;
const SAMPLE = "Maya";

/**
 * A buyer sees their own name as a necklace and asks the shop for it, with the
 * number the shop's staff find in Name Necklace fonts. For the shop that makes
 * personal pieces (src/lib/houseShops.ts).
 */
export async function MadeForYou({ asked, base, whatsappNumber, shopName }: { asked: string; base: string; whatsappNumber: string; shopName: string }) {
  const wanted = cleanNecklaceName(asked).slice(0, LONGEST).trim();
  const busy = wanted !== "" && wanted !== SAMPLE && (tooMany(`necklace ${await visitor()}`, 40) || tooMany("necklace everyone", 60, 60_000));
  const drawn = (name: string) => drawNecklaceDesigns(name).filter((d) => d.path).map(({ number, fontName, path, width, height }) => ({ number, fontName, path: path.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n)))), width, height }));
  const own = wanted && !busy ? drawn(wanted) : [];
  const problem = busy ? "That is a lot of names. Please try again a little later." : wanted && own.length === 0 ? "We can't draw these letters here. Send us the name on WhatsApp instead." : null;
  return (
    <section id="your-name" aria-labelledby="your-name-title" className="scroll-mt-4 border-b border-paper-line gem-glow">
      <div className="mx-auto grid max-w-7xl gap-x-16 gap-y-6 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.4fr)] lg:items-center lg:py-20">
        <div className="min-w-0">
          <h2 id="your-name-title" className={TITLE}>See your name as a necklace</h2>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-paper-muted">Type a name, choose a design and send it to us. We make it for you.</p>
          <form action={`${base}#your-name`} className="mt-6 max-w-md">
            <label htmlFor="necklace-name" className="mb-1.5 block text-[15px] font-semibold">Name on the necklace</label>
            <span className="flex gap-2">
              <input id="necklace-name" name="name" required maxLength={LONGEST} defaultValue={wanted} autoComplete="off" aria-describedby={problem ? "necklace-problem" : undefined} className={`${FIELD} !h-[52px] min-w-0 flex-1`} />
              <button type="submit" className={`${PRIMARY} shrink-0 !px-5`}>Show it</button>
            </span>
          </form>
          {problem && <p id="necklace-problem" role="alert" className="mt-3 text-[15px] font-semibold text-paper-red">{problem}</p>}
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-paper-muted">Thinking of something else? Initials, a date, a stone you already have: message the shop and tell us.</p>
        </div>
        <NamePreview key={wanted} name={own.length > 0 ? wanted : ""} designs={own.length > 0 ? own : drawn(SAMPLE)} whatsappNumber={whatsappNumber} shopName={shopName} />
      </div>
    </section>
  );
}
