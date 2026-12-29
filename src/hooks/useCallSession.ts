import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room } from 'trystero';
import type {
  CallSignalPayload,
  CallStatsSnapshot,
  CallType,
  CallState,
  CandidateRouteType,
  IceCredentialsResponse,
  MediaDeviceOption,
  NetworkQuality,
  RemoteMediaState,
} from '../types/call';
import type { Participant, SessionInfo } from '../types/chat';
import { deriveTrysteroCallCredentials, generateId } from '../lib/crypto';
import { startRingtone, type RingtoneController } from '../lib/ringtone';
import { buildTrysteroIceOptions, fetchIceCredentials } from '../services/iceConfig';

const TRYSTERO_APP_ID = 'ghostchat-gamma-calls-v1';
const VERIFIED_NOSTR_RELAYS = [
  'wss://relay.nostr.net',
  'wss://nostr-01.yakihonne.com',
  'wss://relay.snort.social',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://yabu.me',
  'wss://relay.ditto.pub',
];
const INVITE_FRESHNESS_MS = 45_000;
const RING_TIMEOUT_MS = 40_000;
const CONNECT_TIMEOUT_MS = 30_000;
const TERMINAL_RESET_DELAY_MS = 2400;
const MAX_SEEN_SEQS = 512;
const STATS_POLL_INTERVAL_MS = 2000;
const PRIVACY_MODE_STORAGE_KEY = 'ghostchat-max-privacy-calls';

const EMPTY_STATS: CallStatsSnapshot = {
  quality: 'unknown',
  route: 'unknown',
  rttMs: null,
  packetLossPct: null,
  bitrateKbps: null,
  audioOnlyFallbackActive: false,
};

function devLog(stage: string, detail?: string): void {
  if (import.meta.env.DEV) {
    // Safe non-sensitive diagnostics only (never log keys, passwords, SDP, ICE, or messages)
    const msg = detail ? `[GhostChat Call] ${stage}: ${detail}` : `[GhostChat Call] ${stage}`;
    globalThis.console?.info(msg);
  }
}

