import { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  computeCallAuthTag,
  computeCallSafetyCode,
  extractDtlsFingerprint,
  generateId,
  verifyCallAuthTag,
} from '../lib/crypto';
import { startRingtone, type RingtoneController } from '../lib/ringtone';
import { buildRtcConfiguration, fetchIceCredentials } from '../services/iceConfig';

const MAX_SDP_BYTES = 32_768;
const MAX_ICE_CANDIDATE_BYTES = 2_048;
const INVITE_FRESHNESS_MS = 45_000;
const RING_TIMEOUT_MS = 40_000;
const TERMINAL_RESET_DELAY_MS = 2400;
const ICE_RESTART_DELAY_MS = 2500;
const MAX_ICE_RESTARTS = 2;
const MAX_SEEN_SEQS = 512;
const STATS_POLL_INTERVAL_MS = 2000;
const INITIAL_VIDEO_MAX_BITRATE = 1_200_000;
const POOR_VIDEO_MAX_BITRATE = 350_000;
const PRIVACY_MODE_STORAGE_KEY = 'ghostchat-max-privacy-calls';

const EMPTY_STATS: CallStatsSnapshot = {
  quality: 'unknown',
  route: 'unknown',
  rttMs: null,
  packetLossPct: null,
  bitrateKbps: null,
  audioOnlyFallbackActive: false,
};

interface PreparedOffer {
  callId: string;
  sdp: string;
  dtlsFingerprint: string;
  authTag: string;
}

interface OutgoingIceCandidate {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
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
  const [safetyCode, setSafetyCode] = useState<string | null>(null);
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

