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

## Audio & Video Calling Upgrade (Trystero 0.27.0)
- [x] `[Done / Built]` Official `trystero@0.27.0` package installed (zero custom SDP/ICE signaling)
- [x] `[Done / Built]` HKDF-SHA256 derivation of separate `callRoomId` and `callPassword` from room secret + `callId` (verified in Node Web Crypto)
- [x] `[Done / Built]` `joinRoom({ appId: 'ghostchat-gamma-calls-v1', password, maxUsers: 2, turnConfig, rtcConfig }, callRoomId)`
- [x] `[Done / Built]` Uses documented Trystero APIs: `onUserJoin`, `addStream`, `onPeerStream`, `replaceTrack`, `removeStream`, `leave`, `onError`, `getPeers`
- [x] `[Done / Built]` Existing encrypted chat channel handles only invitation/ringing/accept/reject/media-state/end
- [x] `[Done / Built]` `api/turn-credentials.ts` wired into Trystero's `turnConfig` option (`iceConfig.ts`)
- [x] `[Done / Built]` Maximum Privacy Mode (`iceTransportPolicy: 'relay'`, `iceServers: []`, fail-closed without TURN)
- [x] `[Done / Built]` Clean UI: Key Fingerprint block removed from sidebar; quiet lock badge in call view
- [x] `[Done / Built]` Dev-only non-sensitive call diagnostics (`import.meta.env.DEV`) stripped in production
- [x] `[Done / Built]` Full cleanup on call end (stops tracks, removes stream, calls `room.leave()`, keeps chat open) & room exit
- [ ] `[Pending Live QA]` Two-device testing (Desktop Chrome + Android Chrome across Wi-Fi and mobile data)
- [ ] `[Pending Env Config]` Add TURN credentials in Vercel Environment Variables for strict NATs and Maximum Privacy Mode
