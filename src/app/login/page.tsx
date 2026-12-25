import Link from "next/link";
import { headers } from "next/headers";
import { login } from "./actions";
import { googleSignInConfigured } from "@/lib/google-auth";
import { db } from "@/lib/db";
import { GemflowLogo } from "@/components/GemflowLogo";

/** A shop's own address says whose sign-in it is; everywhere else it is the platform's. */
export async function generateMetadata() {
  const slug = (await headers()).get("x-tenant-slug");
  const business = slug ? await db.business.findUnique({ where: { slug }, select: { name: true } }) : null;
  return { title: `Sign in to ${business?.name ?? "GemLog OS"}` };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const showGoogle = googleSignInConfigured();

  // Set by middleware from the Host header (see src/middleware.ts) when
  // TENANT_SUBDOMAIN_SUFFIX is configured and this request came in on a
  // tenant subdomain, e.g. maisondor.gemflow.baza-boutique.com. A business
  // lookup here is the only safe way to trust it — the header is just a
  // raw string extracted from the hostname, never verified until now.
  const tenantSlug = (await headers()).get("x-tenant-slug");
  const tenantBusiness = tenantSlug
    ? await db.business.findUnique({ where: { slug: tenantSlug }, select: { name: true, slug: true, logoUrl: true } })
    : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          {tenantBusiness?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={tenantBusiness.logoUrl} alt={tenantBusiness.name} className="mx-auto h-24 w-auto object-contain" />
          ) : (
            <div className="flex justify-center">
              <GemflowLogo size={56} wordmarkClassName="text-2xl" />
            </div>
          )}
          <h1 className="mt-3 text-sm text-ink-300">
            {tenantBusiness ? `Signing in to ${tenantBusiness.name}` : "Sign in to your business"}
          </h1>
        </div>
        <div className="card public-form space-y-4">
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          {showGoogle && (
            <>
              <a
                href="/api/auth/google"
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50"
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#FFC107"
                    d="M43.6 20.5H42V20H24v8h11.3C33.7 32.9 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"
                  />
                  <path
                    fill="#FF3D00"
                    d="M6.3 14.7l6.6 4.8C14.6 16 19 13 24 13c3 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4c-7.5 0-13.9 4.3-17.1 10.5z"
                  />
                  <path
                    fill="#4CAF50"
                    d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.5 26.7 36 24 36c-5.2 0-9.6-3.1-11.3-7.5l-6.6 5.1C9.9 39.6 16.4 44 24 44z"
                  />
                  <path
                    fill="#1976D2"
                    d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.2 5.7l6.2 5.2C40.5 36.5 44 31 44 24c0-1.3-.1-2.3-.4-3.5z"
                  />
                </svg>
                Sign in with Google
              </a>
              <div className="flex items-center gap-3 text-xs text-stone-600">
                <div className="h-px flex-1 bg-stone-200" />
                or sign in with email
                <div className="h-px flex-1 bg-stone-200" />
              </div>
            </>
          )}

          <form action={login} className="space-y-4">
            {tenantBusiness && <input type="hidden" name="tenantSlug" value={tenantBusiness.slug} />}
            <div>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input className="input" id="email" name="email" type="email" autoComplete="username" required autoFocus />
            </div>
            <div>
              <label className="label" htmlFor="password">
                Password
              </label>
              <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
            </div>
            <button type="submit" className="btn-primary w-full">
              Sign in
            </button>
          </form>
        </div>
        <p className="mt-4 text-center text-sm text-ink-300">
          Ask your branch manager or admin if you don&apos;t have an account yet.
        </p>
        <p className="mt-1 text-center text-sm">
          <Link href="/help?product=gemlog-os" className="inline-flex min-h-[44px] items-center text-ink-300 underline hover:text-white">
            Get help
          </Link>
        </p>
      </div>
    </div>
  );
}
