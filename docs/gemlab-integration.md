# GemLab certification — how the integration works (Phase 1)

GemLab is the system gem laboratories run on; Gem Research Lab Ceylon (GRL)
is the first of them. A business can connect one lab or several.
It is a separate product with its own database, logins and deployment. This
ERP talks to it over GemLab's **Partner API v1** and nothing else — no
shared database, no shared login.

Turning it on for a server (environment variables, cron line, how to get a
key) is in [`DEPLOY.md`](../DEPLOY.md) under "GemLab certification". This
page is for whoever maintains the code.

## What it does

| Where | What the shop sees |
| --- | --- |
| Inventory → an item → **Lab certificates** card | Type a certificate number → **Look up** (every connected lab is asked at once; nobody has to know which one issued it) → the lab's facts next to the item's, with "Matches" / "Looks different" per line → **Link**. A mismatch warns but never blocks. A linked certificate shows its number, status (in words, not just colour), issue date, key facts, **Verify online**, when it was last checked, **Refresh** and **Unlink** (asks first). An item can carry several certificates; a certificate number can be linked to one item per business. |
| Same card | **Send to GRL for certification** (with several labs: **Send to a lab for certification**, and the form asks which) → a short form → the request's progress in plain words ("Requested — deliver the stone to the lab", "Received by lab · sample …", "Certified", "The lab couldn't certify this — reason"). **Cancel request** while the lab hasn't received the stone. When the lab issues the certificate it is linked to the item by itself. |
| Inventory list and its spreadsheet export | "Lab certified" / "Sent to a lab" / "Certificate needs attention" marks, a **Lab certificate** filter, a "Lab certificates" column in the export. |
| **Certification** (menu) | Every linked certificate and every request of the business, filters (valid / needs attention / requests), **Refresh all**. |
| Sale invoice | Certificate number under the line, with a verify link on screen and the address printed on paper. Valid certificates only. |
| Public storefront item page, storefront list, marketplace card | "Certified by" and the lab's name, type, number, and a link to verify with the lab. See "What the public sees". |
| Notifications | Owner and Admins are told when a certificate is revoked, replaced or can no longer be found at the lab, when a request is certified or turned down, and when a lab stops accepting the business's key. Whoever sent a request is told when the lab receives the stone and how it ends. |
| Settings → Gem labs (Owner) | Connect a lab, connect another, replace / disconnect each lab's key, see what each key can do, and the optional "Gem Research Lab" menu link (DEPLOY.md). |

Activity log entries are written for: link, unlink, request, cancel,
connecting/replacing/removing the key, and the menu-link switch.

Certification is **not** tied to a subscription plan: it hangs off
Inventory, which every plan has.

## Data flow

```
                 Settings (Owner)                    cron, every 15 min
                  paste key                     /api/cron/gemlab-refresh?token=…
                      │                                     │
                      ▼                                     ▼
 item card ──► certification/actions.ts ──► gemlabSync.ts ──┤  one business at a time,
 Certification page      (server actions)   (what to store) │  one lab at a time
                                                 │          │
                                                 ▼          │
                                           gemlabApi.ts ◄───┘   the only code that makes
                                           (HTTP client)        the HTTP call
                                                 │
                                                 ▼
                              ${GEMLAB_API_BASE_URL}/api/v1/partner/…
                                                 │  every answer goes through
                                                 ▼
                                         gemlabContract.ts  (shape checks, link rules)
                                                 │
                                                 ▼
                    GemLabCertificateLink / GemLabSubmission rows (a stored copy)
                                                 │
        ┌────────────────────────────┬───────────┴──────────────┬──────────────────────┐
        ▼                            ▼                          ▼                      ▼
  item card, lists           sale invoice              storefront, marketplace    notifications
  (gemlabViews.ts)                                     (gemlabPublic.ts)
```

Everything a page shows comes from the **stored copy**. No page — staff or
public — waits on GemLab to render; only the explicit actions (look up,
link, request, cancel, refresh) and the cron call the lab.

### The calls

