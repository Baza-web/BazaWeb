import Link from "next/link";
import { requireSessionOrRedirect } from "@/lib/auth";

export const metadata = { title: "Not part of your account" };

/** Where a business with single tools lands when it opens a page of another tool (src/lib/tools.ts). */
export default async function NotIncludedPage() {
  await requireSessionOrRedirect();
  return (
    <div className="card max-w-lg space-y-3">
      <h1 className="page-title">That page isn&apos;t part of your account</h1>
      <p className="text-sm text-stone-600">Your business has some of our tools, and that page belongs to another one. Would you like it too? Write to us and we&apos;ll show you how it works.</p>
      <div className="flex flex-wrap gap-3 pt-2">
        <Link href="/dashboard" className="btn-primary min-h-[44px]">
          Back to the start page
        </Link>
        <Link href="/help?product=gemlog-os" className="btn-secondary min-h-[44px]">
          Ask about it
        </Link>
      </div>
    </div>
  );
}