  // Refs for race-free async WebRTC callbacks
  const sessionRef = useRef<SessionInfo | null>(session);
  const selfRef = useRef<Participant | null>(self);
  const peerRef = useRef<Participant | null>(peer);
  const peerCountRef = useRef(peerCount);
  const sendSignalRef = useRef(sendSignal);
  const callStateRef = useRef<CallState>('IDLE');
  const callIdRef = useRef<string | null>(null);
  const callTypeRef = useRef<CallType>('audio');
  const activePeerIdRef = useRef<string | null>(null);
  const isCallerRef = useRef(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pcReadyPromiseRef = useRef<Promise<RTCPeerConnection> | null>(null);
  const offerSentRef = useRef(false);
  const preparedOfferRef = useRef<PreparedOffer | null>(null);
  const prepareOfferPromiseRef = useRef<Promise<PreparedOffer | null> | null>(null);
  const queuedOutgoingIceRef = useRef<OutgoingIceCandidate[]>([]);
  const pendingRemoteIceRef = useRef<RTCIceCandidateInit[]>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteFingerprintRef = useRef<string | null>(null);
  const localFingerprintRef = useRef<string | null>(null);
  const iceRestartCountRef = useRef(0);
  const seqOutRef = useRef(0);
  // Sliding-window seen-seq set prevents replay WITHOUT dropping out-of-order packets
  const seenSeqsBySenderRef = useRef<Map<string, { set: Set<number>; order: number[] }>>(
    new Map()
  );
  const ringTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const iceRestartTimerRef = useRef<number | null>(null);
  const statsIntervalRef = useRef<number | null>(null);
  const ringtoneRef = useRef<RingtoneController | null>(null);
  const prevBytesRef = useRef<{ bytes: number; ts: number } | null>(null);
  const prevPacketsRef = useRef<{ lost: number; received: number } | null>(null);
  const lowBitrateAppliedRef = useRef(false);
  const maxPrivacyRef = useRef(maximumPrivacyMode);
  const audioMutedRef = useRef(false);
  const videoMutedRef = useRef(false);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const iceInfoRef = useRef<IceCredentialsResponse | null>(null);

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
  iceInfoRef.current = iceInfo;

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

  // Pre-fetch ICE server capabilities once inside an active session
  useEffect(() => {
    if (!session) return;
    let active = true;
    void fetchIceCredentials().then((creds) => {
      if (active) setIceInfo(creds);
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
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (iceRestartTimerRef.current !== null) {
      window.clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    if (statsIntervalRef.current !== null) {
      window.clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
  }, []);

  const stopAllTracks = useCallback(() => {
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

  const cleanupPeerConnection = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pcReadyPromiseRef.current = null;
    offerSentRef.current = false;
    preparedOfferRef.current = null;
    prepareOfferPromiseRef.current = null;
    queuedOutgoingIceRef.current = [];
    pendingRemoteIceRef.current = [];
    remoteFingerprintRef.current = null;
    localFingerprintRef.current = null;
    iceRestartCountRef.current = 0;
    prevBytesRef.current = null;
    prevPacketsRef.current = null;
    lowBitrateAppliedRef.current = false;
  }, []);

  const resetToIdle = useCallback(() => {
    clearTimers();
    stopRingtone();
    cleanupPeerConnection();
    stopAllTracks();
    activePeerIdRef.current = null;
    isCallerRef.current = false;
    setCallId(null);
    setIncomingCall(null);
    setStatusMessage(null);
    setAudioMuted(false);
    setVideoMuted(false);
    setRemoteMedia({ audioMuted: false, videoMuted: false });
    setCallStartedAt(null);
    setElapsedMs(0);
    setStats(EMPTY_STATS);
    setSafetyCode(null);
    setDtlsVerified(false);
    setMinimized(false);
    setCallState('IDLE');
  }, [cleanupPeerConnection, clearTimers, stopAllTracks, stopRingtone]);

  const finishCall = useCallback(
    (
      terminalState: 'REJECTED' | 'BUSY' | 'FAILED' | 'ENDED',
      reason?: string,
      notifyRemote = false
    ) => {
      const currentCallId = callIdRef.current;
      const currentSession = sessionRef.current;
      const currentSelf = selfRef.current;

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

      clearTimers();
      stopRingtone();
      cleanupPeerConnection();
      stopAllTracks();
      activePeerIdRef.current = null;
      isCallerRef.current = false;
      setIncomingCall(null);
      setStatusMessage(reason ?? null);
      setCallStartedAt(null);
      setMinimized(false);
      setDtlsVerified(false);
      setSafetyCode(null);
      setCallState(terminalState);

      resetTimerRef.current = window.setTimeout(() => {
        resetToIdle();
      }, TERMINAL_RESET_DELAY_MS);
    },
    [cleanupPeerConnection, clearTimers, resetToIdle, stopAllTracks, stopRingtone]
  );

  const emitSignal = useCallback(
    async (
      event:
        | {
            event:
              | 'call:ringing'
              | 'call:cancelled'
              | 'call:busy'
              | 'call:timeout'
              | 'call:connected'
              | 'call:disconnected';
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
            event: 'call:offer';
            callId: string;
            sdp: string;
            dtlsFingerprint: string;
            authTag: string;
            iceRestart?: boolean;
          }
        | {
            event: 'call:answer';
            callId: string;
            sdp: string;
            dtlsFingerprint: string;
            authTag: string;
          }
        | {
            event: 'call:ice-candidate';
            callId: string;
            candidate: string;
            sdpMid: string | null;
            sdpMLineIndex: number | null;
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
      // Ignore device enumeration errors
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

  const applyVideoBitrate = useCallback(async (pc: RTCPeerConnection, maxBitrate: number) => {
    const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
    if (!videoSender || !videoSender.getParameters || !videoSender.setParameters) return;
    try {
      const params = videoSender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = maxBitrate;
      await videoSender.setParameters(params);
    } catch {
      // Some browsers restrict setParameters before negotiation completes
    }
  }, []);

  const startStatsMonitor = useCallback(
    (pc: RTCPeerConnection) => {
      if (statsIntervalRef.current !== null) {
        window.clearInterval(statsIntervalRef.current);
      }

      statsIntervalRef.current = window.setInterval(() => {
        if (pcRef.current !== pc || pc.connectionState === 'closed') return;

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

            const quality = computeNetworkQuality(rttMs, packetLossPct);

            if (callTypeRef.current === 'video') {
              if (quality === 'poor' && !lowBitrateAppliedRef.current) {
                lowBitrateAppliedRef.current = true;
                void applyVideoBitrate(pc, POOR_VIDEO_MAX_BITRATE);
              } else if (
                (quality === 'excellent' || quality === 'good') &&
                lowBitrateAppliedRef.current
              ) {
                lowBitrateAppliedRef.current = false;
                void applyVideoBitrate(pc, INITIAL_VIDEO_MAX_BITRATE);
              }
            }

            setStats({
              quality,
              route,
              rttMs,
              packetLossPct,
              bitrateKbps,
              audioOnlyFallbackActive: lowBitrateAppliedRef.current,
            });
          })
          .catch(() => undefined);
      }, STATS_POLL_INTERVAL_MS);
    },
    [applyVideoBitrate]
  );

  const flushPendingRemoteIceCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queue = pendingRemoteIceRef.current.splice(0, pendingRemoteIceRef.current.length);
    for (const candidateInit of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidateInit));
      } catch {
        // Ignore stale candidates
      }
    }
  }, []);

  const flushQueuedOutgoingIce = useCallback(
    (activeCallId: string) => {
      const queue = queuedOutgoingIceRef.current.splice(0, queuedOutgoingIceRef.current.length);
      for (const item of queue) {
        void emitSignal({
          event: 'call:ice-candidate',
          callId: activeCallId,
          candidate: item.candidate,
          sdpMid: item.sdpMid,
          sdpMLineIndex: item.sdpMLineIndex,
        });
      }
    },
    [emitSignal]
  );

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

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(audioDeviceId ? { deviceId: { exact: audioDeviceId } } : {}),
      };

