import type { ReactNode } from "react";
import { BAND_TEXT, GemBand, PublicFrame } from "@/components/market/PublicFrame";

/** The look shared by the public help pages: the marketplace's own, in yellow. */
export function HelpFrame({ title, text, children }: { title?: string; text?: string; children: ReactNode }) {
  return (
    <PublicFrame stone="yellow">
      {title && (
        <GemBand stone="yellow" title={title}>
          <p className={BAND_TEXT}>{text}</p>
        </GemBand>
      )}
      <div className="mx-auto w-full max-w-2xl px-4 pt-8 sm:px-6 lg:pt-12">{children}</div>
    </PublicFrame>
  );
}