| Partner API call | Used for | Access the key needs |
| --- | --- | --- |
| `GET /me` | Connecting a key; learning which lab it is and what it may do (re-checked daily, hourly while the key is being rejected) | `partner:ping` |
| `GET /certificates/{number}` | Look up, link | `partner:certificates:read` |
| `POST /certificates/status` (up to 100 numbers a call) | Re-checking linked certificates | `partner:certificates:read` |
| `POST /submissions` | Sending a certification request | `partner:submissions:write` |
| `POST /submissions/{id}/cancel` | Cancelling one | `partner:submissions:write` |
| `GET /submissions?updatedSince=…` and `GET /submissions/{id}` | Following requests | `partner:submissions:read` |

The request's `externalReference` is the inventory item's id: stable for
the life of the item, opaque, and safe in a URL. (The SKU can be edited, so
it goes in the description instead.) Sending the same reference twice
returns the same request, which makes a double click harmless.

Requests are polled with a moving "changed since" time kept per connection,
with a five-minute overlap so nothing is missed between runs.

### Files

| File | Role |
| --- | --- |
| `src/lib/gemlabContract.ts` | The API's shapes as zod schemas, the verification-link rule, certificate-number format, item-versus-certificate comparison. No I/O — importable anywhere, unit-tested in `tests/gemlab-contract.spec.ts`. |
| `src/lib/gemlabApi.ts` | Typed HTTP client: one function per call, timeouts, bounded retries, error kinds. |
| `src/lib/gemlab.ts` | The connection: key storage (encrypted), access, "needs attention", the lab-system link. |
| `src/lib/gemlabSync.ts` | Turning the lab's answers into rows: link, refresh certificates, refresh requests, auto-link, notifications. |
| `src/lib/gemlabViews.ts` | What staff pages read; filters; plain-words status text. |
| `src/lib/gemlabPublic.ts` | The only thing public pages read. |
| `src/app/(app)/certification/actions.ts` | Server actions (permission checks live here). |
| `src/app/(app)/certification/page.tsx` | Certification page. |
| `src/components/certification/*` | The card, badges, public certificate line. |
| `src/app/api/cron/gemlab-refresh/route.ts` | Scheduled refresh. |
| `scripts/fake-gemlab-partner-api.mjs` | A stand-in lab for development and tests. |

### Data model

- **`GemLabIntegration`** — one **connection**: a business and a lab, with
  the encrypted key, what the key may do, last refresh, "needs attention".
  Unique on (`businessId`, `laboratoryId`). `laboratoryId` is empty only
  while a key was saved without reaching the lab; once the lab says who it
  is, the row gets its lab, or hands its key to the connection that lab
  already has.
- **`GemLabCertificateLink`** — one linked certificate on one item: number,
  which lab (`laboratoryId`), type, status, dates, the lab's description of the stone (`subject`, JSON
  — the copy pages render), the verification link (only if it passed the
  rule below), `lastSyncedAt`, and `missingAtLabSince` when the lab no
  longer returns it. Unique on (`businessId`, `certificateNumber`); indexed
  by item and by (`businessId`, `status`).
- **`GemLabSubmission`** — one certification request: which lab it went to
  (`laboratoryId`, `laboratoryName`), the lab's id for it,
  status, sample number, certificate numbers, rejection reason,
  `lastSyncedAt`, and `certificatesLinkedAt` (set once its certificates
  have been linked, so a certificate someone deliberately unlinks is not
  linked again). Unique on (`businessId`, `gemlabSubmissionId`).
- `Business.showGemLabStaffLink` — the menu-link switch, off by default.

All three tables carry `businessId` and are covered by the automatic
per-business scoping in `src/lib/db.ts` like every other model. The cron
route and the public pages run without a signed-in user, where that
scoping does not apply, so every query there names the business itself.

Deleting an inventory item (`src/lib/deletion.ts`): its certificate links
go with it; an item with a request still open at the lab can't be deleted
until the request is cancelled or finished; finished requests are removed
with the item.

## Rules that protect the shop

**A lab only answers for its own certificates.** Asked about another lab's
certificate, a lab truthfully says "not found" — which would flag a good
certificate as withdrawn and take it off the shop. So every re-check,
request poll and cancel is limited to rows with that connection's
`laboratoryId`. Rows of a lab that is no longer connected are left as they
are, and age off the public pages by the 7-day rule. When people pick a lab
in a form, the connection id that comes back is looked up among the
caller's own business's connections.

**The lab is treated as an outside service whose answers can be wrong.**

- Every response is checked against the contract before anything is
  stored. A response that doesn't fit is reported as "the lab's answer
  couldn't be read" and nothing changes.
