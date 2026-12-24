"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Looks for a new answer every few seconds while the page is on screen. */
export function KeepFresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
