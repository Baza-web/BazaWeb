import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { getDriveConnection, driveConnectConfigured, BACKUP_FOLDER_NAME } from "@/lib/googleDrive";
import { getMailConnection, mailConnectConfigured } from "@/lib/googleMail";
import {
  getGemLabIntegration,
  gemLabConnectConfigured,
  describeGemLabAccess,
  gemLabStaffAppUrl,
  DEFAULT_LABORATORY_NAME,
} from "@/lib/gemlab";
import { REFRESH_FAILURE_MESSAGES, type RefreshFailure } from "@/lib/gemlabSync";
import { DisconnectGemLabButton } from "@/components/certification/DisconnectGemLabButton";
import { formatDateTime } from "@/lib/utils";
import { gemLogUrl } from "@/lib/externalApp";
import { db } from "@/lib/db";
import {
  disconnectGoogleDrive,
  disconnectGmail,
  updateBusinessLogo,
  removeBusinessLogo,
  updateStorefrontSettings,
  updateWhatsAppInboundSettings,
  saveGemLabApiKey,
  disconnectGemLabIntegration,
  checkGemLabConnection,
  updateGemLogLink,
  updateLabSystemLink,
} from "./actions";
import { GoogleDriveLogo, EnvelopeSimple, WarningCircle, CheckCircle, Storefront, WhatsappLogo, Crown, Certificate, XCircle } from "@/components/icons";
import { PLAN_DETAILS } from "@/lib/stripe";
import { Image as ImageIcon } from "@phosphor-icons/react/dist/ssr";
import { GemflowMark } from "@/components/GemflowLogo";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { error, success } = await searchParams;
  const [connection, configured, mailConnection, mailConfigured, gemLabIntegration, gemLabConfigured, business, branchCount, staffCount] =
    await Promise.all([
    getDriveConnection(),
    Promise.resolve(driveConnectConfigured()),
    getMailConnection(),
    Promise.resolve(mailConnectConfigured()),
    getGemLabIntegration(),
    Promise.resolve(gemLabConnectConfigured()),
    db.business.findUnique({
      where: { id: session.businessId },
      select: {
        logoUrl: true,
        slug: true,
        subdomainEnabled: true,
        storefrontEnabled: true,
        whatsappContactNumber: true,
        whatsappPhoneNumberId: true,
        showGemLabStaffLink: true,
        showGemLogLink: true,
        plan: true,
        grantedFree: true,
      },
    }),
    db.branch.count(),
    db.staff.count({ where: { active: true } }),
  ]);

  const gemLabAccess = describeGemLabAccess(gemLabIntegration);
  const labSystemUrl = gemLabStaffAppUrl();
  const gemLog = gemLogUrl();
  const suffix = process.env.TENANT_SUBDOMAIN_SUFFIX || ".gemflow.baza-boutique.com";
  const storefrontUrl = business ? `https://${business.slug}${suffix}/shop` : null;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="page-title">Settings</h1>

      {error && (
        <div className="flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
          <CheckCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>{success}</p>
        </div>
      )}

      {business && (
        <div className="card">
          <h2 className="section-title mb-1 flex items-center gap-2">
            <Crown size={20} className="text-brand-500" aria-hidden="true" />
            Plan &amp; usage
          </h2>
          <p className="mb-4 text-sm text-stone-500">
            {business.grantedFree
              ? `Free lifetime access on the ${PLAN_DETAILS[business.plan].label} plan — no seat or branch limits apply.`
              : `You're on the ${PLAN_DETAILS[business.plan].label} plan (${PLAN_DETAILS[business.plan].priceLabel}).`}
          </p>
          <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
            <div>
              <p className="text-xs uppercase tracking-wide text-stone-400">Branches</p>
              <p className="text-lg font-medium text-ink-900">
                {branchCount}
                {!business.grantedFree && PLAN_DETAILS[business.plan].maxBranches !== null && (
                  <span className="text-sm font-normal text-stone-500"> / {PLAN_DETAILS[business.plan].maxBranches}</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-stone-400">Active staff</p>
              <p className="text-lg font-medium text-ink-900">
                {staffCount}
                {!business.grantedFree && PLAN_DETAILS[business.plan].maxStaff !== null && (
                  <span className="text-sm font-normal text-stone-500"> / {PLAN_DETAILS[business.plan].maxStaff}</span>
                )}
              </p>
            </div>
          </div>
          {!business.grantedFree && (
            <p className="mt-4 text-sm text-stone-500">
              Need more seats or branches?{" "}
              <a href="/pricing" target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                Compare plans
              </a>
              .
            </p>
          )}
        </div>
      )}

      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <ImageIcon size={20} className="text-brand-500" aria-hidden="true" />
          Business logo
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          Shown in your sidebar here and on your business&apos;s own sign-in page. Until you upload one, both show
          the platform&apos;s own GemLog OS mark instead.
        </p>

        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-ink-950">
            {business?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={business.logoUrl} alt="" className="h-12 w-12 object-contain" />
            ) : (
              <GemflowMark size={36} />
            )}
          </div>
          <form action={updateBusinessLogo} className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/gif,image/webp"
              required
              className="w-full min-w-0 text-sm text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-ink-800 hover:file:bg-stone-200"
            />
            <button type="submit" className="btn-primary shrink-0 text-sm">
              Upload
            </button>
          </form>
          {business?.logoUrl && (
            <form action={removeBusinessLogo}>
              <button type="submit" className="btn-danger shrink-0 text-sm">
                Remove
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <GoogleDriveLogo size={20} className="text-brand-500" aria-hidden="true" />
          Google Drive backup
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          Connect a Google account once, and daily backups will upload automatically into a{" "}
          <span className="font-medium text-ink-800">&quot;{BACKUP_FOLDER_NAME}&quot;</span> folder in that
          account&apos;s own Drive — using its normal storage, with no further sign-in needed.
        </p>

        {!configured ? (
          <p className="rounded-lg bg-stone-50 px-4 py-3 text-sm text-stone-500">
            This server isn&apos;t set up for Google Drive yet — see <code>DEPLOY.md</code> for the one-time setup
            (a Google Cloud OAuth client with the Drive scope and redirect URI added).
          </p>
        ) : connection ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3">
              <p className="text-sm font-medium text-green-800">Connected</p>
              <p className="text-sm text-green-700">
                As <span className="font-medium">{connection.googleEmail}</span> — connected{" "}
                {formatDateTime(connection.connectedAt)} by {connection.connectedBy.name}.
              </p>
            </div>
            <form action={disconnectGoogleDrive}>
              <button type="submit" className="btn-danger text-sm">
                Disconnect
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-stone-500">Not connected yet — no backups are running.</p>
            <a href="/api/auth/google/drive/connect" className="btn-primary inline-flex">
              <GoogleDriveLogo size={16} aria-hidden="true" />
              Connect Google Drive
            </a>
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <EnvelopeSimple size={20} className="text-brand-500" aria-hidden="true" />
          Gmail — email clients from the app
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          Connect a Gmail account once, and staff can email customers straight from their profile — the message
          goes out from that real Gmail address, and every email sent is logged on the customer&apos;s page.
        </p>

        {!mailConfigured ? (
          <p className="rounded-lg bg-stone-50 px-4 py-3 text-sm text-stone-500">
            This server isn&apos;t set up for Gmail yet — see <code>DEPLOY.md</code> for the one-time setup (the
            Gmail API enabled, a <code>gmail.send</code> scope, and a second redirect URI on the same OAuth
            client used for Drive).
          </p>
        ) : mailConnection ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3">
              <p className="text-sm font-medium text-green-800">Connected</p>
              <p className="text-sm text-green-700">
                As <span className="font-medium">{mailConnection.googleEmail}</span> — connected{" "}
                {formatDateTime(mailConnection.connectedAt)} by {mailConnection.connectedBy.name}.
              </p>
            </div>
            <form action={disconnectGmail}>
              <button type="submit" className="btn-danger text-sm">
                Disconnect
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-stone-500">Not connected yet — the email icon on Customers won&apos;t work until this is set up.</p>
            <a href="/api/auth/google/gmail/connect" className="btn-primary inline-flex">
              <EnvelopeSimple size={16} aria-hidden="true" />
              Connect Gmail
            </a>
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <Storefront size={20} className="text-brand-500" aria-hidden="true" />
          Public storefront
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          A read-only catalog page at your own subdomain, showing whichever Inventory items you&apos;ve marked
          &quot;Feature online&quot;. No checkout yet — visitors enquire over WhatsApp.
        </p>

        {!business?.subdomainEnabled ? (
          <p className="rounded-lg bg-stone-50 px-4 py-3 text-sm text-stone-500">
            Your business doesn&apos;t have its own subdomain set up yet — ask the platform operator to enable it
            first (Platform Admin &gt; Subdomain setup).
          </p>
        ) : (
          <form action={updateStorefrontSettings} className="space-y-3">
            <label className="flex items-center gap-2 text-sm text-stone-700">
              <input
                type="checkbox"
                name="storefrontEnabled"
                defaultChecked={business.storefrontEnabled}
                className="h-4 w-4 rounded border-stone-300"
              />
              Enable the public storefront
            </label>
            <div>
              <label className="label">WhatsApp contact number</label>
              <input
                className="input"
                name="whatsappContactNumber"
                defaultValue={business.whatsappContactNumber ?? ""}
                placeholder="94771234567"
              />
              <p className="mt-1 text-xs text-stone-400">
                Country code first, digits only — this is where a visitor&apos;s &quot;Enquire&quot; tap on the
                storefront opens a chat. Leave blank to hide the enquire button for now.
              </p>
            </div>
            <button type="submit" className="btn-primary text-sm">
              Save
            </button>
            {business.storefrontEnabled && storefrontUrl && (
              <p className="pt-1 text-sm text-stone-500">
                Live at{" "}
                <a href={storefrontUrl} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                  {storefrontUrl}
                </a>
              </p>
            )}
          </form>
        )}
      </div>

      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <WhatsappLogo size={20} className="text-brand-500" aria-hidden="true" />
          WhatsApp orders (inbound)
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          Lets customers message your business&apos;s own WhatsApp number and have the order land on the{" "}
          <a href="/whatsapp-orders" className="text-brand-700 hover:underline">
            WhatsApp Orders
          </a>{" "}
          review queue. This is a different id from the contact number above — it&apos;s the <strong>Phone number
          ID</strong> Meta shows once your number is registered under this platform&apos;s shared WhatsApp App (Meta
          Business Suite &gt; WhatsApp &gt; API Setup), not a phone number you type in yourself.
        </p>
        <form action={updateWhatsAppInboundSettings} className="space-y-3">
          <div>
            <label className="label">Phone number ID</label>
            <input
              className="input"
              name="whatsappPhoneNumberId"
              defaultValue={business?.whatsappPhoneNumberId ?? ""}
              placeholder="109xxxxxxxxxxxxxx"
            />
            <p className="mt-1 text-xs text-stone-400">
              Leave blank if you haven&apos;t connected a WhatsApp number yet — inbound messages to an unconnected
              number are simply ignored, never routed to another business.
            </p>
          </div>
          <button type="submit" className="btn-primary text-sm">
            Save
          </button>
        </form>
      </div>

      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <Certificate size={20} className="text-brand-500" aria-hidden="true" />
          GemLab certification
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          Connects this business to <span className="font-medium text-ink-800">Gem Research Lab Ceylon (GRL)</span> so
          staff can link GRL certificates to inventory items, send stones to the lab for certification, and keep every
          certificate&apos;s status up to date automatically.
        </p>

        {!gemLabConfigured ? (
          <p className="rounded-lg bg-stone-50 px-4 py-3 text-sm text-stone-500">
            This server isn&apos;t set up for GemLab yet — see <code>DEPLOY.md</code> for the <code>GEMLAB_API_BASE_URL</code>{" "}
            environment variable.
          </p>
        ) : gemLabIntegration ? (
          <div className="space-y-3">
            {gemLabAccess.state === "needs_attention" ? (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-medium text-red-800">
                  <XCircle size={18} weight="bold" aria-hidden="true" />
                  Needs attention — the lab no longer accepts this key
                </p>
                <p className="mt-1 text-sm text-red-700">
                  Certificates can&apos;t be checked or refreshed until a new key is saved
                  {gemLabIntegration.attentionSince && <> (since {formatDateTime(gemLabIntegration.attentionSince)})</>}. Ask the
                  lab for a new key and paste it below.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-medium text-green-800">
                  <CheckCircle size={18} weight="bold" aria-hidden="true" />
                  Connected to {gemLabIntegration.laboratoryName || DEFAULT_LABORATORY_NAME}
                </p>
                <p className="mt-1 text-sm text-green-700">
                  Key <span className="font-mono">{gemLabIntegration.apiKeyPrefix}…</span> — connected{" "}
                  {formatDateTime(gemLabIntegration.connectedAt)} by {gemLabIntegration.connectedBy.name}.
                </p>
              </div>
            )}

            {gemLabAccess.state === "ready" && (
              <div className="rounded-lg border border-stone-200 px-4 py-3">
                <p className="text-sm font-medium text-ink-900">What this key can do</p>
                {gemLabIntegration.accessCheckedAt ? (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {[
                      { ok: gemLabAccess.canLookupCertificates, label: "Look up and link certificates" },
                      { ok: gemLabAccess.canSendRequests, label: "Send stones to the lab for certification" },
                      { ok: gemLabAccess.canReadRequests, label: "Follow certification requests as the lab works on them" },
                    ].map((row) => (
                      <li key={row.label} className={`flex items-start gap-2 ${row.ok ? "text-stone-700" : "text-stone-500"}`}>
                        {row.ok ? (
                          <CheckCircle size={16} weight="bold" className="mt-0.5 shrink-0 text-green-700" aria-hidden="true" />
                        ) : (
                          <XCircle size={16} weight="bold" className="mt-0.5 shrink-0 text-stone-400" aria-hidden="true" />
                        )}
                        <span>
                          {row.label}
                          <span className="sr-only">{row.ok ? " — yes" : " — no"}</span>
                          {!row.ok && <span className="text-xs"> — not included; ask the lab for a new key with this access</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-stone-500">
                    Not checked yet — the lab couldn&apos;t be reached when this key was saved. Use Test connection.
                  </p>
                )}
                <p className="mt-3 text-xs text-stone-500">
                  {gemLabIntegration.lastRefreshAt
                    ? `Certificates last checked with the lab ${formatDateTime(gemLabIntegration.lastRefreshAt)}.`
                    : "Certificates haven't been checked with the lab yet — that happens automatically every 15 minutes once the scheduled refresh is set up (see DEPLOY.md)."}
                </p>
                {gemLabIntegration.lastRefreshError && gemLabIntegration.lastRefreshErrorAt && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-800">
                    <WarningCircle size={14} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
                    {REFRESH_FAILURE_MESSAGES[gemLabIntegration.lastRefreshError as RefreshFailure] ??
                      REFRESH_FAILURE_MESSAGES.UNREACHABLE}{" "}
                    (last tried {formatDateTime(gemLabIntegration.lastRefreshErrorAt)})
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <form action={checkGemLabConnection}>
                <button type="submit" className="btn-secondary min-h-[44px] text-sm">
                  Test connection
                </button>
              </form>
              <DisconnectGemLabButton action={disconnectGemLabIntegration} />
            </div>

            <details className="rounded-lg border border-stone-200" open={gemLabAccess.state === "needs_attention"}>
              <summary className="flex min-h-[44px] cursor-pointer items-center px-4 text-sm font-medium text-ink-900">
                Replace the key
              </summary>
              <form action={saveGemLabApiKey} className="space-y-3 px-4 pb-4">
                <div>
                  <label className="label" htmlFor="gemlab-replace-key">
                    New key from the lab
                  </label>
                  <input
                    id="gemlab-replace-key"
                    className="input min-h-[44px] font-mono"
                    name="apiKey"
                    type="password"
                    autoComplete="off"
                    placeholder="Paste the new key"
                    required
                  />
                  <p className="mt-1 text-xs text-stone-500">
                    The key is checked with the lab first — if the lab doesn&apos;t accept it, the current one is kept.
                  </p>
                </div>
                <button type="submit" className="btn-primary min-h-[44px] text-sm">
                  Save new key
                </button>
              </form>
            </details>
          </div>
        ) : (
          <form action={saveGemLabApiKey} className="space-y-3">
            <div>
              <label className="label" htmlFor="gemlab-key">
                Key from the lab
              </label>
              <input
                id="gemlab-key"
                className="input min-h-[44px] font-mono"
                name="apiKey"
                type="password"
                autoComplete="off"
                placeholder="Paste the key the lab gave you"
                required
              />
              <p className="mt-1 text-xs text-stone-500">
                Ask GRL for a &ldquo;Partner API key&rdquo; for your business with certificate and request access. The lab
                shows it only once, so paste it here right away. It is stored encrypted and never shown again.
              </p>
            </div>
            <button type="submit" className="btn-primary min-h-[44px] text-sm">
              Connect
            </button>
          </form>
        )}

        <form action={updateLabSystemLink} className="mt-5 border-t border-stone-100 pt-4">
          <h3 className="text-sm font-medium text-ink-900">Gem Research Lab staff system</h3>
          <label className="mt-2 flex min-h-[44px] cursor-pointer items-start gap-3 py-2 text-sm text-ink-800">
            <input
              type="checkbox"
              name="showGemLabStaffLink"
              defaultChecked={business?.showGemLabStaffLink ?? false}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-stone-300"
              aria-describedby="lab-system-link-help"
            />
            <span>Show Gem Research Lab system in the menu</span>
          </label>
          <p id="lab-system-link-help" className="text-xs text-stone-500">
            Adds a &ldquo;Gem Research Lab&rdquo; link to the menu for people who can see Certification. It opens the
            lab&apos;s own staff system in a new tab. Lab staff sign in there with their lab account — it is a
            separate login, and nothing about your account here is passed across. Only turn this on if your team works
            in the lab&apos;s system.
          </p>
          {!labSystemUrl && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
              <WarningCircle size={14} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                This server doesn&apos;t have the lab system&apos;s address yet (<code>GEMLAB_STAFF_APP_URL</code>, see{" "}
                <code>DEPLOY.md</code>), so the link won&apos;t appear until it is set.
              </span>
            </p>
          )}
          <button type="submit" className="btn-primary mt-3 min-h-[44px] text-sm">
            Save
          </button>
        </form>
      </div>

      <div className="card">
        <h2 className="mb-1 text-lg font-medium text-ink-900">GemLog OS</h2>
        <form action={updateGemLogLink}>
          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2 text-sm text-ink-800">
            <input
              type="checkbox"
              name="showGemLogLink"
              defaultChecked={business?.showGemLogLink ?? false}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-stone-300"
              aria-describedby="gemlog-link-help"
            />
            <span>Show GemLog OS in the menu</span>
          </label>
          <p id="gemlog-link-help" className="text-xs text-stone-500">
            Adds a &ldquo;GemLog OS&rdquo; link to the menu for people who can see Certification. It opens the
            platform in a new tab: the marketplace, sign-in for traders and shops, and sign-in for gem labs such as Gem
            Research Lab. It has its own sign-in.
          </p>
          {!gemLog && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
              <WarningCircle size={14} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                This server doesn&apos;t have the GemLog OS address yet (<code>GEMLOG_OS_URL</code>, see{" "}
                <code>DEPLOY.md</code>), so the link won&apos;t appear until it is set.
              </span>
            </p>
          )}
          <button type="submit" className="btn-primary mt-3 min-h-[44px] text-sm">
            Save
          </button>
        </form>
      </div>
    </div>
  );
}
