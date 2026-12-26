# GhostChat Development Status

Legend:
- `[Done / Built]` — Implemented and type-checked/built cleanly.
- `[Verified]` — Verified via automated script/build check.
- `[Pending Live QA]` — Requires manual testing on two real browsers/devices (Chrome remote debugging unavailable in this environment).

## Existing Messaging Platform (Preserved)
- [x] `[Done / Built]` Minimal landing page, light/dark themes, responsive design
- [x] `[Done / Built]` AES-256-GCM room encryption with `#k=...` URL fragment key
- [x] `[Done / Built]` Hybrid `BroadcastChannel` + dual encrypted MQTT-over-WSS relays
- [x] `[Done / Built]` Clean WhatsApp-style chat (zero system message spam, bottom-anchored bubbles, pinned mobile header)
- [x] `[Done / Built]` Replies, emoji reactions, typing indicator, delivery/read checkmarks

## Audio & Video Calling Upgrade
- [x] `[Done / Built]` Existing architecture audit & `CALLING_ARCHITECTURE.md`
- [x] `[Done / Built]` `api/turn-credentials.ts` serverless endpoint (coturn HMAC, Cloudflare TURN, Metered TURN, STUN fallback)
- [x] `[Done / Built]` `src/services/iceConfig.ts` with short-lived caching & fail-closed relay-only mode
- [x] `[Done / Built]` All 14 encrypted signaling events (`call:request` through `call:ended`)
- [x] `[Done / Built]` Replay protection (`seq`), invitation expiry (45s), SDP/ICE size caps
- [x] `[Done / Built]` DTLS-SRTP fingerprint extraction, HMAC-SHA256 identity binding, drift rejection, and short safety code (`XXXX · XXXX`)
- [x] `[Done / Built]` `useCallSession` state machine (`IDLE` → `OUTGOING`/`INCOMING` → `RINGING` → `CONNECTING` → `CONNECTED` ↔ `RECONNECTING` → terminal states)
- [x] `[Done / Built]` Audio calling with mute, duration, device menu, ringtone, and minimize-to-chat bar
- [x] `[Done / Built]` Video calling with remote video, draggable local PiP, camera on/off, front/back switching, adaptive bitrate (1.2 Mbps ↔ 350 kbps)
- [x] `[Done / Built]` Network quality indicator (`excellent`/`good`/`fair`/`poor`, RTT, loss, P2P/Relay badge)
- [x] `[Done / Built]` Maximum Privacy Mode toggle in `ChatSidebar` (fail-closed relay-only)
- [x] `[Done / Built]` Room exit terminates active call and releases all media tracks; ending a call preserves chat
- [x] `[Done / Built]` Documentation (`CALLING_ARCHITECTURE.md`, `SECURITY.md`, `CALLING_TEST_REPORT.md`, `.env.example`, `README.md`)
- [ ] `[Pending Live QA]` Two-device cross-network audio/video verification (see `CALLING_TEST_REPORT.md`)
- [ ] `[Pending Env Config]` Add TURN credentials in Vercel Environment Variables to enable Maximum Privacy Mode & symmetric-NAT relaying
