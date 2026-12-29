import { chosenLettering } from "@/lib/lettering";

/** What the buyer wants on the piece, on both pages of an order. Drawn in the colour of the writing around it. */
export function OrderedLettering({ text, design, children }: { text: string; design: number | null; children?: React.ReactNode }) {
  const drawn = chosenLettering(text, design);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="min-w-0">
        <p className="font-semibold [overflow-wrap:anywhere]">{text}</p>
        <p className="text-[15px]">{drawn ? `Design ${drawn.number}, ${drawn.fontName}` : "No design chosen"}</p>
        {children}
      </div>
      {drawn && <svg viewBox={`0 0 ${drawn.width} ${drawn.height}`} role="img" aria-label={`${text} in design ${drawn.number}`} className="h-14 w-40 max-w-full fill-current"><path d={drawn.path} fillRule="evenodd" /></svg>}
    </div>
  );
}
