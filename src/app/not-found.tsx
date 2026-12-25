import Link from "next/link";

export const metadata = { title: "Page not found" };

/** Every address leads here when nothing is at it, for strangers and staff alike: "/" sends each to their own front page. */
export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-20 text-center">
      <h1 className="page-title">We can&apos;t find that page</h1>
      <p className="mt-2 text-stone-600">The link may be old or mistyped, or what it showed has been taken down.</p>
      <Link href="/" className="btn-primary mt-6 min-h-[44px]">Go to the front page</Link>
    </main>
  );
}
