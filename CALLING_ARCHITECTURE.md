# GhostChat Calling Architecture

## 1. Existing Project Audit

Audit conducted against the live repository at `d:\ghostchat` (deployed to `https://ghostchat-gamma.vercel.app/`).

| Component | Current Implementation | Notes |
| --- | --- | --- |
| Frontend framework | React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, `lucide-react` | Zero unnecessary UI libraries |
| Backend server | **None** | Static SPA deployed on Vercel |
| Socket.IO | **Not present** | Replaced by custom zero-dependency MQTT-over-WSS client |
| Redis | **Not present** | All session/call state is ephemeral in-memory; optional Upstash Redis TTL support documented for future server-auth upgrades |
| Real-time transport | `src/services/channel.ts` + `src/services/mqttClient.ts` | Hybrid `BroadcastChannel` (`<1ms` same-browser) + dual parallel TLS WebSocket relays (`wss://broker.emqx.io:8084/mqtt`, `wss://broker.hivemq.com:8884/mqtt`) |
| Room creation & invites | `src/lib/roomUrl.ts`, `src/lib/crypto.ts` | Room code (`XXXX-XXXX`) + 256-bit AES-GCM key placed solely in URL hash fragment (`#room=...&k=...`) |
| Messaging encryption | Web Crypto API `AES-256-GCM` with 96-bit random IV and `roomId` AAD | Zero-metadata envelope `{ i, c }`; opaque SHA-256 relay topic `gc/v1/<64-hex>` |
| Session termination | `src/hooks/useChatSession.ts` | Clears in-memory key, messages, URL hash, sends encrypted `leave` |
| Environment variables | **None required** | Optional TURN variables added in `.env.example` for `api/turn-credentials.ts` |
| Vercel configuration | `vercel.json` | Security headers (`Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`) |

### Honest Assessment of Existing Security Properties
- **What IS cryptographically verified**:
  - Message contents, replies, reactions, typing states, and WebRTC signaling payloads are encrypted end-to-end with `AES-256-GCM` using the 256-bit room key stored solely in the URL hash fragment (`#k=...`). Relays cannot read ciphertext contents or derive the room ID/key from the SHA-256 topic.
  - Self-echoes and cross-relay duplicates are deduplicated in O(1) by the 96-bit random IV.
- **Current architectural limitations (important)**:
  - GhostChat currently has **no server-side authentication authority or Redis store**. Anyone who possesses the full invitation URL (`#room=...&k=...`) holds the shared capability secret and can participate on that room topic.
  - Public MQTT relays can still observe transport metadata (client IP addresses, packet timing, approximate packet size, and opaque topic subscription).
  - Enforcing a strict two-participant cap without a backend is **cooperative/client-side** (the client verifies `peerCount === 1` and binds to the authenticated peer inside a call).

## 2. Calling Architecture Overview

Audio and video calling is powered by the official open-source **Trystero** library (`trystero@0.27.0`, Nostr signaling strategy) instead of custom WebRTC offer/answer/ICE signaling.

- **Text messaging (unchanged)**: AES-256-GCM over `BroadcastChannel` + dual encrypted MQTT-over-WSS relays.
- **Call invitation & ring/end control**: Sent over GhostChat's existing encrypted chat channel (`call:request`, `call:ringing`, `call:accepted`, `call:rejected`, `call:cancelled`, `call:busy`, `call:timeout`, `call:media-state`, `call:ended`).
- **WebRTC media session**: Trystero handles peer discovery, encrypted SDP exchange, ICE negotiation, and media streaming via:
  - `joinRoom({ appId: 'ghostchat-gamma-calls-v1', password, maxUsers: 2, turnConfig, rtcConfig }, callRoomId)`
  - `room.onUserJoin()`
  - `room.addStream()`
  - `room.onPeerStream()`
  - `room.replaceTrack()`
  - `room.removeStream()`
  - `room.leave()`

### HKDF-SHA256 Call Isolation
Both participants independently derive a separate Trystero call room ID and AES-256-GCM call password from the existing chat room secret using **Web Crypto HKDF-SHA256** (`src/lib/crypto.ts`):
- `salt`: `ghostchat:call:v1:<ROOM_ID>:<CALL_ID>`
- `callRoomId`: 128-bit HKDF output (`info = "trystero-call-room-id"`) → `gc_call_<32-hex>`
- `callPassword`: 256-bit HKDF output (`info = "trystero-call-password"`)

Neither the original room key nor the derived call password is ever logged, placed in URLs, or sent in signaling messages.

## 3. Signaling Architecture

All 14 signaling events reuse the existing encrypted `channel.ts` transport inside a typed `call_signal` envelope encrypted with `AES-256-GCM`:

- `call:request`
- `call:ringing`
- `call:accepted`
- `call:rejected`
- `call:cancelled`
- `call:busy`
- `call:timeout`
- `call:offer`
- `call:answer`
- `call:ice-candidate`
- `call:media-state`
- `call:connected`
- `call:disconnected`
- `call:ended`

Every signal includes `callId`, `roomId`, `senderId`, `seq` (monotonic replay guard), and `sentAt` (freshness window validation):
- Room ID must match the active session.
- Sender ID must match the active peer (or authorized caller on new `call:request`).
- Replayed or out-of-order `seq` numbers are rejected.
- Invitations older than 45 seconds expire automatically.
- SDP payloads are capped at 32 KB and ICE candidate payloads at 2 KB.
- Duplicate incoming calls while busy automatically respond with `call:busy`.
- Calls are rejected unless exactly two participants are connected (`peerCount === 1`).
- No SDP or ICE payloads are logged to console or persisted to disk/storage.

