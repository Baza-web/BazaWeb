# Deploying Baza ERP to your own VPS

This stack is self-contained: the app, its database, and an Nginx reverse
proxy with automatic HTTPS, all run via Docker Compose on a single server.
No third-party platform account is required.

> **Upgrading the running server and adding GemLog OS and GRL?** Follow
> [`GO-LIVE.md`](GO-LIVE.md) instead: it puts the steps from this guide in order.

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
   (must be the email of your Staff account in the **first** business of this
   deployment — this doesn't create a new kind of account, and the same address
   used by a staff member of another business gives that person nothing):
   ```
   PLATFORM_SUPERADMIN_EMAILS=you@example.com
   ```
   Redeploy (`docker compose up -d --build app`) so it takes effect.
   Only these accounts can give a free subscription; no other role can.
   Also set `PLATFORM_ALERT_EMAIL=` to the mailbox that should hear when
   something looks wrong: five wrong passwords on the platform owner's account,
   or a free subscription given or ended. It always comes as a notice in the
   app too; the e-mail needs `RESEND_API_KEY` and `EMAIL_FROM`.
2. Visit `https://operation.baza-boutique.com/platform-admin` and sign in
   as usual. You'll see every business on the deployment, each with a Plan
   (Free / Basic $29/mo / Pro), a Status (Active / Canceled), and a "Lifetime
   free (any tier)" checkbox — check it and save to give that business free access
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
server config, no new env var. Under **Inventory > Marketplace** an Owner or
Admin ticks the items to show and presses **Public** (or sets one item on its
own page), sets a WhatsApp number in that same Settings card, and the page
lists every public item that is in stock with quantity above zero. New items
are always private until someone changes them. An item can say "Price on
request" instead of its price. There's no checkout: a visitor taps "Message the
seller on WhatsApp" and it opens a chat pre-filled with that item's name and SKU.
Nothing here affects a business that hasn't turned it on — `/shop` 404s
cleanly for any subdomain that hasn't enabled it.

### The GEMFLOW Marketplace (bare GEMFLOW_HOME_HOST, cross-tenant)

If `GEMFLOW_HOME_HOST` is set (see "Making the subdomain actually sign a
tenant in" above), that address is the marketplace: every public item of
every business that turned its public storefront on. No new env var, no
migration, and no subdomain per shop is needed. An update is a normal
redeploy. Its pages exist on that address only (404 on every other), or on `MARKET_HOST` once that is set (see below):

| Page | What a buyer sees |
| --- | --- |
| `/` | search on top, stones people have for sale, newest stones, shops, jewellery, colour chart; `?q=`, `category=`, `colour=blue-deep`, `weight=2-3`, `untreated=1`, `certified=1`, `min=`, `max=`, `sort=` filter it, `all=1` lists everything |
| `/listing/<id>` | one piece: photos, price, details, certificate, WhatsApp button |
| `/shops/<slug>` | one shop and its pieces |
| `/favourites` | what the buyer kept aside, in a cookie on their device |
| `/buy/<id>` | the one page of buying: order it, or `?offer=1` to offer a price |
| `/my-orders` | the buyer's own orders, after signing in |

To fill it, each business needs all of: **Settings > Public storefront** on,
a WhatsApp number in the same card, photos on the items, and the items set to
**Public** under **Inventory > Marketplace**. A signed-in trader who opens the
address sees the marketplace too, with **My shop** leading to their own
dashboard. "Price on request" items are left out of a price range and sorted
last by price, so their position never gives the price away. The colour chart uses
the **Colour** the shop wrote (else the gemstone type or name), and a loose
stone's label says "Not stated" where weight, treatment or origin is empty, so
ask shops to fill those in. Buyers pay the shop directly (see "Orders and
offers" below) until "Paying on the marketplace" is switched on. The marketing pitch is at
`/about`, linked from the footer.

### Free shops anyone can open (`/open-shop`)

Migration `20270101090000_free_shops` (applied by the normal update); no new
setting. On the marketplace's own address only, **Open a free shop** makes a
business with one tool, "Marketplace Shop" (`shop` in `src/lib/tools.ts`), on
the Free plan, and signs its owner in. No card, no commission.

- **Nothing is public until you say yes.** Every new shop waits in **SaaS
  Business > Shops** (`/platform-admin/shops`, only for
  `PLATFORM_SUPERADMIN_EMAILS`). You get a notice for each one. *Not yet* or
  *Hold it back* asks for a reason, which the shop reads. Businesses that were
  here before the migration, and those you make yourself, count as approved.
- **Business details first.** *Yes* is refused until the shop's owner has sent
  who is behind it: a registered business or one person, the name, the
  registration number, the address and the country (the box on My shop; for the
  full system under Stock > Marketplace). You read them on the shop's card,
  buyers never do. A business that signs up by itself and pays (Stripe) waits in
  the same way, from the moment it switches its public shop on. Migration
  `20270111090000_certificates_and_seller_details`, applied by the update.
- Check before you say yes: message the WhatsApp number (neither it nor the
  email is verified by the system), the photos, the treatment, the licence
  answer. The answer is the seller's own statement.
- The seller works on **My shop**: add, change, hide, sold, back, delete, the
  WhatsApp number and open/closed. Up to 20 pieces that are not sold
  (`FREE_SHOP_PIECES`). Photos are made smaller in the browser, which also
  removes the place they were taken.
- **When a shop wants more**, its owner does it alone: see "From the free shop
  to the full system" below. You can still tick more tools (or the whole
  system) for it in Platform Admin.
- Limits per server process: 8 new shops an hour from one address, 60 in all.
- Once approved, the shop also answers on its own address,
  `<slug>.<suffix>/shop`, like every other public shop.

### Orders and offers (`/buy`, `/my-orders`, `/market-orders`)

Migration `20270102090000_market_orders` (applied by the normal update); no new
setting. It works for every shop that is on the marketplace, free or not.

- **The buyer** looks around without an account. On `/buy/<id>` they order at
  the price shown, or offer another one, and make their account in that same
  step (`MarketBuyer`, its own sign-in; it opens nothing in any business).
- **The shop** answers under **Marketplace orders** (`/market-orders`, Owner and
  Admin only): yes, another price, or no, with what delivery costs and how to
  pay. It has 3 days, and so has the buyer when a price is named; after that the
  order is closed by itself. Nothing has to run in the background for it.
- **Agreed**: the piece is kept for that buyer (`RESERVED`) and leaves the
  marketplace. Only now the buyer sees how to pay, and the shop sees the
  buyer's phone and address. The buyer's email is never shown to the shop.
- **Stock**: a free shop's piece is sold when it is marked as sent. A business
  with Sales presses **Record the sale**, and the invoice takes it out of stock;
  deleting that invoice keeps it for the buyer again. An order with an invoice
  can't be cancelled before the invoice is deleted.
- **No money passes through the marketplace** unless "Paying on the
  marketplace, through the owner's Shopify store" is switched on: no card is
  taken, and there is no refund we could make. Say so to anybody who asks.
- **Notices**: the shop gets one in the system (and on the phone, if switched
  on). E-mails to shops and to buyers go out only with `RESEND_API_KEY` set (plus
  `NEXT_PUBLIC_APP_URL` for shops, and `GEMLOG_OS_URL` or `GEMFLOW_HOME_HOST` for
  buyers). **Without it a buyer has to look at My orders**, and a buyer who
  forgot their password is sent to the Help page.
- Limits: 3 offers per buyer for one piece, 10 open orders per buyer, 40 messages
  from each side per order, and per server process 8 new buyers and 15 orders an
  hour from one address.

### The marketplace's own address (MARKET_HOST), and a shop for each brand

GemLog OS (the traders' system) and GemLog Marketplace (where the public buys)
can have an address each: `GEMFLOW_HOME_HOST=gemlog.baza-boutique.com` and
`MARKET_HOST=marketplace.baza-boutique.com`. While `MARKET_HOST` is blank, the first
one is both, as before.

What is where, once both are set (`src/lib/addresses.ts` holds the lists):

| Address | Who | What |
| --- | --- | --- |
| Marketplace | anyone | stones, jewellery and shops for sale, search, ordering. No explaining and no prices of the system |
| Marketplace, "Sign in" | "I'm buying" | orders (`/my-orders`) |
| Marketplace, "Sign in" | "I'm selling" | the seller's pages in the marketplace's look: pieces, orders, brand shops, Shopify, news |
| GemLog OS | anyone | what the system does, how the marketplace works, plans |
| GemLog OS, `/login` | everybody: three doors | a business and its staff sign in to the whole system here. The stock is the same one: a piece marked Public there is on the marketplace |

GemLog OS's `/login` is the front door for all three: **Marketplace** (goes to
the marketplace's sign-in, buying or selling), **Trader and business** (signs in
right there) and **Gem lab** (goes to `GEMLAB_STAFF_APP_URL` + `/login`; while
that is blank it says "Opening soon" and leads to the help page). Only the door
is shared: the labs' system keeps its own accounts. Staff who sign in at the
ERP's own address or at a business's address don't see the doors.

`/pricing` and `/signup` at GemLog OS depend on `STRIPE_SECRET_KEY`. Set: free
days with a card, as before. Blank: nobody is asked for a card; both lead to
the free shop, and a plan is ordered from Settings and paid as you agree.

A page of the system asked for at the marketplace's address is opened at GemLog
OS. A person signs in at each address separately, with the same email and
password. A new page of the system must be put in one of the lists in
`src/lib/addresses.ts`; a unit test says so when it is forgotten.

1. DNS: an A record for the new address to the server's IP.
2. The normal update (no new migration for the address; the brand shops use
   `20270108090000_brand_shops`, applied by the update).
3. On the server: `cd ~/bazaweb && bash scripts/market-address.sh marketplace.baza-boutique.com`.
   It checks the address, gets a certificate of its own (`market`), writes
   `nginx/conf.d/market.conf`, sets `MARKET_HOST` in `.env` and restarts the app.
   **You should see** `MARKETPLACE OK`. `scripts/renew-cert.sh` renews this
   certificate with the others.

To change the address later: add the DNS record for the new one, then run the
same command with it. The address before it (until 26 December 2026
`mpgem.baza-boutique.com`) stays in `market.conf` and in the certificate, and
sends every link on to the same page at the new one, so its DNS record must
stay. Buyers and sellers sign in once more at the new address, and hearts saved
on a device start empty there, because browsers keep both per address.

Links to pieces and shops that were sent round with the old address are sent on
to the new one. To undo it, delete the `MARKET_HOST` line from `.env` and run
`docker compose up -d app`. The address is kept out of Google by the
`X-Robots-Tag` line in `market.conf` until the marketplace opens to the public.

**Brand shops**: Inventory > Marketplace > Brand shops (Owner and Admin). Each
brand can have a shop with its own name, logo, text, pieces and orders; pieces
of a brand without one, or of no brand, are in the business's main shop. A shop
is in the public list once it has a piece for sale. The business stays the
seller: WhatsApp number, reviews, checks and payment are the same for all its
shops, and buyers read "A <business> brand". Choosing a brand when a Shopify
collection is brought in opens that brand's shop. Nothing to switch on.

**The owner's own shops** (`src/lib/houseShops.ts`, only for the business
`default-business`): a brand shop named Baza Boutique, Gem Boutique, Silver
Boutique, Maison D'or, ThaiLanka Gems or GemLogOS gets its own cover, logo,
colour and line by itself. A logo that was uploaded comes before the built-in
one. At Silver Boutique buyers type a name, see it as a necklace and ask for it
on WhatsApp with the design number of Name Necklace fonts. That part shows once
the business has a WhatsApp number in Settings. Nothing else to switch on.

