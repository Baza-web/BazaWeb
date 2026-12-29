#!/bin/bash
# Gives GemLog Marketplace its own address, apart from GemLog OS:
#   bash scripts/market-address.sh marketplace.baza-boutique.com
# To change the address, run it again with the new one: the address it had
# before stays, and sends every link on to the new one.
# Its certificate and its nginx file are its own, so the ERP's and GemLog OS's
# are not touched. Every step checks itself and stops with a plain message; it
# is safe to run again. Needs the version of the app that knows MARKET_HOST.
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
cd "$PROJECT_DIR"
HOST="${1:-}"
CONF=nginx/conf.d/market.conf
stop() { echo "STOPPED: $1"; exit 1; }

[[ "$HOST" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || stop "write the address after the command, for example marketplace.baza-boutique.com"
[ -f .env ] || stop "there is no .env here"
[ -d nginx/conf.d ] || stop "there is no nginx/conf.d here"
grep -q '^GEMFLOW_HOME_HOST=.' .env || stop "GemLog OS has no address yet (GO-LIVE.md, part 3)"
grep -q "^GEMFLOW_HOME_HOST=\"\\?$HOST\"\\?\$" .env && stop "$HOST is GemLog OS's own address"
grep -q MARKET_HOST docker-compose.yml || stop "this version doesn't know the marketplace address yet. Update first."
for f in nginx/conf.d/*.conf; do
  [ "$f" = "$CONF" ] || ! grep -qE "server_name[^;]*[[:space:]]${HOST//./\\.}[ ;]" "$f" || stop "$f uses $HOST already"
done

# The addresses it had before, from the file this script wrote last time.
FORMER=()
if [ -f "$CONF" ]; then
  while read -r name; do
    [ "$name" = "$HOST" ] || FORMER+=("$name")
  done < <(sed -nE 's/^[[:space:]]*server_name[[:space:]]+([^;]+);.*/\1/p' "$CONF" | tr -s ' ' '\n' | sort -u)
fi

echo "1. Does $HOST lead to this server?"
WORD="check-$RANDOM$RANDOM"
docker compose exec -T nginx sh -c "mkdir -p /var/www/certbot/.well-known/acme-challenge && echo $WORD > /var/www/certbot/.well-known/acme-challenge/$WORD" 2>/dev/null \
  || docker compose run --rm -T --entrypoint sh certbot -c "mkdir -p /var/www/certbot/.well-known/acme-challenge && echo $WORD > /var/www/certbot/.well-known/acme-challenge/$WORD"
GOT="$(curl -s --max-time 15 "http://$HOST/.well-known/acme-challenge/$WORD" || true)"
docker compose run --rm -T --entrypoint rm certbot -f "/var/www/certbot/.well-known/acme-challenge/$WORD" >/dev/null 2>&1 || true
[ "$GOT" = "$WORD" ] || stop "not yet. A new address can take up to an hour. Nothing was changed; try again later."
echo "   Yes."

echo "2. Security certificate"
NAMES=(-d "$HOST")
for name in ${FORMER[@]+"${FORMER[@]}"}; do NAMES+=(-d "$name"); done
cert() {
  docker compose run --rm -T --entrypoint certbot certbot certonly --webroot -w /var/www/certbot --cert-name market \
    "${NAMES[@]}" --agree-tos --non-interactive --keep-until-expiring --renew-with-new-domains "$@"
}
cert --dry-run >/dev/null 2>&1 || stop "the certificate office said no to a test. Nothing was changed."
cert >/dev/null || stop "no certificate. Nothing was changed."
echo "   Done."

echo "3. Web server"
OLD=""
[ -f "$CONF" ] && OLD="$(cat "$CONF")"
sed -e "s/GEMLOG_DOMAIN/$HOST/g" -e "s#/live/gemlog/#/live/market/#g" -e '/^##/d' nginx/gemlog.ssl.conf > "$CONF"
if [ ${#FORMER[@]} -gt 0 ]; then
  cat >> "$CONF" <<EOF

# The addresses the marketplace had before: every link goes on to the new one.
server {
    listen 80;
    listen 443 ssl;
    http2 on;
    server_name ${FORMER[*]};

    ssl_certificate     /etc/letsencrypt/live/market/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/market/privkey.pem;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 308 https://$HOST\$request_uri;
    }
}
EOF
fi
if ! docker compose exec -T nginx nginx -t >/dev/null 2>&1; then
  if [ -n "$OLD" ]; then echo "$OLD" > "$CONF"; else rm -f "$CONF"; fi
  stop "the web server didn't accept the new address, so it was taken out again."
fi
docker compose exec -T nginx nginx -s reload >/dev/null 2>&1
echo "   Done."

echo "4. The app"
[ -z "$(tail -c1 .env)" ] || echo >> .env
sed -i '/^MARKET_HOST=/d' .env
echo "MARKET_HOST=$HOST" >> .env
docker compose up -d app >/dev/null 2>&1
CODE=000
for _ in $(seq 30); do
  CODE="$(curl -s -o /dev/null --max-time 10 -w '%{http_code}' "https://$HOST/" || true)"
  [ "$CODE" = 200 ] && break
  sleep "${WAIT:-3}"
done
[ "$CODE" = 200 ] || stop "$HOST answers $CODE. To go back: delete the line MARKET_HOST from .env, then: docker compose up -d app"
for name in ${FORMER[@]+"${FORMER[@]}"}; do echo "   https://$name leads there too."; done
echo "MARKETPLACE OK: https://$HOST"
