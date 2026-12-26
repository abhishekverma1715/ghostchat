# GhostChat Security Model

## 1. Encryption Summary

| Layer | Mechanism | Scope |
| --- | --- | --- |
| Messaging content | Web Crypto `AES-256-GCM` (96-bit random IV, `roomId` AAD) | Encrypted in browser with `#k=...` room key before transport |
| Relay topic | `SHA-256("ghostchat:relay:v1:" + roomId + ":" + keyString)` | Opaque topic prevents relays from learning room ID or key |
| WebRTC signaling | `AES-256-GCM` over TLS WebSocket relays (`wss://`) + `BroadcastChannel` | All 14 call events (`call:offer`, `call:answer`, ICE candidates, media state) are encrypted |
| WebRTC media | Browser `DTLS-SRTP` (mandatory encrypted media; zero plaintext RTP) | Flows directly peer-to-peer (or via configured TURN relay) |
| Peer identity binding | `HMAC-SHA256` over `(callId, senderId, dtlsFingerprint)` keyed by `#k=...` | Verified before accepting SDP; fingerprint changes during ICE restart abort the call |
| DTLS safety code | Truncated `SHA-256` of sorted local & remote DTLS fingerprints | Shown during active calls (`XXXX · XXXX`) for optional out-of-band check |
| TURN credentials | Server-side short-lived HMAC / API tokens (`api/turn-credentials.ts`) | Never hardcoded in frontend code |
| HTTP headers | `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` | Configured in `vercel.json` |

## 2. Important Security Boundaries & Honest Limitations

1. **Shared-secret capability model (no backend auth server)**:
   - Anyone with the complete invite URL (`#room=...&k=...`) possesses the decryption key and can join or send encrypted events on that room topic.
   - GhostChat does not currently have a server-side session database or Redis authority to cryptographically revoke a leaked invite link.
2. **Transport metadata visibility**:
   - Public MQTT-over-WSS relays (`broker.emqx.io`, `broker.hivemq.com`) cannot read message text, SDP, ICE, or caller names, **but** they can observe IP addresses, packet sizes, timing, and opaque topic subscriptions.
   - When using a **TURN relay** (including Maximum Privacy Mode), the TURN operator can observe participant IP addresses, bandwidth usage, and call duration — though not the DTLS-SRTP encrypted audio/video payload.
3. **Direct P2P IP exposure**:
   - Standard P2P WebRTC (`iceTransportPolicy: 'all'`) exposes each participant's public IP address to the other participant during ICE connectivity checks.
   - Enabling **Maximum Privacy Mode** forces `iceTransportPolicy: 'relay'` and filters out non-relay ICE candidates. It **fails closed** (refuses to call rather than falling back to direct P2P) when no TURN server is configured.
4. **No SFU in this phase**:
   - Calls are strictly 1-to-1 peer-to-peer WebRTC. If a multi-party SFU is ever introduced later, standard DTLS-SRTP alone is **not** end-to-end encryption through an SFU — encoded transforms / SFrame would be required.
5. **No storage or recording**:
   - GhostChat never uploads raw audio/video to any backend, never records calls, never writes SDP/ICE payloads to logs or `localStorage`, and stops all `MediaStreamTrack`s on call end or room exit.

## 3. Replay, Spoofing & Payload Guards

- Monotonic per-sender `seq` check rejects replayed or out-of-order signaling events.
- Call invitations older than **45 seconds** are discarded.
- `roomId` and `senderId` are validated against the active session.
- SDP payloads are capped at **32 KB**; ICE candidates are capped at **2 KB**.
- Duplicate incoming calls while already in a call return `call:busy`.
- Calls refuse to initiate when `peerCount !== 1` or in local demo preview mode.
- Unexpected changes to the remote DTLS certificate fingerprint during renegotiation or ICE restart terminate the call immediately.

## 4. Reporting & Configuration

- Keep all TURN secrets in Vercel server-side environment variables only (never `VITE_*`).
- See [.env.example](./.env.example) for supported TURN providers (`coturn`, Cloudflare Calls, Metered).
