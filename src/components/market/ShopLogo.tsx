import { GemflowMark } from "@/components/GemflowLogo";

/** Shop logos are made for the ERP's dark menu, so they get the same dark tile here. */
export function ShopLogo({ src, size, fill = false }: { src: string | null; size: number; /** The picture is a whole tile with its own background, as a brand shop's logo is. */ fill?: boolean }) {
  return (
    <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-ink-950">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={fill ? "h-full w-full object-cover" : "h-[80%] w-[80%] object-contain"} />
      ) : (
        <GemflowMark size={size * 0.6} />
      )}
    </span>
  );
}
