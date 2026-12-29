import type { DrawnDesign } from "@/lib/nameNecklace";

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
