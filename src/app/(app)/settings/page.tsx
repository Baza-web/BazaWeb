import Link from "next/link";
import { canOpen, onlyFreeShop, TOOLS } from "@/lib/tools";
import { ACCESS, accessNow, onTrial } from "@/lib/upgradeRules";
import { CurrencySettings } from "@/components/CurrencySettings";
import { bookCurrencyLocked, ratesForBusiness } from "@/lib/exchangeRates";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { getDriveConnection, driveConnectConfigured, BACKUP_FOLDER_NAME } from "@/lib/googleDrive";
import { driveBackupHealth, healthText, reconnectHelps } from "@/lib/driveBackupStatus";
import { getMailConnection, mailConnectConfigured } from "@/lib/googleMail";
import {
  connectedLabsForSettings,
  gemLabConnectConfigured,
  gemLabStaffAppUrl,
} from "@/lib/gemlab";
import { ConnectedLabBlock } from "@/components/certification/ConnectedLabBlock";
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
  updateGemLogLink, updateMenuStyle,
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
  // With single tools, the settings for the rest of the system are left out.
  const wholeSystem = session.tools.length === 0;
  if (!canManageIntegrations(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const { error, success } = await searchParams;
  const [connection, configured, mailConnection, mailConfigured, labs, gemLabConfigured, business, branchCount, staffCount, rateTable, currencyLocked] =
    await Promise.all([
    getDriveConnection(),
    Promise.resolve(driveConnectConfigured()),
    getMailConnection(),
    Promise.resolve(mailConnectConfigured()),
    connectedLabsForSettings(session.businessId),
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
        simpleMenu: true,
        practiceFilledAt: true,
        grantedFree: true,
        ...ACCESS,
      },
    }),
    db.branch.count(),
    db.staff.count({ where: { active: true } }),
    ratesForBusiness(session.businessId, session.currency),
    bookCurrencyLocked(session.businessId),
  ]);

  const plan = PLAN_DETAILS[business ? accessNow(business).plan : "FREE"];
  const trying = business !== null && onTrial(business);
  const backup = connection ? driveBackupHealth(connection) : null;
  const backupTrouble = backup && healthText(backup);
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
            {trying && business.trialEndsAt
              ? `You are trying ${plan.label} free until ${formatDateTime(business.trialEndsAt)}.`
              : !wholeSystem
              ? `You have ${TOOLS.filter((t) => session.tools.includes(t.key)).map((t) => t.name).join(", ")}, on the terms we agreed with you.`
              : business.grantedFree
              ? `Free lifetime access on the ${plan.label} plan — no seat or branch limits apply.`
              : `You're on the ${plan.label} plan (${plan.priceLabel}).`}
          </p>
          <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
            <div>
              <p className="text-xs uppercase tracking-wide text-stone-400">Branches</p>
              <p className="text-lg font-medium text-ink-900">
                {branchCount}
                {!business.grantedFree && plan.maxBranches !== null && (
                  <span className="text-sm font-normal text-stone-500"> / {plan.maxBranches}</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-stone-400">Active staff</p>
              <p className="text-lg font-medium text-ink-900">
                {staffCount}
                {!business.grantedFree && plan.maxStaff !== null && (
                  <span className="text-sm font-normal text-stone-500"> / {plan.maxStaff}</span>
                )}
              </p>
            </div>
          </div>
          {onlyFreeShop(business.tools) ? (
            <Link href="/settings/plan" className={`${trying ? "btn-secondary" : "btn-primary"} mt-4 min-h-[44px]`}>
              {trying ? "Keep the full system" : "Get the full system"}
            </Link>
          ) : !business.grantedFree && (
            <p className="mt-4 text-sm text-stone-500">
              Need more {wholeSystem ? "seats" : "staff"} or branches?{" "}
              {wholeSystem ? (
                <a href="/pricing" target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                  Compare plans
                </a>
              ) : (
                <a href="/help?product=gemlog-os" className="text-brand-700 hover:underline">
                  Write to us
                </a>
              )}
              .
            </p>
          )}
        </div>
      )}

      <CurrencySettings table={rateTable} locked={currencyLocked} metals={wholeSystem} />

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

      <div className="card scroll-mt-20" id="drive-backup">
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
        ) : connection && backup ? (
          <div className="space-y-3">
            <div
              className={`space-y-1 rounded-lg border px-4 py-3 text-sm ${
                backupTrouble ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-800"
              }`}
            >
              <p className="flex items-center gap-1.5 font-medium">
                {backupTrouble ? <WarningCircle size={16} aria-hidden="true" /> : <CheckCircle size={16} aria-hidden="true" />}
                {backupTrouble ? "Not working" : backup.state === "waiting" ? "Connected" : "Working"}
              </p>
              {backupTrouble && <p>{backupTrouble}</p>}
              {backup.state === "waiting" && <p>The first backup runs tonight. Check here tomorrow that it says Working.</p>}
              <p>
                Last good backup:{" "}
                <span className="font-medium">
                  {connection.lastBackupSuccessAt ? formatDateTime(connection.lastBackupSuccessAt) : "none recorded yet"}
                </span>
              </p>
              {connection.lastBackupPhotosSkipped && (
                <p>Your records are included. Photos and files are not, because this server is shared by several businesses.</p>
              )}
              <p>
                Google account <span className="break-all font-medium">{connection.googleEmail}</span>, connected{" "}
                {formatDateTime(connection.connectedAt)} by {connection.connectedBy.name}.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {reconnectHelps(backup) && (
                <a href="/api/auth/google/drive/connect" className="btn-primary inline-flex text-sm">
                  <GoogleDriveLogo size={16} aria-hidden="true" />
                  Reconnect Google Drive
                </a>
              )}
              <form action={disconnectGoogleDrive}>
                <button type="submit" className="btn-danger text-sm">
                  Disconnect
                </button>
              </form>
            </div>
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

      {canOpen(session.tools, "/email") && (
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
      )}

      {wholeSystem && (
      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <Storefront size={20} className="text-brand-500" aria-hidden="true" />
          Public storefront
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          A read-only catalog page at your own subdomain, showing whichever Inventory items you&apos;ve marked
          &quot;Feature online&quot;. No checkout yet — visitors enquire over WhatsApp.
        </p>

        {business?.practiceFilledAt ? (
          <p className="rounded-lg bg-stone-50 px-4 py-3 text-sm text-stone-600">This is a practice account. Its made-up pieces are never shown to the public, so it has no public page.</p>
        ) : !business?.subdomainEnabled ? (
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
      )}

      {canOpen(session.tools, "/whatsapp-orders") && (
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
      )}

      {wholeSystem && (
      <div className="card">
        <h2 className="section-title mb-1 flex items-center gap-2">
          <Certificate size={20} className="text-brand-500" aria-hidden="true" />
          Gem labs
        </h2>
        <p className="mb-4 text-sm text-stone-500">
          Connect the gem labs you work with, such as Gem Research Lab Ceylon (GRL). Staff can then link their
          certificates to inventory items, send stones for certification, and every certificate&apos;s status stays up to
          date automatically.
        </p>

        {!gemLabConfigured ? (
          <p className="rounded-lg bg-stone-50 px-4 py-3 text-sm text-stone-500">
            This server isn&apos;t set up for GemLab yet — see <code>DEPLOY.md</code> for the <code>GEMLAB_API_BASE_URL</code>{" "}
            environment variable.
          </p>
        ) : (
          <div className="space-y-4">
            {labs.map((lab) => (
              <ConnectedLabBlock key={lab.id} lab={lab} />
            ))}
            {labs.length > 0 ? (
              <details className="rounded-lg border border-stone-200">
                <summary className="flex min-h-[44px] cursor-pointer items-center px-4 text-sm font-medium text-ink-900">
                  Connect another lab
                </summary>
                <div className="px-4 pb-4">
                  <ConnectLabForm />
                </div>
              </details>
            ) : (
              <ConnectLabForm />
            )}
          </div>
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
      )}

      {wholeSystem && (
      <div className="card">
        <h2 className="mb-1 text-lg font-medium text-ink-900">Menu</h2>
        <form action={updateMenuStyle}>
          <fieldset>
            <legend className="text-sm text-stone-500">For everyone in this business.</legend>
            {[
              { value: "FULL", label: "Full menu", help: "Every page, in groups that open when tapped. For shops with staff, orders and a workshop." },
              { value: "SHORT", label: "Short menu", help: "Stock, booths, certificates, sales, customers and memos. The rest is one tap away under “More”. For gem traders." },
            ].map((option) => (
              <label key={option.value} className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2 text-sm text-ink-800">
                <input
                  type="radio"
                  name="menu"
                  value={option.value}
                  defaultChecked={(option.value === "SHORT") === Boolean(business?.simpleMenu)}
                  className="mt-0.5 h-5 w-5 shrink-0 border-stone-300"
                />
                <span>
                  {option.label}
                  <span className="block text-xs text-stone-500">{option.help}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <button type="submit" className="btn-primary mt-3 min-h-[44px] text-sm">
            Save
          </button>
        </form>
      </div>
      )}

      {wholeSystem && (
      <div className="card">
        <h2 className="mb-1 text-lg font-medium text-ink-900">GemLog Marketplace</h2>
        <form action={updateGemLogLink}>
          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-2 text-sm text-ink-800">
            <input
              type="checkbox"
              name="showGemLogLink"
              defaultChecked={business?.showGemLogLink ?? false}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-stone-300"
              aria-describedby="gemlog-link-help"
            />
            <span>Show GemLog Marketplace in the menu</span>
          </label>
          <p id="gemlog-link-help" className="text-xs text-stone-500">
            Adds a &ldquo;GemLog Marketplace&rdquo; link to the menu for people who can see Certification. It opens
            in a new tab: the public marketplace, sign-in for traders and shops, and sign-in for gem labs such as Gem
            Research Lab. It has its own sign-in.
          </p>
          {!gemLog && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
              <WarningCircle size={14} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                This server doesn&apos;t have the marketplace&apos;s address yet (<code>GEMLOG_OS_URL</code>, see{" "}
                <code>DEPLOY.md</code>), so the link won&apos;t appear until it is set.
              </span>
            </p>
          )}
          <button type="submit" className="btn-primary mt-3 min-h-[44px] text-sm">
            Save
          </button>
        </form>
      </div>
      )}
    </div>
  );
}

function ConnectLabForm() {
  return (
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
          aria-describedby="gemlab-key-help"
          required
        />
        <p id="gemlab-key-help" className="mt-1 text-xs text-stone-500">
          Ask the lab for a &ldquo;Partner API key&rdquo; for your business with certificate and request access. The key
          tells us which lab it is for. The lab shows it only once, so paste it here right away. It is stored encrypted
          and never shown again.
        </p>
      </div>
      <button type="submit" className="btn-primary min-h-[44px] text-sm">
        Connect
      </button>
    </form>
  );
}
