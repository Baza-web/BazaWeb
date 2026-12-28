# Deploying Baza ERP to your own VPS

This stack is self-contained: the app, its database, and an Nginx reverse
proxy with automatic HTTPS, all run via Docker Compose on a single server.
No third-party platform account is required.

## 1. Get a server and point your domain at it

- Any VPS works (DigitalOcean, Hetzner, Linode, a cheap AWS/GCP instance,
  etc.). 2 vCPU / 4 GB RAM is comfortable for a team of 20+ across a few
  branches; even 1 vCPU / 2 GB works for a smaller team.
- Use Ubuntu 22.04 or 24.04.
- In your domain's DNS settings, create an **A record** pointing a
  subdomain (e.g. `operation.baza-boutique.com`) at the server's public IP address.
  Wait for it to propagate (`dig operation.baza-boutique.com` should show your IP).

## 2. Install Docker on the server

SSH into the server, then:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in after this
```

## 3. Get the code onto the server

```bash
git clone <your-repo-url> bazaweb
cd bazaweb
```

(Or `scp`/`rsync` the project folder if you aren't using git for this.)

## 4. Configure secrets

```bash
cp .env.example .env
nano .env
```

Fill in:

- `POSTGRES_PASSWORD` — any strong random password.
- `AUTH_SECRET` — generate with `openssl rand -base64 48`.
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` — generate with:
  ```bash
  npx --yes tsx -e "console.log(JSON.stringify(require('web-push').generateVAPIDKeys()))"
  ```
  (You can leave these blank to launch without push notifications — in-app
  notifications still work either way. You can add these later and redeploy.)
- `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` / `SEED_OWNER_NAME` — the first
  account you'll log in with. **`SEED_OWNER_PASSWORD` is required** — pick a
  real, unique password yourself; the app refuses to create the account
  with no password, a short one, or a known default like `ChangeMe123!`, so
  the very first login can't be guessed. You can still change it later from
  Staff → your account.

## 5. First boot: get a TLS certificate

Nginx needs a config before it can start, and Let's Encrypt needs Nginx
running (on plain HTTP) before it can issue a certificate. Do it in this
order:

```bash
mkdir -p nginx/conf.d
cp nginx/app.http-only.conf nginx/conf.d/app.conf
sed -i 's/YOUR_DOMAIN/operation.baza-boutique.com/' nginx/conf.d/app.conf

docker compose up -d db app nginx
```

Wait ~20 seconds for the app to build and start migrations, then confirm
`http://operation.baza-boutique.com` loads the login page (it's fine that it's not
HTTPS yet).

Now request the certificate:

```bash
docker compose run --rm --entrypoint certbot certbot certonly --webroot \
  -w /var/www/certbot \
  -d operation.baza-boutique.com \
  --email you@yourbusiness.com --agree-tos --no-eff-email
```

(The `--entrypoint certbot` is required — the `certbot` service's default
entrypoint is a renewal loop, which would otherwise silently swallow this
one-off command.)

If that succeeds, switch Nginx to the HTTPS config:

```bash
cp nginx/app.ssl.conf nginx/conf.d/app.conf
sed -i 's/YOUR_DOMAIN/operation.baza-boutique.com/g' nginx/conf.d/app.conf
docker compose exec nginx nginx -s reload
docker compose up -d certbot   # starts the auto-renewal loop
```

Your team can now reach the app at `https://operation.baza-boutique.com`.

Renewing the certificate on disk doesn't make Nginx pick it up — Nginx only
re-reads certificate files on a reload. Add a weekly cron job to renew (if
due) and reload:

```bash
(crontab -l 2>/dev/null; echo "0 3 * * 0 cd $HOME/bazaweb && ./scripts/renew-cert.sh >> $HOME/baza-backups/renew.log 2>&1") | crontab -
```

## 6. First login

Sign in with the `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` from your `.env`.
Then, in order:

1. **Staff → your account** isn't self-editable yet, so for now just note
   the temporary password is meant to be shared once, not reused — create
   your real staff accounts next and treat the seed account as the
   emergency owner login.
2. **Branches** — add your other branch(es) if you have more than one.
3. **Staff** — create an account per team member with the right role:
   - **Owner / Admin** — full access to everything, every branch.
   - **Branch Manager** — full access, scoped to their own branch.
   - **Sales** — inventory, customers, sales, within their branch.
   - **Accountant** — accounting/ledger, across branches.
   - **Craftsman** — tasks and inventory status (e.g. marking repairs).
4. Share each person's email + temporary password with them directly
   (there's no self-service password reset yet — see Limitations below).

## Adding more businesses (running several companies on one deployment)

This app is multi-tenant: every business's data (inventory, sales, staff,
accounting — everything) is fully isolated from every other business, even
though they share one deployment. Your first business was created by the
first-login step above; use this to add a second, third, etc.

1. In your `.env` on the server, set a token (same idea as `SETUP_TOKEN`,
   generate with `openssl rand -hex 24` or similar):
   ```
   PROVISION_TOKEN=<a long random string>
   ```
   Redeploy (`docker compose up -d --build app`) so it takes effect.
2. Visit, once per new business you want to create (replace the values —
   `businessName` and `ownerEmail` are required, the rest are optional):
   ```
   https://operation.baza-boutique.com/api/provision-business?token=<your PROVISION_TOKEN>&businessName=Gem%20Boutique&ownerEmail=owner@gemboutique.example&ownerPassword=<a%20real%20password>&ownerName=Your%20Name&branchName=Main%20Branch
   ```
   This creates the new business, its first branch, and its first Owner
   account — completely separate from every other business, with its own
   staff, inventory, customers, everything.
3. Sign in with that `ownerEmail`/`ownerPassword` at the normal login page.
   - **Using the same email in more than one business** (e.g. you, as the
     owner, running all of them) is supported on purpose: if the password
     you type matches more than one business's account for that email,
     you'll be asked which business to open, and a business switcher
     appears in the top header afterward to jump between them without
     signing in again. Give each business-hat the same password if you
     want this; give them different passwords if you'd rather they stay
     fully separate logins.
   - Using a **different** email per business keeps them as entirely
     separate logins with no switcher, which is simplest if different
     people will run each one.

## Running this as a SaaS: subscriptions and who gets free access

Once you have more than one business, you'll likely want to track which
ones are paying, which are free trials, and which you've simply decided to
comp. This is a `/platform-admin` page — separate from every business's own
Owner account, since no single business's Owner should be able to see or
change another business's subscription.

1. In your `.env` on the server, list the email(s) allowed to open it
   (must be an email you actually log into a Staff account with, on any
   business — this doesn't create a new kind of account):
   ```
   PLATFORM_SUPERADMIN_EMAILS=you@example.com
   ```
   Redeploy (`docker compose up -d --build app`) so it takes effect.
2. Visit `https://operation.baza-boutique.com/platform-admin` and sign in
   as usual. You'll see every business on the deployment, each with a Plan
   (Free / Basic $29/mo / Pro), a Status (Active / Canceled), and a "Free
   (comped)" checkbox — check it and save to give that business free access
   regardless of its listed plan.
3. This page's Plan/Status fields are also updated automatically once real
   billing is wired in (below) — editing them by hand here is for
   businesses you've provisioned directly (via "Create a business" or the
   token-gated route) rather than through a paid signup.

### Taking real payment: public pricing page, signup, and Stripe

Once you're ready to let strangers sign up and pay, there are two public
pages — `/pricing` and `/signup` — plus a webhook endpoint Stripe calls.
There's no permanently-free tier on these pages: every signup (Starter,
Growth, or Pro) goes through Stripe Checkout, with a 7-day free trial and a
card required upfront — Stripe auto-bills the card when the trial ends
unless the customer cancels first.

1. **Create three Products in your Stripe Dashboard** (Product catalog →
   Add product) — priced at $9.00/month ("Starter"), $49.00/month
   ("Growth"), and $129.00/month ("Pro"). Copy each one's **Price ID**
   (`price_...`, shown under its Pricing section).
2. **Add these to your `.env`** on the server:
   ```
   STRIPE_SECRET_KEY=sk_live_...        # or sk_test_... while testing
   STRIPE_PRICE_ID_STARTER=price_...
   STRIPE_PRICE_ID_BASIC=price_...      # this is the "Growth" product above
   STRIPE_PRICE_ID_PRO=price_...
   ```
   (`STRIPE_PRICE_ID_BASIC` keeps its original name even though the product
   is labeled "Growth" on the pricing page now — renaming the env var isn't
   worth the churn.) Get `STRIPE_SECRET_KEY` from Stripe Dashboard →
   Developers → API keys. **Never commit this file or paste the key
   anywhere but your own `.env`.**
3. **Register the webhook** in Stripe Dashboard → Developers → Webhooks →
   Add endpoint:
   - URL: `https://operation.baza-boutique.com/api/stripe/webhook`
   - Events to send: `checkout.session.completed`,
     `customer.subscription.updated`, `customer.subscription.deleted`
   - After creating it, copy its **Signing secret** (`whsec_...`) and add:
     ```
     STRIPE_WEBHOOK_SECRET=whsec_...
     ```
4. Redeploy (`docker compose up -d --build app`) so all five variables take
   effect.
