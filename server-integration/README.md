# Relay module boundary

The relay operates as a Bedrock transport proxy. It does not host the world and has no trusted server-side API for querying region protections, inventory rules, or block-break permissions. No PocketMine-MP plugin or additional server is required by Vanish Proxy. The old PocketMine proof-of-concept files remain as unused local artifacts; the relay does not load or depend on them.

## AutoMine

The historical AutoMine implementation is retained in Git history for reference. Its original options were an ore/block-name filter (default `iron`), minimum connected vein size (default `1`), and pickup (default enabled). The original execution path teleported and manipulated player movement and was coupled to the archived Disabler. These settings appear read-only in ClickGUI; there is no active AutoMine control, keybind, or ArrayList entry.

Ordinary mining permission and protected-region cancellation are decided by the destination server. The proxy cannot safely reproduce those server APIs. A real implementation needs a destination-supported, authenticated authorization/API that explicitly permits this operation; synthesizing player mining actions through the relay is not treated as equivalent permission.

## LifeboatMode diagnostics

Only read-only session diagnostics are exposed. ClickGUI's **Measure relay connection** action makes one upstream Bedrock ping measurement and reports its elapsed time, transport, and whether a verified Xbox XUID is present. It does not change packets, player movement, anticheat policy, or another player's session. As a one-shot action it is not an active ArrayList item or keybind target.

## Optional server-host adapter

`module-sessions.js` is an optional generic adapter for a future host that supplies authenticated identity lookup, per-XUID permission checks, a server-native `mine` callback, disconnect hooks, and an audit sink. It is not loaded by the proxy and is not required for relay startup. The host must recheck its own protection/region rules before every world mutation. Tests for the adapter use injected host functions and do not claim compatibility with any particular server.
