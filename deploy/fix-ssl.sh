#!/bin/bash
# Run on VPS as root: bash deploy/fix-ssl.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DOMAIN="paradoxnetwork.online"
EMAIL="${CERTBOT_EMAIL:-}"

echo "=== Paradox SSL fix ==="

apt-get update -qq
apt-get install -y nginx certbot python3-certbot-nginx

mkdir -p /var/www/certbot
systemctl enable nginx
systemctl start nginx

# Ensure web app is running
if command -v pm2 >/dev/null 2>&1; then
  pm2 restart paradox-web 2>/dev/null || pm2 start "$ROOT/web/server.js" --name paradox-web
fi

# Step 1: HTTP-only so site works while we fix certs
echo "[1/4] Installing HTTP-only nginx config..."
cp "$ROOT/deploy/nginx-paradoxnetwork-http-only.conf" /etc/nginx/sites-available/paradoxnetwork.online
ln -sf /etc/nginx/sites-available/paradoxnetwork.online /etc/nginx/sites-enabled/paradoxnetwork.online
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "    HTTP should work: http://$DOMAIN"

# Step 2: Obtain / renew certificate
echo "[2/4] Running certbot..."
if [ -z "$EMAIL" ]; then
  certbot certonly --webroot -w /var/www/certbot \
    -d "$DOMAIN" -d "www.$DOMAIN" \
    --agree-tos --register-unsafely-without-email --non-interactive || true
else
  certbot certonly --webroot -w /var/www/certbot \
    -d "$DOMAIN" -d "www.$DOMAIN" \
    --agree-tos -m "$EMAIL" --non-interactive || true
fi

# Step 3: Full HTTPS nginx config
echo "[3/4] Installing HTTPS nginx config..."
if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  echo "ERROR: Certificate missing. Check DNS points to this server and port 80 is open."
  echo "       dig +short $DOMAIN"
  exit 1
fi

cp "$ROOT/deploy/nginx-paradoxnetwork.conf" /etc/nginx/sites-available/paradoxnetwork.online
nginx -t
systemctl reload nginx

# Step 4: Auto-renew
echo "[4/4] Enabling certbot timer..."
systemctl enable certbot.timer 2>/dev/null || true
systemctl start certbot.timer 2>/dev/null || true

echo ""
echo "Done. Test:"
echo "  curl -I https://$DOMAIN"
echo "  https://$DOMAIN/api/health"