      const videoConstraints: MediaTrackConstraints | boolean =
        requestedType === 'video'
          ? {
              width: { ideal: 1280, max: 1280 },
              height: { ideal: 720, max: 720 },
              frameRate: { ideal: 30, max: 30 },
              ...(videoDeviceId
                ? { deviceId: { exact: videoDeviceId } }
                : { facingMode: { ideal: facing } }),
            }
          : false;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: videoConstraints,
      });

      void refreshDevices();
      return stream;
    },
    [refreshDevices]
  );

  const createOfferPayload = useCallback(
    async (
      pc: RTCPeerConnection,
      activeCallId: string,
      iceRestart = false
    ): Promise<PreparedOffer | null> => {
      const currentSession = sessionRef.current;
      const currentSelf = selfRef.current;
      if (!currentSession || !currentSelf) return null;

      const offer = await pc.createOffer(
        iceRestart
          ? { iceRestart: true }
          : {
              offerToReceiveAudio: true,
              offerToReceiveVideo: callTypeRef.current === 'video',
            }
      );
      await pc.setLocalDescription(offer);

      const sdp = pc.localDescription?.sdp ?? offer.sdp ?? '';
      if (sdp.length > MAX_SDP_BYTES) {
        throw new Error('SDP payload exceeded safety limit.');
      }

      const fingerprint = extractDtlsFingerprint(sdp);
      if (!fingerprint) {
        throw new Error('Missing DTLS certificate fingerprint in local SDP.');
      }
      localFingerprintRef.current = fingerprint;

      const authTag = await computeCallAuthTag(
        currentSession.keyString,
        activeCallId,
        currentSelf.id,
        fingerprint
      );

      return { callId: activeCallId, sdp, dtlsFingerprint: fingerprint, authTag };
    },
    []
  );

  const createOfferAndSend = useCallback(
    async (pc: RTCPeerConnection, activeCallId: string, iceRestart = false) => {
      const prepared = await createOfferPayload(pc, activeCallId, iceRestart);
      if (!prepared || pcRef.current !== pc || callIdRef.current !== activeCallId) return;
      offerSentRef.current = true;
      await emitSignal({
        event: 'call:offer',
        callId: prepared.callId,
        sdp: prepared.sdp,
        dtlsFingerprint: prepared.dtlsFingerprint,
        authTag: prepared.authTag,
        iceRestart,
      });
      flushQueuedOutgoingIce(activeCallId);
    },
    [createOfferPayload, emitSignal, flushQueuedOutgoingIce]
  );

  const getFailureMessage = useCallback(() => {
    if (maxPrivacyRef.current) {
      return 'Could not connect via TURN relay.';
    }
    if (!iceInfoRef.current?.turnConfigured) {
      return 'Connection failed. Networks may require a TURN relay server.';
    }
    return 'Call connection failed.';
  }, []);

  const buildPeerConnection = useCallback(
    async (
      activeCallId: string,
      stream: MediaStream,
      bufferLocalIceInitially: boolean
    ): Promise<RTCPeerConnection> => {
      cleanupPeerConnection();

      const setupPromise = (async () => {
        const creds = await fetchIceCredentials();
        setIceInfo(creds);
        const rtcConfig = buildRtcConfiguration(creds, maxPrivacyRef.current);

        const pc = new RTCPeerConnection(rtcConfig);
        pcRef.current = pc;
        offerSentRef.current = !bufferLocalIceInitially;

        const incomingStream = new MediaStream();
        remoteStreamRef.current = incomingStream;
        setRemoteStream(incomingStream);

        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });

        if (callTypeRef.current === 'video') {
          void applyVideoBitrate(pc, INITIAL_VIDEO_MAX_BITRATE);
        }

        pc.onicecandidate = (event) => {
          if (!event.candidate || pcRef.current !== pc) return;
          const raw = event.candidate.candidate;
          if (!raw || raw.length > MAX_ICE_CANDIDATE_BYTES) return;
          if (maxPrivacyRef.current && !/\btyp relay\b/.test(raw)) return;

          const item: OutgoingIceCandidate = {
            candidate: raw,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
          };

          if (!offerSentRef.current) {
            if (queuedOutgoingIceRef.current.length < 60) {
              queuedOutgoingIceRef.current.push(item);
            }
            return;
          }

          void emitSignal({
            event: 'call:ice-candidate',
            callId: activeCallId,
            candidate: item.candidate,
            sdpMid: item.sdpMid,
            sdpMLineIndex: item.sdpMLineIndex,
          });
        };

        pc.ontrack = (event) => {
          if (pcRef.current !== pc) return;
          const target = remoteStreamRef.current ?? new MediaStream();
          remoteStreamRef.current = target;
          const exists = target.getTracks().some((t) => t.id === event.track.id);
          if (!exists) {
            target.addTrack(event.track);
          }
          setRemoteStream(new MediaStream(target.getTracks()));
        };

        const handleConnectivityState = () => {
          if (pcRef.current !== pc) return;
          const connState = pc.connectionState;
          const iceState = pc.iceConnectionState;

          if (connState === 'connected' || iceState === 'connected' || iceState === 'completed') {
            if (iceRestartTimerRef.current !== null) {
              window.clearTimeout(iceRestartTimerRef.current);
              iceRestartTimerRef.current = null;
            }
            iceRestartCountRef.current = 0;
            clearTimers();
            stopRingtone();
            setCallState('CONNECTED');
            setStatusMessage(null);
            setCallStartedAt((prev) => prev ?? Date.now());
            startStatsMonitor(pc);
            void emitSignal({ event: 'call:connected', callId: activeCallId });
          } else if (connState === 'failed' || iceState === 'failed') {
            if (isCallerRef.current && iceRestartCountRef.current < MAX_ICE_RESTARTS) {
              iceRestartCountRef.current += 1;
              setCallState('RECONNECTING');
              setStatusMessage('Recovering connection…');
              void createOfferAndSend(pc, activeCallId, true).catch(() => {
                finishCall('FAILED', getFailureMessage(), true);
              });
            } else if (!isCallerRef.current && iceRestartCountRef.current < MAX_ICE_RESTARTS) {
              setCallState('RECONNECTING');
              setStatusMessage('Reconnecting…');
            } else {
              finishCall('FAILED', getFailureMessage(), true);
            }
          } else if (connState === 'disconnected' || iceState === 'disconnected') {
            setCallState('RECONNECTING');
            setStatusMessage('Reconnecting…');
            void emitSignal({ event: 'call:disconnected', callId: activeCallId });
            if (isCallerRef.current && iceRestartTimerRef.current === null) {
              iceRestartTimerRef.current = window.setTimeout(() => {
                iceRestartTimerRef.current = null;
                if (
                  pcRef.current === pc &&
                  pc.connectionState !== 'connected' &&
                  iceRestartCountRef.current < MAX_ICE_RESTARTS
                ) {
                  iceRestartCountRef.current += 1;
                  void createOfferAndSend(pc, activeCallId, true).catch(() => {
                    finishCall('FAILED', getFailureMessage(), true);
                  });
                }
              }, ICE_RESTART_DELAY_MS);
            }
          }
        };

        pc.onconnectionstatechange = handleConnectivityState;
        pc.oniceconnectionstatechange = handleConnectivityState;

        return pc;
      })();

      pcReadyPromiseRef.current = setupPromise;
      return setupPromise;
    },
    [
      applyVideoBitrate,
      cleanupPeerConnection,
      clearTimers,
      createOfferAndSend,
      emitSignal,
      finishCall,
      getFailureMessage,
      startStatsMonitor,
      stopRingtone,
    ]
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
            'Maximum Privacy Mode is on, but no TURN server is configured. Disable it or configure TURN in Vercel.',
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
      isCallerRef.current = true;
      setCallState('OUTGOING');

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

      // Ring remote peer immediately
      await emitSignal({
        event: 'call:request',
        callId: newCallId,
        callerName: currentSelf.name,
        callerInitials: currentSelf.initials,
        callerAvatarColor: currentSelf.avatarColor,
        callType: requestedType,
      });

      // Pre-warm PeerConnection, offer SDP, and STUN/ICE candidates WHILE ringing
      // so Accept -> Connected takes ~0.5s on stable internet
      prepareOfferPromiseRef.current = (async () => {
        try {
          const pc = await buildPeerConnection(newCallId, stream, true);
          if (callIdRef.current !== newCallId) return null;
          const prepared = await createOfferPayload(pc, newCallId, false);
          if (callIdRef.current !== newCallId || !prepared) return null;
          preparedOfferRef.current = prepared;
          return prepared;
        } catch {
          return null;
        }
      })();
    },
    [acquireLocalMedia, buildPeerConnection, createOfferPayload, emitSignal, finishCall, onNotify]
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
          reason: 'Privacy mode TURN unavailable',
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
    isCallerRef.current = false;
    setIncomingCall(null);
    setStatusMessage('Connecting…');
    setCallState('CONNECTING');

    try {
      await buildPeerConnection(incoming.callId, stream, false);
      await emitSignal({
        event: 'call:accepted',
        callId: incoming.callId,
        callType: incoming.callType,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to initialize call';
      onNotify(message, 'danger');
      finishCall('FAILED', message, true);
    }
  }, [
    acquireLocalMedia,
    buildPeerConnection,
    clearTimers,
    emitSignal,
    finishCall,
    incomingCall,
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
    const pc = pcRef.current;
    if (!stream || callTypeRef.current !== 'video') return;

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

      const sender = pc?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }

      stream.getVideoTracks().forEach((old) => {
        old.stop();
        stream.removeTrack(old);
      });
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacingMode(nextFacing);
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
      const pc = pcRef.current;
      if (!stream) return;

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

        const senderKind = kind === 'audioinput' ? 'audio' : 'video';
        const sender = pc?.getSenders().find((s) => s.track?.kind === senderKind);
        if (sender) {
          await sender.replaceTrack(newTrack);
        }

        const oldTracks =
          kind === 'audioinput' ? stream.getAudioTracks() : stream.getVideoTracks();
        oldTracks.forEach((old) => {
          old.stop();
          stream.removeTrack(old);
        });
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

  const handleCallSignal = useCallback(
    async (signal: CallSignalPayload) => {
      const currentSession = sessionRef.current;
      const currentSelf = selfRef.current;
      if (!currentSession || !currentSelf) return;

      if (signal.roomId !== currentSession.roomId) return;
      if (signal.senderId === currentSelf.id) return;

      // Sliding-window replay guard: rejects exact duplicates while allowing out-of-order delivery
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

          try {
            let prepared = preparedOfferRef.current;
            if (!prepared && prepareOfferPromiseRef.current) {
              prepared = await prepareOfferPromiseRef.current;
            }

            if (prepared && prepared.callId === signal.callId && pcRef.current) {
              // Fast path (~0.5s): offer and local ICE candidates were pre-gathered while ringing!
              offerSentRef.current = true;
              await emitSignal({
                event: 'call:offer',
                callId: prepared.callId,
                sdp: prepared.sdp,
                dtlsFingerprint: prepared.dtlsFingerprint,
                authTag: prepared.authTag,
                iceRestart: false,
              });
              flushQueuedOutgoingIce(signal.callId);
            } else {
              const stream = localStreamRef.current;
              if (!stream) {
                finishCall('FAILED', 'Local media stream unavailable', true);
                return;
              }
              const pc = await buildPeerConnection(signal.callId, stream, true);
              await createOfferAndSend(pc, signal.callId, false);
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to start call';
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

        case 'call:offer': {
          if (signal.callId !== callIdRef.current) return;
          if (signal.senderId !== activePeerIdRef.current) return;
          if (signal.sdp.length > MAX_SDP_BYTES) {
            finishCall('FAILED', 'Invalid signaling payload size', true);
            return;
          }

          // Wait if PeerConnection is still finalizing setup on the receiver side
          let pc = pcRef.current;
          if (!pc && pcReadyPromiseRef.current) {
            pc = await pcReadyPromiseRef.current;
          }
          if (!pc || callIdRef.current !== signal.callId) return;

          const sdpFingerprint = extractDtlsFingerprint(signal.sdp);
          if (!sdpFingerprint || sdpFingerprint !== signal.dtlsFingerprint.toUpperCase()) {
            finishCall('FAILED', 'Call security check failed', true);
            return;
          }

          const validTag = await verifyCallAuthTag(
            currentSession.keyString,
            signal.callId,
            signal.senderId,
            sdpFingerprint,
            signal.authTag
          );
          if (!validTag) {
            finishCall('FAILED', 'Call identity verification failed', true);
            return;
          }

          if (
            remoteFingerprintRef.current &&
            remoteFingerprintRef.current !== sdpFingerprint
          ) {
            finishCall('FAILED', 'Peer security identity changed unexpectedly', true);
            return;
          }
          remoteFingerprintRef.current = sdpFingerprint;

          try {
            await pc.setRemoteDescription(
              new RTCSessionDescription({ type: 'offer', sdp: signal.sdp })
            );
            await flushPendingRemoteIceCandidates(pc);

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            const answerSdp = pc.localDescription?.sdp ?? answer.sdp ?? '';
            if (answerSdp.length > MAX_SDP_BYTES) {
              throw new Error('Answer SDP exceeded limit.');
            }

            const localFp = extractDtlsFingerprint(answerSdp);
            if (!localFp) {
              throw new Error('Missing local DTLS fingerprint.');
            }
            localFingerprintRef.current = localFp;

            const authTag = await computeCallAuthTag(
              currentSession.keyString,
              signal.callId,
              currentSelf.id,
              localFp
            );

            await emitSignal({
              event: 'call:answer',
              callId: signal.callId,
              sdp: answerSdp,
              dtlsFingerprint: localFp,
              authTag,
            });

            const safety = await computeCallSafetyCode(localFp, sdpFingerprint);
            setSafetyCode(safety);
            setDtlsVerified(true);
          } catch {
            finishCall('FAILED', 'Failed to negotiate encrypted call', true);
          }
          break;
        }

        case 'call:answer': {
          if (signal.callId !== callIdRef.current) return;
          if (signal.senderId !== activePeerIdRef.current) return;
          if (signal.sdp.length > MAX_SDP_BYTES) {
            finishCall('FAILED', 'Invalid signaling payload size', true);
            return;
          }

          const pc = pcRef.current;
          if (!pc) return;

          const sdpFingerprint = extractDtlsFingerprint(signal.sdp);
          if (!sdpFingerprint || sdpFingerprint !== signal.dtlsFingerprint.toUpperCase()) {
            finishCall('FAILED', 'Call security check failed', true);
            return;
          }

          const validTag = await verifyCallAuthTag(
            currentSession.keyString,
            signal.callId,
            signal.senderId,
            sdpFingerprint,
            signal.authTag
          );
          if (!validTag) {
            finishCall('FAILED', 'Call identity verification failed', true);
            return;
          }

          if (
            remoteFingerprintRef.current &&
            remoteFingerprintRef.current !== sdpFingerprint
          ) {
            finishCall('FAILED', 'Peer security identity changed unexpectedly', true);
            return;
          }
          remoteFingerprintRef.current = sdpFingerprint;

          try {
            await pc.setRemoteDescription(
              new RTCSessionDescription({ type: 'answer', sdp: signal.sdp })
            );
            await flushPendingRemoteIceCandidates(pc);

            if (localFingerprintRef.current) {
              const safety = await computeCallSafetyCode(
                localFingerprintRef.current,
                sdpFingerprint
              );
              setSafetyCode(safety);
              setDtlsVerified(true);
            }
          } catch {
            finishCall('FAILED', 'Failed to finalize call connection', true);
          }
          break;
        }

        case 'call:ice-candidate': {
          if (signal.callId !== callIdRef.current) return;
          if (signal.senderId !== activePeerIdRef.current) return;
          if (signal.candidate.length > MAX_ICE_CANDIDATE_BYTES) return;
          if (maxPrivacyRef.current && !/\btyp relay\b/.test(signal.candidate)) return;

          const candidateInit: RTCIceCandidateInit = {
            candidate: signal.candidate,
            sdpMid: signal.sdpMid,
            sdpMLineIndex: signal.sdpMLineIndex,
          };

          const pc = pcRef.current;
          if (!pc || !pc.remoteDescription) {
            if (pendingRemoteIceRef.current.length < 150) {
              pendingRemoteIceRef.current.push(candidateInit);
            }
            return;
          }

          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidateInit));
          } catch {
            // Ignore late/invalid ICE candidates
          }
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

        case 'call:connected': {
          if (signal.callId !== callIdRef.current) return;
          if (callStateRef.current === 'CONNECTING' || callStateRef.current === 'RECONNECTING') {
            setCallState('CONNECTED');
            setStatusMessage(null);
            setCallStartedAt((prev) => prev ?? Date.now());
          }
          break;
        }

        case 'call:disconnected': {
          if (signal.callId !== callIdRef.current) return;
          if (callStateRef.current === 'CONNECTED') {
            setCallState('RECONNECTING');
            setStatusMessage('Reconnecting…');
          }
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
      buildPeerConnection,
      clearTimers,
      createOfferAndSend,
      emitSignal,
      finishCall,
      flushPendingRemoteIceCandidates,
      flushQueuedOutgoingIce,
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
    const handleOnline = () => {
      const pc = pcRef.current;
      const activeId = callIdRef.current;
      if (
        pc &&
        activeId &&
        isCallerRef.current &&
        (callStateRef.current === 'RECONNECTING' || pc.connectionState === 'disconnected')
      ) {
        void createOfferAndSend(pc, activeId, true).catch(() => undefined);
      }
    };
    const handlePageHide = () => {
      forceTerminateForRoomExit();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      clearTimers();
      stopRingtone();
      cleanupPeerConnection();
      stopAllTracks();
    };
  }, [
    cleanupPeerConnection,
    clearTimers,
    createOfferAndSend,
    forceTerminateForRoomExit,
    stopAllTracks,
    stopRingtone,
  ]);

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
    safetyCode,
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
