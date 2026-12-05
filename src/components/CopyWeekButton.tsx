"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { copyWeekForward } from "@/app/(app)/roster/actions";

export function CopyWeekButton({ weekStart }: { weekStart: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await copyWeekForward(weekStart, new FormData());
          router.refresh();
        })
      }
      className="btn-secondary text-xs disabled:opacity-50"
    >
      {pending ? "Copying…" : "Copy this week forward"}
    </button>
  );
}