Every piece of Silver Boutique has a small version of it under its price: a box
for a name or letters (at most 16), the letters in silver, and the designs in
one row. It is optional. What the buyer chose goes into the order
(`MarketOrder.lettering` and `letteringDesign`, migration
`20270116090000_market_order_lettering`, applied by the normal update) and into
the WhatsApp message. The shop sees it drawn on the order page, with a link to
the same name and design in Name Necklace fonts. It shows the style of the
letters, not the finished piece: whether a name fits is for the shop to say.

**Plain silver or plated** (`src/lib/plating.ts`). The jewellery is 925 silver,
and Shopify calls its options Silver, Yellow Gold, Rose Gold and Rhodium. Buyers
see four swatches under the price: plain silver, or plated in yellow gold, rose
gold or white rhodium, and the letters change colour with them. The order says
"sterling silver, rose gold plated", never just "gold". The options, prices and
stock stay those of Shopify. Only for the business `default-business`, and only
where the options are exactly these colours; other shops keep their plain list.

**Stock of pieces that come in several metals.** Shopify's public pages give no
numbers, only which metals can be bought. A piece brought in from Shopify
therefore counts as one of each metal, and is filled up again on the next check
(every ten minutes) while Shopify still has it, so one order doesn't take it off
the marketplace. A stone, and anything that comes in one way only, is one.

### Paying straight away for the owner's own pieces (no settings)

A piece of the platform's own business that follows its Shopify store
(**Inventory → Marketplace → Collections**) is not ordered on the marketplace
first. **Buy it** opens a short page (colour, name on the piece, ring size),
and **Pay now** sends the buyer to that store's own checkout with the piece in
the cart. They pay there with whatever the store offers, the sale is an order
in Shopify like any other, and Shopify sends the receipt.

- Nothing to set up and no key: the cart is made the way the store's own
  pages make one. Nothing in the store is changed.
- On the Shopify order, under the piece: `Personalisation` (the name, the same
  label the store's own product page uses), `Name design` (the number of the
  design in **Name Necklace fonts**) and `Ring size`. Under "Additional
  details": `Bought through: GemLog Marketplace`, the shop and the code.
- No order and no buyer account are made on the marketplace, so these sales
  are not under **Marketplace orders**: they are in Shopify, and under
  **Shopify orders** once the store is connected ("Shopify orders into Sales"
  below). The piece goes off the marketplace at the next ten-minute check once
  Shopify has sold it.
- **Make an offer** still goes to the shop, which answers first.
- Pieces that are not in the store, and every other seller's pieces, are
  ordered from the shop as before. Another seller's own Shopify store is never
  used: the money would pass the marketplace by.
- To switch it off for all pieces, put `MARKET_DIRECT_CHECKOUT=off` in `.env`
  and run `docker compose up -d app`. Buyers then order from the shop again.

### From the free shop to the full system

Migration `20270104090000_shop_upgrade` (applied by the normal update); no new
setting, no cron line, no Stripe. The owner of a free shop opens **Settings >
Get the full system** (`/settings/plan`, Owner only).

- **Free days**: `TRIAL_DAYS` (7) days of Starter or Growth, once per shop,
  without a card, and only after you approved the shop. The pieces are in
  Inventory at once. It ends by itself: the free shop is back, nothing is
  deleted, and pieces over 20 are hidden, newest first. Pro is by order only,
  because its AI parts cost you money for every use.
- **An order takes no money.** You get a notice, and the order waits in **SaaS
  Business > Shops** under "Want the full system". Agree the payment with them
  outside the system. When it has arrived, press *Paid, switch it on*: the
  whole system opens on that plan and the shop joins the Clients list.
- **When a client stops paying**, set it back to only "Marketplace Shop" in
  Platform Admin. Nothing is deleted. That does not hide pieces over 20.
- What a business has at any moment is worked out by `accessNow` in
  `src/lib/upgradeRules.ts`. New code must use it, never `Business.tools` or
  `Business.plan` alone.

### Trust: checked sellers, returns, reviews, reports

Migration `20270103090000_market_trust` (applied by the normal update); no new
setting. Everything you decide is in **SaaS Business > Shops**
(`/platform-admin/shops`, only for `PLATFORM_SUPERADMIN_EMAILS`).

- **Checked seller**: open a shop there and tick what you have really done:
  seen the ID or company papers, spoken on the WhatsApp number, seen a gem
  dealer's licence. The first two together give the badge. Buyers read those
  same words, so never tick something you haven't done. Don't keep copies of
  ID papers in the system. When the shop changes its WhatsApp number, that tick
  and the badge go away by themselves.
- **Sending a piece back**: each shop sets it at the bottom of **Marketplace
  orders**. Until then buyers read that the shop hasn't said. An order keeps the
  promise it was made with.
- **The shop's policies**: also at the bottom of **Marketplace orders** (Owner
  and Admin), linked from My shop. The shop ticks how buyers can pay it (bank
  transfer, card, Koko, PayPal, Wise, cash) and writes how it sends and its own
  terms and conditions. Buyers read them on the shop's page, on every piece and
  before they order; an order keeps the words it was made with. Plain text
  only, up to 2,000 characters each. Under them always stands that they can't
  take away a right the law gives. A business with several brand shops has one
  set for all. Migration `20270110090000_shop_policies`, applied by the update.
- **Reviews**: one per order, after the piece has arrived, or 21 days after the
  shop had the money or sent it, or when the shop took the money and then
  cancelled. Buyers see stars, words, country and the piece, never the name or
  the price. The shop can answer, not remove. You can hide one: only for
  insults, private details, or when it isn't about the order. A person who buys
  from their own shop is refused when the email or WhatsApp number is the
  shop's; another number and email are not noticed.
- **Report this piece**: anybody, without an account. You get a notice, and the
  report waits at the top of the Shops page (the menu counts it). *Take the
  piece off* removes it from the marketplace, the shop's own page and the trade
  room, and the shop reads your reason; only you can put it back. For a shop
  that keeps doing it, use *Hold it back*. Limits per server process: 6 reports
  an hour from one address, 120 in all.
- **Lab reports**: see "Certificates and lab reports" below.

### Certificates and lab reports

Migration `20270111090000_certificates_and_seller_details`, applied by the
update. The part for outside labs works at once. The part for partner labs
works as soon as `GEMLAB_API_BASE_URL` is set (section "GemLab certification");
until then the pages say "Opening soon" and the marketplace has no link to them.

- **A lab on GemLab OS** is a partner lab. The seller opens the piece, taps
  *Scan the QR on the certificate*, and buyers read "Certified by a GemLog
  partner lab" with the lab's name. The number alone is not enough: anybody can
  read it off a photo. The certificate must be valid, say the same weight
  (within 0.02 ct) and the same stone, and stand in one shop only.
- **Any other lab** (GRS, GIA...): the seller writes the lab and the number and
  can add a photo or PDF, up to 3 MB. Buyers read "GRS report, says the seller".
  Look the number up on that lab's own website, then press *Found it* on **SaaS
  Business > Shops**: buyers then read "Verified by GRS". Never press it without
  having looked. When the seller changes the report or the weight, it goes back
  to the seller's word by itself.
- **Soft copies** are private to the business unless it ticks "Buyers may open
  the soft copy". They are kept in the database, so the nightly backup has them.
  Room: 100 MB for a free shop, 2 GB for the others. **Certificates** in the
  menu lists all papers of the business.
- **Verify a certificate** (`/verify`, marketplace address only, linked at the
  foot of every page): anybody scans or types a certificate and reads what the
  lab says about it now. Limit per server process: 40 an hour from one address.
- Certificates put on by their QR are asked about again once a day by the same
  15-minute timer as the others (`/api/cron/gemlab-refresh`). One the lab
  withdraws leaves the listing.

### The trade room (approved gem dealers only)

Items set to **Trade** are visible only to other businesses on the platform
that you have approved. To approve one, open **/platform-admin**, tick
**Approved gem dealer (trade room)** on that business and save; unticking it
removes its access and hides its stones from dealers at once. Approval works
both ways: only approved businesses can look, and only their stones are
listed. Dealers see the trade price if there is one, otherwise the price the
public sees, otherwise "Price on request". Cost, notes and supplier are never
sent.

No environment variables. The upgrade runs the migration
`20261223190000_item_visibility_and_trade` (`prisma migrate deploy`, part of
the normal update): items already featured online stay public and everything
else becomes private. It removes the old `featuredOnline` column, so take the
usual database backup first; going back to an older version needs that backup.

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

**If a backup fails**, the Owner gets a notification that night, the dashboard
shows a red notice, and **Settings → Google Drive backup** says **Not working**
with the reason, instead of only "Connected". The same notice appears when no
backup has been recorded for two days (the cron line above is missing or not
running). Nothing extra to set up: the update adds the database columns by
itself. Right after that update, an older connection shows **Not working** until
its first good night.

**If it stops working about once a week** ("Google ended the connection"), the
Google Cloud project is still in **Testing**, where Google ends each connection
after 7 days. In Google Cloud: **Google Auth Platform → Audience → Publish app**,
then connect once more in Settings (**Reconnect Google Drive**, or **Disconnect**
and **Connect** if that button isn't there): a connection made while in Testing
still ends after 7 days. If **Publish app** is grey, fill in the home page, privacy
policy and terms links on the **Branding** page first, and leave the logo empty.
Don't choose **Make internal**: other businesses could then no longer connect.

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

Before anybody is given an update: `sh scripts/check-build-without-settings.sh`
on a developer's machine. The image is built without a database, and a page that
needs one while building stops the update ("Export encountered an error on
..."). The version that is running keeps running then.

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
mistake). The backup is loaded and checked separately first and only then
swapped in, so a damaged file changes nothing. The data from before the restore
is kept, and the script prints where:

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

## Stone custody: "Where is my stock" and movement history

Answers "who has every stone right now, and what happened to it?".

- **Where is my stock** (sidebar, right under Inventory — every signed-in
  role, same as the Inventory list): tabs *In shop / With cutters / At labs
  / On consignment / In transit*, each row with the holder, the date sent
  and the days out. A stone out past its expected-back date reads
  "Overdue by N days"; one out 30+ days with no date reads "Long
  outstanding". The box at the top is built for a barcode/QR scanner (it is
  focused when the page opens; scan, the scanner presses Enter): an exact
  stock number, an 8-character label code, or a scanned link ending in
  `/q/{code}` opens that stone. Anything else just filters the list. The
  page shows no prices or costs.
