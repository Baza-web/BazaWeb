import { ArrowDown, ArrowUp } from "@phosphor-icons/react/dist/ssr";

/** One colour for both directions: whether a dearer dollar is good news depends on the shop. */
export function RateChange({ value }: { value: number }) {
  const percent = Math.abs(value * 100).toFixed(2);
  if (percent === "0.00") return <span>no change</span>;
  const Arrow = value > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-0.5 font-medium text-stone-700">
      <Arrow size={12} aria-hidden="true" />
      <span className="sr-only">{value > 0 ? "up" : "down"}</span>
      {percent}%
    </span>
  );
}
