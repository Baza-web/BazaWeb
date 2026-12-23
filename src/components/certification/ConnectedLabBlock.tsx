import type { GemLabIntegration } from "@prisma/client";
import { CheckCircle, WarningCircle, XCircle } from "@/components/icons";
import { checkGemLabConnection, disconnectGemLabIntegration, saveGemLabApiKey } from "@/app/(app)/settings/actions";
import { DEFAULT_LABORATORY_NAME, describeGemLabAccess } from "@/lib/gemlab";
import { REFRESH_FAILURE_MESSAGES, type RefreshFailure } from "@/lib/gemlabSync";
import { formatDateTime } from "@/lib/utils";
import { DisconnectGemLabButton } from "./DisconnectGemLabButton";

/**
 * One connected lab on the Settings page (Owner only — the page and every
 * action used here check that): is it working, what its key can do, and
 * test / replace the key / disconnect. Server component; the key itself is
 * not in what it is given, only its first few characters.
 */
export function ConnectedLabBlock({ lab }: { lab: Omit<GemLabIntegration, "encryptedApiKey"> & { connectedBy: { name: string } } }) {
  const access = describeGemLabAccess(lab);
  const name = lab.laboratoryName || (lab.accessCheckedAt ? DEFAULT_LABORATORY_NAME : "Lab not identified yet");
  const inputId = `gemlab-replace-key-${lab.id}`;
  return (
    <section className="space-y-3" aria-label={name}>
      {access.state === "needs_attention" ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-medium text-red-800">
            <XCircle size={18} weight="bold" aria-hidden="true" />
            {name} needs attention — it no longer accepts this key
          </p>
          <p className="mt-1 text-sm text-red-700">
            Certificates can&apos;t be checked or refreshed until a new key is saved
            {lab.attentionSince && <> (since {formatDateTime(lab.attentionSince)})</>}. Ask the
            lab for a new key and paste it below.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-medium text-green-800">
            <CheckCircle size={18} weight="bold" aria-hidden="true" />
            Connected to {name}
          </p>
          <p className="mt-1 text-sm text-green-700">
            Key <span className="font-mono">{lab.apiKeyPrefix}…</span> — connected{" "}
            {formatDateTime(lab.connectedAt)} by {lab.connectedBy.name}.
          </p>
        </div>
      )}

      {access.state === "ready" && (
        <div className="rounded-lg border border-stone-200 px-4 py-3">
          <p className="text-sm font-medium text-ink-900">What this key can do</p>
          {lab.accessCheckedAt ? (
            <ul className="mt-2 space-y-1.5 text-sm">
              {[
                { ok: access.canLookupCertificates, label: "Look up and link certificates" },
                { ok: access.canSendRequests, label: "Send stones to the lab for certification" },
                { ok: access.canReadRequests, label: "Follow certification requests as the lab works on them" },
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
            {lab.lastRefreshAt
              ? `Certificates last checked with the lab ${formatDateTime(lab.lastRefreshAt)}.`
              : "Certificates haven't been checked with the lab yet — that happens automatically every 15 minutes once the scheduled refresh is set up (see DEPLOY.md)."}
          </p>
          {lab.lastRefreshError && lab.lastRefreshErrorAt && (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-800">
              <WarningCircle size={14} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />
              {REFRESH_FAILURE_MESSAGES[lab.lastRefreshError as RefreshFailure] ??
                REFRESH_FAILURE_MESSAGES.UNREACHABLE}{" "}
              (last tried {formatDateTime(lab.lastRefreshErrorAt)})
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <form action={checkGemLabConnection.bind(null, lab.id)}>
          <button type="submit" className="btn-secondary min-h-[44px] text-sm">
            Test connection
          </button>
        </form>
        <DisconnectGemLabButton laboratoryName={name} action={disconnectGemLabIntegration.bind(null, lab.id)} />
      </div>

      <details className="rounded-lg border border-stone-200" open={access.state === "needs_attention"}>
        <summary className="flex min-h-[44px] cursor-pointer items-center px-4 text-sm font-medium text-ink-900">
          Replace the key
        </summary>
        <form action={saveGemLabApiKey} className="space-y-3 px-4 pb-4">
          <input type="hidden" name="connectionId" value={lab.id} />
          <div>
            <label className="label" htmlFor={inputId}>
              New key from the lab
            </label>
            <input
              id={inputId}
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
    </section>
  );
}