- **Every item page** has a "Where is it now" card and a **Movements**
  timeline (date, what happened, details, who recorded it). Sale and memo
  values on the timeline follow the existing price rules; cost-side amounts
  show only to Owner/Admin/Accountant.
- **Dashboard tiles**: pieces and total carats per location; value at cost
  only for Owner/Admin/Accountant.

Movements are written automatically from now on by the flows that already
exist: item added (form or bulk import), sale and sale void, broker memo out
and returned, branch transfer sent / received / cancelled, repair order
opened and closed, and a status or carat weight changed by hand. The history
is append-only — nothing in the app edits or deletes a movement; a
correction is a new entry. An item with real movement history can no longer
be permanently deleted (change its status instead), same rule as an item
with sales.

**No env vars.** The schema change ships as migration
`20261223120000_stock_movements` and is applied automatically on the next
start (`docker compose up -d --build` — the entrypoint runs
`prisma migrate deploy`).

**One-time backfill after the first deploy** — gives every existing item an
"Opening record", plus the movement behind its current state where the
existing rows say so (sold → its sale, in transit → the open transfer, on
consignment → each outstanding memo line). It only inserts movements, never
changes stock, and is safe to run again (already-backfilled items are
skipped):

```bash
# dry run first — prints what it would add, per business
docker compose exec app node_modules/.bin/tsx prisma/backfill-stock-movements.ts
# then write
docker compose exec app node_modules/.bin/tsx prisma/backfill-stock-movements.ts --apply
```

## Recutting (stones sent to cutters)

**Recutting** (sidebar) tracks every stone handed to a cutter and what came
back.

1. Add your cutters once: **Recutting → Cutters & labs** (name, phone,
   notes). Owner, Admin, Branch Manager and Sales can manage this list. A
   cutter is never deleted — untick **Active** to retire one.
2. Open a stone in Inventory → **Send to cutter**: cutter, date, weight sent
   (pre-filled with the current carat weight), optional expected-back date
   and note. This opens a job numbered per business (RC-001, RC-002 …) and
   the stone cannot be sold until it is back. Only single pieces in stock can
   be sent, and not while the stone has an edit waiting for approval.
3. **Receive back**: date, new weight, note — the weight lost is recorded
   and the stone's carat weight is updated. A new weight above the weight
   sent is refused unless the person confirms it and gives a reason (kept on
   the job). **Cancel job** is for a stone that comes back uncut: it returns
   to stock exactly as it was.
4. **The cutter's fee** can only be entered by roles that may see cost
   (Owner, Admin, Accountant) — at receive time, or afterwards from the
   stone's page if a Manager or Sales person received it. The fee is added to
   the stone's cost (cost per carat is recalculated) and posted to the
   journal: Dr 1200 Inventory, Cr 1000 Cash if already paid, or Cr 2000
   Accounts Payable if not — then **Mark fee as paid** posts Dr 2000 / Cr
   1000. A fee dated inside a closed accounting period is refused (reopen the
   period in Accounting Setup first). Unpaid fees count as accounts payable
   on Financial Statements, and stones out with a cutter stay in stock value.

Sending, receiving and cancelling apply immediately (they record where the
stone physically is, like a branch transfer) and each writes to the stone's
Movements timeline and the Activity log; they do not go through Edit
requests.

**No env vars, no cron.** Migration `20261223120100_recutting` is applied
automatically on the next `docker compose up -d --build`.

## Lab trips (stones sent to outside labs)

**Lab trips** (sidebar) tracks stones sent to any outside lab for a
certificate. It is for labs that are NOT connected to the ERP. For a connected
lab (Settings → Gem labs, e.g. GRL) use **Lab certificates** on the stone's
page instead: once that lab confirms it has the stone, the stone shows as
**At lab** by itself and can't be sold; when it is physically back, press
**Stone is back** on its page. The lab finishing the certificate does not put
it back in stock on its own.

1. Add the labs once: **Lab trips → Cutters & labs → Labs** (same directory
   as cutters, same people can manage it).
2. Open a stone in Inventory → **Send to an outside lab**: lab, date sent, optional
   expected-back date and note. This opens a trip numbered per business
   (LB-001 …); the stone cannot be sold until it is back.
3. **Back from lab**: date back, certificate number (optional) and note.
   **Cancel trip** is for a stone that comes back without a certificate.
4. The lab's fee is optional and can be entered only by Owner, Admin or
   Accountant. It is kept on the trip **for reference only**: it is not added
   to the stone's cost and nothing is posted to the books — record the
   payment to the lab as an expense under Accounting as before.

The Lab trips page can be searched by stock number, trip number or
certificate number. **No env vars, no cron.** Migration
`20261223120200_lab_trips` is applied automatically on the next
`docker compose up -d --build`.

## Consignment both ways (memos to buyers, and stones held for suppliers)

**Out — a memo can now go straight to a buyer.** On **Brokers & Memos →
Issue a memo**, choose "A broker" or "A buyer (customer)". A buyer is an
existing customer of that branch. Memos to buyers are listed under
**Brokers & Memos → Memos to buyers**; broker memos stay on each broker's
page. Same people as before: Owner and Admin only.

On any memo (broker or buyer) **Record returned or sold** now takes two
numbers per item: how many came back, and how many were kept and paid for.
Sold pieces become one normal Sale (it appears under Sales, with the price
and payment you enter). The approval rule is unchanged: the Owner's entry
applies at once; an Admin's entry waits for another Owner/Admin to approve
it, and nothing moves until then. Voiding such a sale puts the pieces back
out on the memo, not into the shop. Memo sales are recorded without tax —
if you charge tax on them, tell us before relying on this.

**In — a stone a supplier leaves with you to sell.** Add the stone to
Inventory as usual, open it, and choose **Held on consignment from a
supplier**: supplier (from Purchasing), date received, optional return-by
date. Anyone who can manage inventory can do this; the **agreed price** (what
you pay the supplier if it sells) can be entered only by Owner, Admin or
Accountant, and the stone cannot be sold until it is entered.

- The stone can be sold like any other, but it is **not counted in your own
  stock value** anywhere (dashboard, statements, reports). It is listed
  under **Where is my stock → Held for others** and on the dashboard tile of
  the same name.
- When it sells, the cost of the sale is the agreed price and it becomes
  **owed to the supplier** (Accounts Payable in the journal and on the
  statements). Your own Inventory account is not touched.
- **Pay {supplier}** on the item page (Owner, Admin, Accountant) records the
  payment, in full or in part.
- **Return to owner** hands the unsold stone back: it leaves stock with a
  movement on its history. The item is never deleted.

**No env vars, no cron.** Migration `20261223120300_consignment` is applied
automatically on the next `docker compose up -d --build`. Existing memos are
untouched (they simply have nothing sold yet).

## Per-carat prices and the price code

**Per carat.** Any item with a carat weight now shows, on its page, the cost
per carat and margin (Owner, Admin and Accountant only) and the selling
price per carat (everyone who can see selling prices). When adding a
gemstone or editing an item you can type the selling price either as a total
or per carat — the other box is worked out from the carat weight. Only the
total is stored, so nothing changes for existing items.

**Price code.** A price code lets staff read a stone's cost from its tag
without customers being able to. It is off until you set it:

1. Sign in as Owner or Admin and open **Where is my stock → Price code**
   (or the "Set a price code" link on any item).
2. Enter a word of **exactly ten different letters**. The first letter
   stands for 1, the second for 2 … the ninth for 9, and the tenth for 0.
   The page shows the key and an example before you save.
3. From then on every item shows **Cost in price code** to everyone who can
   open the item. Cents are left out (the cost is rounded to the nearest
   whole amount). For a stone held on consignment the code is the price
   agreed with its owner.

Only Owner and Admin can see or change the word; it is never sent to other
roles' browsers and never written to the activity log. Changing the word
changes every code at once — tags already written with the old word no
longer match. **Remove price code** turns the feature off again.

**No env vars, no cron.** Migration `20261223120400_price_code` (one new
optional column on the business) is applied automatically on the next
`docker compose up -d --build`.

## Opening balances (Accounting)

Nothing to set and nothing to migrate: it goes live with the normal update.

**Accounting → Opening Balances** (`/accounting/opening-balances`, the same
roles as the rest of Accounting: Owner, Admin, Manager, Accountant) lists every
asset, liability and equity account with a Debit and a Credit box.

