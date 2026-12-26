import type { DrawnDesign } from "@/lib/nameNecklace";

/** The shine of silver, for a drawing filled with `url(#id)`. */
export function SilverShine({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0.25" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".34" stopColor="#c3ccd8" />
        <stop offset=".5" stopColor="#7f8a99" />
        <stop offset=".62" stopColor="#f4f7fb" />
        <stop offset="1" stopColor="#97a2b1" />
      </linearGradient>
    </defs>
  );
}

/** One of the numbered designs to choose. `className` gives its size. */
export function DesignTile({ design, name, checked, onChoose, disabled, className }: { design: DrawnDesign; name: string; checked: boolean; onChoose: () => void; disabled?: boolean; className: string }) {
  return (
    <label className={`relative flex cursor-pointer items-center justify-center rounded-lg border border-paper-line bg-paper-field has-[:checked]:border-gem has-[:checked]:ring-1 has-[:checked]:ring-gem has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-paper-blue hover:border-gem ${className}`}>
      <input type="radio" name={name} value={design.number} checked={checked} disabled={disabled} onChange={onChoose} aria-label={`Design ${design.number}, ${design.fontName}`} className="sr-only" />
      <span aria-hidden="true" className="absolute left-2 top-1 text-[13px] text-paper-muted">{design.number}</span>
      <svg aria-hidden="true" viewBox={`0 0 ${design.width} ${design.height}`} className="h-full w-full fill-paper-ink"><path d={design.path} fillRule="evenodd" /></svg>
    </label>
  );
}