function readInitialPrivacyMode(): boolean {
  try {
    return localStorage.getItem(PRIVACY_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getUserFriendlyMediaError(error: unknown, callType: CallType): string {
  const err = error as { name?: string };
  if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
    return callType === 'video'
      ? 'Camera or microphone permission was denied. Allow access in browser settings to place a video call.'
      : 'Microphone permission was denied. Allow microphone access in browser settings to place a call.';
  }
  if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
    return callType === 'video'
      ? 'No camera or microphone was detected on this device.'
      : 'No microphone was detected on this device.';
  }
  if (err?.name === 'NotReadableError' || err?.name === 'TrackStartError') {
    return 'Your camera or microphone is already in use by another application.';
  }
  if (err?.name === 'OverconstrainedError') {
    return 'Requested camera/microphone settings are unavailable on this device.';
  }
  return 'Could not access your media devices.';
}

function computeNetworkQuality(
  rttMs: number | null,
  packetLossPct: number | null
): NetworkQuality {
  if (rttMs === null && packetLossPct === null) return 'unknown';
  const rtt = rttMs ?? 0;
  const loss = packetLossPct ?? 0;
  if (rtt < 120 && loss < 1.5) return 'excellent';
  if (rtt < 240 && loss < 4) return 'good';
  if (rtt < 400 && loss < 8) return 'fair';
  return 'poor';
}

interface IncomingCallInfo {
  callId: string;
  callerId: string;
  callerName: string;
  callerInitials: string;
  callerAvatarColor: string;
  callType: CallType;
}

interface UseCallSessionOptions {
  session: SessionInfo | null;
  self: Participant | null;
  peer: Participant | null;
  peerCount: number;
  sendSignal: (signal: CallSignalPayload) => Promise<void>;
  onNotify: (message: string, tone?: 'default' | 'success' | 'warning' | 'danger') => void;
}

export function useCallSession({
  session,
  self,
  peer,
  peerCount,
  sendSignal,
  onNotify,
}: UseCallSessionOptions) {
  const [callState, setCallState] = useState<CallState>('IDLE');
  const [callType, setCallType] = useState<CallType>('audio');
  const [callId, setCallId] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [remoteMedia, setRemoteMedia] = useState<RemoteMediaState>({
    audioMuted: false,
    videoMuted: false,
  });
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [stats, setStats] = useState<CallStatsSnapshot>(EMPTY_STATS);
  const [dtlsVerified, setDtlsVerified] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceOption[]>([]);
  const [selectedAudioIn, setSelectedAudioIn] = useState('');
  const [selectedVideoIn, setSelectedVideoIn] = useState('');
  const [selectedAudioOut, setSelectedAudioOut] = useState('');
  const [iceInfo, setIceInfo] = useState<IceCredentialsResponse | null>(null);
  const [maximumPrivacyMode, setMaximumPrivacyModeState] = useState<boolean>(
    readInitialPrivacyMode
  );

  // Refs for race-free async callbacks
  const sessionRef = useRef<SessionInfo | null>(session);
  const selfRef = useRef<Participant | null>(self);
  const peerRef = useRef<Participant | null>(peer);
  const peerCountRef = useRef(peerCount);
  const sendSignalRef = useRef(sendSignal);
  const callStateRef = useRef<CallState>('IDLE');
  const callIdRef = useRef<string | null>(null);
  const callTypeRef = useRef<CallType>('audio');
  const activePeerIdRef = useRef<string | null>(null);
  const trysteroRoomRef = useRef<Room | null>(null);
  const leavingRoomPromiseRef = useRef<Promise<void> | null>(null);
  const streamSentToPeersRef = useRef<Set<string>>(new Set());
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const cleanupRemoteListenersRef = useRef<(() => void) | null>(null);
  const remotePeerKeyRef = useRef<string | null>(null);
  const seqOutRef = useRef(0);
  const seenSeqsBySenderRef = useRef<Map<string, { set: Set<number>; order: number[] }>>(
    new Map()
  );
  const ringTimerRef = useRef<number | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const statsIntervalRef = useRef<number | null>(null);
  const ringtoneRef = useRef<RingtoneController | null>(null);
  const prevBytesRef = useRef<{ bytes: number; ts: number } | null>(null);
  const prevPacketsRef = useRef<{ lost: number; received: number } | null>(null);
  const maxPrivacyRef = useRef(maximumPrivacyMode);
  const audioMutedRef = useRef(false);
  const videoMutedRef = useRef(false);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const callGenRef = useRef(0);

  sessionRef.current = session;
  selfRef.current = self;
  peerRef.current = peer;
  peerCountRef.current = peerCount;
  sendSignalRef.current = sendSignal;
  callStateRef.current = callState;
  callIdRef.current = callId;
  callTypeRef.current = callType;
  maxPrivacyRef.current = maximumPrivacyMode;
  audioMutedRef.current = audioMuted;
  videoMutedRef.current = videoMuted;
  facingModeRef.current = facingMode;

  const setMaximumPrivacyMode = useCallback(
    (enabled: boolean) => {
      setMaximumPrivacyModeState(enabled);
      try {
        localStorage.setItem(PRIVACY_MODE_STORAGE_KEY, enabled ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (enabled && iceInfo && !iceInfo.turnConfigured) {
        onNotify(
          'Maximum Privacy Mode requires a TURN server configured on Vercel.',
          'warning'
        );
      }
    },
    [iceInfo, onNotify]
  );

  // Pre-fetch short-lived TURN credentials and warm Trystero module once inside a room
  useEffect(() => {
    if (!session) return;
    let active = true;
    void import('trystero').catch(() => undefined);
    void fetchIceCredentials().then((creds) => {
      if (active) {
        setIceInfo(creds);
        devLog('ice-config-loaded', creds.turnConfigured ? creds.provider : 'stun-only');
      }
    });
    return () => {
      active = false;
    };
  }, [session]);

  const stopRingtone = useCallback(() => {
    ringtoneRef.current?.stop();
    ringtoneRef.current = null;
  }, []);

  const clearTimers = useCallback(() => {
    if (ringTimerRef.current !== null) {
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (statsIntervalRef.current !== null) {
      window.clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
  }, []);

  const stopAllTracks = useCallback(() => {
    cleanupRemoteListenersRef.current?.();
    cleanupRemoteListenersRef.current = null;
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      remoteStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
  }, []);

  const leaveTrysteroRoom = useCallback(() => {
    const room = trysteroRoomRef.current;
    trysteroRoomRef.current = null;
    remotePeerKeyRef.current = null;
    streamSentToPeersRef.current.clear();
    prevBytesRef.current = null;
    prevPacketsRef.current = null;
    cleanupRemoteListenersRef.current?.();
    cleanupRemoteListenersRef.current = null;

    if (room) {
      if (localStreamRef.current) {
        try {
          room.removeStream(localStreamRef.current);
        } catch {
          // Ignore if already torn down
        }
      }
      const leaving = room.leave().catch(() => undefined);
      leavingRoomPromiseRef.current = leaving;
      void leaving.finally(() => {
        if (leavingRoomPromiseRef.current === leaving) {
          leavingRoomPromiseRef.current = null;
        }
      });
      devLog('trystero-room-left');
    }
  }, []);

  const resetToIdle = useCallback(() => {
    callGenRef.current += 1;
    clearTimers();
    stopRingtone();
    leaveTrysteroRoom();
    stopAllTracks();
    activePeerIdRef.current = null;
    setCallId(null);
    setIncomingCall(null);
    setStatusMessage(null);
    setAudioMuted(false);
    setVideoMuted(false);
    setRemoteMedia({ audioMuted: false, videoMuted: false });
    setCallStartedAt(null);
    setElapsedMs(0);
    setStats(EMPTY_STATS);
    setDtlsVerified(false);
    setMinimized(false);
    setCallState('IDLE');
  }, [clearTimers, leaveTrysteroRoom, stopAllTracks, stopRingtone]);

  const finishCall = useCallback(
    (
      terminalState: 'REJECTED' | 'BUSY' | 'FAILED' | 'ENDED',
      reason?: string,
      notifyRemote = false
    ) => {
      const currentCallId = callIdRef.current;
      const currentSession = sessionRef.current;
      const currentSelf = selfRef.current;

      devLog('call-finished', `${terminalState}${reason ? ` (${reason})` : ''}`);

      if (notifyRemote && currentCallId && currentSession && currentSelf) {
        seqOutRef.current += 1;
        void sendSignalRef.current({
          event: 'call:ended',
          callId: currentCallId,
          roomId: currentSession.roomId,
          senderId: currentSelf.id,
          seq: seqOutRef.current,
          sentAt: Date.now(),
          reason,
        });
      }

      callGenRef.current += 1;
      clearTimers();
      stopRingtone();
      leaveTrysteroRoom();
      stopAllTracks();
      activePeerIdRef.current = null;
      setIncomingCall(null);
      setStatusMessage(reason ?? null);
      setCallStartedAt(null);
      setMinimized(false);
      setDtlsVerified(false);
      setCallState(terminalState);

      resetTimerRef.current = window.setTimeout(() => {
        resetToIdle();
      }, TERMINAL_RESET_DELAY_MS);
    },
    [clearTimers, leaveTrysteroRoom, resetToIdle, stopAllTracks, stopRingtone]
  );

  const emitSignal = useCallback(
    async (
      event:
        | {
            event: 'call:ringing' | 'call:cancelled' | 'call:busy' | 'call:timeout';
            callId: string;
          }
        | { event: 'call:accepted'; callId: string; callType: CallType }
        | { event: 'call:rejected'; callId: string; reason?: string }
        | { event: 'call:ended'; callId: string; reason?: string }
        | {
            event: 'call:request';
            callId: string;
            callerName: string;
            callerInitials: string;
            callerAvatarColor: string;
            callType: CallType;
          }
        | {
            event: 'call:media-state';
            callId: string;
            audioMuted: boolean;
            videoMuted: boolean;
          }
    ) => {
      const currentSession = sessionRef.current;
      const currentSelf = selfRef.current;
      if (!currentSession || !currentSelf) return;
      seqOutRef.current += 1;
      await sendSignalRef.current({
        ...event,
        roomId: currentSession.roomId,
        senderId: currentSelf.id,
        seq: seqOutRef.current,
        sentAt: Date.now(),
      } as CallSignalPayload);
    },
    []
  );

  const markSeqSeen = useCallback((senderId: string, seq: number): boolean => {
    let bucket = seenSeqsBySenderRef.current.get(senderId);
    if (!bucket) {
      bucket = { set: new Set<number>(), order: [] };
      seenSeqsBySenderRef.current.set(senderId, bucket);
    }
    if (bucket.set.has(seq)) return false;
    bucket.set.add(seq);
    bucket.order.push(seq);
    if (bucket.order.length > MAX_SEEN_SEQS) {
      const oldest = bucket.order.shift();
      if (oldest !== undefined) bucket.set.delete(oldest);
    }
    return true;
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const mapped: MediaDeviceOption[] = list
        .filter(
          (d): d is MediaDeviceInfo & { kind: MediaDeviceOption['kind'] } =>
            d.kind === 'audioinput' || d.kind === 'audiooutput' || d.kind === 'videoinput'
        )
        .map((d, idx) => ({
          deviceId: d.deviceId,
          kind: d.kind,
          label:
            d.label ||
            (d.kind === 'audioinput'
              ? `Microphone ${idx + 1}`
              : d.kind === 'videoinput'
                ? `Camera ${idx + 1}`
                : `Speaker ${idx + 1}`),
        }));
      setDevices(mapped);
    } catch {
      // Ignore enumeration errors
    }
  }, []);

  // Call duration timer while connected
  useEffect(() => {
    if (!callStartedAt || (callState !== 'CONNECTED' && callState !== 'RECONNECTING')) {
      return;
    }
    setElapsedMs(Date.now() - callStartedAt);
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - callStartedAt);
    }, 1000);
    return () => window.clearInterval(id);
  }, [callStartedAt, callState]);

  const startStatsMonitor = useCallback((room: Room) => {
    if (statsIntervalRef.current !== null) {
      window.clearInterval(statsIntervalRef.current);
    }

    statsIntervalRef.current = window.setInterval(() => {
      if (trysteroRoomRef.current !== room) return;
      const peers = room.getPeers();
      const peerKey = remotePeerKeyRef.current ?? Object.keys(peers)[0];
      const pc = peerKey ? peers[peerKey]?.connection : null;
      if (!pc || pc.connectionState === 'closed') return;

      void pc
        .getStats()
        .then((report) => {
          let rttMs: number | null = null;
          let route: CandidateRouteType = 'unknown';
          let localCandId: string | null = null;
          let inboundBytes = 0;
          let packetsLost = 0;
          let packetsReceived = 0;
          let ts = Date.now();

          report.forEach((entry) => {
            if (entry.type === 'candidate-pair') {
              const pair = entry as RTCIceCandidatePairStats & { nominated?: boolean };
              if (pair.state === 'succeeded' && (pair.nominated || !localCandId)) {
                localCandId = pair.localCandidateId;
                if (typeof pair.currentRoundTripTime === 'number') {
                  rttMs = Math.round(pair.currentRoundTripTime * 1000);
                }
              }
            } else if (entry.type === 'inbound-rtp') {
              const inbound = entry as RTCInboundRtpStreamStats;
              inboundBytes += inbound.bytesReceived ?? 0;
              packetsLost += inbound.packetsLost ?? 0;
              packetsReceived += inbound.packetsReceived ?? 0;
              ts = inbound.timestamp || ts;
            }
          });

          if (localCandId) {
            const localCand = report.get(localCandId) as
              | { candidateType?: CandidateRouteType }
              | undefined;
            if (localCand?.candidateType) {
              route = localCand.candidateType;
            }
          }

          let bitrateKbps: number | null = null;
          if (prevBytesRef.current && ts > prevBytesRef.current.ts) {
            const deltaBytes = inboundBytes - prevBytesRef.current.bytes;
            const deltaSec = (ts - prevBytesRef.current.ts) / 1000;
            if (deltaBytes >= 0 && deltaSec > 0) {
              bitrateKbps = Math.round((deltaBytes * 8) / deltaSec / 1000);
            }
          }
          prevBytesRef.current = { bytes: inboundBytes, ts };

          let packetLossPct: number | null = null;
          if (prevPacketsRef.current) {
            const dLost = packetsLost - prevPacketsRef.current.lost;
            const dRecv = packetsReceived - prevPacketsRef.current.received;
            const total = dLost + dRecv;
            if (total > 0 && dLost >= 0) {
              packetLossPct = Math.round((dLost / total) * 1000) / 10;
            }
          }
          prevPacketsRef.current = { lost: packetsLost, received: packetsReceived };

          setStats({
            quality: computeNetworkQuality(rttMs, packetLossPct),
            route,
            rttMs,
            packetLossPct,
            bitrateKbps,
            audioOnlyFallbackActive: false,
          });
        })
        .catch(() => undefined);
    }, STATS_POLL_INTERVAL_MS);
  }, []);

  const acquireLocalMedia = useCallback(
    async (
      requestedType: CallType,
      facing: 'user' | 'environment' = 'user',
      audioDeviceId?: string,
      videoDeviceId?: string
    ): Promise<MediaStream> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser does not support WebRTC media capture.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(audioDeviceId ? { deviceId: { exact: audioDeviceId } } : {}),
        },
        video:
          requestedType === 'video'
            ? {
                width: { ideal: 1280, max: 1280 },
                height: { ideal: 720, max: 720 },
                frameRate: { ideal: 30, max: 30 },
                ...(videoDeviceId
                  ? { deviceId: { exact: videoDeviceId } }
                  : { facingMode: { ideal: facing } }),
              }
            : false,
      });

      void refreshDevices();
      return stream;
    },
    [refreshDevices]
  );

  /**
   * Joins the deterministic HKDF-derived Trystero room and attaches local/remote
   * media streams using Trystero's documented APIs:
   * onUserJoin, addStream, onPeerStream, removeStream, replaceTrack, onError.
   */
  const joinTrysteroCallRoom = useCallback(
    async (activeCallId: string, activeType: CallType, stream: MediaStream) => {
      const currentSession = sessionRef.current;
      if (!currentSession) return;

      const myGen = callGenRef.current;
      leaveTrysteroRoom();

      // Ensure any prior room.leave() completes before calling joinRoom()
      if (leavingRoomPromiseRef.current) {
        await leavingRoomPromiseRef.current;
        if (callGenRef.current !== myGen) return;
      }

      const creds = await fetchIceCredentials();
      if (callGenRef.current !== myGen) return;
      setIceInfo(creds);

      const { turnConfig, rtcConfig } = buildTrysteroIceOptions(
        creds,
        maxPrivacyRef.current
      );

      // Derive isolated Trystero room ID + password via HKDF-SHA256
      const { callRoomId, callPassword } = await deriveTrysteroCallCredentials(
        currentSession.roomId,
        currentSession.keyString,
        activeCallId
      );
      if (callGenRef.current !== myGen) return;

      devLog('trystero-joining', activeType);

      const { joinRoom } = await import('trystero');
      if (callGenRef.current !== myGen) return;

      setStatusMessage('Finding peer…');

      const room = joinRoom(
        {
          appId: TRYSTERO_APP_ID,
          password: callPassword,
          maxUsers: 2,
          relayConfig: {
            urls: VERIFIED_NOSTR_RELAYS,
            redundancy: 5,
          },
          ...(turnConfig.length > 0 ? { turnConfig } : {}),
          rtcConfig,
        },
        callRoomId
      );
      trysteroRoomRef.current = room;

      connectTimerRef.current = window.setTimeout(() => {
        if (
          callGenRef.current === myGen &&
          trysteroRoomRef.current === room &&
          callStateRef.current !== 'CONNECTED'
        ) {
          const peerJoined = Boolean(remotePeerKeyRef.current);
          devLog(
            'connect-timeout',
            `${peerJoined ? 'ice-failed' : 'relay-discovery-timeout'}:${creds.turnConfigured ? 'turn' : 'stun-only'}`
          );
          finishCall(
            'FAILED',
            !peerJoined
              ? 'Could not reach peer on call relay. Check internet and retry.'
              : creds.turnConfigured
                ? 'Could not establish call media stream via TURN.'
                : 'Peer found, but direct connection was blocked by network/mobile carrier. Add TURN in Vercel.',
            true
          );
        }
      }, CONNECT_TIMEOUT_MS);

      const pushStreamToPeer = (peerId: string) => {
        if (streamSentToPeersRef.current.has(peerId)) return;
        const activeStream = localStreamRef.current;
        if (!activeStream || trysteroRoomRef.current !== room) return;
        streamSentToPeersRef.current.add(peerId);
        devLog('trystero-add-stream', activeType);
        void room
          .addStream(activeStream, {
            target: peerId,
            metadata: { callType: activeType },
          })
          .catch(() => {
            streamSentToPeersRef.current.delete(peerId);
          });
      };

      const handlePeerReady = (peerId: string) => {
        if (callGenRef.current !== myGen || trysteroRoomRef.current !== room) return;
        remotePeerKeyRef.current = peerId;
        setStatusMessage('Establishing encrypted media…');
        devLog('trystero-peer-joined');
        pushStreamToPeer(peerId);
        startStatsMonitor(room);
      };

      room.onUserJoin(({ peerId }) => {
        handlePeerReady(peerId);
      });

      room.onPeerJoin(({ peerId }) => {
        handlePeerReady(peerId);
      });

      room.onUserLeave(({ peerId }) => {
        if (callGenRef.current !== myGen || trysteroRoomRef.current !== room) return;
        streamSentToPeersRef.current.delete(peerId);
        devLog('trystero-user-left');
        if (callStateRef.current === 'CONNECTED') {
          setCallState('RECONNECTING');
          setStatusMessage('Reconnecting…');
        }
      });

      room.onPeerStream(
        (incomingStream, { peerId }) => {
          if (callGenRef.current !== myGen || trysteroRoomRef.current !== room) return;
          remotePeerKeyRef.current = peerId;
          devLog('trystero-peer-stream-received');

          if (connectTimerRef.current !== null) {
            window.clearTimeout(connectTimerRef.current);
            connectTimerRef.current = null;
          }

          cleanupRemoteListenersRef.current?.();
          const syncRemoteStream = () => {
            if (callGenRef.current !== myGen) return;
            setRemoteStream(new MediaStream(incomingStream.getTracks()));
          };
          incomingStream.addEventListener('addtrack', syncRemoteStream);
          incomingStream.addEventListener('removetrack', syncRemoteStream);
          cleanupRemoteListenersRef.current = () => {
            incomingStream.removeEventListener('addtrack', syncRemoteStream);
            incomingStream.removeEventListener('removetrack', syncRemoteStream);
          };

          remoteStreamRef.current = incomingStream;
          syncRemoteStream();
          setDtlsVerified(true);
          setCallState('CONNECTED');
          setStatusMessage(null);
          setCallStartedAt((prev) => prev ?? Date.now());
          startStatsMonitor(room);

          // Ensure our own stream is attached if onPeerStream beat onUserJoin
          pushStreamToPeer(peerId);
        },
        { replay: true }
      );

      room.onError((error) => {
        if (callGenRef.current !== myGen || trysteroRoomRef.current !== room) return;
        devLog('trystero-error', error.code);
        if (error.code === 'room-full') {
          finishCall('BUSY', 'Call room is full', false);
        } else if (error.code === 'peer-connect-failed') {
          finishCall(
            'FAILED',
            error.turnConfigured
              ? 'Could not connect peer media stream.'
              : 'Connection failed. Networks may require a TURN server.',
            true
          );
        } else if (error.code === 'relay-failed') {
          if (callStateRef.current === 'CONNECTED') {
            setCallState('RECONNECTING');
            setStatusMessage('Reconnecting…');
          } else {
            onNotify('Signaling relay unreachable. Check your internet connection.', 'warning');
          }
        } else if (error.code === 'decrypt-failed') {
          finishCall('FAILED', 'Call security check failed.', true);
        }
      });

      // Fallback in case a peer was already present before listener registration
      const existingPeers = Object.keys(room.getPeers());
      existingPeers.forEach(pushStreamToPeer);
      if (stream.getTracks().length > 0 && existingPeers.length > 0) {
        startStatsMonitor(room);
      }
    },
    [finishCall, leaveTrysteroRoom, onNotify, startStatsMonitor]
  );

  // --- User Actions ---

  const startCall = useCallback(
    async (requestedType: CallType) => {
      const currentSession = sessionRef.current;
      const currentSelf = selfRef.current;
      const currentPeer = peerRef.current;

      if (!currentSession || !currentSelf) return;
      if (callStateRef.current !== 'IDLE') return;

      if (currentSession.demoMode) {
        onNotify('Calls require a real second participant connected to this room.', 'warning');
        return;
      }

      if (!currentPeer || peerCountRef.current !== 1 || !currentPeer.online) {
        onNotify(
          peerCountRef.current > 1
            ? 'Calls are strictly limited to two participants in a room.'
            : 'Wait until the other participant is online to place a call.',
          'warning'
        );
        return;
      }

      if (maxPrivacyRef.current) {
        const creds = await fetchIceCredentials();
        setIceInfo(creds);
        if (!creds.turnConfigured) {
          onNotify(
            'Maximum Privacy Mode requires a TURN server configured in Vercel.',
            'danger'
          );
          return;
        }
      }

      let stream: MediaStream;
      try {
        stream = await acquireLocalMedia(requestedType, facingModeRef.current);
      } catch (error) {
        onNotify(getUserFriendlyMediaError(error, requestedType), 'danger');
        return;
      }

      const newCallId = generateId('call');
      callGenRef.current += 1;
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCallId(newCallId);
      callIdRef.current = newCallId;
      setCallType(requestedType);
      callTypeRef.current = requestedType;
      setAudioMuted(false);
      setVideoMuted(false);
      setRemoteMedia({ audioMuted: false, videoMuted: false });
      setStatusMessage('Calling…');
      setMinimized(false);
      activePeerIdRef.current = currentPeer.id;
      setCallState('OUTGOING');

      devLog('call-outgoing', requestedType);
      ringtoneRef.current = startRingtone('outgoing');

      ringTimerRef.current = window.setTimeout(() => {
        if (
          callIdRef.current === newCallId &&
          (callStateRef.current === 'OUTGOING' || callStateRef.current === 'RINGING')
        ) {
          void emitSignal({ event: 'call:timeout', callId: newCallId });
          finishCall('ENDED', 'No answer', false);
        }
      }, RING_TIMEOUT_MS);

      await emitSignal({
        event: 'call:request',
        callId: newCallId,
        callerName: currentSelf.name,
        callerInitials: currentSelf.initials,
        callerAvatarColor: currentSelf.avatarColor,
        callType: requestedType,
      });
    },
    [acquireLocalMedia, emitSignal, finishCall, onNotify]
  );

  const acceptIncomingCall = useCallback(async () => {
    const incoming = incomingCall;
    if (!incoming || callStateRef.current !== 'INCOMING') return;

    if (maxPrivacyRef.current) {
      const creds = await fetchIceCredentials();
      setIceInfo(creds);
      if (!creds.turnConfigured) {
        onNotify(
          'Maximum Privacy Mode requires a TURN server. Call cannot connect safely.',
          'danger'
        );
        await emitSignal({
          event: 'call:rejected',
          callId: incoming.callId,
          reason: 'TURN unavailable for privacy mode',
        });
        finishCall('FAILED', 'TURN server required for Maximum Privacy Mode', false);
        return;
      }
    }

    stopRingtone();
    clearTimers();

    let stream: MediaStream;
    try {
      stream = await acquireLocalMedia(incoming.callType, facingModeRef.current);
    } catch (error) {
      onNotify(getUserFriendlyMediaError(error, incoming.callType), 'danger');
      await emitSignal({
        event: 'call:rejected',
        callId: incoming.callId,
        reason: 'Permission denied',
      });
      finishCall('REJECTED', 'Media permission denied', false);
      return;
    }

    callGenRef.current += 1;
    localStreamRef.current = stream;
    setLocalStream(stream);
    setCallType(incoming.callType);
    callTypeRef.current = incoming.callType;
    setCallId(incoming.callId);
    callIdRef.current = incoming.callId;
    setAudioMuted(false);
    setVideoMuted(false);
    setRemoteMedia({ audioMuted: false, videoMuted: false });
    activePeerIdRef.current = incoming.callerId;
    setIncomingCall(null);
    setStatusMessage('Connecting…');
    setCallState('CONNECTING');

    devLog('call-accepted', incoming.callType);

    try {
      await emitSignal({
        event: 'call:accepted',
        callId: incoming.callId,
        callType: incoming.callType,
      });
      await joinTrysteroCallRoom(incoming.callId, incoming.callType, stream);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to join call room';
      onNotify(message, 'danger');
      finishCall('FAILED', message, true);
    }
  }, [
    acquireLocalMedia,
    clearTimers,
    emitSignal,
    finishCall,
    incomingCall,
    joinTrysteroCallRoom,
    onNotify,
    stopRingtone,
  ]);

  const rejectIncomingCall = useCallback(() => {
    const incoming = incomingCall;
    if (!incoming) return;
    void emitSignal({
      event: 'call:rejected',
      callId: incoming.callId,
      reason: 'Call declined',
    });
    finishCall('REJECTED', 'Call declined', false);
  }, [emitSignal, finishCall, incomingCall]);

  const endOrCancelCall = useCallback(() => {
    const currentCallId = callIdRef.current;
    const state = callStateRef.current;
    if (!currentCallId || state === 'IDLE') return;

    if (state === 'OUTGOING' || state === 'RINGING') {
      void emitSignal({ event: 'call:cancelled', callId: currentCallId });
      finishCall('ENDED', 'Call cancelled', false);
      return;
    }

    finishCall('ENDED', 'Call ended', true);
  }, [emitSignal, finishCall]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !audioMutedRef.current;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setAudioMuted(nextMuted);
    if (callIdRef.current) {
      void emitSignal({
        event: 'call:media-state',
        callId: callIdRef.current,
        audioMuted: nextMuted,
        videoMuted: videoMutedRef.current,
      });
    }
  }, [emitSignal]);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream || callTypeRef.current !== 'video') return;
    const nextMuted = !videoMutedRef.current;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setVideoMuted(nextMuted);
    if (callIdRef.current) {
      void emitSignal({
        event: 'call:media-state',
        callId: callIdRef.current,
        audioMuted: audioMutedRef.current,
        videoMuted: nextMuted,
      });
    }
  }, [emitSignal]);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const room = trysteroRoomRef.current;
    if (!stream || callTypeRef.current !== 'video') return;

    const oldTrack = stream.getVideoTracks()[0];
    if (!oldTrack) return;

    const nextFacing: 'user' | 'environment' =
      facingModeRef.current === 'user' ? 'environment' : 'user';

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { exact: nextFacing },
          width: { ideal: 1280, max: 1280 },
          height: { ideal: 720, max: 720 },
        },
        audio: false,
      });
      const newTrack = nextStream.getVideoTracks()[0];
      if (!newTrack) return;
      newTrack.enabled = !videoMutedRef.current;

      if (room) {
        await room.replaceTrack(oldTrack, newTrack);
      }

      oldTrack.stop();
      stream.removeTrack(oldTrack);
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacingMode(nextFacing);
      devLog('camera-switched', nextFacing);
    } catch {
      onNotify('Camera switching is not available on this device.', 'warning');
    }
  }, [onNotify]);

  const selectDevice = useCallback(
    async (kind: 'audioinput' | 'videoinput' | 'audiooutput', deviceId: string) => {
      if (kind === 'audiooutput') {
        setSelectedAudioOut(deviceId);
        return;
      }

      const stream = localStreamRef.current;
      const room = trysteroRoomRef.current;
      if (!stream) return;

      const oldTrack =
        kind === 'audioinput' ? stream.getAudioTracks()[0] : stream.getVideoTracks()[0];
      if (!oldTrack) return;

      try {
        const nextStream = await navigator.mediaDevices.getUserMedia(
          kind === 'audioinput'
            ? {
                audio: {
                  deviceId: { exact: deviceId },
                  echoCancellation: true,
                  noiseSuppression: true,
                },
                video: false,
              }
            : {
                video: {
                  deviceId: { exact: deviceId },
                  width: { ideal: 1280, max: 1280 },
                  height: { ideal: 720, max: 720 },
                },
                audio: false,
              }
        );

        const newTrack =
          kind === 'audioinput'
            ? nextStream.getAudioTracks()[0]
            : nextStream.getVideoTracks()[0];
        if (!newTrack) return;

        newTrack.enabled =
          kind === 'audioinput' ? !audioMutedRef.current : !videoMutedRef.current;

        if (room) {
          await room.replaceTrack(oldTrack, newTrack);
        }

        oldTrack.stop();
        stream.removeTrack(oldTrack);
        stream.addTrack(newTrack);
        setLocalStream(new MediaStream(stream.getTracks()));

        if (kind === 'audioinput') setSelectedAudioIn(deviceId);
        else setSelectedVideoIn(deviceId);
      } catch {
        onNotify('Could not switch to the selected device.', 'warning');
      }
    },
    [onNotify]
  );

  // Handles encrypted call invitation / lifecycle signals from GhostChat chat channel
  const handleCallSignal = useCallback(
    async (signal: CallSignalPayload) => {
      const currentSession = sessionRef.current;
      const currentSelf = selfRef.current;
      if (!currentSession || !currentSelf) return;

      if (signal.roomId !== currentSession.roomId) return;
      if (signal.senderId === currentSelf.id) return;
      if (!markSeqSeen(signal.senderId, signal.seq)) return;

      switch (signal.event) {
        case 'call:request': {
          if (Date.now() - signal.sentAt > INVITE_FRESHNESS_MS) return;

          if (callStateRef.current !== 'IDLE') {
            void emitSignal({ event: 'call:busy', callId: signal.callId });
            return;
          }

          if (peerCountRef.current > 1) {
            void emitSignal({
              event: 'call:rejected',
              callId: signal.callId,
              reason: 'Room has more than two participants',
            });
            return;
          }

          setIncomingCall({
            callId: signal.callId,
            callerId: signal.senderId,
            callerName: signal.callerName,
            callerInitials: signal.callerInitials,
            callerAvatarColor: signal.callerAvatarColor,
            callType: signal.callType,
          });
          setCallId(signal.callId);
          callIdRef.current = signal.callId;
          setCallType(signal.callType);
          callTypeRef.current = signal.callType;
          activePeerIdRef.current = signal.senderId;
          setMinimized(false);
          setCallState('INCOMING');

          devLog('call-incoming', signal.callType);
          ringtoneRef.current = startRingtone('incoming');
          void emitSignal({ event: 'call:ringing', callId: signal.callId });

          ringTimerRef.current = window.setTimeout(() => {
            if (callIdRef.current === signal.callId && callStateRef.current === 'INCOMING') {
              void emitSignal({ event: 'call:timeout', callId: signal.callId });
              finishCall('ENDED', 'Missed call', false);
            }
          }, RING_TIMEOUT_MS);
          break;
        }

        case 'call:ringing': {
          if (signal.callId !== callIdRef.current) return;
          if (callStateRef.current === 'OUTGOING') {
            setCallState('RINGING');
            setStatusMessage('Ringing…');
          }
          break;
        }

        case 'call:accepted': {
          if (signal.callId !== callIdRef.current) return;
          if (signal.senderId !== activePeerIdRef.current) return;
          if (callStateRef.current !== 'OUTGOING' && callStateRef.current !== 'RINGING') return;

          clearTimers();
          stopRingtone();
          setStatusMessage('Connecting…');
          setCallState('CONNECTING');

          const stream = localStreamRef.current;
          if (!stream) {
            finishCall('FAILED', 'Local media stream unavailable', true);
            return;
          }

          try {
            await joinTrysteroCallRoom(signal.callId, signal.callType, stream);
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to connect call';
            onNotify(message, 'danger');
            finishCall('FAILED', message, true);
          }
          break;
        }

        case 'call:rejected': {
          if (signal.callId !== callIdRef.current) return;
          finishCall('REJECTED', signal.reason || 'Call declined', false);
          break;
        }

        case 'call:cancelled': {
          if (signal.callId !== callIdRef.current) return;
          finishCall('ENDED', 'Call cancelled', false);
          break;
        }

        case 'call:busy': {
          if (signal.callId !== callIdRef.current) return;
          finishCall('BUSY', 'Participant is busy', false);
          break;
        }

        case 'call:timeout': {
          if (signal.callId !== callIdRef.current) return;
          finishCall('ENDED', 'No answer', false);
          break;
        }

        case 'call:media-state': {
          if (signal.callId !== callIdRef.current) return;
          setRemoteMedia({
            audioMuted: Boolean(signal.audioMuted),
            videoMuted: Boolean(signal.videoMuted),
          });
          break;
        }

        case 'call:ended': {
          if (signal.callId !== callIdRef.current) return;
          finishCall('ENDED', signal.reason || 'Call ended', false);
          break;
        }
      }
    },
    [
      clearTimers,
      emitSignal,
      finishCall,
      joinTrysteroCallRoom,
      markSeqSeen,
      onNotify,
      stopRingtone,
    ]
  );

  const forceTerminateForRoomExit = useCallback(() => {
    const currentCallId = callIdRef.current;
    if (currentCallId && callStateRef.current !== 'IDLE') {
      void emitSignal({
        event: 'call:ended',
        callId: currentCallId,
        reason: 'Participant left room',
      });
    }
    resetToIdle();
    seenSeqsBySenderRef.current.clear();
  }, [emitSignal, resetToIdle]);

  useEffect(() => {
    if (!session && callStateRef.current !== 'IDLE') {
      resetToIdle();
    }
  }, [resetToIdle, session]);

  useEffect(() => {
    const handlePageHide = () => {
      forceTerminateForRoomExit();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      clearTimers();
      stopRingtone();
      leaveTrysteroRoom();
      stopAllTracks();
    };
  }, [clearTimers, forceTerminateForRoomExit, leaveTrysteroRoom, stopAllTracks, stopRingtone]);

  return {
    callState,
    callType,
    incomingCall,
    statusMessage,
    localStream,
    remoteStream,
    audioMuted,
    videoMuted,
    remoteMedia,
    facingMode,
    elapsedMs,
    stats,
    safetyCode: null as string | null,
    dtlsVerified,
    minimized,
    devices,
    selectedAudioIn,
    selectedVideoIn,
    selectedAudioOut,
    iceInfo,
    maximumPrivacyMode,
    setMinimized,
    setMaximumPrivacyMode,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endOrCancelCall,
    toggleMute,
    toggleVideo,
    switchCamera,
    selectDevice,
    handleCallSignal,
    forceTerminateForRoomExit,
  };
}