1. Add the accounts that are missing at the top of the page (for example Stated
   Capital, Director's Account, one payable per supplier group or salesperson).
   The number is given automatically when none is typed.
2. Choose the day the books start, fill in each balance, and save. If the two
   columns differ, the page says by how much and which equity account takes it.
3. It can be saved again at any time. Each save posts one journal entry with
   only what changed (reference `OPENING-BALANCES`); nothing posted is edited.
   A date inside a closed period is refused until the period is reopened in
   Accounting Setup.

Customers' and suppliers' individual balances are not made by this page: the
AR and AP ageing reports are built from sales and purchase orders.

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

## Inventory QR labels and the public verify address

Every inventory item has its own QR code, printed on its gem sticker or
jewellery tag from **Inventory → tick items → Print labels**, or
**Print label** on an item's own page. Scanning a sticker opens that item's
public page (`/q/<code>`): the business's name and logo, photos, name, SKU
and gem/metal details — never cost price, supplier or customer data, and
the selling price only if the business switches on **Show price on QR
page** (Inventory → Print labels → Templates & settings; off by default).

Who can do what: any signed-in staff member can print labels for items
they can already see (a role that can't see selling prices can't print
them either). Saving or deleting label templates and the "Show price"
switch are Owner/Admin/Branch Manager only. The whole area is part of the
QR module, so it follows the same plan as QR Management (Pro, or a
business with free access granted).

**A printed sticker is permanent, so the address inside its QR must never
change.** Decide it once, before the first real label is printed:

```
QR_PUBLIC_BASE_URL=https://verify.baza-boutique.com
```

A short dedicated host is deliberate — fewer characters means larger
squares in the QR, which is what lets a ~10 mm sticker scan — and it lets
nginx serve the public item page there and nothing else, so the staff
login is never one tap away from a customer's scan. If `QR_PUBLIC_BASE_URL`
is blank the labels use `NEXT_PUBLIC_APP_URL` instead (and then the request's
own host). Codes printed with either address keep working: `/q/<code>` is
the same route on both hosts, and `operation.baza-boutique.com/q/<code>`
is never taken away.

Turn it on in this order — **do not print real labels until step 4
loads**, or the first stickers will point at an address that isn't live:

1. **DNS**: add an `A` record for `verify.baza-boutique.com` → your
   server's IP. Wait until `dig verify.baza-boutique.com` shows it.
2. **Certificate**: add the name to your existing certificate (same
   HTTP-01 webroot method as everywhere else in this guide — your current
   nginx config already answers the challenge for any hostname pointed at
   this server):
   ```bash
   docker compose run --rm --entrypoint certbot certbot certonly --webroot \
     -w /var/www/certbot \
     -d operation.baza-boutique.com \
     -d verify.baza-boutique.com \
     --expand
   ```
   `--expand` replaces the certificate's whole domain list — keep every
   `-d` you have used before (`gemflow.…`, each tenant subdomain) and add
   this one. The certificate files stay under
   `/etc/letsencrypt/live/operation.baza-boutique.com/`.
3. **nginx**: add the verify host as its **own** server block — do not
   add it to the main block's `server_name`, which would expose the whole
   ERP on it:
   ```bash
   cp nginx/verify.ssl.conf nginx/conf.d/verify.conf
   sed -i 's/VERIFY_DOMAIN/verify.baza-boutique.com/g; s/YOUR_DOMAIN/operation.baza-boutique.com/g' nginx/conf.d/verify.conf
   docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload
   ```
   That block proxies only `/q/…` (GET only), `/_next/static/…` and
   `/icons/…`, serves `/uploads/inventory/…` (item photos) and
   `/uploads/logos/…` (business logos) from disk, and returns 404 for
   everything else — including `/login`, `/api/…` and every other folder
   under `/uploads/`.
4. **Check it** before going further:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://verify.baza-boutique.com/q/TEST      # 200 ("This code isn't active")
   curl -s -o /dev/null -w '%{http_code}\n' https://verify.baza-boutique.com/login       # 404
   curl -s -o /dev/null -w '%{http_code}\n' https://verify.baza-boutique.com/            # 404
   ```
5. **Env var**: add `QR_PUBLIC_BASE_URL=https://verify.baza-boutique.com`
   (no trailing slash) to `.env` and redeploy
   (`docker compose up -d --build app`). Migration
   `20261223100000_inventory_item_qr_labels` is applied automatically on
   that restart, the same way as any other.
6. **Backfill** a QR code for the items that already exist (new items get
   theirs when they are created, and any item gets one the first time it
   is opened, so this only makes old stock printable in bulk straight
   away). It is safe to run more than once:
   ```bash
   docker compose exec app node_modules/.bin/tsx prisma/backfill-item-qr.ts --dry-run   # shows counts, changes nothing
   docker compose exec app node_modules/.bin/tsx prisma/backfill-item-qr.ts
   ```
7. Open any item in Inventory: its **QR label** card should show a public
   page link beginning `https://verify.baza-boutique.com/q/`. Scan the
   on-screen code with a phone before printing the first roll.

**Printing.** Labels print through the browser's own print window, on
whatever label printer is installed on that PC — there is no printer
driver or server-side component to deploy. The designer ships three
starter sizes (30 × 15 mm gem sticker, 22 × 12 mm small gem sticker, 60 ×
12 mm two-panel jewellery tag); they are ordinary editable templates, so
replace their measurements with the ones on your label roll's box. In the
print window set the paper size to the label's size, margins to *None*
and scale to *100%* — any other scale changes the printed size. For a
thermal label printer also pick its **Printer resolution** in the designer
(203 dpi for most; it is on the printer's spec sheet): each square of the
QR then prints as a whole number of printer dots, which is what keeps a
small code readable. On a 203 dpi printer that means a QR for the
`verify.` address prints at either 7.3 mm (too small — the designer says
so) or 10.9 mm, so give small stickers a QR size of 11 mm or more. The
designer warns in words when a QR's squares fall under about 0.3 mm (or
the code under 9 mm) and says the smallest size that will scan.

**What happens to old stickers.** A label code belongs to its item for
good and can't be edited, deactivated or deleted from QR Management.
Deleting an item (allowed only when it has no sale, memo or repair
history, as before) leaves its code behind as a retired code: scanning
the old sticker shows "This code isn't active", never an error, and the
code is never reissued to another item.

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

## GemLab certification (optional — gem lab certificates on inventory items)

GemLab is a separate product — its own repo, database, logins and
deployment. Gem labs run their laboratory on it; Gem Research Lab Ceylon
(GRL), Baza Group's own gemstone testing lab, is the first. A business can
connect **one lab or several**. Doing so gives that business:

- a **Lab certificates** card on every inventory item: type a certificate
  number, see what the lab recorded next to what the item says, and link
  it (several certificates per item are fine);
- **Send to GRL for certification** on an item (with several labs, the
  person sending chooses which), with the request's
  progress shown in plain words and the certificate linked by itself once
  the lab issues it;
- a **Certification** page in the menu, a "Lab certified" mark and filter
  on the inventory list, and the certificate number with a "verify
  online" link on sale invoices, the public storefront and the
  marketplace;
- a check with the lab every 15 minutes, so a certificate the lab revokes
  or replaces is marked on the item, comes off the public pages and is
  reported to the Owner and Admins.

Nothing here is switched on until the steps below are done, and nothing
else in the app depends on it. How it works inside, what each role can
do and what happens when the lab can't be reached is written up in
[`docs/gemlab-integration.md`](docs/gemlab-integration.md).

### 1. Environment variables

Add to your `.env`:

```
GEMLAB_API_BASE_URL=https://api.gemlab.baza-boutique.com
```

| Variable | Needed? | What it is |
| --- | --- | --- |
| `GEMLAB_API_BASE_URL` | Yes, to turn the feature on | Where GemLab's API lives — the address only, no path (the app adds `/api/v1/partner` itself). It is read from the server's configuration and nowhere else: nobody can type a lab address into the app. Leave it blank and Settings explains that GemLab isn't set up on this server; nothing else changes. |
| `GEMLAB_VERIFY_HOSTS` | Usually not | The app only stores and shows a "verify online" link when it is `https` and on the lab's own site: the API's host, or its parent (`api.gemlab.baza-boutique.com` → `gemlab.baza-boutique.com`). If the lab's public verification pages are on a different domain, list those host names here, comma-separated (`verify.example.com,certs.example.org`). A link anywhere else is dropped: your staff still see the certificate, but the public shop pages leave it out, because a buyer couldn't check it. |
| `CRON_TOKEN` | Yes, for the 15-minute check | The same token the other cron lines already use (see "Daily customer birthday/anniversary reminders"). Nothing new to generate if you have one. |
| `AUTH_SECRET` | Already set | Each business's lab key is stored encrypted with a key derived from this (same as the Drive/Gmail tokens — `src/lib/tokenCrypto.ts`). If you ever change `AUTH_SECRET`, every business has to paste its lab key in again. |

### 2. Redeploy (applies the database changes)

```bash
cd bazaweb
git pull
docker compose up -d --build app
```

Migrations run automatically when the container starts. The ones behind
this feature are:

- `20261223080000_gemlab_certificates_and_requests` — the linked
  certificates and certification requests;
- `20261223083000_business_gemlab_staff_link` — the per-business switch
  for the "Gem Research Lab" menu link (next section);
- `20261223230000_several_labs_per_business` — lets a business connect more
  than one lab, and notes on each stored certificate and request which lab
  it belongs to.

The first two only add tables and columns. The third also fills in the lab
on certificates and requests already stored (they all belong to the one lab
connected until then); keys stay connected and nobody has to paste them
again. To confirm
they are in: `docker compose exec app node_modules/.bin/prisma migrate status` should
end with "Database schema is up to date!".

### 3. Add the cron line

Reuses the same `CRON_TOKEN`. Every 15 minutes:

```bash
(crontab -l 2>/dev/null; echo "*/15 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/gemlab-refresh?token=YOUR_CRON_TOKEN'") | crontab -
```

Each run goes through every connected business in turn — on its own, with
its own key — re-checks its linked certificates and picks up changes to
its requests. Run the `curl` once by hand to see it work; it answers with
a short JSON summary per business (counts only — no keys, no certificate
numbers). Without this line everything still works, but only when someone
presses **Refresh**, and revocations won't be noticed on their own.

### 4. Get a key from the lab and connect

1. A GRL staff member opens the lab's own system → **Partner access** →
   issues a key for the business with all four kinds of access left
   ticked. The key is shown **once** — copy it then.
2. Hand it to the business's Owner over a private channel (not a group
   chat, not email to a shared inbox).
3. The Owner opens **Settings → Gem labs**, pastes the key and
   presses **Connect**. The panel then names the lab and lists what the
   key can do. A key the lab doesn't accept is not saved.

To change a key later use **Replace the key** under that lab.
**Disconnect** removes the key but keeps the certificates already linked
(they stop being re-checked until that lab is connected again, and after 7
days without a check they come off the public pages).

**Another lab?** It must run on the same GemLab server. That lab issues its
own key for the business, and the Owner pastes it under **Settings → Gem
labs → Connect another lab**. Each lab is only ever asked about its own
certificates, and one lab's cancelled key or a disconnect doesn't affect
the others. Pasting a key for a lab that is already connected just updates
its key; a key from a *different* lab is refused under "Replace the key".

If the lab issued the key with less access, the app adapts instead of
failing: without "look up certificates" the link box explains that the
key can't do that; without "send requests" the **Send to GRL** button is
replaced by a note. Ask the lab for a new key with the missing access.

### 5. Check it end to end

- On an inventory item, type a real certificate number into **Lab
  certificates → Look up**. The lab's facts appear beside the item's; press
  **Link this certificate**.
- The item now shows in **Inventory** with a "Lab certified" mark, and on
  **Certification**.
- If the item is featured on the storefront, its public page shows the
  certificate number with **Verify this certificate with the lab**.
- Run the cron `curl` from step 3 by hand: `"ok": true`.

### When something looks wrong

| What you see | What it means | What to do |
| --- | --- | --- |
| Settings: "This server isn't set up for GemLab yet" | `GEMLAB_API_BASE_URL` is blank or not an address | Set it (step 1) and redeploy |
| "The lab didn't recognise that key" when connecting | Wrong or cancelled key, or a key for a different GemLab server | Ask the lab for a new key; check `GEMLAB_API_BASE_URL` points at the server that issued it |
| "*(lab)* needs attention — it no longer accepts this key" (Settings, Certification page, and a notification to the Owner) | That lab cancelled the key | Owner pastes a new key under that lab's **Replace the key**. Other labs and other businesses are not affected, and linked certificates keep showing their last known status meanwhile |
| "Couldn't reach the lab — showing the last known status" | The lab's server is down, slow or busy | Nothing — the stored copy is shown and the next 15-minute run tries again |
| "That key belongs to … , not …" | A different lab's key was pasted under **Replace the key** | Use **Connect another lab** for it |
| A certificate has no "Verify online" link | The link the lab sent wasn't `https` on the lab's own site | If the lab's verification pages really are on another domain, add it to `GEMLAB_VERIFY_HOSTS` and redeploy; the link appears at the next refresh |
| The cron `curl` answers `Invalid or missing token.` | The token in the cron line isn't the `CRON_TOKEN` in `.env` | Fix the cron line (`crontab -e`) |
| A certificate disappeared from the storefront | It was revoked or replaced, or it hasn't been re-checked with the lab for 7 days (cron not running, or the key needs attention) | Look at the item's **Lab certificates** card — it says which |