5. Test it: visit `/pricing`, pick any plan, fill in the signup form, and
   complete a real Stripe Checkout with a card (use one of
   [Stripe's test card numbers](https://docs.stripe.com/testing) if
   `STRIPE_SECRET_KEY` is still a `sk_test_...` key — the trial means
   nothing is actually charged yet). Within a few seconds of completing
   checkout, the webhook provisions the business automatically — sign in
   at `/login` with the email and password from the signup form.

What this does and doesn't do: completing Checkout creates the business
immediately (in a trialing, fully-usable state) with the right Plan; Stripe
auto-charges the card after 7 days and the subscription becomes `ACTIVE`,
or the customer cancels first and it never charges. Canceling later (or a
failed renewal) flips `subscriptionStatus` to `CANCELED` automatically,
same as toggling Status by hand in `/platform-admin` — but this deployment
doesn't yet gate access based on that status (an overdue/canceled business
can still log in and use everything). Per-plan branch/staff seat limits
(task #201) are enforced as of this build — see `src/lib/planLimits.ts`.
Per-plan **feature** restrictions `/pricing` advertises are also enforced as
of this build (Reports/Purchasing/Repairs require Growth or Pro; Creative Hub
— Voice Studio included, since it's a nested route under `/creative` — QR
Management, Travel & Experiences, Orders Handling and WhatsApp Orders require
Pro) via a `layout.tsx` in each top-level gated route calling
`hasPlanFeature()`, so every nested page under it is covered automatically.
A business with `grantedFree = true` bypasses all of this, same as the seat
limits. One gap remains, a separate follow-up not yet built: the
subscriptionStatus lockout described above (an overdue/canceled business can
still log in and use every feature its plan allows).

### GEMFLOW's own front end (`gemflow.baza-boutique.com`)

The platform has its own marketing home, separate from both
`operation.baza-boutique.com` (your own business's ERP) and any tenant's
`<slug>.gemflow.baza-boutique.com` subdomain — a real landing page with
features and pricing, branded GEMFLOW rather than any one business.

1. **DNS**: add an `A` record for the exact hostname `gemflow.baza-boutique.com`
   (no wildcard needed — this is one fixed host, not a per-tenant pattern) →
   your server's IP.
2. **Certificate**: expand your existing cert to cover it too (same
   HTTP-01 webroot method as everywhere else):
   ```bash
   docker compose run --rm --entrypoint certbot certbot certonly --webroot \
     -w /var/www/certbot \
     -d operation.baza-boutique.com \
     -d gemflow.baza-boutique.com \
     --expand
   ```
   Remember `--expand` replaces the whole domain list — if you've already
   added tenant subdomains, keep every `-d` flag you've used before, plus
   this new one.
3. **nginx**: add it to `server_name` in both blocks alongside your other
   hostnames, then `docker compose exec nginx nginx -s reload`.
4. **Env var**:
   ```
   GEMFLOW_HOME_HOST=gemflow.baza-boutique.com
   ```
   Redeploy (`docker compose up -d --build app`). Visiting
   `https://gemflow.baza-boutique.com/` now shows the landing page;
   `/pricing`, `/signup`, and `/login` all work there too, the same as on
   your main domain.

### Giving each new tenant its own subdomain (e.g. `*.gemflow.baza-boutique.com`)

A business you create in `/platform-admin` doesn't automatically get its own
address — everyone still signs in at `operation.baza-boutique.com` unless you
do the two one-time/per-tenant steps below. (The app itself doesn't yet read
the subdomain to auto-select a business — that's still on the roadmap. This
section only covers making a subdomain reachable over HTTPS at all.)

**One-time setup**, already done if you've created the wildcard DNS record:

- A wildcard `A` record, `*.gemflow` → your server's IP, in your DNS
  provider (e.g. Hostinger's hpanel). Once this exists, DNS resolution for
  *any* `<anything>.gemflow.baza-boutique.com` works immediately with no
  further DNS changes — only the certificate and nginx need updating per
  tenant.

**Per new tenant**, once you've created their business in
`/platform-admin`, pick a subdomain for them (their business's slug, shown
under its name on that page, is a good choice) and run on the VPS:

```bash
docker compose run --rm --entrypoint certbot certbot certonly --webroot \
  -w /var/www/certbot \
  -d operation.baza-boutique.com \
  -d maisondor.gemflow.baza-boutique.com \
  --expand
```

Replace `maisondor.gemflow.baza-boutique.com` with the real tenant
subdomain — and keep adding every subdomain you've issued so far with its
own `-d` flag each time (not just the new one), since `--expand` replaces
the certificate's whole domain list rather than appending to it. This
reuses the same HTTP-01 webroot challenge the initial cert used, so there's
no DNS provider API or extra credentials needed; it adds the new hostname
as another name on the *same* certificate (same `/etc/letsencrypt/live/
operation.baza-boutique.com/` files — nginx's `ssl_certificate` paths don't
change).

Then update `server_name` in your deployed nginx config (both the port 80
and port 443 blocks — see `nginx/app.ssl.conf`) to also accept the new
hostname, and reload:

```nginx
server_name operation.baza-boutique.com maisondor.gemflow.baza-boutique.com;
```

```bash
docker compose exec nginx nginx -s reload
```

Certificates issued this way last 90 days and renew automatically via your
existing certbot renewal cron/timer (see the SSL setup step above) — you
only need to re-run the `--expand` command when *adding* a new tenant
subdomain, not on a recurring schedule.

### Making the subdomain actually sign a tenant in

Once DNS + the certificate + nginx are sorted (above), set one more env var
so the login page recognizes the subdomain instead of just serving the
generic shared login:

```
TENANT_SUBDOMAIN_SUFFIX=.gemflow.baza-boutique.com
```

Redeploy (`docker compose up -d --build app`). From then on, visiting
`maisondor.gemflow.baza-boutique.com/login` shows "Signing in to Maison
D'or" and only checks that one business's Staff accounts — someone whose
email also exists on a different business won't see the cross-business
picker there, since the subdomain already says which one they mean. The
generic login at your main domain (`operation.baza-boutique.com`) is
unaffected either way.

This only scopes the *login* screen. It doesn't change where someone lands
after a bookmark, a shared link, or a push notification — all of those
still use whatever URL they were given, same as before.

### Public storefront (Phase 1 — read-only catalog, no checkout)

Once a business's subdomain is reachable (the three steps above —
DNS/certificate/nginx, plus `TENANT_SUBDOMAIN_SUFFIX` set), each business's
own Owner can turn on a public product catalog at
`<their-subdomain>/shop` from **Settings > Public storefront** — no extra
server config, no new env var. They mark individual Inventory items
"Feature online" (on that item's own page), set a WhatsApp number in that
same Settings card, and the page lists everything featured, in stock, with
quantity above zero. There's no checkout: a visitor taps "Enquire on
WhatsApp" and it opens a chat pre-filled with that item's name and SKU.
Nothing here affects a business that hasn't turned it on — `/shop` 404s
cleanly for any subdomain that hasn't enabled it.

### The GEMFLOW Marketplace (bare GEMFLOW_HOME_HOST, cross-tenant)

If `GEMFLOW_HOME_HOST` is set (see "Making the subdomain actually sign a
tenant in" above), visiting that bare host's root now shows a live
marketplace aggregating every business's storefront-enabled, featured
items — not the old static marketing page. Each card links out to that
item's own business's `<subdomain>/shop/<sku>` (needs
`TENANT_SUBDOMAIN_SUFFIX` set too, same as the per-tenant storefront
above — without it, a card simply doesn't render a link). The marketing
pitch that used to live at the root moved to `/about`, still linked from
the marketplace's own nav. No new env var beyond the two already covered
in this section.

## Optional: "Sign in with Google"

Staff can sign in with their Google account instead of a password. This is
optional and additive — password login keeps working either way.

1. Go to **console.cloud.google.com** → create a project (or use an existing
   one) → **APIs & Services** → **OAuth consent screen**: set it to
   **External**, fill in an app name and your support email, and add the
   staff emails you'll use as test users (or publish it once you're ready).
2. **APIs & Services** → **Credentials** → **Create credentials** →
   **OAuth client ID** → Application type **Web application**.
3. Under **Authorized redirect URIs**, add exactly:
   ```
   https://operation.baza-boutique.com/api/auth/google/callback
   ```
   (your real domain, must match exactly, including `https://`).
4. Copy the **Client ID** and **Client secret** it gives you.
5. In your `.env` on the server, fill in:
   ```
   GOOGLE_CLIENT_ID=<the client id>
   GOOGLE_CLIENT_SECRET=<the client secret>
   GOOGLE_REDIRECT_URI=https://operation.baza-boutique.com/api/auth/google/callback
   ```
6. Redeploy: `docker compose up -d --build app`

A "Sign in with Google" button now appears on the login page automatically.
It only works for emails that already have an active Staff account in the
app — Google doesn't create accounts, it just confirms who someone is, the
same as password login does today.

## Optional: Google Drive daily backup

Connects one Google account once, so the app can upload daily backups into
a **"26. Claude Ai"** folder in that account's own Drive automatically —
using its normal 15GB storage, no re-login ever needed. This is separate
from "Sign in with Google" above (that one only confirms who someone is; it
never touches Drive), but it reuses the same Google Cloud project and OAuth
client if you've already set that up — you just need to add one more scope
and one more redirect URI to it.

1. In the same Google Cloud project (or a new one, if you skipped "Sign in
   with Google"): **APIs & Services** → **Library** → search **Google Drive
   API** → **Enable**.
2. **APIs & Services** → **OAuth consent screen** → **Data Access** → **Add
   or remove scopes** → add `.../auth/drive.file` ("See, edit, create, and
   delete only the specific Google Drive files you use with this app").
   This narrow scope means the app can only see files *it* creates — never
   the rest of that Google account's Drive.
3. **APIs & Services** → **Credentials** → open your existing OAuth client
   (the one from "Sign in with Google", if you set that up — otherwise
   create a new **Web application** OAuth client the same way) → under
   **Authorized redirect URIs**, add a *second* one, exactly:
   ```
   https://operation.baza-boutique.com/api/auth/google/drive/callback
   ```
4. In your `.env` on the server, add:
   ```
   GOOGLE_DRIVE_REDIRECT_URI=https://operation.baza-boutique.com/api/auth/google/drive/callback
   ```
   (`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are the same ones from
   step 4 above — add those too if you haven't already, even if you don't
   want "Sign in with Google" itself; this feature needs them regardless.)
5. Redeploy: `docker compose up -d --build app`
6. While your Google Cloud project is still in **Testing** publishing
   status (the default), only the test users you listed in step 1 of "Sign
   in with Google" can complete this connection — add the Google account
   you intend to connect as a test user if it isn't already, or publish the
   app once you're ready for that not to matter.
7. Log in to the app as the **Owner**, go to **Settings** in the sidebar,
   and click **Connect Google Drive**. Sign in with the Google account you
   want backups to live in, and approve the permission screen (it will
   mention this app can see and manage files it creates — that's the
   `drive.file` scope from step 2, working as intended).
8. Settings will now show "Connected as ...". This finishes the connection
   itself — the daily backup job that uses it to actually upload files is
   tracked separately (see the project status for whether that part has
   shipped yet).

To switch to a different Google account later, click **Disconnect** in
Settings first (this also revokes the app's access on Google's side), then
**Connect Google Drive** again and sign in with the other account.

### Daily backup to Google Drive

Once connected (above), add this cron line to run the actual backup every
night at 2:30 AM — exports every core table (Customers, Sales, Inventory,
Suppliers & Purchase Orders, the Accounting ledger, Staff) to its own dated
`.xlsx`, archives the `uploads` folder (inventory photos/documents) into a
dated `.tar.gz`, and uploads all of it into the connected account's
**"26. Claude Ai"** folder — all using the same `CRON_TOKEN` as the other
cron jobs on this page:

```bash
(crontab -l 2>/dev/null; echo "30 2 * * * curl -s 'https://operation.baza-boutique.com/api/cron/drive-backup?token=YOUR_CRON_TOKEN'") | crontab -
```

Every day's backups are kept **forever** in that folder by default — nothing
is ever deleted automatically. If you'd rather only keep a rolling window,
set `DRIVE_BACKUP_RETENTION_DAYS` (e.g. `30`) in `.env` and anything older
than that many days will be deleted automatically on each run. If nobody
has connected Google Drive yet, this cron job simply does nothing each
night — it's safe to add before or after connecting.

This is separate from `scripts/backup.sh` (the local database/uploads
backup set up earlier in this guide) — that one protects you if something
goes wrong on the server itself; this one protects you if the whole VPS is
lost, since the copies live in your own Google account instead.

## Optional: Gmail — email clients from the app

Connects one Gmail account once, so any staff member can email a customer
straight from their profile in the app — the message is actually sent from
that real Gmail address (not a generic no-reply sender), and every email
sent is logged on the customer's page. This reuses the same OAuth client as
"Sign in with Google" and Drive above — you're adding one more scope and
one more redirect URI to it, same as the Drive section did.

1. In the same Google Cloud project: **APIs & Services** → **Library** →
   search **Gmail API** → **Enable**.
2. **APIs & Services** → **OAuth consent screen** → **Data Access** → **Add
   or remove scopes** → add `.../auth/gmail.send` ("Send email on your
   behalf"). This scope can only send — it can never read anything already
   in that Gmail account's inbox.
3. **APIs & Services** → **Credentials** → open your existing OAuth client
   → under **Authorized redirect URIs**, add a *third* one, exactly:
   ```
   https://operation.baza-boutique.com/api/auth/google/gmail/callback
   ```
4. In your `.env` on the server, add:
   ```
   GOOGLE_GMAIL_REDIRECT_URI=https://operation.baza-boutique.com/api/auth/google/gmail/callback
   ```
5. Redeploy: `docker compose up -d --build app`
6. If your project is still in **Testing** publishing status, the Google
   account you connect must be in the test users list (same as the Drive
   step).
7. Log in as the **Owner** or an **Admin**, go to **Settings**, and click
   **Connect Gmail**. Sign in with the Gmail account you want client emails
   to be sent from, and approve the permission screen.
8. Settings will show "Connected as ...". Staff can now click the email
   icon next to a customer's email address on the Customers page, or the
   **Email** button on a customer's profile, to compose and send.

To switch to a different Gmail account later, click **Disconnect** in
Settings first, then **Connect Gmail** again.

## Optional: "Choose from Google Drive" on every file upload

Every file-upload field in the app (Bulk Import, Bank Reconciliation,
Import Historical Totals) gets a drag-and-drop zone either way — this only
adds a **"Choose from Google Drive"** button next to it, so someone can
pick a spreadsheet straight out of their own Drive instead of downloading
it first. Uses the same "Sign in with Google" **Client ID** above — no new
OAuth scope or consent-screen changes needed, just one more API to enable:

1. In the same Google Cloud Console project, go to **APIs & Services** →
   **Library**, search for **"Google Picker API"**, and click **Enable**.
2. **APIs & Services** → **Credentials** → **Create credentials** →
   **API key**. Click the new key, then under **API restrictions** choose
   **Restrict key** and select **Google Picker API** only (and under
   **Website restrictions**, add your domain) — this key is visible to
   anyone using the Picker, so restrict what it can do and where it works.
3. In your `.env` on the server, add:
   ```
   GOOGLE_PICKER_API_KEY=<the API key>
   ```
   (`GOOGLE_CLIENT_ID` must already be set from the "Sign in with Google"
   step — the button stays hidden until both are present.)
4. Redeploy: `docker compose up -d --build app`

The first time someone uses it, Google's own popup asks them to grant this
app access to **only the file they pick** (`drive.file` scope) — not their
whole Drive. Picking a native Google Sheet exports it to .xlsx on the fly
before handing it to the same import logic as a regular upload.

## Updating the app later

```bash
cd bazaweb
git pull
docker compose up -d --build app
```

If the update changed anything under `nginx/` (check `git log -p nginx/`),
also re-copy your config and reload: redo step 5's `cp nginx/app.ssl.conf
nginx/conf.d/app.conf` + `sed` substitution, then `docker compose up -d
nginx`. `nginx/conf.d/app.conf` is generated on the server and isn't
tracked by git, so a plain `git pull` never updates it on its own.

Migrations run automatically on container start, so this is safe to do
without extra steps. Nginx and the database are untouched.

## Backups

Everything that matters lives in two Docker volumes: `db_data` (the
database) and `uploads_data` (inventory photos). `scripts/backup.sh`
backs up both automatically, keeping the last 14 days and deleting
anything older. Backups are written to `~/baza-backups` — outside the
git repo, so they're never at risk of being committed.

**Set it up once:**

```bash
cd ~/bazaweb
./scripts/backup.sh   # run it once by hand to confirm it works
```

You should see `Backup complete.` and two files appear under
`~/baza-backups`. Then add it to cron so it runs every night at 2 AM:

```bash
(crontab -l 2>/dev/null; echo "0 2 * * * cd $HOME/bazaweb && ./scripts/backup.sh >> $HOME/baza-backups/backup.log 2>&1") | crontab -
```

Check it's there with `crontab -l`.

**To restore a backup** (e.g. after moving to a new server, or undoing a
mistake):

```bash
cd ~/bazaweb
./scripts/restore.sh ~/baza-backups/db-2026-01-15.sql.gz ~/baza-backups/uploads-2026-01-15.tar.gz
```

**Offsite copy (recommended):** backups on the same VPS protect you from
mistakes, but not from that VPS itself failing or being lost. Once you
have a destination ready (another server you control, or a cloud storage
account like Backblaze B2 via `rclone`), uncomment the matching lines at
the bottom of `scripts/backup.sh` — ask me and I'll wire it up for you.

## Daily customer birthday/anniversary reminders

Add a `CRON_TOKEN` to your `.env` (any random string — generate one the
same way as `AUTH_SECRET`), redeploy (`docker compose up -d --build app`),
then add one more cron line so it checks every day at 7 AM:

```bash
(crontab -l 2>/dev/null; echo "0 7 * * * curl -s 'https://operation.baza-boutique.com/api/cron/reminders?token=YOUR_CRON_TOKEN'") | crontab -
```

That's it — Sales staff and the Branch Manager get notified 3 days
before any of their branch's customers' birthdays or anniversaries.

## Customer follow-up reminders

Customers > a customer > Timeline lets staff add a note with a follow-up
date. Add one more cron line (reuses the same `CRON_TOKEN` as above) so
an open follow-up actually notifies whoever set it, once a day, from its
due date until it's marked done:

```bash
(crontab -l 2>/dev/null; echo "0 8 * * * curl -s 'https://operation.baza-boutique.com/api/cron/customer-followups?token=YOUR_CRON_TOKEN'") | crontab -
```

## Creative Hub: per-brand connected accounts (Channels page)

As of the Pinterest/Telegram/Bluesky/WordPress round, every brand can
connect its own Instagram, Facebook, Pinterest, Telegram, Bluesky, and
WordPress account directly from **Creative Hub > Channels** — no `.env`
vars, no redeploy. An Owner pastes that brand's access token/app
password once; it's encrypted at rest with the same key as `AUTH_SECRET`
below. This is now the recommended way to connect Instagram/Facebook too,
not just the four newer platforms — the `.env`-based setup in this
section still works as a deployment-wide fallback for a brand that hasn't
connected its own account yet, but a new single-tenant deployment should
just use the Channels page.

**What every one of the six platforms still needs, regardless of how the
account is connected, is the matching cron job below** — that's what
actually fires the publish, on a schedule, independent of which brand
connected which account. Add a cron line for every platform any brand on
this server uses; skip the rest.

```bash
(crontab -l 2>/dev/null; echo "*/10 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/publish-pinterest?token=YOUR_CRON_TOKEN'") | crontab -
(crontab -l 2>/dev/null; echo "*/10 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/publish-telegram?token=YOUR_CRON_TOKEN'") | crontab -
(crontab -l 2>/dev/null; echo "*/10 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/publish-bluesky?token=YOUR_CRON_TOKEN'") | crontab -
(crontab -l 2>/dev/null; echo "*/10 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/publish-wordpress?token=YOUR_CRON_TOKEN'") | crontab -
```

(Reuses the same `CRON_TOKEN` as every other cron job on this page — set
it once, it covers all of them.) The Blog section's WordPress posts ride
the same `publish-wordpress` cron line above; there's no separate job for
Blog vs. social.

### Optional: "Connect with Facebook" login (instead of pasting a token)

By default, connecting Instagram/Facebook on the Channels page means an
Owner has to generate a Page access token themselves (Graph API Explorer)
and paste it in — accurate, but not something a non-technical shop owner
wants to do. Setting this up adds a **"Connect with Facebook"** button
instead: click it, log in on Facebook's own screen, pick the Page (and its
linked Instagram account, if any), done. The manual-token form stays
available underneath, for anyone who prefers it.

1. In [Meta for Developers](https://developers.facebook.com/), create an
   app (or reuse the one from the Instagram/Facebook sections above) →
   add the **Facebook Login** product.
2. Under **Facebook Login > Settings**, add this exact **Valid OAuth
   Redirect URI**:
   ```
   https://operation.baza-boutique.com/api/auth/meta/callback
   ```
3. Under **App Review > Permissions and Features**, request **Advanced
   Access** for `pages_show_list`, `pages_read_engagement`,
   `pages_manage_posts`, `instagram_basic`, and `instagram_content_publish`
   — this is what lets the login button work for *any* customer's Page,
   not just Pages you personally administer. Meta requires your Business
   to be verified first, and reviews each permission separately
   (typically a few business days; a short screen recording of the
   connect flow usually speeds this up). **While the app is still in
   Development Mode or Advanced Access is pending, the button only works
   for Pages administered by people added as Admins/Developers/Testers on
   this Facebook app** — fine for your own testing, not yet for other
   businesses.
4. Copy the app's **App ID** and **App Secret** (App Settings > Basic).
5. In your `.env` on the server, add:
   ```bash
   META_APP_ID=<the app id>
   META_APP_SECRET=<the app secret>
   META_OAUTH_REDIRECT_URI=https://operation.baza-boutique.com/api/auth/meta/callback
   ```
6. Redeploy (`docker compose up -d --build app`). The "Connect with
   Facebook" button now appears on the Channels page automatically.
7. Add one more cron line so connected tokens silently refresh themselves
   every 7 days, well before Meta's ~60-day expiry (reuses the same
   `CRON_TOKEN` as every other cron job on this page):
   ```bash
   (crontab -l 2>/dev/null; echo "0 3 */7 * * curl -s 'https://operation.baza-boutique.com/api/cron/refresh-meta-tokens?token=YOUR_CRON_TOKEN'") | crontab -
   ```
   If a refresh ever does fail (token revoked, permission pulled), the
   Channels page shows it under "Last attempt failed" the same way a
   failed publish does — reconnecting with the button fixes it.

Most platforms here don't need Developer-app review to connect per-brand
(Google Business Profile, just below, is the one exception): Pinterest's
board ID + access token still comes from a Pinterest Developer app (see
the table below), same friction as before — only Instagram/Facebook/
Pinterest/Google Business Profile need a developer app at all. Telegram
(bot token), Bluesky (app password), WordPress (Application Password), and
Shopify (custom-app access token, see below) are plain credentials any
store owner can generate themselves from that platform's own settings
page, no app review.

### Shopify: one-way customer/inventory pull (no new env vars, no redeploy)

A brand connects Shopify from **Creative Hub > Channels** the same way as
Telegram/Bluesky/WordPress above (shop domain + credential, pasted once,
encrypted at rest with the same key as `AUTH_SECRET`). Once connected, two
existing pages pick it up automatically — no setup beyond the Channels
connection itself:

- **Customers > Bulk add customers** — "Or pull from Shopify" fetches every
  customer in that store and proposes the new ones, same preview-before-save
  flow as uploading a template file.
- **Inventory > Add new items in bulk** — same thing for products
  (`read_products`), with a best-effort category guess (falls back to
  "Other") and cost price left blank — Shopify doesn't return per-variant
  cost in the same call, so the Owner backfills it afterward via the
  existing **Bulk import** (`/import`) update flow, same as a blank cost
  cell on an uploaded `.xlsx` would be.

This is deliberately **on-demand, one-way (Shopify → BazaWeb), not a live
sync** — re-run the pull anytime for fresh data; nothing watches Shopify in
the background, and nothing BazaWeb does ever writes back to Shopify.

**Getting the merchant's credential:** Shopify discontinued issuing a plain
Admin API access token for newly-created custom apps — merchants now land
in Shopify's **Dev Dashboard**, which only hands out a **Client ID** and
**Client Secret** (good for stores in the same Shopify organization as the
app, i.e. exactly the merchant's own store). This code exchanges those for
a short-lived (~24h) access token fresh at the start of every pull — see
`src/lib/shopify.ts` — rather than storing a long-lived token, which suits
an on-demand feature well.

In their own Shopify Admin: **Settings > Apps and sales channels > Develop
apps**. If it redirects to **"Build apps in Dev Dashboard,"** that's
expected now — follow it, then:
1. **Create an app** → name it anything (e.g. "BazaWeb").
2. Under API access / Admin API scopes, grant `read_customers` and
   `read_products`.
3. Install the app on their store.
4. Copy the **Client ID** and **Client Secret** from the app's credentials
   page — those two, plus the `*.myshopify.com` shop domain, go into the
   Channels connect form (Client ID is the small "extra field" alongside
   Shop domain; Client Secret is the main token field).

If a store still shows the old "Create an app" flow with a single Admin API
access token (some older stores/organizations may), that token alone won't
fit this form — it expects Client ID + Client Secret specifically. Treat
that as not yet supported rather than forcing it in.

### Optional: "Connect with Google" login for Google Business Profile

Adds a **"Connect with Google"** button on the Channels page for Google
Business Profile — there's no manual-token fallback for this one (unlike
Facebook above), because Google doesn't offer a simple self-serve way for
a shop owner to generate their own location token the way Meta's Graph
API Explorer does for a Page.

**Important — this has a tighter gate than Facebook's above.** Facebook's
App Review only blocks *other* businesses from connecting until it's
approved (your own testing works immediately). Google's Business Profile
APIs are different: even *listing* a Google account's own locations can
return an empty/quota-zero result until Google separately approves a
one-time **"Basic API Access"** request for your Google Cloud project —
this blocks your own first connection too, not just other businesses'.
There's no sandbox to test against before that approval lands, and Google
doesn't publish a guaranteed turnaround time.

1. In the same Google Cloud project as "Sign in with Google" above (or a
   new one): **APIs & Services** → **Library** → enable both **"My
   Business Account Management API"** and **"My Business Business
   Information API"**.
2. Request access at Google's [GBP API prerequisites
   page](https://developers.google.com/my-business/content/prereqs#request-access)
   ("Application for Basic API Access") — do this as early as possible,
   since it's the long pole, not the last step.
3. **APIs & Services** → **OAuth consent screen** → **Data Access** → **Add
   or remove scopes** → add `.../auth/business.manage` ("Manage your
   business listings on Google"). While your project is still in
   **Testing** publishing status, add the Google account that manages
   your Business Profile listing as a test user (same as the Drive/Gmail
   steps above) — that part needs no Google review, only this scope's
   actual API calls do.
4. **APIs & Services** → **Credentials** → open your existing OAuth
   client → under **Authorized redirect URIs**, add:
   ```
   https://operation.baza-boutique.com/api/auth/google/business/callback
   ```
5. In your `.env` on the server, add:
   ```bash
   GOOGLE_BUSINESS_REDIRECT_URI=https://operation.baza-boutique.com/api/auth/google/business/callback
   ```
   (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are the same ones already set
   up for "Sign in with Google" — add those too if you skipped that.)
6. Redeploy (`docker compose up -d --build app`). The "Connect with
   Google" button now appears on the Google Business Profile card on the
   Channels page.
7. Once connected, the Creative Hub's post composer can target "Google
   Business Profile" as a platform and draft a caption with AI, same as
   any other platform — but it stays **manual**: there's no auto-publish
   button for it yet, since Google hasn't approved this app to actually
   create posts via its API (a separate, even narrower approval than step
   2's listing access). A Creative drafts the text here and copies it
   into [business.google.com](https://business.google.com) by hand. If
   Google later approves posting access too, auto-publish for this
   platform is a follow-up, not a redo of any of the above.

## Creative Hub: auto-publishing approved posts to Instagram and Facebook

The Creative Hub's content calendar can automatically post to Instagram
and/or Facebook once a Creative schedules a post, turns on "Auto-publish,"
and an Owner/Admin approves it. Nothing publishes without that explicit
approval. Without this setup, everything still works — planning,
scheduling, and approval — the post just has to be posted manually from the
Instagram/Facebook app instead. The two platforms are configured and cron'd
independently — set up only the one(s) you need. (As of the Channels page
above, a brand can skip all of this and just connect its own account
instead — this `.env` route is only needed for a deployment-wide fallback
account.)

### Instagram

1. In [Meta for Developers](https://developers.facebook.com/), create an
   app, add the **Instagram** product, and connect it to your Instagram
   **Business or Creator** account (it must be linked to a Facebook Page).
2. Generate a long-lived access token for that Instagram account (Meta's
   Graph API Explorer, or your app's token generation flow) with the
   `instagram_content_publish` permission.
3. Find your Instagram account's numeric user ID (the Graph API Explorer's
   `/me?fields=id` call, called with that token, returns it).
4. Add to your `.env`:
   ```bash
   NEXT_PUBLIC_APP_URL=https://operation.baza-boutique.com
   INSTAGRAM_ACCESS_TOKEN=<the long-lived token>
   INSTAGRAM_BUSINESS_ACCOUNT_ID=<the numeric ID>
   ```
5. Redeploy (`docker compose up -d --build app`), then add a cron line that
   checks every 10 minutes for approved, due posts (reuses the same
   `CRON_TOKEN` as the reminders job above):
   ```bash
   (crontab -l 2>/dev/null; echo "*/10 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/publish-instagram?token=YOUR_CRON_TOKEN'") | crontab -
   ```

### Facebook

1. In the same [Meta for Developers](https://developers.facebook.com/) app
   (or a new one), add the **Pages** product and connect it to your
   business's Facebook **Page**.
2. Generate a long-lived Page access token (Graph API Explorer, or your
   app's token generation flow) with the `pages_manage_posts` permission.
3. Find your Page's numeric ID (visible on the Page's "About" tab, or via
   the Graph API Explorer's `/me/accounts` call).
4. Add to your `.env`:
   ```bash
   NEXT_PUBLIC_APP_URL=https://operation.baza-boutique.com
   FACEBOOK_PAGE_ACCESS_TOKEN=<the long-lived Page token>
   FACEBOOK_PAGE_ID=<the numeric Page ID>
   ```
5. Redeploy (`docker compose up -d --build app`), then add a cron line that
   checks every 10 minutes for approved, due posts (reuses the same
   `CRON_TOKEN` as the reminders job above):
   ```bash
   (crontab -l 2>/dev/null; echo "*/10 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/publish-facebook?token=YOUR_CRON_TOKEN'") | crontab -
   ```

Meta's long-lived tokens expire after about 60 days and need refreshing —
there's no automatic renewal here, so put a reminder on your own calendar.

### Stories (Instagram/Facebook only)

A Creative can plan a post as a regular feed **Post** or a **Story**
instead — the toggle appears in the composer and on an existing post's
edit form whenever Instagram and/or Facebook is picked (no other
connected platform has a "Story" surface, so it's hidden for everything
else). No separate setup, env vars, or cron line — it reuses whichever
Instagram/Facebook connection is already configured above (or a brand's
own "Connect with Facebook" account from the Channels page) and the same
two cron jobs already publish Stories, branching automatically on each
post's Post/Story choice. The only thing to apply is this migration (`npx
prisma migrate deploy` picks up `20261206000000_social_post_content_type`
like any other migration — see "Updating the app later" below).

## Staff attendance: clock in/out and on-site enforcement (geofencing)

Everyone with a staff account clocks in and out from the header button —
**except the Owner**, who never sees that button and can't clock in (Admin
and every other role must, same as anyone else). Every clock-in/out records
the staff member's device location (shown to managers as a "Map" link on the
Attendance page) and **requires them to be physically at the branch**:

1. Go to **Branches** (Owner/Admin only) and find the branch's "Clock-in
   location" section.
2. Click **Use my location** while standing at the branch, or click the
   spot on the map (see below), set a **radius** in meters (e.g. `100`),
   and **Save**.
3. From then on, staff at that branch must be within that radius to clock in
   or out — otherwise they get an error naming how far away they are. A
   branch with no location set yet blocks clock-in entirely, with a message
   telling staff to ask an Owner/Admin to set one — there's no way to skip
   the location check.

Geolocation requires the staff member's browser to allow location access,
and (outside of `localhost`) only works over HTTPS, which your deployment
already has.

### Picking the location on a map

The Branches page can show an interactive Google Map for setting a branch's
clock-in location (click or drag the pin, see the radius circle live)
instead of typing latitude/longitude by hand. Add
`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` to your `.env` — get a key at
[console.cloud.google.com](https://console.cloud.google.com), enabling the
"Maps JavaScript API" and restricting the key to your domain — then
redeploy (`docker compose up -d --build app`). Leave it blank and the plain
number fields keep working exactly as before.

### Correcting a clock in/out record

Only the **Owner** can edit or delete an attendance record (a missed
clock-out, a wrong time) — not even Admin. On the Attendance page's team
table, the Owner sees **Edit**/**Delete** on every row; everyone else sees a
read-only history.

## Staff Groups (for projects worked on by several people)

**Groups** (Owner/Admin/Manager) lets you put several staff into a named
group — e.g. a 3-person custom-order team. When assigning a task, choose
the group instead of one person: every member sees it on their own board and
any of them can update its status or comment, so the whole team stays in
sync on one shared card instead of duplicating the task.

## Sales Targets

**Targets** (Owner/Admin/Manager) lets you set a revenue goal for a sales
staff member over a date range (e.g. a calendar month). Progress is
calculated live from their recorded sales, so it updates the moment a new
sale comes in — no manual recalculation needed. Sales staff see their own
progress bar and days remaining; managers see the whole team's.

## Brokers & Memos

**Brokers & Memos** (Owner/Admin only — this is deliberately tighter than
other inventory access, since a memo sends real stock out the door) is
for stones and jewelry given to a broker on consignment:

1. Add the broker once (name, phone, email).
2. Issue a memo: pick the broker and the items they're taking. This
   removes that stock from what's sellable (same as a sale would), marks
   the item **Consignment** if that was the last unit, and — if you've set
   up email below — emails the broker an `.xlsx` statement of everything
   currently with them.
3. When stones come back, open the broker's page and **propose a return**.
   This doesn't take effect immediately: it needs a **different** Owner or
   Admin to approve it first (you can't approve your own proposal) — a
   second set of eyes on stock leaving/returning. Once approved, the stock
   returns to sellable inventory and the broker's statement is re-emailed
   automatically. Rejecting a proposal changes nothing.

**To enable the emailed statement:** add `RESEND_API_KEY` to your `.env`
(a free account at [resend.com](https://resend.com) works — the statement
emails from `onboarding@resend.dev` by default, which only verified
Resend accounts' own email can receive; verify your own sending domain in
the Resend dashboard and set `EMAIL_FROM` to send from your business's
address instead). Leave it blank to skip this — memos and approvals still
work fully, the broker just won't get an automatic email; you can still
open their page and click **Email statement now** once it's configured.

Note: "statement" here is a real `.xlsx` spreadsheet generated on each
send, not a Google Sheet — no Google Drive/Sheets account or setup is
needed for this feature.

## AI scanning (Accounting + Sales)

On the **Accounting** page, "Record an expense" has a **Scan a receipt**
box: upload a photo of a receipt/invoice, or paste the text of an order
email, and it fills in the amount, category, description, and date for
you to check before saving.

On the **New Sale** page, a matching **Scan an order** box reads a
screenshot (or pasted text) of a WhatsApp order — the way the business
actually takes orders — and tries to match the customer and each item
against your real Customers and Inventory, filling in the customer,
item lines, discount, amount paid, payment method, and notes. If an
item or customer can't be matched (new customer, item worded
differently than in Inventory), it says so and leaves that one for you
to add by hand — it never guesses an item into the sale. Either way,
**nothing is saved until you review it and click Record sale/Add
expense yourself.**

To enable both, add `ANTHROPIC_API_KEY` to your `.env` (get one at
[console.anthropic.com](https://console.anthropic.com)), then redeploy:
`docker compose up -d --force-recreate --build app`. Leave it blank and
the Scan buttons still appear but explain it isn't set up yet — typing
things in by hand always works either way. Each scan costs a small
amount against your Anthropic account (a few cents at most).

**Free alternative — Google Gemini.** If you'd rather not add billing
to Anthropic, set `GOOGLE_AI_API_KEY` instead (and leave
`ANTHROPIC_API_KEY` blank) and the app uses Google's Gemini API, whose
free tier covers this kind of usage with no payment method required:

1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
   and sign in with any Google account.
2. Click **Create API key** — no billing setup needed for the free tier.
3. Add `GOOGLE_AI_API_KEY=<the key>` to `.env`, then redeploy:
   `docker compose up -d --force-recreate --build app`.

If both `ANTHROPIC_API_KEY` and `GOOGLE_AI_API_KEY` are set, Anthropic
is used. Either way, **always use `--force-recreate` when changing
these in `.env`** — `docker compose up -d --build` alone can skip
recreating the container and leave it running on the old (missing) key.

**The same key also now powers Creative Hub's AI content assist** —
AI-drafted captions in the post composer (pick a brand, a framework,
and a topic) and the Content Ideas generator (**Creative Hub > Content
Ideas**, needs at least 3 content pillars set on **Creative Hub > Brand
Voice** first). No separate setup: whichever of the two keys above is
already configured for receipt scanning covers this too. Without a key,
both features explain they're not set up yet and leave the fields for a
Creative to fill in by hand, same as the Scan buttons above.

## WhatsApp order ingestion (Business Platform / Cloud API)

**What this is not:** there is no official, safe way to have the app
read an *existing* WhatsApp group chat automatically — WhatsApp has no
API for that, and any tool that claims to do it works by automating a
real phone/WhatsApp Web session, which risks that number being banned
and exposes every other member of the group. This app does not do
that.

**What this is instead:** a new, separate WhatsApp Business number —
not your existing group's number. **The day-to-day workflow:** staff
keep confirming orders in the group exactly as today, then forward the
final confirmed order message to this new dedicated number (one tap in
WhatsApp — Forward). It arrives in the app within seconds, AI reads it
the same way the existing **Scan an order** feature does, and it's held
on the new **WhatsApp Orders** nav page for a staff member to review.
Customers could also message the dedicated number directly if you ever
want that, but forwarding from the group is the intended everyday use.
**Nothing is ever saved as a sale automatically** — a human always
checks the AI's reading against the original message, picks the right
branch, and clicks Record sale themselves, exactly like the existing
Scan feature.

### One-time setup in Meta's dashboard

1. At [developers.facebook.com](https://developers.facebook.com), under
   your existing Meta Business Manager account, create an app and add
   the **WhatsApp** product to it.
2. Register the dedicated phone number you're giving this feature
   (this cannot be the number your staff already use for the group —
   Meta requires it never be registered in the regular WhatsApp or
   WhatsApp Business consumer app).
3. Under the app's WhatsApp > API Setup, generate a **permanent**
   access token for a System User (not the temporary 24-hour token the
   page shows by default) with the `whatsapp_business_messaging`
   permission.
4. Note the **Phone number ID** shown on that same page (you'll need
   this again below, but it goes into the app's Settings page, not
   `.env`), and the **App Secret** from App Settings > Basic.
5. Under WhatsApp > Configuration, set the webhook URL to
   `https://operation.baza-boutique.com/api/whatsapp/webhook`, set a
   **Verify token** of your choosing (any random string — it just has
   to match what you put in `.env` below), and subscribe to the
   `messages` webhook field.

### Configure the app

This platform registers **one** Meta App/WhatsApp Business Account for
every business on the deployment — Meta lets more than one phone
number live under the same App, so each business gets its own number
under this one App rather than each needing its own App. Add these
three to your `.env` on the VPS (shared by every business — not
per-business):

```
WHATSAPP_ACCESS_TOKEN=<the permanent System User token from step 3>
WHATSAPP_APP_SECRET=<the App Secret from step 4>
WHATSAPP_VERIFY_TOKEN=<the same random string you set in step 5>
```

Then redeploy: `docker compose up -d --build app`. Leave any of these
blank and the webhook simply rejects Meta's deliveries (403) rather
than failing open — nothing in the rest of the app is affected either
way.

Every inbound message is verified against `WHATSAPP_APP_SECRET` (Meta
signs each delivery; a request without a valid signature is rejected
outright) before anything is read or stored, so the webhook URL can
safely sit on the public internet the way `/api/whatsapp/webhook` does.

**Each business then connects its own number from Settings** (Owner/
Admin, under "WhatsApp orders (inbound)") by pasting in the **Phone
number ID** from step 4 above — this is how an inbound message gets
routed to the right business now that more than one can share this
deployment's WhatsApp App. A business that leaves this blank simply
has WhatsApp order ingestion off; its messages are never attributed to
some other business by default.

### Who sees new orders

Anyone who can record a sale (Owner, Admin, Manager, Sales, Accountant)
gets a notification and sees the **WhatsApp Orders** nav item with a
pending count. Reviewing one opens a pre-filled New Sale form, same as
uploading a screenshot to the existing Scan feature — check it, add
anything AI couldn't match, pick the branch, and record it.

## Customer reward program (Customers > CRM)

Customers automatically earn a reward balance on every purchase — the
default is 1,000 LKR per 100,000 LKR spent (1%), editable by Owner/Admin
from a "Reward program" card at the bottom of the **Customers** list page.
No setup needed; it's on by default. Staff redeem a customer's balance
from their profile's Overview tab (enter the same amount as a manual
discount on the sale at checkout — the two aren't linked automatically,
so both steps matter). Voiding a sale reverses the reward it earned.

## Travel & Experiences (Phase 1 — internal tour management)

**Travel & Experiences** is a new department (Owner/Admin only for now)
for managing Baza Travels and GetYourGuide-style tour products — visible
in the sidebar as its own entry. Phase 1 covers internal tour management
only: create/edit tours, a draft → pending approval → approved lifecycle,
and an internal dashboard. No setup needed; it's on by default after this
migration is applied (`npx prisma migrate deploy` picks up
`20261118040000_travel_experiences_tours` like any other migration — see
"Updating the app later" below).

**What's live in Phase 1:**
- `/travel` — dashboard with tour counts by status and recently updated tours.
- `/travel/tours` — create a tour (title, pricing, duration, languages,
  included/excluded items, photos, etc.) and browse/filter all tours.
- `/travel/tours/[id]` — edit a tour and move it through its lifecycle:
  Draft → submit for approval → Approved (or sent back to Draft with a
  reason) → Archived/restored.
- 3 tagged development-sample tours are available to seed for Phase 1
  demoing (Lotus Tower Lunch Experience, Ambuluwawa Tower Private Day
  Trip, Jewelry Making Workshop in Colombo) — run
  `docker compose exec app node_modules/.bin/tsx prisma/travel-demo-tours.ts`.
  Each is created in Draft status, carries a "Dev sample" badge and an
  internal-notes warning, and attaches to your first Owner account and
  first branch. **None of them are published on GetYourGuide or any real
  marketplace.** Running it twice is a no-op (it skips any tour whose
  title already exists).

**What's explicitly NOT in Phase 1** (future phases, not yet built):
booking management, the real GetYourGuide API integration, marketplace
publishing, and Travel-specific finance/BI reporting. The `Tour` status
enum already reserves `READY_FOR_MARKETPLACE` / `PUBLISHED` / `ACTIVE` /
`PAUSED` for that later work, but no UI or API wiring exists for them yet
— don't expect a tour to appear anywhere outside this ERP.

## Orders Handling (production/fulfillment tracking)

**Orders Handling** is its own sidebar tab, separate from Sales (invoicing),
Repairs & Custom Orders, and Staff Tasks — it tracks the end-to-end
production lifecycle of any business order (custom jewellery, bespoke
commissions, etc.) across multiple employees, departments and a deadline
history. Every staff role can open it; what each role sees differs:

- **Owner/Admin**: the full Order Command Centre and All Orders board,
  company-wide across every brand and branch.
- **Manager**: the same views, scoped to their own branch.
- **Everyone else**: a lighter view scoped to orders they're the primary or
  a supporting employee on ("My Assigned Orders").

**Pages**: Order Command Centre (`/orders`), All Orders (`/orders/all`,
table + Kanban), Create New Order (`/orders/new`), My Assigned Orders
(`/orders/mine`), Delayed Orders (`/orders/delayed`), Upcoming Deadlines
(`/orders/upcoming`, list + calendar), Pending Approvals (`/orders/approvals`),
Completed Orders (`/orders/completed`), and Order Reports (`/orders/reports`,
with Excel/CSV export).

**Automatic priority** (Overdue/Critical/High/Medium/Normal) is calculated
live from each order's current deadline every time it's viewed — it's never
stored, so it can't go stale. Owner/Admin can tune the Critical/High/Medium
thresholds from a panel at the bottom of the Order Command Centre; the
defaults are 24h / 48h / 5 days.

**Staff Tasks integration**: an order can spawn one or more linked tasks in
the existing Staff Tasks module (e.g. "Stone setting," "Quality control") —
completing a linked task never auto-completes its parent order; the order
is only done when its own status is moved to Completed.

Deadline changes and delay reports are append-only history — the original
deadline and every prior delay/deadline change stay on the order forever;
nothing is overwritten.

To get overdue/critical/due-soon notifications without anyone needing to
open the dashboard, add one more cron line (reuses the same `CRON_TOKEN` as
the other cron jobs on this page), checking every 30 minutes:

```bash
(crontab -l 2>/dev/null; echo "*/30 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/order-deadlines?token=YOUR_CRON_TOKEN'") | crontab -
```

It notifies every assigned employee once per day per order while it stays
overdue/critical, plus Owner/Admin for overdue and critical orders — never
more than once per order per day per person.

**Demo orders** (optional, for seeing the Command Centre populated) — run
`docker compose exec app node_modules/.bin/tsx prisma/orders-demo-data.ts`
to create 14 sample orders spanning every status, priority bucket, two
reported delays, two pending approvals, and two completed orders (one on
time, one late). It reuses your real active staff, branches, brands and
customers — it creates no fake people or company records, only order rows
tagged `[DEMO]` in their internal instructions. Running it twice is a
no-op (it skips if any `[DEMO]` order already exists).

## Jewellery Operations (production BOM, QC, Maison D'or compliance, Workshop & Supplies)

No new env vars or cron jobs — this is all on by default once the
migration is applied (`20261124080000_production_qc_maison_dor`, picked
up automatically by `npx prisma migrate deploy` on redeploy, same as any
other migration).

**What's new on the Order detail page** (`/orders/[id]`): a Materials &
Bill of Materials card (metal specs, gemstone specs, components), a QC
Inspection panel, a Gold Certificate panel, and a Work Handovers card.

**QC checklist**: before staff can log inspections against a template,
an Owner/Admin should visit `/orders/qc-settings` once and click "Load
suggested checklist (14 items)" — it's editable afterward.

**Maison D'or gold-certificate dispatch gate**: per brand (toggle on the
**Brands** page), once "Requires gold certificates" is turned on, any
order under that brand can't move to **Dispatched** until it has (a) at
least one QC inspection with a PASS decision from an inspector who is
not the person who worked the order, and (b) at least one verified Gold
Certificate. There is deliberately no override button — a genuine
exception goes through correcting the underlying record (add the
missing certificate, log the missing inspection), so the exception
itself stays on the audit trail instead of bypassing it silently.

**Workshop & Supplies** — a new sidebar tab (`/workshop`, visible to
Owner/Admin/Manager/Craftsman) for tracking tools (condition, who has
one checked out, maintenance log) and consumable supplies (stock level,
low-stock alerts, checkout against an order).

## QR Code Management

A new sidebar tab, **QR Management** (`/qr`, Owner/Admin/Manager), for
generating printable QR codes that link to a product, a gemstone, a
gold certificate, a boutique location, or an external URL (e.g. a
marketing campaign). Scanning one opens a public, unauthenticated page
at `/q/<code>` — no login needed — showing only a deliberately
safe subset of fields (never cost price, never customer data). Because
the destination is looked up by the code at scan time, not baked into
the printed image, you can repoint or deactivate a code anytime without
reprinting it.

This needs `NEXT_PUBLIC_APP_URL` set to your real domain so generated
scan links point at `https://operation.baza-boutique.com` instead of
`localhost`. If you already set this for Instagram auto-publishing
above, there's nothing more to do; otherwise add to your `.env`:

```bash
NEXT_PUBLIC_APP_URL=https://operation.baza-boutique.com
```

then redeploy (`docker compose up -d --build app`). Migration
`20261124090000_qr_management` is applied automatically the same way as
any other.

## AI Voice Studio (optional — Creative Hub voice-overs)

On **Creative Hub > AI Voice Studio**, staff can clone a real, consenting
speaker's voice from a short recording, then generate a voice-over from
any typed or uploaded script in that cloned voice — e.g. for social
video narration. Clips can be downloaded or saved straight back to
Google Drive (reusing the same Drive connection as the backup/bulk
import features — no extra setup if Drive is already connected).

**This clones a real person's voice likeness — only clone a voice with
that person's explicit consent.** The clone form requires a consent
checkbox before it will call the API; there is no way to generate a
voice from a recording without it. Anyone with Creative Hub access
(Owner, Admin, or Creative role) can remove a cloned voice at any time,
which deletes it from ElevenLabs as well.

To enable it, add `ELEVENLABS_API_KEY` to your `.env` (get one at
[elevenlabs.io](https://elevenlabs.io) under Profile > API keys), then
redeploy: `docker compose up -d --build app`. Leave it blank and the
page explains it isn't set up yet — nothing else in Creative Hub is
affected. Cloning a voice and generating speech both use your
ElevenLabs account's character quota; check elevenlabs.io's pricing
for current limits.

**Reference clip from a YouTube link.** The clone form also accepts a
YouTube URL in place of an uploaded file — it fetches the first 90
seconds of that video's audio (via `yt-dlp`/`ffmpeg`, both baked into
the Docker image already, no separate setup step) for you to preview
before cloning. **Use this only for your own team's footage, or a clip
whose speaker has otherwise consented** — the same consent checkbox
still gates cloning either way. Downloading audio this way sits in a
legal gray area under YouTube's own Terms of Service even for internal
use; it's provided for that narrow case, not as a general "clone any
voice from the internet" tool.

## Demo data (optional, for testing navigation)

To click through the whole app with realistic sample data instead of
empty pages — customers, inventory, sales, expenses, tasks, repairs,
purchase orders, staff groups, sales targets, a broker memo, and a few
inventory items/sales tagged to specific brands — run:

```
docker compose exec app node_modules/.bin/tsx prisma/demo-data.ts
```

It creates 5 demo staff accounts (one of each role, password `Demo@12345`
for all) so you can log in and see what each role actually sees, plus
sample records across every module. It never touches your real Owner
account, is safe to run on a live system, and running it twice is a
no-op (it checks for `admin.demo@example.com` first). Everything it
creates is tagged "Demo" — staff emails end in `@example.com`, inventory
SKUs start with `DEMO-` — so it's easy to tell apart from real data.
There's no one-click removal built into this script (the records
reference each other) — see "Removing all demo data before going live"
below for the cleanup script.

## Accounting cross-check demo data (for QA / accounts-team handover)

To exercise every Accounting feature — auto-posting, Trial Balance,
Balance Sheet, Cash Flow, AR/AP aging, Bank Reconciliation — with
realistic numbers under the Baza Boutique and Maison Dor brands before
handing the system to your accounts team, run:

```
docker compose exec app node_modules/.bin/tsx prisma/accounting-demo-data.ts
```

This creates, per brand: 10 customers, 10 inventory items, 10 sales
(mixed PAID/PARTIAL/UNPAID, spread across every AR aging bucket), and 10
expenses (one per expense category) — plus, not brand-specific: 10
suppliers, 10 purchase orders (mixed payment status, spread across AP
aging buckets), 10 manual journal entries, and 10 bank statement lines
on the Bank account (6 with a real match waiting in Bank Reconciliation,
4 deliberately unmatched, so the team can practice both the match and
the "no match found" paths). Running it twice is a no-op (it checks for
a customer on `@acct-demo.test` first).

Everything it creates is tagged `[ACCT-DEMO]` in notes/descriptions, with
emails ending in `@acct-demo.test` and inventory SKUs starting with
`ACCTDEMO-` — unmistakably test data. When you're done cross-checking
and ready to hand over a clean system, remove all of it with:

```
docker compose exec app node_modules/.bin/tsx prisma/accounting-demo-cleanup.ts
```

This hard-deletes everything the seed script created (restocking the
demo inventory first) — safe because none of it was ever a real
financial record. It only ever matches by the `[ACCT-DEMO]` tag, never
by date or id range, so it can't touch anything else.

## Removing all demo data before going live

Once your real staff and data are ready, use this to wipe every demo
record created by `prisma/demo-data.ts`, `prisma/orders-demo-data.ts`,
and `prisma/travel-demo-tours.ts` in one pass, so the app starts clean
for real use. It's dry-run by default — it prints what it would delete
without touching anything until you pass `--confirm`:

```bash
docker compose exec app node_modules/.bin/tsx prisma/delete-all-demo-data.ts
# read the dry-run output, then:
docker compose exec app node_modules/.bin/tsx prisma/delete-all-demo-data.ts --confirm
```

It identifies demo records the same way the rest of this guide tags
them — staff with `@example.com` emails, orders tagged `[DEMO]`, sales
that reference a `DEMO-` SKU item (regardless of which staff recorded
them), inventory with a `DEMO-` SKU, and tours tagged "Dev sample" —
then cascades through every table that references them (restocking
inventory from voided demo sales first) inside a single transaction, so
a failure partway through leaves nothing partially deleted. It does
**not** touch the separate Accounting cross-check demo data (clean that
up with `prisma/accounting-demo-cleanup.ts`, documented above) or
shared Staff Groups. Any `Customer` left with zero sales, orders, or
repairs after cleanup is left in place and listed for you to review by
hand, rather than guessed at and auto-deleted.

## Composio integration (optional, not wired to any feature yet)

`src/lib/composio.ts` exposes a shared client for Composio
(500+ connected apps — GitHub, Gmail, Slack, etc.) for whatever
future server-side automation needs it. To enable it, add
`COMPOSIO_API_KEY` to your `.env` (get one at
[dashboard.composio.dev/settings](https://dashboard.composio.dev/settings)),
then redeploy: `docker compose up -d --build app`. Leave it blank and
nothing breaks — no current feature depends on it being set.

## Where things live

| What | Where |
|---|---|
| Database | Docker volume `db_data` |
| Inventory photos | Docker volume `uploads_data`, served from `/uploads/...` |
| TLS certificates | Docker volume `certbot_conf` |
| App logs | `docker compose logs -f app` |

## Limitations to know about (v1)

- No self-service "forgot password" — an Owner/Admin resets a teammate by
  creating a fresh account for now, or you can add a reset flow later.
- Email isn't wired up (no SMTP) — all notifications are in-app or push,
  not email. Add an email provider later if you want that too.
- Currency is a single ISO code (`CURRENCY` in `.env`) for the whole
  business, not per-branch.

None of these are hard to add — they just weren't needed for a first
working version. Ask for any of them whenever your team needs it.


## YouTube video production — Phase 3L

The Creative Hub renders approved video projects on the self-hosted app container and uploads the landscape master and vertical Shorts export as separate **private** YouTube drafts. It also attempts to set an approved 16:9 thumbnail and attach generated SRT captions. Public publishing is deliberately a manual decision in YouTube Studio.

### 1. Google Cloud / YouTube OAuth

1. Use the Google Cloud project for Baza and enable **YouTube Data API v3**.
2. Configure the OAuth consent screen and add the YouTube scopes requested by the app:
   - `https://www.googleapis.com/auth/youtube.upload`
   - `https://www.googleapis.com/auth/youtube.readonly`
   - `https://www.googleapis.com/auth/youtube.force-ssl` (captions and thumbnail operations)
3. Create a Web application OAuth client. Add the exact redirect URI:
   `https://operation.baza-boutique.com/api/youtube/callback`
4. Add these values to the server `.env`:
   ```bash
   YOUTUBE_CLIENT_ID=<Google OAuth client ID>
   GOOGLE_CLIENT_SECRET=<Google OAuth client secret>
   YOUTUBE_REDIRECT_URI=https://operation.baza-boutique.com/api/youtube/callback
   ```
   If reusing the existing Google OAuth client, `YOUTUBE_CLIENT_ID` may be omitted and `GOOGLE_CLIENT_ID` is used.
5. Redeploy the app. In Creative → Channels, select the brand and connect YouTube. Each brand has its own channel credential. The OAuth callback stores encrypted access/refresh tokens; never paste tokens into chat or commit them.

Google may require OAuth consent-screen verification or test-user configuration before external users can connect. The Google account must have a YouTube channel and permission to upload to it.

### 2. Voiceover

Optional ElevenLabs voiceover configuration:
```bash
ELEVENLABS_API_KEY=<API key>
ELEVENLABS_VOICE_ID=<voice ID>
ELEVENLABS_MODEL_ID=eleven_multilingual_v2
```
The video workspace supports English and Sinhala script generation. The selected ElevenLabs voice must support the chosen language. Without these settings, the FFmpeg worker still renders silent video and reports voiceover as not configured. Generated subtitles are provided as an SRT sidecar; they are not burned into the MP4 in this phase.

### 3. Run the production workers

The production Docker image already installs FFmpeg. After deploying Phase 3L and applying migrations, schedule the following jobs on the VPS. Use the same secret as `CRON_TOKEN`; do not expose it in browser code.

```bash
# Render approved video projects into vertical, landscape, square and portrait MP4s.
*/5 * * * * curl -fsS 'https://operation.baza-boutique.com/api/cron/render-videos?token=YOUR_CRON_TOKEN' >/dev/null

# Upload rendered YouTube projects as PRIVATE review drafts.
*/5 * * * * curl -fsS 'https://operation.baza-boutique.com/api/cron/upload-youtube-private?token=YOUR_CRON_TOKEN' >/dev/null
```

The upload worker only picks up projects that have already reached `RENDERED`, so it is safe to run on the same cadence. For higher volume, use a queue worker and dedicated concurrency limits. Monitor FFmpeg memory/disk usage and Blob/VPS storage. A video project needs at least one approved image asset. The worker processes one project per invocation.

### 4. YouTube review and publication

The upload worker uses the approved project's generated title, description and tags and uploads the landscape MP4 and vertical Shorts MP4 with `privacyStatus=private`. It attempts to attach an approved 16:9 thumbnail and the generated SRT captions. Review both drafts in YouTube Studio, check title, description, thumbnail, captions, music rights and product accuracy, then publish manually. Phase 3L never makes videos public automatically.

### Operational notes

- Migrations `20261228400000_youtube_oauth_video_render_delivery` must be applied after the Phase 3K migrations, followed by Prisma Client generation and app rebuild.
- Keep `AUTH_SECRET`, Google OAuth credentials, ElevenLabs credentials and `CRON_TOKEN` private.
- Rendered MP4s and SRT files are saved through the configured Vercel Blob or local VPS upload storage.
- The worker is intended for the self-hosted Node.js Docker runtime with FFmpeg installed; do not run it on a serverless deployment with short execution limits.
- Voiceover and subtitle scripts are AI-generated drafts. Human review is required before public release.


### Phase 3L video worker schedules

Phase 3L adds two self-hosted worker endpoints. Add these cron lines after applying the Phase 3L migration and configuring YouTube OAuth / optional ElevenLabs credentials:

```bash
*/5 * * * * curl -fsS 'https://operation.baza-boutique.com/api/cron/render-videos?token=YOUR_CRON_TOKEN' >/dev/null
*/5 * * * * curl -fsS 'https://operation.baza-boutique.com/api/cron/upload-youtube-private?token=YOUR_CRON_TOKEN' >/dev/null
```

The first worker renders one approved project per invocation. The second uploads one rendered YouTube project as a **private** draft. Review it in YouTube Studio and publish manually. See `docs/PHASE_3L_VIDEO_RENDERING_VOICEOVER_YOUTUBE.md` for Google Cloud, OAuth, voiceover and operational setup.


## YouTube channel growth analytics — Phase 3M

Phase 3M adds the YouTube Analytics API read-only scope `https://www.googleapis.com/auth/yt-analytics.readonly`. Enable **YouTube Analytics API** in the same Google Cloud project as YouTube Data API v3. Existing YouTube connections must reconnect from Creative → Channels to grant this additional scope; the OAuth redirect URI remains `https://operation.baza-boutique.com/api/youtube/callback`.

Schedule the daily analytics sync on the self-hosted VPS after applying the Phase 3M migration and redeploying:

```bash
15 2 * * * curl -fsS 'https://operation.baza-boutique.com/api/cron/sync-youtube-analytics?token=YOUR_CRON_TOKEN' >/dev/null
```

Open Creative → YouTube Growth to view channel totals, video rankings, available impressions/CTR and sampled retention curves. Managers can generate evidence-based recommendations and approve or reject them. Approval does not automatically change YouTube metadata, thumbnails, content or publishing schedules. See `docs/PHASE_3M_YOUTUBE_GROWTH_ANALYTICS.md` for metric definitions and limitations.


## YouTube content experimentation and ERP revenue attribution — Phase 3N

Apply migration `20261228420000_youtube_content_experiments_attribution`, regenerate Prisma Client and redeploy the app. Open **Creative → YouTube Experiments** to create a two-variant or multi-variant test, start/complete experiments, track aggregate destination-link clicks and record manager-verified POS Sale / Order attribution. The server derives revenue from the ERP transaction; clients cannot submit an arbitrary amount.

Variant redirect URLs use `/api/youtube/experiment-click/<tracking-code>`. Use these links in descriptions, pinned comments or campaign placements when tracking a variant's destination clicks. The redirect accepts HTTPS destinations only.

YouTube's public APIs do not allow Baza to control YouTube Studio's native title/thumbnail experiments. Staff must apply the variants manually in Studio. This workspace does not randomise viewers, automatically swap titles/thumbnails or publish content. Attribution is staff-verified descriptive evidence, not proof of incremental or causal sales. See `docs/PHASE_3N_YOUTUBE_CONTENT_EXPERIMENTS_ATTRIBUTION.md`.


## Cross-platform content distribution and performance learning — Phase 3O

Apply migration `20261228430000_cross_platform_content_distribution`, regenerate Prisma Client and redeploy. Configure at least one supported AI provider for platform adaptations. Open **Creative → Content Distribution**, select a brand and source SocialPost, choose target platforms and generate editable adaptations. Creating a native SocialPost draft keeps `autoPublish=false`; the existing scheduling and approval workflow must be completed before supported publishing cron jobs can post it.

Current existing publish cron adapters cover Instagram, Facebook, Pinterest, Telegram and Bluesky. TikTok, WhatsApp Status, Google Business and YouTube are content adaptation targets only in this phase; they do not gain a new publishing connector here. Performance snapshots are manually entered and AI recommendations are descriptive decision support, not causal revenue proof. See `docs/PHASE_3O_CROSS_PLATFORM_CONTENT_DISTRIBUTION.md`.


## Content performance and revenue intelligence — Phase 3P

Apply migration `20261228440000_content_revenue_attribution_link`, regenerate Prisma Client and redeploy. Open **Creative → Content Revenue Intelligence** to review existing platform connection metadata, import normalized content performance metrics and match attributed transactions to exact ERP Sale/Order records. Metric ingestion accepts verified normalized batches; it is not a live provider analytics sync. See `docs/PHASE_3P_CONTENT_PERFORMANCE_REVENUE_INTELLIGENCE.md` for API payloads, safeguards and limitations.


## Marketing analytics connector sync — Phase 3Q

Phase 3Q reuses existing encrypted per-brand OAuth credentials and adds Instagram, Facebook and YouTube content analytics synchronization. Confirm the Meta and Google/YouTube OAuth environment variables, `AUTH_SECRET`, `CRON_TOKEN`, required provider permissions and connected accounts are configured. Use a trusted external scheduler to call `GET /api/cron/sync-marketing-analytics` with `Authorization: Bearer <CRON_TOKEN>` (daily is a reasonable starting cadence). Managers can also use **Sync connected accounts now** from Creative → Content Revenue Intelligence.

Sync attempts and errors are recorded in `MarketingPlatformSyncRun`; imported normalized metrics are deduplicated in `MarketingDataImport`. The cron endpoint does not itself configure a scheduler. Pinterest, TikTok and Google Business analytics polling and Shopify order/refund ingestion are not part of this phase. See `docs/PHASE_3Q_MARKETING_CONNECTORS_SCHEDULED_SYNC.md`.


## Shopify commerce webhooks and reconciliation — Phase 3R

Apply migration `20261228450000_shopify_commerce_webhook_sync`, regenerate Prisma Client and deploy before configuring live webhooks. In the Shopify app, enable Orders read access and subscribe to `orders/create`, `orders/updated`, `orders/paid`, `orders/cancelled` and `refunds/create`. Use destination `https://<your-deployed-host>/api/webhooks/shopify`. The connected store's app client secret in Creative → Channels is used for HMAC verification. Send test deliveries first and verify idempotency and refund review behavior.

Imported Shopify orders appear in Creative → Content Revenue Intelligence. A manager can match an LKR Shopify order to an ERP POS Sale and a content post only when the net Shopify order amount matches the Sale total. Webhook ingestion does not create ERP sales, inventory movements or customers automatically; no gross-profit figure is inferred. See `docs/PHASE_3R_SHOPIFY_COMMERCE_RECONCILIATION.md`.


## Phase 3S — CI quality gates and readiness probe

A GitHub Actions workflow at `.github/workflows/production-readiness.yml` runs Prisma validation/generation, clean PostgreSQL migration deployment, TypeScript, lint and production build checks. It uses disposable CI infrastructure and CI-only secrets.

A minimal database readiness endpoint is available at `GET /api/health/ready` (200 when the database query succeeds, 503 otherwise). It does not validate third-party providers or business workflows.

Do not treat a green CI run as production approval. Review migrations, run staging tenant/RBAC/security/integration/financial tests, verify backup restoration and rollback, and release modules in controlled batches. See `docs/PHASE_3S_PRODUCTION_READINESS_CONTROLLED_DEPLOYMENT.md` for the release gate and test matrix.


## Phase 3T — Security, tenant and RBAC audit centre

Apply migration `20261228460000_security_audit_events` and regenerate Prisma Client before deploying this phase. Owner/Admin users can access `/security/audit` and `/api/security/audit`. The workspace lists staff access, the configured RBAC matrix and recorded security reviews; it intentionally omits credentials and sensitive HR/banking data.

Run `npm run test:security` and the full production-readiness CI workflow. Before production, test Owner/Admin vs other roles, two-business tenant isolation, public webhook/cron tenant resolution, and audit event scoping. The current audit feed records review events, not every application action; the permission matrix is not proof that every route enforces its policy. See `docs/PHASE_3T_SECURITY_TENANT_RBAC_AUDIT.md`.


## Phase 3U — Tenant isolation verification and threat detection

Apply migration `20261228470000_tenant_security_threat_detection` and regenerate Prisma Client before deployment. Owner/Admin users can access `/security/threats` and `/api/security/threats`. The scan verifies the declared Prisma query policy and analyses recent recorded DENIED/FAILED security events. It deliberately marks real two-tenant database probing and no-session route review as requiring review; it is not a penetration test.

Run `npm run test:security`, full CI, and a staging two-business cross-tenant test suite across read/write/delete, webhooks, cron and public routes. See `docs/PHASE_3U_TENANT_ISOLATION_THREAT_DETECTION.md`.
