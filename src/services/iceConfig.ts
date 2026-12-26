import type { IceCredentialsResponse } from '../types/call';

const DEFAULT_FALLBACK_STUN: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

let cachedCredentials: IceCredentialsResponse | null = null;
let inflightFetch: Promise<IceCredentialsResponse> | null = null;

function isCacheFresh(entry: IceCredentialsResponse | null): entry is IceCredentialsResponse {
  if (!entry) return false;
  // Refresh 2 minutes before expiry
  return entry.expiresAt - Date.now() > 120_000;
}

export async function fetchIceCredentials(
  forceRefresh = false
): Promise<IceCredentialsResponse> {
  if (!forceRefresh && isCacheFresh(cachedCredentials)) {
    return cachedCredentials;
  }
  if (!forceRefresh && inflightFetch) {
    return inflightFetch;
  }

  inflightFetch = (async () => {
    try {
      const res = await fetch('/api/turn-credentials', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) {
        throw new Error('TURN credentials endpoint unavailable');
      }
      const data = (await res.json()) as Partial<IceCredentialsResponse>;
      if (!Array.isArray(data.iceServers) || data.iceServers.length === 0) {
        throw new Error('Invalid ICE server list');
      }
      const normalized: IceCredentialsResponse = {
        iceServers: data.iceServers,
        turnConfigured: Boolean(data.turnConfigured),
        privacyModeSupported: Boolean(data.privacyModeSupported),
        provider: data.provider ?? 'stun-only',
        expiresAt:
          typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 30 * 60_000,
      };
      cachedCredentials = normalized;
      return normalized;
    } catch {
      // Static/local dev fallback: STUN only; never claims TURN is active
      const fallback: IceCredentialsResponse = {
        iceServers: DEFAULT_FALLBACK_STUN,
        turnConfigured: false,
        privacyModeSupported: false,
        provider: 'stun-only',
        expiresAt: Date.now() + 5 * 60_000,
      };
      cachedCredentials = fallback;
      return fallback;
    } finally {
      inflightFetch = null;
    }
  })();

  return inflightFetch;
}

export function buildRtcConfiguration(
  creds: IceCredentialsResponse,
  maximumPrivacyMode: boolean
): RTCConfiguration {
  if (maximumPrivacyMode) {
    if (!creds.turnConfigured) {
      throw new Error(
        'Maximum Privacy Mode requires a configured TURN relay server on this deployment.'
      );
    }
    const relayOnlyServers = creds.iceServers.filter((server) => {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      return urls.some((u) => /^turns?:/i.test(u));
    });
    if (relayOnlyServers.length === 0) {
      throw new Error(
        'Maximum Privacy Mode could not find any TURN relay server URLs.'
      );
    }
    return {
      iceServers: relayOnlyServers,
      iceTransportPolicy: 'relay',
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
    };
  }

  return {
    iceServers: creds.iceServers,
    iceTransportPolicy: 'all',
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}