### Trying it without the real lab, and pointing a dev server at a real one

The repo carries a stand-in for the lab's API with made-up data and
made-up keys (`scripts/fake-gemlab-partner-api.mjs` — the keys are listed
at the top of the file and mean nothing outside it):

```bash
node scripts/fake-gemlab-partner-api.mjs            # listens on http://localhost:4610
GEMLAB_API_BASE_URL=http://localhost:4610 GEMLAB_VERIFY_HOSTS=gemlab.baza-boutique.com \
  CRON_TOKEN=any-local-value npm run dev
```

To develop against a **real** GemLab server instead (a local one, or a
test deployment), change only the address and paste a key that server
issued into Settings — the key never goes in a file or on a command line:

```bash
GEMLAB_API_BASE_URL=http://localhost:4000 CRON_TOKEN=any-local-value npm run dev
# then: Settings → Gem labs → paste the key → Connect
# and to run the scheduled check by hand:
curl -s 'http://localhost:3000/api/cron/gemlab-refresh?token=any-local-value'
```

A local lab hands out `http://localhost…` verification links; those are
accepted only when the app is not running in production mode and the
configured API address is itself on `localhost`.

The automated checks (they skip themselves unless the stand-in lab is
running and the app was started against it as above):

```bash
npx playwright test tests/gemlab-contract.spec.ts        # no server needed: reads responses recorded from the real API
GEMLAB_FAKE_URL=http://localhost:4610 CRON_TOKEN=any-local-value \
  npx playwright test tests/gemlab-e2e.spec.ts tests/gemlab-authorization.spec.ts \
  tests/gemlab-tenant-leak.spec.ts tests/gemlab-several-labs.spec.ts --workers=1
```

They create a second test business and a few `GRL-TEST-…` items, so they
refuse to run against anything but a local database.

### "Gem Research Lab" menu link (optional — for the business that runs the lab)

Lab staff who also work in this ERP can get a menu link straight to the
lab's own staff system (GemlabOS). Two things have to be true before
anyone sees it:

1. The server knows where the lab system lives. Add to `.env`:

   ```
   GEMLAB_STAFF_APP_URL=https://gemlabos.baza-boutique.com
   ```

   then redeploy: `docker compose up -d --build app`. It must be a full
   `https://…` (or `http://…`) address. If it is unset or not a valid
   address, the link is never rendered anywhere and nothing else changes.
   It is independent of `GEMLAB_API_BASE_URL` — no API key needs to be
   connected.

2. The business has switched it on: **Settings → Gem labs →
   "Show Gem Research Lab system in the menu"** (Owner). It is **off by
   default for every business**. This is a multi-tenant system: other
   businesses only *send stones to* the lab and must not be shown a link
   to the lab's staff system, so turn it on only for the business whose
   team actually works there.

With both in place, everyone in that business who can see **Certification**
(Owner, Admin, Manager, Sales, Accountant) gets a "Gem Research Lab" entry
in the menu and an "Open lab system" button on the Certification page.
Both open the lab system in a new browser tab.

There is **no single sign-on**. The lab system keeps its own accounts and
its own login page: lab staff sign in there with their lab account. The
link is the configured address exactly as written — no token, user id or
email is added to it — so being able to click it grants nothing by
itself. No migration step beyond the usual one on redeploy
(`20261223083000_business_gemlab_staff_link` adds the per-business
switch).

### "GemLog Marketplace" menu link (optional)

Works like the lab link above, but opens the platform's own front page (the
marketplace, with sign-in for traders and shops). When `GEMLAB_STAFF_APP_URL`
is set that page also has "Gem labs: sign in", because labs such as GRL are
tenants of the platform with their own system and accounts:

1. Add the address to `.env` and redeploy (`docker compose up -d --build app`):

   ```
   GEMLOG_OS_URL=https://<the marketplace's address>
   ```

   If it is left blank, `https://` + `GEMFLOW_HOME_HOST` is used. The address
   needs its own DNS record, HTTPS certificate and nginx entry first (see
   "Making the subdomain actually sign a tenant in" for the home host).

2. In that business: **Settings → GemLog Marketplace → "Show GemLog Marketplace in the menu"**
   (Owner). Off by default for every business.

Owner, Admin, Manager, Sales and Accountant then see "GemLog Marketplace" under
Certification. It opens in a new tab and has its own sign-in; nothing about
the user is added to the address. The migration
`20261223200000_business_gemlog_link` adds the switch.

### Paying on the marketplace, through the owner's Shopify store (off at first)

Until this is switched on, buyers pay each shop directly and there is no
commission. Switched on, a buyer who has agreed with a shop pays in the
platform owner's own Shopify checkout; the owner keeps a commission and pays
the shop its share by bank. The app never moves money: it makes the payment
page, asks Shopify every five minutes who has paid, lists who is owed what, and
can e-mail the bank to pay it. For the checkout there is nothing to add to
`.env`; the e-mails to the bank need `RESEND_API_KEY` and `EMAIL_FROM` (below).
The migrations `20270106090000_market_checkout`,
`20270106091000_market_order_problem` and `20270107090000_market_bank` run with
the usual redeploy.

Before switching it on, the owner needs:

- **Onepay's written agreement** (or that of whichever card company the store
  uses) that sales of other sellers may be paid through the account. Without
  it the account can be closed with money in it.
- **A lawyer's or accountant's answer** on holding and passing on other
  people's money, tax on the commission, and paying shops abroad.
- The real card cost, from the Onepay statement and the Shopify bill.

Then, in **SaaS Business → Marketplace money** (platform owner only):

1. **What selling costs**: the commission for free shops, for shops that pay
   for GemLog OS, and the card part. Each order keeps the percentages the shop
   read when it said yes; later changes don't touch it. The owner's own shop
   (the first business) pays nothing.
   **Ways to pay** on the same page holds only words: what buyers read once the
   checkout is on (tick what Shopify → Settings → Payments really offers), and
   what a shop reads when it orders a GemLog OS plan. It switches nothing on.
2. **Connect your Shopify store**: in Shopify's Dev Dashboard, with the account
   that owns the store, make an app with the scopes `write_draft_orders` and
   `read_orders` and access to customer data for orders, release it, install it
   in the store, and type its Client ID and secret on the page. They are
   checked at once; the secret is stored encrypted with a key made from
   `AUTH_SECRET` (after changing `AUTH_SECRET`, type it again; shops have to
   write their bank details again too).
3. Tick the box, **Switch it on**.
4. First try it with one real, small order of your own. A payment in Shopify's
   test mode is recognised and never counts as money.

Every day: the number beside **Marketplace money** in the menu says how many
orders need something. *Give the buyer the money back*: press Refund on the
order in Shopify. *A buyer says something is wrong*: the shop's money is held
until you settle it or refund it. *Check these bank accounts*: a shop wrote down
or changed where its money goes; call it on a number you already know before you
press the button, because a changed account is how such payments get stolen.
*Pay these shops now*: e-mail the bank, or pay yourself and write the reference
down. *The bank has been asked*: say when the payment has left your account.

**When a shop is paid** (How shops are paid, on the same page):

- A shop you know: 3 working days after it has sent the piece with a tracking
  number; with the bank's own time that is 3 to 5.
- A new shop: 3 working days after the buyer says the piece has arrived, and not
  before its own days for sending back are over; 30 days after sending if the
  buyer says nothing. It stays new until its owner is checked (SaaS Business →
  Shops) and it has finished 3 sales to different buyers. An open complaint puts
  any shop back on these rules.
- Working days are Monday to Friday. Bank holidays aren't known to the app.

**E-mailing the bank** (off at first):

1. Ask the bank whether it pays on e-mailed instructions, to which address, and
   what has to be signed. Many banks want a signed agreement, a call back or
   their own online banking instead. Without the bank's yes these e-mails do
   nothing.
2. In Resend, verify a domain of your own. In `.env` set `RESEND_API_KEY` and
   `EMAIL_FROM` (for example `GemLog Marketplace <payments@your-domain>`), then
   `docker compose up -d app`. An address at `resend.dev` is refused.
3. On the page fill in the bank's address, your own (it gets a copy of each
   e-mail and the bank's answers) and the account to pay from. Each order that
   is due now has a button that e-mails the bank.
4. Only when that has worked a few times, tick the box that sends them by
   itself. It keeps to bank hours (Monday to Friday, 8 to 16 in Sri Lanka) and to
   the highest amount you set. New shops, open complaints and accounts abroad
   always wait for you.

Each order has one reference for ever (`GEMLOG-` and the order number), and the
bank is told to pay each only once. An e-mail that fails is never sent again by
itself.

Switching it off changes only new orders; what was agreed before is still paid
here. `tests/market-checkout.spec.ts` runs all of it against a stand-in for
Shopify and Resend; run it alone, with `SHOPIFY_STANDIN_URL` and
`RESEND_BASE_URL` both `http://127.0.0.1:4650`, any `RESEND_API_KEY` and an
`EMAIL_FROM` that isn't at `resend.dev`. Never set the first two on the live
server.

### "SaaS Business" in the platform owner's menu

People allowed into Platform Admin (`PLATFORM_SUPERADMIN_EMAILS`) get a
"SaaS Business" section at the top of the menu. Nobody else sees it, and there
is no switch in Settings:

