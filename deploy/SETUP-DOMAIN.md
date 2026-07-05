# paradoxnetwork.online — IONOS + VPS setup

## 1. IONOS DNS

| Type | Host | Value |
|------|------|-------|
| A | `@` | Your VPS IP |
| A | `www` | Your VPS IP |
| A | `play` | Your VPS IP |

## 2. VPS ports

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 19132/udp
sudo ufw enable
```

## 3. Deploy code

```bash
cd /root/paradox-network
git fetch origin && git reset --hard origin/main
npm install
```

Add to `config.json`:

```json
"web": {
  "enabled": true,
  "host": "127.0.0.1",
  "port": 3000,
  "baseUrl": "https://paradoxnetwork.online",
  "sessionSecret": "GENERATE_A_LONG_RANDOM_STRING"
}
```

No Azure app registration needed. Microsoft login uses the same **microsoft.com/link** device code flow as Minecraft.

## 4. Nginx + SSL

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo cp deploy/nginx-paradoxnetwork.conf /etc/nginx/sites-available/paradoxnetwork.online
sudo ln -sf /etc/nginx/sites-available/paradoxnetwork.online /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d paradoxnetwork.online -d www.paradoxnetwork.online
```

## 5. PM2

```bash
pm2 start deploy/ecosystem.config.cjs
pm2 save
```

## 6. Account linking

1. Visit **https://paradoxnetwork.online/login**
2. Enter the code at **microsoft.com/link** (same as in-game Minecraft login)
3. Dashboard shows a `.link` code
4. In-game on the proxy: `.link AB12CD`

## 7. Verify

- `https://paradoxnetwork.online`
- `https://paradoxnetwork.online/api/health`
- Minecraft: `play.paradoxnetwork.online:19132`