# Going live: your shop, GRL and GemLog OS

This is the one page to follow on the day. It upgrades the running ERP
(`operation.baza-boutique.com`), adds the GemLog OS and sticker addresses, and
installs the lab system for Gem Research Lab (GRL) on the same server.

- Do the parts in order. After each block, compare with **You should see**.
  If it is different, stop there and use **If it goes wrong**.
- Commands are pasted into the terminal of the ERP's server (`162.35.16.168`),
  over SSH. That server is **not** the VPS in the Hostinger account; Hostinger
  only looks after the web addresses.
- Pick a quiet hour. The ERP is offline for about a minute in part 2; the rest
  does not interrupt it.
- Never send passwords, keys or the `.env` files by chat or e-mail.

| Address, once finished | What it is |
| --- | --- |
| `https://operation.baza-boutique.com` | Your shop's ERP (as today) |
| `https://gemlog.baza-boutique.com` | GemLog OS: marketplace and trader sign-in |
| `https://verify.baza-boutique.com/q/…` | The page a sticker's QR opens |
| `https://gemlabos.baza-boutique.com` | Lab staff system (GRL signs in here) |
| `https://gemlab.baza-boutique.com` | Certificate check (the QR on a certificate) |
| `https://api.gemlab.baza-boutique.com` | Used by the systems only, not by people |

---

## Part 1 — Web addresses (Hostinger, no server needed)

**Done on 24 December 2026.** Kept here for reference.

Hostinger → **Domains** → `baza-boutique.com` → **DNS / Nameservers** → add five
records. Change nothing that is already there.

| Type | Name | Points to | TTL |
| --- | --- | --- | --- |
| A | `gemlog` | `162.35.16.168` | leave as is |
| A | `verify` | `162.35.16.168` | leave as is |
| A | `gemlab` | `162.35.16.168` | leave as is |
| A | `gemlabos` | `162.35.16.168` | leave as is |
| A | `api.gemlab` | `162.35.16.168` | leave as is |

They take from a few minutes to an hour. On the server:

```bash
for h in gemlog verify gemlab gemlabos api.gemlab; do getent ahostsv4 $h.baza-boutique.com | head -1; done
```

**You should see** five lines, each starting with `162.35.16.168`.

---

## Part 2 — Upgrade the ERP

**2.1 Find the folder and look before touching anything**

```bash
cd ~/bazaweb && git status --short && git log --oneline -1 && docker compose ps && free -h && df -h /
```

**You should see** the services `app`, `db`, `nginx` running, at least 8 GB free
on the disk, and at least 3 GB of memory counting `available` and free `Swap`
together. (Files under `nginx/conf.d` in the list are normal.)

*Folder not found?* `docker compose ls` shows where it is. *Other changed files
in the list?* Somebody edited the server by hand: stop and ask before going on.
*Too little memory?* Add swap first: GemLab's `DEPLOY.md`, step 3.

**2.2 Back up, and note the version you are on**

```bash
cd ~/bazaweb && ./scripts/backup.sh && git rev-parse HEAD | tee ~/baza-backups/version-before-go-live.txt
mkdir -p ~/baza-backups/go-live && cp ~/baza-backups/*-$(date +%F).*gz .env ~/baza-backups/go-live/ && cp -r nginx/conf.d ~/baza-backups/go-live/ && ls -la ~/baza-backups/go-live
```

**You should see** `Backup complete.` and a list with a `db-…sql.gz`, an
`uploads-…tar.gz`, `.env` and `conf.d`. Neither of the two backup files may be
0 in size.
**Do not continue without them.** If you can, also download that folder to your
own computer.

**2.3 Get the new version and start it** (10–15 minutes, mostly waiting)

```bash
cd ~/bazaweb
git fetch origin claude/brave-johnson-3cyore && git checkout -B claude/brave-johnson-3cyore FETCH_HEAD
(nohup sh -c 'docker compose build app && docker compose up -d app && echo UPDATE OK || echo UPDATE FAILED' > ~/update.log 2>&1 &)
```

It works on by itself, also when the phone or laptop disconnects. Paste it once.
`tail -n 5 ~/update.log` shows how far it is. After `UPDATE OK`:

```bash
cd ~/bazaweb; docker compose logs --tail 40 app; docker compose exec app node_modules/.bin/prisma migrate status | tail -2
```

The old version keeps running while the new one is being built. The database is
upgraded by itself when the new one starts.

**You should see** `All migrations have been successfully applied.`, then `Ready`,
then `Database schema is up to date!`. Now open
`https://operation.baza-boutique.com`, sign in, and check a customer, a sale and
a stock item you know.

**2.4 Fill in the stock history and the sticker codes** for what you already have

```bash
docker compose exec app node_modules/.bin/tsx prisma/backfill-stock-movements.ts
docker compose exec app node_modules/.bin/tsx prisma/backfill-item-qr.ts --dry-run
```

These two only count. If the numbers look like your stock, do it for real:

