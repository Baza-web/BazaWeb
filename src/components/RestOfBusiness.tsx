import { TITLE } from "@/components/market/look";

/** The rest of GemLog OS: choose a line and its picture lights up. Radio buttons and CSS only, so it works before any script does. */
const PARTS: { file: string; light: string; title: string; blurb: string; alt: string }[] = [
  { file: "sales", light: "#FF8A70", title: "Sales & till", blurb: "Invoices, part payments, and a cash drawer counted at the end of the shift.", alt: "Three sales marked unpaid, paid and partly paid, and a New sale button." },
  { file: "customers", light: "#E57BC4", title: "Customers", blurb: "Who your best customers are, who is slipping away, and when to call.", alt: "A note that two loyal customers have not bought for a while and are worth a call, and a list of the best customers." },
  { file: "books", light: "#6C9BFF", title: "Accounting", blurb: "Your books, profit and loss, bank matching and payroll. Sales and expenses post themselves.", alt: "A chart with lines for income, expenses and profit, and a card showing net profit." },
  { file: "staff", light: "#FFD98F", title: "HR & Staff", blurb: "The weekly roster, attendance, leave and pay.", alt: "A staff roster with shift times for two days, and one pay line waiting to be marked as paid." },
  { file: "jobs", light: "#7BD88F", title: "Repairs & custom orders", blurb: "Who has the job, when it is due, and a quality check before it leaves.", alt: "Four counts of jobs: due today, due in 24 hours, due in 48 hours and critical. Below, one repair with the name of the person doing it." },
  { file: "goods", light: "#FF8A70", title: "Goods on approval", blurb: "What a buyer or broker has taken, since when, and what is late.", alt: "A pair of earrings with a buyer for 25 days, overdue by 4 days, and counts of pieces taken, returned, sold and still out." },
  { file: "fair", light: "#7BD88F", title: "Gem fairs", blurb: "Pack a list, sell from your phone, and count everything back in.", alt: "A pendant being sold at a fair, with the number of pieces and the price, and counts of pieces at the booth, sold and brought back." },
  { file: "names", light: "#FFD98F", title: "Name necklaces", blurb: "Send a customer 12 designs of their name. Print the chosen one at its exact size.", alt: "Twelve numbered designs of the name Amara, and the chosen one with its width and height in millimetres." },
];

export function RestOfBusiness() {
  return (
    <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:pt-32">
      <h2 className={TITLE}>It runs the rest of the business too</h2>
      <fieldset className="relative mt-8 lg:mt-12 lg:min-h-[min(43.5vw,560px)]">
        <legend className="sr-only">Choose a part to see it</legend>
        {PARTS.map(({ file, light, title, blurb, alt }, i) => (
          <div key={file} style={{ "--light": light } as React.CSSProperties}>
            <input type="radio" name="part" id={`part-${file}`} defaultChecked={i === 0} className="peer sr-only" />
            <label
              htmlFor={`part-${file}`}
              className="group block cursor-pointer border-l-2 border-paper-line py-3 pl-5 text-paper-muted transition-colors hover:text-paper-ink peer-checked:border-[color:var(--light)] peer-checked:text-paper-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-paper-ink peer-checked:[&>span+span]:block lg:w-[38%]"
            >
              <span className="block font-gem text-2xl leading-tight">{title}</span>
              <span className="mt-1.5 hidden max-w-[44ch] pb-1 text-[17px] leading-relaxed text-paper-muted">{blurb}</span>
            </label>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/about/work/${file}.webp`}
              alt={alt}
              width={1200}
              height={900}
              loading="lazy"
              className="mb-6 mt-3 hidden h-auto w-full rounded-2xl border border-paper-line peer-checked:block lg:absolute lg:right-0 lg:top-0 lg:my-0 lg:w-[58%]"
            />
          </div>
        ))}
      </fieldset>
      <p className="mt-8 max-w-[70ch] text-[17px] leading-relaxed text-paper-muted">
        Also inside: what each piece is made from, gold certificates, a social content calendar with AI voice cloning, tour bookings, and every branch and brand in one account.
      </p>
      <p className="mt-3 text-[15px] text-paper-muted">Real screens, with made-up names and figures.</p>
    </section>
  );
}
