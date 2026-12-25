import Link from "next/link";
import { requireSessionOrRedirect } from "@/lib/auth";
import { onlyFreeShop } from "@/lib/tools";

export const metadata = { title: "Not part of your account" };

/** Where a business with single tools lands when it opens a page of another tool (src/lib/tools.ts). */
export default async function NotIncludedPage() {
  const session = await requireSessionOrRedirect();
  if (onlyFreeShop(session.tools)) {
    const owner = session.roles.includes("OWNER");
    return (
      <div className="card max-w-lg space-y-3">
        <h1 className="page-title">That page is part of the full system</h1>
        <p className="text-sm text-stone-600">Your free shop doesn&apos;t have it. {owner ? "The full system does, and your shop stays as it is." : "The owner of your shop can get the full system."}</p>
        <div className="flex flex-wrap gap-3 pt-2">
          {owner && (
            <Link href="/settings/plan" className="btn-primary min-h-[44px]">
              See the full system
            </Link>
          )}
          <Link href="/dashboard" className={`${owner ? "btn-secondary" : "btn-primary"} min-h-[44px]`}>
            Back to my shop
          </Link>
        </div>
      </div>
    );
  }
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