```bash
docker compose exec app node_modules/.bin/tsx prisma/backfill-stock-movements.ts --apply
docker compose exec app node_modules/.bin/tsx prisma/backfill-item-qr.ts
```

**If part 2 goes wrong**: this puts back the old version *and* the old data.
Anything entered after the backup is lost from the live system (a copy is kept,
the script says where).

```bash
cd ~/bazaweb
cp scripts/restore.sh /tmp/restore-new.sh
git checkout --detach $(cat ~/baza-backups/version-before-go-live.txt)
docker compose build app
bash /tmp/restore-new.sh ~/baza-backups/go-live/db-*.sql.gz ~/baza-backups/go-live/uploads-*.tar.gz
```

> The copy in the second line matters. The restore script in versions before
> this one says "complete" without restoring anything.

---

## Part 3 — Switch on the GemLog OS and sticker addresses

**3.1 Security certificate** (replace the e-mail address in the first line)

```bash
cd ~/bazaweb; MAIL=you@example.com
cert() { docker compose run --rm --entrypoint certbot certbot certonly --webroot -w /var/www/certbot \
  --cert-name gemlog -d gemlog.baza-boutique.com -d verify.baza-boutique.com \
  --email "$MAIL" --agree-tos --no-eff-email --non-interactive "$@"; }
cert --dry-run && cert
```

**You should see** `The dry run was successful.` and then
`Successfully received certificate.` This is a new certificate next to the ERP's
own, which is not changed.
*`Challenge failed`?* That address does not point to the server yet. Wait, repeat.

**3.2 Tell the web server about the two addresses**

```bash
cd ~/bazaweb
sed 's/GEMLOG_DOMAIN/gemlog.baza-boutique.com/g' nginx/gemlog.ssl.conf > nginx/conf.d/gemlog.conf
sed 's/VERIFY_DOMAIN/verify.baza-boutique.com/g; s/YOUR_DOMAIN/gemlog/g' nginx/verify.ssl.conf > nginx/conf.d/verify.conf
docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload
```

**You should see** `syntax is ok` and `test is successful`.
**If it goes wrong:** `rm nginx/conf.d/gemlog.conf nginx/conf.d/verify.conf` and
the ERP carries on as before.

**3.3 Settings** (replace the e-mail address with the one *you* sign in to the ERP with)

```bash
cd ~/bazaweb; OWNER=owner@example.com
put() { [ -n "$(tail -c1 .env)" ] && echo >> .env; if grep -q "^$1=." .env; then echo "kept    $1 (already set)"; else sed -i "/^$1=/d" .env; echo "$1=$2" >> .env; echo "added   $1"; fi; }
put PLATFORM_SUPERADMIN_EMAILS "$OWNER"
put GEMFLOW_HOME_HOST gemlog.baza-boutique.com
put GEMLOG_OS_URL https://gemlog.baza-boutique.com
put CONTENT_ENGINE_URL https://youtube.baza-boutique.com
put TRADING_LAB_URL https://trade.baza-boutique.com
put TEA_SHOP_URL https://tea.baza-boutique.com
put TEA_ERP_URL https://managetea.baza-boutique.com
put REALTY_SITE_URL https://realtysaas.baza-boutique.com
put PRIME_OS_URL https://primeos.baza-boutique.com
put REALTY_PLATFORM_URL https://platform.baza-boutique.com
put QR_PUBLIC_BASE_URL https://verify.baza-boutique.com
put CRON_TOKEN "$(openssl rand -hex 24)"
docker compose up -d app; sleep 20
for u in gemlog.baza-boutique.com/ gemlog.baza-boutique.com/login verify.baza-boutique.com/q/TEST verify.baza-boutique.com/login; do curl -s -o /dev/null -w "%{http_code}  $u\n" https://$u; done
```

**You should see** `200`, `200`, `200` and then `404` (the sticker address must
not show the staff sign-in). A line saying `kept` means the server already had a
value: that one is not changed, so check that it is right.

**3.3b The marketplace's own address** (only after its DNS record is there)

```bash
cd ~/bazaweb && bash scripts/market-address.sh marketplace.baza-boutique.com
```

**You should see** `MARKETPLACE OK`. If it says `STOPPED`, it also says why, and
what was there before still works.

**3.4 Lab updates** (exchange rates need nothing: the ERP fetches them itself)

```bash
cd ~/bazaweb; T=$(grep ^CRON_TOKEN= .env | cut -d= -f2- | tr -d '"'); B=https://operation.baza-boutique.com/api/cron
(crontab -l 2>/dev/null | grep -v -e cron/gemlab-refresh -e cron/support-desk -e renew-cert.sh
 echo "*/15 * * * * curl -s '$B/gemlab-refresh?token=$T' > /dev/null"
 echo "*/5 * * * * curl -s '$B/support-desk?token=$T' > /dev/null"
 echo "0 3 * * 0 cd $PWD && ./scripts/renew-cert.sh >> $HOME/baza-backups/renew.log 2>&1") | crontab -
crontab -l | cut -c1-90 | sed "s/token=.*/token=.../"; docker compose logs app | grep "Exchange rates" | tail -2
```

