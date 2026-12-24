"use client";

import { useRouter } from "next/navigation";
import { CameraScan } from "@/components/CameraScan";

/** The camera next to the "Where is my stock" box: one label, and that stone opens. */
export function ScanToFind({ className }: { className?: string }) {
  const router = useRouter();
  return (
    <CameraScan
      label="Use camera"
      once
      className={className}
      onScan={(text) => {
        router.push(`/inventory/where?scan=${encodeURIComponent(text)}`);
        return { ok: true, message: "Opening that stone…" };
      }}
    />
  );
}