| In the menu | Buttons | Shown when `.env` has |
|---|---|---|
| GemLog Marketplace | Open (the public marketplace) | `MARKET_HOST`, or else `GEMLOG_OS_URL` or `GEMFLOW_HOME_HOST` |
| GemLog OS | Front page (about the system), Sign in (traders and shops), Marketplace | `GEMLOG_OS_URL` or `GEMFLOW_HOME_HOST` |
| GemLab OS | Front page (public certificate check). Shows Front page (preview) and Sign in (preview) until one of its two addresses is set | `GEMLAB_PUBLIC_URL=https://gemlab.baza-boutique.com` |
| GemLab OS | Sign in (gem labs) | `GEMLAB_STAFF_APP_URL` |
| YouTube Automation (Content Engine) | Open, Sign in (the owner's; clients use its `/login`) | `CONTENT_ENGINE_URL=https://youtube.baza-boutique.com` |
| Ceylon Tea | Front page (the shop), Sign in (staff), Manage factories (the tea system's own owner sign-in) | `TEA_SHOP_URL=https://tea.baza-boutique.com`, `TEA_ERP_URL=https://managetea.baza-boutique.com` |
| Prime OS (RealtyOS) | Front page (the RealtyOS website), Sign in (Prime Group's system), Manage clients (the owner's console) | `REALTY_SITE_URL=https://realtysaas.baza-boutique.com`, `PRIME_OS_URL=https://primeos.baza-boutique.com`, `REALTY_PLATFORM_URL=https://platform.baza-boutique.com` |
| DineFlow | Front page, Sign in. Shows one button, Preview, until its address is set | `DINEFLOW_URL=https://dineflow.baza-boutique.com`, only once that site is hosted |
| SLAPS | Sign in, Member sign in, Manage associations. Shows one button, Preview, until its address is set | `SLAPS_URL=…`, only once it is hosted |
| Aura Trading Lab | Open (its dashboard, or its own sign-in once sign-ins are on there) | `TRADING_LAB_URL=https://trade.baza-boutique.com` |
| Aura Lab AI Agency | Front page (every system on one website, for partners and buyers), Sign in (the agency's back office) | always; the addresses are `GROUP_SITE` and `AGENCY_SITE` in `src/lib/saasSystems.ts` |
| Growth Centre (Marketing) | Open (the browser asks for its own name and password) | always; its address is `GROWTH_CENTRE` in the same file |
| Platform Admin | | always |

Leave an address blank until that system answers there. After a change in `.env`:
`docker compose up -d app`. The buttons open in a new tab. Each system keeps its
own accounts, plans and sign-in: these are links, not single sign-on, and
Platform Admin's plans apply to this system only. To add another system, see
`src/lib/saasSystems.ts`.

**Previews.** GemLab OS, DineFlow and SLAPS can be looked at before they have a
server: `/preview/gemlab-os`, `/preview/dineflow` and `/preview/slaps` show their
real screens, saved with made-up data. Nothing to switch on, and nothing in them
runs or is saved. They open without signing in, so the address can be sent to a
possible client; search engines are told not to list them. Setting a system's
address swaps its preview buttons for the real ones. To save them again:
`scripts/previews/README.md`.

### The side menu

The full menu is grouped into sections (Stock, Sales & customers, …) that open
when tapped, one at a time; the section of the page on screen opens by itself.
Nothing to switch on. A new page goes in `src/lib/navSections.ts` as well as in
the menu list in `src/app/(app)/layout.tsx`; a unit test fails if it is missing.
An order saved earlier with "Edit sidebar order" still counts, inside each section.

### Short menu for gem traders (optional)

**Settings → Menu** (Owner or Admin) switches a business between the full menu
and a short one: stock, marketplace, where is my stock, booths, trade room,
certification, customers, sales, memos and settings, with every other page under
"More". On **Platform admin → Create a business**, choosing "Gem trader" starts
them with the short menu. It only moves links; who may open a page is unchanged.
Off for every existing business. Migration: `20261224150000_simple_menu`.

The browser tab, home-screen name and icon come from each business's own name and
logo (`/app-manifest/<business>`), with the GemLog OS gem when there is no logo.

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

## Where things live

| What | Where |
|---|---|
| Database | Docker volume `db_data` |
| Inventory photos | Docker volume `uploads_data`, served from `/uploads/...` |
| TLS certificates | Docker volume `certbot_conf` |
| App logs | `docker compose logs -f app` |

## Currencies and exchange rates

Each business keeps its accounts in one currency, chosen at sign-up (the form
suggests one from the visitor's country; the person confirms it) or in
**Settings → Currency and exchange rates**. It can be changed only until the
first amount is recorded. Any stone can be priced, and any sale made, in
another currency; the rate used is saved with the sale.

1. The migration `20261224090000_currency_and_per_business_numbers` is applied
   automatically on deploy. **Every business that already exists starts in LKR.**
2. In `.env`, `CURRENCY` is now used once only: for the very first business,
   when `/api/setup` creates it. `EXCHANGE_RATE_URL` is optional; leave it
   empty to use the default free daily source (no key needed).
3. The app fetches the rates itself: a few seconds after it starts, then
   whenever the last ones are half a day old (`src/lib/timers.ts`). No cron
   job is needed; an existing `exchange-rates` line in the crontab does no harm.
   An Owner can press **Update now** in Settings. The server must be able to
   reach `cdn.jsdelivr.net` or `latest.currency-api.pages.dev`; to see how the
   last attempt went:

   ```bash
   docker compose logs app | grep "Exchange rates"
   ```

   If the source can't be reached, the last rates stay in use and their date is
   shown. An Owner can always type their own rate in Settings.
4. **Gold and silver** come in the same file, so there is nothing else to turn
   on. Every role sees them on the Dashboard (**Today's prices**, tap to open): 24K, 22K and
   18K gold, pure and 925 silver, per gram and per 8 grams, in the business's
   currency. They are world market prices of the metal, without local duty or
   making charges, and they change no price in the system by themselves.

The country guess comes from a table inside the app (`src/data/ip-currency.bin`),
so no visitor's address is sent anywhere. The steps to rebuild it (about once a
year) are at the top of `scripts/build-ip-currency.mjs`.

## Clients (one list over all systems)

**SaaS Business → Clients** (`/platform-admin/clients`, `PLATFORM_SUPERADMIN_EMAILS`
only) lists every client of the group's systems and has a tick per system.

- **GemLog OS** is this app and always obeys: without the tick nobody of that
  business can sign in, and people already signed in are stopped at their next
  click. Their storefront and trade listings are hidden. Nothing is deleted, and
  their nightly backup goes on. The first business can't be switched off.
- **Every other system** obeys once it is connected. Until then the page says
  "Not connected yet" and the tick is only a note.

1. **Database**: migration `20261225090000_platform_clients` adds three tables and
   puts every existing business on the list. The app applies it when it starts.
2. **Connect a system**: on the Clients page, under **Which systems obey this
   list**, open the system and press **Make a connection key**. It is shown once and
   kept here only as a hash. Put it in that system's own `.env`. For GemLab OS see
   "Connecting to the list of clients in the ERP" in its `DEPLOY.md`. The same two
   settings, `PLATFORM_ACCESS_URL` and `PLATFORM_ACCESS_KEY`, connect Content
   Engine and Ceylon Tea (in their Vercel projects, then redeploy; see
   `docs/client-list.md` in each). Prime OS takes `primeos_access_url` and
   `primeos_access_key` in its platform site's `site_config.json` (see "Platform
   console" in its `docs/DEPLOYMENT.md`), and suspends or brings back a business
   by itself.
3. Accounts the system already has appear under **Not on the list yet** as they are
   used. When all have a client, **Only let in clients on this list** can be ticked.
   Put your own businesses on the list first (your tea factory, Prime and Baza
   Realty on Prime OS): with that box ticked, one that is missing is shut out.

What a system sends, at sign-in and every few minutes while someone works:

```
POST https://operation.baza-boutique.com/api/platform/access
Authorization: Bearer <its connection key>
{ "account": "<its own name for the client>", "name": "<name to show>" }   →   { "allowed": true }
```

Rules for a system that connects: refuse only when the answer is `allowed: false`;
keep the last answer for five minutes; if this server doesn't answer, keep the last
answer (and let in an account never asked about), so that a restart here never
closes a client's business; leave public pages alone.

## Accounts with only one tool, or a few

A business can have the whole system, or only the tools it asked for on the
group's website (`docs/saas-solutions.md`). Nothing to configure on the server:
the database change runs by itself when the updated app starts, and every
business that is already there keeps the whole system.

**Opening one:** Platform Admin → Create a business → *What they get* → **Only
these tools**, and tick them. Choose the **plan** too: for these accounts it only
decides how many staff and branches they may add (Free: 2 staff, 1 branch). It
charges nothing. Agree the price with them yourself, in writing.

**Changing it later:** the same choice is in the list of businesses below. Adding
or removing a tool never deletes anything; a tool that comes back still has its
data. Your own business always has the whole system.

| Tool | Opens |
|---|---|
| Books That Never Sleep | Accounting, sales, customers, stock, purchasing, reports, import |
| People Desk | Roster, attendance, leave, groups, payroll |
| Message to Order | WhatsApp orders, orders, sales, customers, stock (connect their WhatsApp number in their Settings first, see above) |
| Stock Room | Stock, transfers, QR labels, import |
| Shop Counter | Sales, customers, stock, cash drawer |
| Customer Memory | Customers, email, sales, stock |
| Job Tracker | Orders, repairs, workshop, customers |
| Goods Out | Brokers & memos, stock, sales, customers (memos are for the Owner and Admin only) |
| Fair Stand | Booths, stock, sales, customers |
| Name Necklaces | Name Necklace fonts and its list of names |

Everyone also has their start page, staff, branches, settings, inbox and the
activity log. Proof, Help Desk 24/7, Online Shop, Weigh & Pay, Repeat Orders and
Photo Desk are other systems and are not opened here.

How it is enforced: the list is `src/lib/tools.ts`, checked in `src/lib/auth.ts`
on every signed-in page and download, not only in the menu. A page added to the
system later stays closed for these accounts until it is put in that list. To
check after an update: sign in as such a business and open `/travel` by typing
the address; it must say "That page isn't part of your account".

## Money from clients

**SaaS Business → Money from clients** (`/platform-admin/money`): what each client
pays you, who is late, and what has arrived, month by month. Only the platform
owner (`PLATFORM_SUPERADMIN_EMAILS`) can open it. Nothing to configure: migration
`20261228090000_client_fees` adds two tables and runs by itself when the updated
app starts.

- **Write down a price**: Clients → open the client → *What they pay*. For a free
  first month, choose a first payment day one month from now.
- **They paid**: the amount that really arrived, the day, and how many months it
  pays for. That moves the next due day and makes a numbered receipt to print,
  save as PDF, or mention on WhatsApp. Write it down when the whole amount is in.
- **Late**: from the day after it was due. The menu shows how many clients are
  late. *Remind* opens your own WhatsApp or email with the words filled in; you
  send it. The phone number needs its country code.
- **A mistake**: cancel the newest payment, with a reason. It stays, crossed out,
  and its receipt number is never used again.
- **Download for Excel** has every payment, for an accountant or a buyer.

It charges nobody, switches nobody off (that is the tick in Clients), and does
not touch the Accounting of your own shop. Clients who signed up by card through
Stripe are charged there; write their price down here too if you want them in
these totals.

## Practice accounts

An account to show to a customer instead of your real shop. It is filled with a
made-up jewellery shop: two branches, five staff, 20 customers, stock, six
months of sales, orders, payroll and accounts that balance. Nothing to
configure: migration `20261229090000_practice_account` runs by itself when the
updated app starts.

- **Make one**: Platform Admin → *Create a business* → tick *Practice account, to
  show to customers*. Choose *Only these tools* to show one tool by itself. Sign
  in with the email and password typed there; use an email that is not your own
  daily one.
- **Fill it again**: on its card in Platform Admin. Puts the shop back with
  records up to today. Do it on the day of a meeting. Everything typed into it
  since is deleted.
- **Delete it**: type its short name on the same card. Unlike a real business, it
  can be deleted while it has records in it.

Only an account created with the tick can ever be filled or emptied this way; a
real business is refused. A yellow strip on every page says the records are made
up. Its pieces are never shown in the marketplace, the trade room or a public
shop, its staff cannot sign in, and it is not on Clients or Money from clients.
Every customer email ends in `@example.com`, so nothing reaches a real person.

## Phone code and one login

**Phone code**: anyone can switch on a second step for their own sign-in under
**Your account** (the round initials at the top right): after the password, or
Google, a 6-digit code from an authenticator app. It covers every business that
person signed in to with that password. Switching it on ends their sessions on
all other devices. No setting is needed; migration
`20261226090000_one_login_phone_code` is applied when the app starts.

- They get 8 recovery codes, each good once. Five wrong codes lock the step for
  15 minutes.
- The secret is encrypted with a key made from `AUTH_SECRET`. If that is ever
  changed, the app's codes stop working and only recovery codes do.
- **Locked out** (phone and recovery codes both lost): on the server, with the
  person's address in place of the example,

```
docker compose exec db psql -U baza -d baza -c "DELETE FROM \"StaffPhoneCode\" WHERE \"staffId\" IN (SELECT id FROM \"Staff\" WHERE email = 'you@example.com')"
```

  The password alone works again; set the code up anew straight away.
- **The platform owner forgot their password**: on the server,
  `cd ~/bazaweb && bash scripts/new-owner-password.sh`. It asks for a new one
  twice, without showing it, and ends the 15-minute lock. Only the account in
  `PLATFORM_SUPERADMIN_EMAILS` is changed; a phone code stays on. Everybody
  else's is set by an Owner or Admin on their page under Staff.

**One login**: the platform owner opens Content Engine and Ceylon Tea from the SaaS
Business menu without their passwords (`docs/one-login.md`). In this order:

1. The system has its version with one login, and its connection key is in its
   settings (see Clients, above). There is no new setting.
2. Switch on your phone code. The menu keeps the ordinary sign-in until step 3.
3. **SaaS Business → Clients → Which systems obey this list** → the system → tick
   **One login for me** → **Save one login**. It asks the system first, and says so if
   it isn't ready.

Untick it to stop it at once. Replacing the connection key stops it until the new
key is in the system. Every use is in the activity log.

## Customer support (the help desk for all systems)

Customers of any of the group's systems ask at
`https://operation.baza-boutique.com/help` (signed in or not; other systems can
link to it with `?product=gemlab-os`, `content-engine`, `ceylon-tea`, …). Each
question gets a private page with its own link. An AI assistant answers at once,
day and night, using only its built-in notes and what the platform owner adds.
Refunds, security, missing data, account deletion, legal matters, "let me talk to
a person", and anything it isn't sure of go to the platform owner (bell and
phone notification), who answers from **SaaS Business → Customer support**
(`/platform-admin/support`). That page is for `PLATFORM_SUPERADMIN_EMAILS` only.

It can only write answers. It can't open or change an account, give money back or
fix a fault in the software.

1. **Database**: migration `20261224210000_support_desk` adds three tables. The
   app applies it when it starts.
2. **The AI key**: `ANTHROPIC_API_KEY` or `GOOGLE_AI_API_KEY` in `.env` ("AI
   scanning" above says where to get one), then `docker compose up -d app`. Without a key
   nothing is lost: every question goes straight to the owner, and the support
   page says the assistant is off.
3. **Cron**, every 5 minutes: a second try for answers that failed, a reminder
   after 4 hours for questions waiting for a person, and closing of answered ones
   after 7 quiet days:
   ```bash
   (crontab -l 2>/dev/null; echo "*/5 * * * * curl -s 'https://operation.baza-boutique.com/api/cron/support-desk?token=YOUR_CRON_TOKEN' > /dev/null") | crontab -
   ```
4. **Email** (optional): with `RESEND_API_KEY` and `NEXT_PUBLIC_APP_URL` set, the
   customer gets the link to their page, and a note when a person has answered.

**Partners and buyers.** The group's website for partners, `aura.baza-boutique.com`
(source in `sites/aura`), sends its form to `/api/platform/enquiry` on this app. It
arrives in the same support desk as "Selling with us, or buying a system", and
always goes to a person, never to the assistant. The website is hosted on Vercel
(project `aura-site`), not on this server; its form shows by itself as soon as this
app has the route, and a plain link to `/help` is shown while it doesn't answer.
Nothing to set here. To change the site: edit `sites/aura`, then deploy that folder
to the Vercel project as a production deployment (static files, no build).

Limits, in `src/lib/supportRules.ts`: 5 questions an
hour per visitor, 8 answers by the assistant per question, 200 a day in total.

To try it without a key: `node scripts/fake-ai.mjs`, and start the app with
`ANTHROPIC_API_KEY=local ANTHROPIC_BASE_URL=http://127.0.0.1:4640`.

## The listing helper (photo backgrounds, titles and captions)

Sellers press **New background** under a photo, and the piece is cut out and put on
white, grey, black, cream, velvet, blush or marble. **Write it for me** writes the
name, the text for buyers, and posts for Instagram and WhatsApp. Free shops find both
under *My shop → Add a piece*; a business with the whole system under *Photos and
words* on a stock item. Owners and Admins only. Nothing is posted or put on sale by
itself, and the seller's own photo always stays in the listing.

**How it is counted.** One stone is counted once, when the first result is there; ten
tries at the words and any number of backgrounds for it are included. A failure
counts nothing. The numbers are in `src/lib/listingHelpRules.ts`: Starter 100 a month,
Growth 500, Pro 1,400, ten while trying the system out, and $9 for 100 more, which
don't run out at the end of the month.

**When somebody orders 100 more.** Nothing is charged by itself. You get a notice, and
the order stands on *SaaS Business → Shops* (`/platform-admin/shops`, "Want more
listing help"). Collect the $9 your usual way, then press **Paid, add 100 stones**.

To turn it on:

1. **Database**: migration `20270112090000_listing_helper`. The app applies it when it
   starts.
2. **Photo backgrounds** need nothing. The cutting happens on the seller's own phone or
   computer with files from `public/cutout` (about 60 MB, loaded once and kept), so it
   costs you nothing and no photo goes to another company. To replace those files,
   put the new ones in `public/cutout/2` and change the folder in
   `src/components/photo-editor/cutter.ts`: browsers keep the old ones for a year.
3. **The words** need `ANTHROPIC_API_KEY` or `GOOGLE_AI_API_KEY` in `.env` ("AI
   scanning" above says where to get one), then `docker compose up -d app`. Without a
   key the button isn't shown and sellers write by hand. The details of the piece and
   its first photo, made small, are sent to that AI company. What the month used is on
   the same Shops page; check it against your bill before changing the prices.
4. **Three stones free, once**: every free shop has three to try, without any setting.
   `LISTING_HELPER_GIFT` in `.env` changes the number; `0` gives none.

What the AI writes is checked before the seller sees it (`src/lib/listingWords.ts`): a
sentence that names an origin, a treatment, a lab or a weight the seller didn't give,
or that promises value or rarity, is taken out.

To try it without a key: `PORT=4640 node scripts/fake-ai.mjs`, and start the app with
`ANTHROPIC_API_KEY=local ANTHROPIC_BASE_URL=http://127.0.0.1:4640`. The test is
`tests/listing-help.spec.ts`.

## The view buyers can turn (360 view)

A seller chooses a short video of the piece, or films one: under *My shop → Add a
piece*, or under *Photos and words* on a stock item. 45 small pictures are taken from
it on their own phone or computer, and buyers turn the piece with a finger, the mouse
or the arrow keys. The video itself is never uploaded, nothing is drawn or made up by a
computer, and it costs you nothing: every seller has it, and it isn't counted as a
listing-help stone. Pieces that follow Shopify can have one too.

**When it says "360 view".** Only when the video holds one whole turn (looked for in
`src/lib/spin.ts`) *and* the seller says so after looking at it. Everything else is
called "Moving view" and swings back and forth. It is never made from photos.

To turn it on: only the database migration `20270113090000_spin_view`, which the app
applies when it starts. No key and no setting. One view takes about 1 MB of disk, in
the same uploads folder as the photos, so `scripts/backup.sh` keeps it with them.

What helps a seller: daylight from a window, plain paper under the stone, the phone
leaning on something so it stands still, and the plate turned slowly once round in
about 10 seconds.

The test is `tests/spin-view.spec.ts` (needs `ffmpeg`).

## Short invoice numbers

New invoices are numbered INV-0001, INV-0002 and so on, separately for each business. Nothing to switch on: the normal update sets each business's counter from the invoices it already has. With 219 invoices, the next one is INV-0220. Old invoices keep the number they were printed with. A deleted or cancelled invoice's number is not used again, and a sale that couldn't be saved uses none. The counter is `Business.lastInvoiceNumber`.

## Limitations to know about (v1)

- No self-service "forgot password" — an Owner/Admin resets a teammate by
  creating a fresh account for now, or you can add a reset flow later.
- Email isn't wired up (no SMTP) — all notifications are in-app or push,
  not email. Add an email provider later if you want that too.
- Each business keeps its accounts in one currency, not one per branch.
  Purchase orders, broker memos and Shopify imports are in that currency too.

None of these are hard to add — they just weren't needed for a first
working version. Ask for any of them whenever your team needs it.

## Gem details: colour, origin, treatment, measurements

Nothing to configure. The `20261224090000_gem_details` migration adds the columns and is applied by the normal
`prisma migrate deploy` step; existing stones simply start with these boxes empty.

- They are the owner's own statement and are shown as such on the shop, marketplace, trade room and sticker pages.
  A lab's findings stay on the linked certificate; "Copy to this item" only fills boxes that are still empty.
- Sticker templates have a new "Colour, origin, treatment" tick, off by default, so existing stickers print as before.
- Receiving a stone back from the cutter clears its old measurements unless new ones are typed in.

## Name Necklace fonts

Menu: **Name Necklace fonts**, for Owner, Admin, Manager, Sales and Craftsman. Type a name, send the
client the one picture with all 12 designs (shown on the page; tap it or the button to save it), pick the number they answer with, choose crafting or engraving
and the size in mm, then print or download the PDF (exact size), SVG (editable) or PNG.

- **To turn it on: nothing.** No environment variables or cron job. Migration `20261230090000_necklace_list` adds one
  table and runs by itself when the updated app starts.
- **Many customers at once:** the second tab, **Many customers** (`/name-necklaces/list`). Paste up to 60 names, share
  each customer's picture, put in the design numbers, and print them all at real size on as few A4 pages as fit (20 names
  at 40 mm fit on one). PDF and one combined SVG too.
- **One list for the whole shop:** everyone allowed on the page sees the same names and choices, on any phone or
  computer. Other people's changes come in within 15 seconds. A choice made without a connection stays on the screen and
  is saved when the connection is back. "Print this one" is only for the screen it is ticked on.
- **Printed ones** move to the bottom of the page (the newest 60 show; older ones stay in the database). Only the names
  that were on the sheet are moved, not one a colleague added since.
- **Lists from before:** they were kept in each browser. The first time such a phone or computer opens the page, its
  names join the shared list by themselves. Open it once on every device that was used.
- **With a customer's order:** open the order → *Is this a name necklace? Add the name*. It goes on the shared list with
  the customer's name. When the design is chosen there, the order shows the drawing, design number, size and whether it
  is printed, to everyone who may open that order. A name already on the list is tied to an order with *Order
  (optional)*. The order number is printed on the sheet. Someone who may not open an order gets only its number
  and what is written in the note.
  Migration `20261231090000_necklace_order` runs by itself.
- **Printing:** choose "Actual size" or 100%, never "Fit to page". Every sheet has a line that must
  measure 50 mm; check it with a ruler the first time on each printer.
- **English letters only.** Other alphabets get a message, not a wrong drawing.
- **Fonts** are in `src/data/necklace-fonts`, with their licences (SIL Open Font License, commercial use
  allowed). To add one, append it to `DESIGNS` in `src/lib/nameNecklaceOutlines.ts`. Never reorder the
  list: clients answer with the design number.

## Booths: taking stones to a gem or jewellery show

Nothing to configure. The `20261224120000_booths` migration adds the `Booth` and `BoothStone` tables and is applied by
the normal `prisma migrate deploy` step. The page is **Booths** in the menu (`/inventory/booths`).

- **Camera scanning needs HTTPS.** Phones refuse the camera on plain `http://` addresses. If a reverse proxy in front of
  the app sends a `Permissions-Policy` header, it must not forbid `camera`. Android uses the browser's own QR reader;
  iPhones use the bundled `jsqr` library, so no outside service is involved.
- Print the stock labels (Inventory, Print labels) before the show: the camera reads the same QR codes.
- A stone at a booth has the status "At a booth". The office can't sell, transfer or send it, and it is off the shop,
  marketplace and trade pages until it is counted back in. Its label's own page keeps working.
- Every stock number goes with all its pieces. A stone with pieces out on a memo, or with an edit waiting for approval,
  has to be settled first.
- Selling needs an internet connection; there is no offline mode.
- Who may do what: packing, counting back and closing need the same roles as managing inventory; selling needs the same
  roles as recording a sale. A booth is limited to the staff of its branch, plus Owner and Admin.
- A voided booth sale puts the stone back on the booth while the booth is open, and into the shop once it is closed.
- A booth can only be closed when every stone is sold or back, so a missing stone stays on the list.

## Shop logins: somebody runs one of your shops

**Inventory → Marketplace → Shop logins** (Owner and Admin) makes a link for a
brand shop. Send it by WhatsApp or copy it. Whoever opens it writes their name
and e-mail address and chooses their own password, so no password is ever sent.
The link works once, for 14 days, and can be cancelled. The person sees only
that shop: its pieces, its orders and its name, words and logo. They don't see
customers, costs, other shops, reports or settings, and they can't mark a
payment as arrived or say how buyers pay: the money stays with the business.
*Take the login away* stops them at once. A forgotten password: make a new link
for the same shop, and they use the same e-mail address again.

Nothing to configure: migration `20270114090000_shopkeepers` runs with the
deploy, and the links use `AUTH_SECRET` (changing that secret cancels them).
Each login counts as one of the plan's staff logins.

## Shopify collections into your brand shops

**Inventory → Marketplace → Your Shopify collections** (Owner and Admin) lists
the collections of your Shopify shop, ticked where they are a kind of piece and
not ticked where they are only a list (Best Sellers, sales, For Her). Beside
each one stands the shop it goes into, already chosen and yours to change:

- **Your brands** (the usual way, once the business has a brand): a collection
  that starts with a brand's name goes to that brand, loose gems go to *Gem
  Boutique*, made-for-you pieces (names, initials, engraving) to *Silver
  Boutique*, the rest to the main shop. The rules are in
  `src/lib/collectionShops.ts` (`brandFor`).
- **Each collection its own**: every ticked collection becomes a shop.

One press brings them in. Keep the page open meanwhile; if it stops, press again
and it goes on where it was. Each collection is followed like any other from
then on (next section).

A piece is in one shop only: the brands are filled before the main shop, and
with a shop for each collection the small ones go first. Tea and spices never
come in, from any collection. Nothing is written to Shopify.

While the business's shop is closed to buyers, this page and *Marketplace* show
**Open my shop to buyers** to an Owner or Admin. A business sees the button once
it has its own web address (Platform Admin → Subdomain setup); the platform
owner always sees it.

### White photos and 360 views for pieces from Shopify

Inventory → Marketplace → *White photos and 360 views*. Up to 25 pieces at a
time: the browser takes each piece's first photo and its video from the store,
puts the piece on white and makes the view buyers can turn. Nothing is saved
until somebody has looked at it and pressed Save, and nothing is written to
Shopify: the new photo is kept here (`InventoryItem.ownCover`) and stays in
front of the store's photos at every check.

No setting is needed. The migration `20270115090000_own_cover` runs by itself
on deploy. The server must reach `cdn.shopify.com`, where Shopify keeps its
files; it only passes them on, the work is done on the computer that has the
page open (best a laptop with Chrome, page left in front). Each photo counts as
one stone of the listing helper; the turning views don't.

**"Shopify is busy" on every collection**: the store refuses this server. See which
page it refuses (about 20 seconds, it only reads):

```
cd ~/bazaweb && docker compose exec -T app node --input-type=module - www.example.com < scripts/shopify-check.mjs
```

## Shopify orders into Sales

**Sales & customers > Shopify orders** (`/shopify-orders`) lists the orders of a
business's own Shopify store. Nothing enters the books by itself: somebody
presses **Add to Sales**, the invoice is filled in from the order, and Record
sale takes the piece out of stock and posts the money. One order can have one
invoice only.

No new settings in `.env` and no cron line: the app looks every ten minutes by
itself (`src/lib/timers.ts`). The two tables come with the migration
`20270117090000_shopify_orders`, applied when the app starts. The key is typed
by the Owner or Admin on `/shopify-orders/connect` and saved encrypted.

To switch it on:

1. Sign in at `dev.shopify.com` with the account that owns the store, create an
   app, write `read_orders,read_products` under Access scopes, and release it.
2. In the app: Settings > Access requests > Protected customer data access >
   Manage. Needed since 10 December 2026 to read orders at all; allowed at once.
   Buyers' names, phones and addresses also need the store's Grow plan or
   higher. Without them the page works and the seller types the name.
3. Install the app in the store. Copy the Client ID and the secret from its
   settings into `/shopify-orders/connect`, with the `.myshopify.com` address,
   the branch that sells them, and the first day.
4. From then on don't type Shopify sales in by hand. For one that is in Sales
   already, press **No invoice needed**.

Good to know:

- Shopify gives the last 60 days, so the first day can't be earlier.
- We only read: nothing in the store is changed.
- Who sees it: whoever may record a sale, in the chosen branch, and Owner, Admin
  and Accountant. Only Owner and Admin see the connection.
- A piece is found by its Shopify number when it came from a collection, then
  by its stock code (SKU). One that isn't found, or isn't in stock, is named on
  the sale page, with the difference in the total.
- **Delivery isn't in the invoice total**; it is written in the notes. What the
  payment company keeps is not booked either. Both are for the accountant.
- A refund or cancellation after the invoice shows under **Look at these
  invoices**. The invoice itself is put right by a person. Deleting it puts the
  piece back in stock and the order back on the list.
- Orders tagged `gemlog-<number>` (other sellers' pieces paid through this store)
  and test orders are left out.

## A Shopify collection on the marketplace

Nothing to configure and no key. Migration `20270105090000_shopify_shelf` runs by itself on deploy. An Owner or Admin
opens **Inventory → Marketplace → Bring in a collection from Shopify**, types the shop's address, chooses the collection,
looks at what comes in and presses the button. **Settings → Public storefront** must be on for buyers to see the pieces.

- **How it stays up to date:** the running app reads the shop through Shopify's Storefront API, which needs no key, every 10 minutes (`src/lib/timers.ts`), so
  no cron job is needed. "Check now" on the page does it at once. The server must be able to reach the shop's address
  over HTTPS. By hand: `curl "https://operation.baza-boutique.com/api/cron/shopify-shelf?token=$CRON_TOKEN"`.
- **Shopify leads** for the name, photos, description, price and "still for sale". Cost, notes, certificate and place are
  this system's own and are never touched. Cost starts at 0: Shopify's public pages don't say it.
- **One way only.** Nothing is ever written to Shopify. A piece sold here is listed on the page until it is off there; a
  piece sold there leaves the marketplace, and its sale still has to be written down here.
- **Same code, same piece:** a piece in stock with the same stock number is joined, not doubled. "Disconnect" gives it
  back the name, photos and price it had. Pieces that came from Shopify stay in stock, seen by the shop only.
- **When something is odd, nothing changes:** a closed shop, an error, half a list or another currency leaves everything
  as it is. If many pieces are gone at once they stay until someone presses "That's right, take them off".
- **When a buyer orders,** Shopify is asked once more whether that piece is still for sale. No answer within 4 seconds
  lets the order through; the shop says yes or no to every order anyway.
- **Whose shop is it?** The platform's own owner is trusted. Any other shop first adds the tag shown on the page to one of
  its products in Shopify.
- `SHOPIFY_STANDIN_URL` is for tests only. Never set it on the server.

- **Several collections, one for each brand.** Each collection can belong to a brand (**Brands** in the menu); its new pieces
  get that brand. A piece that is in two collections is shown once, through the first one. Tick "Move" while connecting the
  second to take it over there, with its cost and notes.
- **Jewellery in several metals or sizes is one piece with a choice,** not one piece for each metal. The buyer picks one when
  ordering, and its name and price are written into the order. Loose stones stay one piece each. Such a piece has 1 in stock
  here, so it leaves the marketplace after one sale here; raise the number on the piece if more can be made.
- **Turning it on:** nothing to set. Migration `20270108090000_brand_shops` runs by itself when the app starts.

To see whether it had trouble: `docker compose logs app | grep Shopify`.