**You should see** your older lines still in the list with the three new ones at
the end (lab updates, customer support, and the renewal of the security certificates when they are due), and `Exchange rates: updated`.

**3.5 In the browser**

1. `https://operation.baza-boutique.com/platform-admin` → your shop → tick
   **Lifetime free (any tier)** → save. Without it, stickers show "upgrade to
   Pro".
2. **Settings → Currency and exchange rates**: check your books are in LKR.
3. Your own menu has **SaaS Business** at the top, with GemLog OS,
   GemLab OS, YouTube Automation (Content Engine), Ceylon Tea, Prime OS (RealtyOS), DineFlow, SLAPS, Aura Trading Lab, Aura website, Clients, Customer support and Platform Admin. GemLab OS has **Front page (preview)** and **Sign in (preview)**, and DineFlow and SLAPS have **Preview**: their screens with made-up data (GemLab OS gets its real buttons in Part 5). Only you see this menu. If your
   staff should have the GemLog OS link too: **Settings → GemLog OS** → **Show GemLog
   OS in the menu**. Then **Settings → Business logo**: upload your crest if it isn't there yet. The browser tab
   and the phone's home-screen icon now use each shop's own name and logo; without a
   logo they show the GemLog OS gem. Phones that already have the app can take a few
   days to change, or remove the icon and add it again.
4. **Inventory → Marketplace** button: everything is private unless it was already
   shown online. Check that list before you share the GemLog OS address.
   The marketplace stays empty until you do three things: **Settings → Public
   storefront** on (with your WhatsApp number), photos on the stones, and the stones
   you choose set to **Public**.
5. Open a stock item, print one sticker on plain paper and scan it with a phone.
   Only then print on the real roll: a printed code can't be changed.

---

## Part 4 — Install the lab system for GRL

```bash
cd ~ && git clone -b feature/certificate-preview https://github.com/Baza-web/gemlab.git gemlab && cd gemlab && ls DEPLOY.md
```

Then follow **steps 3 to 12** in that `DEPLOY.md` (room check, settings file,
connect to the web server, install, certificate, first accounts, backup). Every
step has its own "You should see" and "Way back". About 45 minutes, of which 20
are waiting.

GRL signs in at `https://gemlabos.baza-boutique.com` with laboratory
`gem-research-lab-ceylon`.

**In the lab system:** upload the signature under **Settings**, make one test certificate, preview
all three layouts, print one, and scan its QR with a phone.

---

## Part 5 — Connect your shop to GRL

```bash
cd ~/bazaweb
put() { [ -n "$(tail -c1 .env)" ] && echo >> .env; if grep -q "^$1=." .env; then echo "kept    $1 (already set)"; else sed -i "/^$1=/d" .env; echo "$1=$2" >> .env; echo "added   $1"; fi; }
put GEMLAB_API_BASE_URL https://api.gemlab.baza-boutique.com
put GEMLAB_STAFF_APP_URL https://gemlabos.baza-boutique.com
put GEMLAB_PUBLIC_URL https://gemlab.baza-boutique.com
docker compose up -d app
```

1. Lab system → **Partner access** → create a key for your shop. It is shown once.
2. ERP → **Settings → Gem labs** → paste it → **Connect**.
3. Same page → switch on **Show Gem Research Lab system in the menu**.
4. On a stock item, look up the test certificate's number and link it.

**Two extras for the lab, whenever you like.** Everything works without them,
and each needs an account of yours first:

- **Copies of every certificate in Google Drive** — GemLab's
  `docs/drive-backup.md`.
- **E-mails to clients when their certificate is ready** — GemLab's
  `DEPLOY.md`, "Turning on e-mails to clients". Needs a Resend account and a
  few DNS records at Hostinger. Then the lab switches it on under
  **Settings → E-mails to your clients**; until then no client gets anything.

---

## Part 6 — Last check before you tell anyone

- [ ] Staff sign in to the ERP and see only their own pages.
- [ ] A test sale and its cancellation work; the stone is back in stock.
- [ ] A sticker scans to the stone's page; no cost price or supplier on it.
- [ ] A certificate's QR opens the certificate check.
- [ ] Booths: scanning a label with the phone camera works.
- [ ] The GemLog OS front page shows only the stones you chose.
- [ ] `ls -la ~/baza-backups ~/gemlab-backups/db` shows new files the next morning.

Keep `~/baza-backups/go-live` until you have worked with the new version for a
few weeks.

**Not yet open to everybody.** The GemLog OS address works for anyone who has
it, but asks search engines to stay away. When you decide to open the
marketplace, delete the `X-Robots-Tag` lines in `nginx/conf.d/gemlog.conf` and reload.
