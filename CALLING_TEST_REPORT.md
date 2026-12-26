# GhostChat Calling Test Report

> **Important QA Honesty Notice**: Automated browser execution was not available in this build environment because Chrome remote debugging (`DevToolsActivePort`) is disabled locally. Therefore, **TypeScript compilation, production bundling, code-path audits, and cryptographic helper unit checks** are marked **Verified (Automated)**, while real two-device/multi-browser media & network tests are honestly marked **Pending Live QA** until executed on real browsers/devices.

## 20-Scenario Test Matrix

| # | Test Scenario | Status | Notes |
| --- | --- | --- | --- |
| 1 | Audio call from User A to User B | Pending Live QA | Real `getUserMedia({ audio })` + `RTCPeerConnection` implemented |
| 2 | Video call from User A to User B | Pending Live QA | Real `getUserMedia({ audio, video })` + remote/local `<video>` implemented |
| 3 | User B accepts incoming call | Pending Live QA | `IncomingCallModal` → `call:accepted` → offer/answer negotiation |
| 4 | User B rejects incoming call | Pending Live QA | Sends `call:rejected`, stops ringtone, keeps chat open |
| 5 | User A cancels outgoing call | Pending Live QA | Sends `call:cancelled`, stops tracks & ringtone, keeps chat open |
| 6 | Microphone mute / unmute | Pending Live QA | Toggles `track.enabled` + sends encrypted `call:media-state` |
| 7 | Camera on / off | Pending Live QA | Toggles video `track.enabled` + shows placeholder + syncs `call:media-state` |
| 8 | Front / back camera switch (mobile) | Pending Live QA | Uses `facingMode: { exact }` + `RTCRtpSender.replaceTrack()` |
| 9 | Poor internet connection | Pending Live QA | `getStats()` polls every 2s; lowers max bitrate from 1.2 Mbps to 350 kbps |
| 10 | Internet disconnection during call | Pending Live QA | `disconnected` triggers ICE restart after 1.8s + `online` listener recovery |
| 11 | User closes browser during call | Pending Live QA | `pagehide` fires `call:ended` + stops all tracks |
| 12 | User leaves chat room during call | Verified (Code) / Pending Live QA | `handleConfirmLeave` calls `forceTerminateForRoomExit()` before `leaveSession()` |
| 13 | Third participant attempts to join call | Verified (Code) / Pending Live QA | `startCall` requires `peerCount === 1`; incoming calls reject when `peerCount > 1` |
| 14 | Microphone permission denied | Pending Live QA | Catches `NotAllowedError`, shows clear message, never notifies remote |
| 15 | Camera permission denied | Pending Live QA | Catches `NotAllowedError`, shows clear message, cleanly aborts |
| 16 | TURN relay connection | Pending Env Config | `api/turn-credentials.ts` ready for coturn / Cloudflare / Metered env vars |
| 17 | Maximum Privacy Mode (relay-only) | Verified (Code) / Pending Live QA | Enforces `iceTransportPolicy: 'relay'`, drops non-relay candidates, fails closed without TURN |
| 18 | Signaling logs free of SDP/ICE | Verified (Automated) | Recursive scan confirmed **0** `console.*` calls in `src/` and `api/` |
| 19 | Media never sent to backend | Verified (Code) | Backend only serves `GET /api/turn-credentials` JSON; media uses WebRTC |
| 20 | All tracks released after call end | Verified (Code) / Pending Live QA | `stopAllTracks()` + `pc.close()` executed in every terminal path and unmount |

## Automated Checks Completed

- `npm run build` (`tsc -b && vite build`): verified cleanly after integration.
- Cryptographic DTLS binding checks (`extractDtlsFingerprint`, `computeCallAuthTag`, `verifyCallAuthTag`, `computeCallSafetyCode`): verified via Node Web Crypto script.
- `console.*` scan across `src/` and `api/`: 0 matches.

## Browser Compatibility Notes

| Browser | Audio / Video | Device Selection | Speaker Output (`setSinkId`) | Notes |
| --- | --- | --- | --- | --- |
| Chrome (Desktop) | Supported | Supported | Supported | Full support |
| Edge (Desktop) | Supported | Supported | Supported | Full support |
| Firefox (Desktop) | Supported | Supported | Limited / behind flag | Speaker selector hidden gracefully when `setSinkId` unavailable |
| Safari (macOS) | Supported | Supported | Not supported | Speaker selector hidden gracefully; HTTPS required |
| Android Chrome | Supported | Supported | Partial | Front/back camera switching supported via `facingMode` |
| iOS Safari | Supported | Limited | Not supported | HTTPS required; `playsInline` set on `<video>`/`<audio>`; user gesture required for ringtone |

## Live Verification Checklist (Run After Deploying + Configuring TURN)

1. Open two independent browsers/devices on `https://ghostchat-gamma.vercel.app/`.
2. Create a room on Device A, open invite link on Device B.
3. Verify messaging still works instantly with zero unwanted system notices.
4. Test Audio Call (accept, mute, minimize & text while talking, end call — chat remains open).
5. Test Video Call (accept, camera toggle, drag local PiP, switch camera on mobile, end call).
6. Verify DTLS safety code (`XXXX · XXXX`) matches on both devices.
7. Enable **Maximum Privacy Mode** with TURN configured; inspect `chrome://webrtc-internals` to confirm only `relay` candidates are selected.
8. Leave room during active call; verify browser mic/camera indicator disappears immediately on both devices.
