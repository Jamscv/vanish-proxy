# Vanish Proxy

**Premium Bedrock Proxy**  
Dark purple. White. Animated. Polished.

## Features

- Clean MITM proxy for Minecraft Bedrock (Lifeboat 1.26.30)
- Stunning terminal banner in dark purple + pure white
- Animated arraylist (gradient purple → white)
- ClickGUI (expandable)
- Movement: Fly, Velocity
- Combat: Killaura foundation
- Themed chat commands with consistent branding
- Easy module system

## Theme

- **Primary**: §5 (dark purple)
- **Accent**: §d + §f (white)
- Terminal: ANSI 35 / 95 purple, bright white

## Quick Start

### Local web portal

```bash
npm ci --ignore-scripts
npm run build-pack
npm run start:local
```

Open [Vanish Proxy](http://127.0.0.1:8080). The local HTTP proxy forwards
requests to the portal on a separate loopback port.

The managed relay uses Node.js 26 with `node:ffi`. Keep its Windows binary at
`../Vanish NetherNet Runtime/node-v26.14.0-win-x64/node.exe` relative to this
repository; the portal may continue to run on Node.js 24. The relay depends on
`bedrock-protocol` 3.61.0 and `@jsprismarine/nethernet` 0.28.0. Run the native
library setup with Node 26 after installing dependencies:

```powershell
& '..\Vanish NetherNet Runtime\node-v26.14.0-win-x64\node.exe' 'node_modules\@jsprismarine\native-network\scripts\postinstall.mjs'
npm run start:local
```

Unlock the Proxy panel with the local control key printed on startup, then
start the relay there. The portal listens on HTTP TCP 8080. Minecraft joins
at `127.0.0.1:19132` or the host's LAN IPv4 address on port 19132. RakNet
uses UDP 19132; NetherNet HTTP signaling uses TCP 19132 and WebRTC/DTLS uses
UDP 19134 by default (`proxy.nethernetUdpPort` in `config.json`). Keep
`destination.offline` false for authenticated remote servers. Account caches
and the persistent NetherNet identity key remain local and are Git ignored.

### Bedrock proxy

```bash
npm install
npm start
```

Connect to `127.0.0.1:19132`

Commands:
- `?help`
- `?fly`
- `?vel`
- `?killaura`
- `?clickgui`

## Philosophy

Vanish Proxy is built to feel premium — every detail is intentional, smooth, and on-brand.

No bloat. No clutter. Just purple and white perfection.
