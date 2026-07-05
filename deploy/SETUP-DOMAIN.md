# paradoxnetwork.online — IONOS + VPS setup

## 1. IONOS DNS (domain dashboard)

Point the domain at your VPS public IPv4 (example: `203.0.113.50`).

| Type | Host / Name | Value | TTL |
|------|-------------|-------|-----|
| A | `@` | `YOUR_VPS_IP` | 300 |
| A | `www` | `YOUR_VPS_IP` | 300 |
| A | `play` | `YOUR_VPS_IP` | 300 |

`play` is optional but recommended so players connect to **play.paradoxnetwork.online:19132**.

DNS can take 5–30 minutes (sometimes up to a few hours).

## 2. VPS — open ports

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 19132/udp
sudo ufw enable
```

## 3. Pull code & install

```bash
cd /root/paradox-network
git fetch origin && git reset --hard origin/main
npm install
cp config.example.json config.json   # if first time
nano config.json                     # fill web.azure + sessionSecret
npm run build-pack
```

## 4. Microsoft Azure app (OAuth)

1. Go to [Azure Portal → App registrations](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade)
2. **New registration**
   - Name: `Paradox Network`
   - Supported accounts: **Personal Microsoft accounts only** (or all, your choice)
   - Redirect URI: **Web** → `https://paradoxnetwork.online/auth/callback`
3. Copy **Application (client) ID**
4. **Certificates & secrets** → New client secret → copy the value
5. Put both in `config.json`:

```json
"web": {
  "enabled": true,
  "host": "127.0.0.1",
  "port": 3000,
  "baseUrl": "https://paradoxnetwork.online",
  "sessionSecret": "GENERATE_A_LONG_RANDOM_STRING",
  "azure": {
    "clientId": "YOUR_CLIENT_ID",
    "clientSecret": "YOUR_CLIENT_SECRET",
    "tenantId": "common"
  }
}
```

## 5. Nginx + SSL

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx
sudo mkdir -p /var/www/certbot
sudo cp deploy/nginx-paradoxnetwork.conf /etc/nginx/sites-available/paradoxnetwork.online
sudo ln -sf /etc/nginx/sites-available/paradoxnetwork.online /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d paradoxnetwork.online -d www.paradoxnetwork.online
```

## 6. PM2 (proxy + website)

```bash
sudo npm install -g pm2
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup
```

## 7. Account linking flow

1. User visits **https://paradoxnetwork.online** → Sign in with Microsoft
2. Dashboard shows a 6-character code
3. In Minecraft (connected to Paradox proxy): `.link AB12CD`
4. Profile is linked in `data/accounts.json`

## 8. Verify

- Website: `https://paradoxnetwork.online`
- API health: `https://paradoxnetwork.online/api/health`
- Minecraft: add server `play.paradoxnetwork.online` port `19132`