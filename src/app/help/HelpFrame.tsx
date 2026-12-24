import type { ReactNode } from "react";
import { GemflowLogo } from "@/components/GemflowLogo";

/** The look shared by the public help pages, the same as the sign-in page. */
export function HelpFrame({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)] px-4 py-10">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-8 flex justify-center">
          <GemflowLogo size={44} wordmarkClassName="text-xl" />
        </div>
        {children}
      </div>
    </main>
  );
}
