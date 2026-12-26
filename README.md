# GhostChat

Private, ephemeral one-on-one messaging with **AES-256-GCM** end-to-end encrypted chat and **WebRTC DTLS-SRTP** audio/video calling — no accounts, no database, no stored message history.

Live app: https://ghostchat-gamma.vercel.app/

## Features

- **Minimal, familiar UI**: Inspired by WhatsApp Web and Telegram Desktop, with full light and dark themes and responsive mobile layout (`320px`–`1920px`).
- **End-to-end encrypted messaging**:
  - Web Crypto `AES-256-GCM` keys stored solely in the URL hash fragment (`#room=...&k=...`).
  - Opaque `SHA-256` relay topics + zero-metadata `{ i, c }` encrypted envelopes.
  - Hybrid transport: `BroadcastChannel` (`<1ms` same-browser) + parallel dual TLS WebSocket relays (`broker.emqx.io` & `broker.hivemq.com`) with O(1) IV deduplication.
  - Replies, emoji reactions, searchable emoji picker, live typing indicators, and delivery/read receipts.
- **Secure 1-to-1 Audio & Video Calling**:
  - Direct peer-to-peer WebRTC (`RTCPeerConnection`) with browser-enforced `DTLS-SRTP` media encryption.
  - Encrypted signaling inside the room key with replay protection, payload size caps, and **HMAC-SHA256 DTLS fingerprint binding** (+ short safety verification code).
  - Audio & video controls: mute/unmute, camera on/off, mobile front/back camera switching, device selection, draggable local PiP preview, minimize-to-chat active call bar, adaptive bitrate, and automatic ICE restart recovery.
  - Optional **Maximum Privacy Mode** (relay-only `iceTransportPolicy: 'relay'`, fail-closed when TURN is unavailable).
  - Ending a call keeps the chat open; leaving the room terminates both call and session and releases all camera/microphone tracks.

## Local Development

```bash
npm install
npm run dev
```

Build and type-check:

```bash
npm run build
```

## Optional TURN Configuration (Vercel)

Audio/video calls work out of the box over STUN for direct peer-to-peer connections. For strict firewalls / mobile symmetric NATs and **Maximum Privacy Mode**, configure a TURN provider in **Vercel → Project Settings → Environment Variables** (see [.env.example](./.env.example)):

- Self-hosted **coturn** (`COTURN_URLS`, `COTURN_SECRET`, `COTURN_TTL_SECONDS`)
- **Cloudflare Calls Realtime TURN** (`CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN`)
- **Metered TURN** (`METERED_DOMAIN`, `METERED_SECRET_KEY`)

Never place permanent TURN credentials in `VITE_*` frontend variables. They are issued short-lived via `api/turn-credentials.ts`.

## Documentation

- [CALLING_ARCHITECTURE.md](./CALLING_ARCHITECTURE.md) — System audit, WebRTC signaling, DTLS binding, TURN, and deployment design.
- [SECURITY.md](./SECURITY.md) — Cryptographic properties, honest security boundaries, and threat model.
- [CALLING_TEST_REPORT.md](./CALLING_TEST_REPORT.md) — 20-scenario QA test plan and browser compatibility matrix.
- [DEVELOPMENT_STATUS.md](./DEVELOPMENT_STATUS.md) — Feature implementation and verification status.
