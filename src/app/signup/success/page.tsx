export default function SignupSuccessPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)] px-4 py-10">
      <div className="w-full max-w-sm text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-full.png" alt="Baza Boutique" className="mx-auto h-28 w-auto" />
        <div className="card mt-8 space-y-3">
          <h1 className="font-display text-xl font-semibold text-ink-900">Payment received</h1>
          <p className="text-sm text-stone-600">
            Your business is being set up now — this usually takes just a few seconds. Sign in with the email and
            password you just entered.
          </p>
          <a href="/login" className="btn-primary mt-2 inline-block w-full">
            Go to sign in
          </a>
        </div>
      </div>
    </div>
  );
}
