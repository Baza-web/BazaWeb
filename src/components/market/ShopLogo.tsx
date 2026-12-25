import { GemflowMark } from "@/components/GemflowLogo";

/** Shop logos are made for the ERP's dark menu, so they get the same dark tile here. */
export function ShopLogo({ src, size }: { src: string | null; size: number }) {
  return (
    <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-ink-950">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-[80%] w-[80%] object-contain" />
      ) : (
        <GemflowMark size={size * 0.6} />
      )}
    </span>
  );
}