## 4. Media Encryption & DTLS Fingerprint Binding

1. **Transport media security**: Standard browser WebRTC **DTLS 1.2/1.3 + SRTP** (mandatory in modern browsers; plaintext RTP is never used).
2. **Cryptographic identity binding**:
   - Both endpoints extract the SHA-256 DTLS certificate fingerprint (`a=fingerprint:sha-256 ...`) from `localDescription` and `remoteDescription`.
   - Every `call:offer` and `call:answer` carries an **HMAC-SHA256 `authTag`** derived from the room's shared 256-bit key (`#k=...`) bound to `(callId, senderId, dtlsFingerprint)`.
   - The receiver verifies the `authTag` with constant-time comparison **before** accepting the session description.
   - During ICE restarts/renegotiation, any unexpected change in the remote peer's DTLS fingerprint immediately aborts the call.
   - Both users see a short derived **DTLS safety code** (`XXXX · XXXX`) inside the active call UI for optional out-of-band confirmation.
3. **Key caveat**: Because identity authentication binds to the shared URL-fragment room key, it defends against signaling-relay tampering and rogue third parties without the link, **not** against someone who already stole the full invite link.

## 5. STUN / TURN Configuration & Maximum Privacy Mode

- Serverless endpoint: `api/turn-credentials.ts` (`GET`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`).
- Supported server-only env-var providers (never exposed to frontend):
  1. **coturn REST API** (`COTURN_URLS`, `COTURN_SECRET`) — generates ephemeral HMAC-SHA1 credentials (1-hour TTL).
  2. **Cloudflare Calls TURN** (`CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN`) — fetches short-lived credentials from Cloudflare API.
  3. **Metered TURN** (`METERED_DOMAIN`, `METERED_SECRET_KEY`) — fetches short-lived credentials from Metered API.
- **Public STUN fallback** (`stun:stun.l.google.com:19302`, `stun:stun.cloudflare.com:3478`) works out of the box when no TURN provider is configured, enabling direct P2P calls immediately.
- **Maximum Privacy Mode (`iceTransportPolicy: 'relay'`)**:
  - Prevents direct public-IP exposure between peers by forcing media through the TURN relay.
  - **Fail-closed guarantee**: If no TURN service is configured, Maximum Privacy Mode refuses to place/accept calls rather than silently falling back to direct candidates.
  - Trade-off clearly shown in UI: higher latency and TURN bandwidth usage; the TURN provider still observes connection metadata (participant IPs, call duration, bandwidth).

## 6. Call State Machine & Session Lifecycle

States:
`IDLE` → `OUTGOING` / `INCOMING` → `RINGING` → `CONNECTING` → `CONNECTED` ↔ `RECONNECTING` → `ENDED` / `REJECTED` / `BUSY` / `FAILED`

Key lifecycle rules:
- Ending, rejecting, cancelling, or timing out a call **keeps the GhostChat messaging session open**.
- Leaving the GhostChat room **immediately terminates any active call**, sends `call:ended` + `leave`, stops all media tracks, closes `RTCPeerConnection`, and clears all temporary call state.
- Camera/microphone are **never** activated before an explicit user call or accept action.
- Track cleanup runs on end, reject, cancel, timeout, failure, room exit, and unmount.

## 7. Security Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| Public MQTT relay reads SDP / ICE | All signals AES-256-GCM encrypted with `#k=...`; topic is opaque SHA-256 |
| Signaling replay / spoofed room | Monotonic per-sender `seq`, 45s freshness window, roomId validation, HMAC DTLS binding |
| MITM swaps DTLS cert on relay | HMAC-SHA256 `authTag` ties DTLS fingerprint to room key + `callId` + `senderId`; fingerprint drift aborts call |
| Peer IP exposure in P2P WebRTC | Optional **Maximum Privacy Mode** (`relay`-only) with fail-closed check (requires TURN) |
| Permanent TURN credential leak | Short-lived server-issued credentials only via `api/turn-credentials.ts`; zero secrets in frontend |
| Duplicate / hijacked calls | Single active `RTCPeerConnection` guard; automatic `call:busy`; strict `peerCount === 1` check |
| Microphone/camera left active | Explicit track `.stop()` + `srcObject = null` across every terminal path and unmount |
| Large payload DoS | SDP capped at 32 KB, ICE candidate capped at 2 KB, text messages capped at 8,000 chars |

## 8. Deployment Requirements (Vercel)

- **Static SPA + Serverless API**: `api/turn-credentials.ts` runs as a stateless Vercel Function (no long-lived WebSocket needed on Vercel because signaling uses the existing TLS WebSocket MQTT relays + `BroadcastChannel`).
- No Fluid Compute tuning or database is required for calling.
- Optional TURN env vars can be added in **Vercel Project Settings → Environment Variables** to enable cross-symmetric-NAT relaying and Maximum Privacy Mode.
- **Future optional hardening**: If you later want strict server-side room membership enforcement and Redis TTL call state, deploy a lightweight authenticated Node WebSocket signaling service backed by Upstash Redis alongside this frontend.

## 9. Testing Strategy

Full 20-scenario manual & automated test plan is tracked in `CALLING_TEST_REPORT.md` and feature status in `DEVELOPMENT_STATUS.md`.