- Strings from the lab are rendered as text only — never as HTML.
- A verification link is stored and shown only if it is `https` and its
  host is the API's host, that host's parent, or one named in
  `GEMLAB_VERIFY_HOSTS`; no user name or password in it. (Outside
  production, `http://localhost` is also accepted when the API itself is
  on localhost.) A certificate whose link fails the rule is still shown —
  without a link, and it stays off public pages.
- The lab's address comes only from `GEMLAB_API_BASE_URL`. Nothing a user
  types becomes part of the host; certificate numbers and request ids are
  checked against a strict pattern before they go into a path.
- The key is encrypted at rest, sent only in the `Authorization` header to
  that one address, and never written to a log, an error message, the
  activity log or a page. Only its first characters are kept for display.

**A certificate that isn't valid is never presented as valid.**

- Linking a certificate the lab has already revoked is refused.
- A certificate that comes back from the lab as revoked or superseded is
  marked on the item, drops off invoices and public pages, and Owner and
  Admins are notified once. For a superseded certificate the replacement
  is linked to the same item automatically.
- A certificate the lab no longer returns at all is flagged "needs
  attention" (`missingAtLabSince`) rather than deleted.

### What the public sees

`gemlabPublic.ts` is the single place public pages get certificates from.
A certificate appears publicly only when **all** of these hold:

1. status is ISSUED or AMENDED;
2. the lab still returns it;
3. it has a verification link that passed the rule above;
4. it was last confirmed with the lab within 7 days (`PUBLIC_MAX_AGE_DAYS`).

Rule 4 means that if the scheduled check stops working — cron not
installed, key rejected, lab unreachable for a week — public pages stop
vouching for certificates nobody has re-checked, instead of showing them
forever.

Public pages show the lab's name, the certificate type, its number and the
verify link. They never show the gemmological detail, never show a revoked
certificate, and never call the lab while rendering.

A fifth rule holds since December 2026: the certificate can be about the
piece (`whyNotThisPiece`): the same weight for a loose stone, and it stands in
one business only (`rivalLinks`).

### Certificates put on by their QR, without a key

`gemlabCheck.ts` asks GEM LABS' open check (`GET /api/v1/public/verify/{number}`
and `/verify/qr/{code}`), which answers anybody who holds the paper. It serves
the public page `/verify`, a seller without a connected lab
(`GemLabCertificateLink.publicCheck`), and `refreshPrinted()` in the cron. The
code from the QR is proof of holding the paper: it is never stored or shown.
When the business later connects that lab with a key, the same link becomes an
ordinary one. Reports of labs outside GemLab OS are `StoneReport`, their soft
copies `StoneReportCopy`, served only by `/api/stone-report/[id]`.

### Where the stone is

`src/lib/gemlabCustody.ts` ties a request to stone custody ("Where is my stock"):

| What happens | The stone |
|---|---|
| Request sent | Nothing moves: it is still in the shop and can be sold |
| Lab confirms receipt (or is first seen as certified) | **At lab**, off sale and off the public shop, with a "Sent to lab" movement carrying the lab's sample number |
| Lab certifies or rejects | Still **At lab**: it isn't back in the shop yet |
| Someone presses **Stone is back** on the item | In stock again, with a "Back from lab" movement and the certificate number |

Only a single piece that is in stock is moved. A reserved or in-repair stone,
or a line of several pieces, keeps its status. **Stone is back** needs no
answer from the lab, so it works when the lab is offline or was disconnected;
it follows the same rule as the other item-level actions (own branch, not
Accountant/Craftsman/Creative). An older request to change the status can't be
approved while the stone is away.

## When things go wrong

