export type CallType = 'audio' | 'video';

export type CallState =
  | 'IDLE'
  | 'OUTGOING'
  | 'INCOMING'
  | 'RINGING'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'REJECTED'
  | 'BUSY'
  | 'FAILED'
  | 'ENDED';

export type NetworkQuality = 'excellent' | 'good' | 'fair' | 'poor' | 'unknown';

export type CandidateRouteType = 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';

export type TurnProvider = 'coturn' | 'cloudflare' | 'metered' | 'stun-only';

export interface IceCredentialsResponse {
  iceServers: RTCIceServer[];
  turnConfigured: boolean;
  privacyModeSupported: boolean;
  provider: TurnProvider;
  expiresAt: number;
}

export interface RemoteMediaState {
  audioMuted: boolean;
  videoMuted: boolean;
}

export interface CallStatsSnapshot {
  quality: NetworkQuality;
  route: CandidateRouteType;
  rttMs: number | null;
  packetLossPct: number | null;
  bitrateKbps: number | null;
  audioOnlyFallbackActive: boolean;
}

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput' | 'videoinput';
}

export interface CallSignalBase {
  callId: string;
  roomId: string;
  senderId: string;
  seq: number;
  sentAt: number;
}

/**
 * Call invitation & lifecycle events carried over GhostChat's existing
 * AES-256-GCM chat channel. WebRTC SDP exchange, ICE negotiation, and
 * peer discovery are handled exclusively by Trystero.
 */
export type CallSignalPayload =
  | (CallSignalBase & {
      event: 'call:request';
      callerName: string;
      callerInitials: string;
      callerAvatarColor: string;
      callType: CallType;
    })
  | (CallSignalBase & {
      event: 'call:ringing';
    })
  | (CallSignalBase & {
      event: 'call:accepted';
      callType: CallType;
    })
  | (CallSignalBase & {
      event: 'call:rejected';
      reason?: string;
    })
  | (CallSignalBase & {
      event: 'call:cancelled';
    })
  | (CallSignalBase & {
      event: 'call:busy';
    })
  | (CallSignalBase & {
      event: 'call:timeout';
    })
  | (CallSignalBase & {
      event: 'call:media-state';
      audioMuted: boolean;
      videoMuted: boolean;
    })
  | (CallSignalBase & {
      event: 'call:ended';
      reason?: string;
    });