| Situation | What happens |
| --- | --- |
| Lab unreachable, slow (timeout) or answering 5xx | Interactive actions: one retry, then "Couldn't reach the lab — try again in a moment"; the card keeps showing the stored copy with when it was last checked. Cron: up to three retries with growing waits, then the failure is recorded for that business and the run moves on to the next one. |
| Lab says "too many requests" (429) | The wait it asks for (`Retry-After`) is respected up to a limit (1.5 s for a person waiting, 20 s for the cron); after that: "The lab is busy right now — try again in a minute." Nothing is lost; the next run picks up. |
| The lab rejects the key (401) | That connection is marked "needs attention": a banner on Settings and Certification, one notification to Owner and Admins. Its refresh is skipped (re-tried hourly) and **the business's other labs and other businesses are unaffected**. Linked certificates keep their last known status. Pasting a working key clears it. |
| The key lacks some access (403 / not in `GET /me`) | The matching control is replaced by an explanation ("This key can't look up certificates…", "This key can't send certification requests…"). Everything the key does allow keeps working. |
| The lab's answer doesn't match the contract | Reported, nothing stored. In a batch, well-formed entries are still applied and the malformed ones counted. |
| `GEMLAB_API_BASE_URL` not set | Owners see a one-line hint on Settings. The item card says certification isn't set up and offers nothing to press; other staff see nothing confusing. The cron answers "skipped". |
| Business not connected | Owners get a hint with a link to Settings; other staff are told to ask the Owner. Certificates linked earlier are still shown. |
| Two people act at once | Link is guarded by the unique constraint ("already linked to another item …"); status updates only apply if the row is still in the state that was read. |

## Who can do what

Every rule below is enforced on the server — in the page, the server
action or the route — using the predicates in `src/lib/rbac.ts`, and each
action also loads the item **within the caller's business** and checks the
branch. Hiding a button is never the control.

| | Owner | Admin | Manager | Sales | Accountant | Craftsman | Creative |
| --- | --- | --- | --- | --- | --- | --- | --- |
| See a certificate on an item they can open | yes | yes | yes | yes | yes | yes | yes |
| Certification page (`canViewCertification`) | yes | yes | yes | yes | yes | no | no |
| Look up, link, unlink, request, cancel, refresh, "Stone is back" for one item (`canChangeItemCertification`) | yes | yes | own branch | own branch | no | no | no |
| Refresh all (`canRefreshAllCertification`) | yes | yes | no | no | no | no | no |
| Connect / replace / test / disconnect a lab (`canManageIntegrations`) | yes | no | no | no | no | no | no |
| "Gem Research Lab" menu switch (`canManageLabSystemLink`; the Settings page itself is Owner-only) | yes | action only | no | no | no | no | no |

"Own branch" means the item's branch is the person's branch; Owner and
Admin are company-wide. The cron route accepts only `CRON_TOKEN`.

## Tests

| Suite | What it proves |
| --- | --- |
| `tests/gemlab-contract.spec.ts` | The parsers accept responses recorded from the real GemLab server (`tests/fixtures/gemlab-partner-api`) and reject error bodies; the verification-link rule; the comparison. Needs no server. |
| `tests/gemlab-e2e.spec.ts` | The whole feature through the browser against the stand-in lab, including the failure cases above, at desktop and phone widths. |
| `tests/gemlab-authorization.spec.ts` | Every server action called directly with the session of each role that must be refused, of a manager from another branch, and of another business's Owner — with "nothing changed in the database" checks and an allowed control for each. |
| `tests/gemlab-tenant-leak.spec.ts` | Two businesses at the same lab: nothing crosses on pages, export, notifications, public pages or the cron — even though the stand-in lab deliberately hands each business's key the other's requests. |
| `tests/gemlab-stone-custody.spec.ts` | Where the stone is during certification: in the shop until the lab has it, then At lab and off sale, back only when someone presses "Stone is back"; the same call refused for blocked roles, another branch and another business; a printed sticker opens its stone. |
| `tests/gemlab-several-labs.spec.ts` | One business with two labs: look-up without choosing, sending to the chosen lab, each lab re-checked for its own certificates only, one lab's rejected key or disconnect leaving the other alone, another business's connection refused. |
| `tests/gemlab-lab-link.spec.ts` | The optional menu link. |
| `tests/certificates.spec.ts` | Verify page, a certificate put on by its QR (wrong weight, withdrawn, already in another shop), reports of other labs, who may open a soft copy, the platform owner's "Found it", the daily re-check. |
| `tests/rbac-matrix.spec.ts` | `/certification` is in the page-access matrix. |

How to run them is at the end of the DEPLOY.md section.

## Not in Phase 1

- No certificate PDFs or images are fetched or stored — the verify link is
  the lab's own page.
- No webhooks: changes arrive at the next 15-minute check (or **Refresh**).
- An item sent to the lab keeps its normal stock status; there is no
  separate "at the lab" stock state, only the "Sent to a lab" mark on the
  list.
- No single sign-on between the ERP and the lab's staff system.
