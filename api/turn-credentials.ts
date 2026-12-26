import { createHmac, randomBytes } from 'node:crypto';

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

interface TurnResponsePayload {
  iceServers: IceServerConfig[];
  turnConfigured: boolean;
  privacyModeSupported: boolean;
  provider: 'coturn' | 'cloudflare' | 'metered' | 'stun-only';
  expiresAt: number;
}

const DEFAULT_STUN_URLS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
];

function parseList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function getStunServers(): IceServerConfig[] {
  const configured = parseList(process.env.STUN_URLS);
  const urls = configured.length > 0 ? configured : DEFAULT_STUN_URLS;
  return urls.map((url) => ({ urls: url }));
}

function jsonResponse(payload: TurnResponsePayload, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function buildCoturnCredentials(
  urls: string[],
  secret: string,
  ttlSeconds: number
): IceServerConfig {
  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  const nonce = randomBytes(6).toString('hex');
  const username = `${expiry}:${nonce}`;
  const credential = createHmac('sha1', secret).update(username).digest('base64');
  return { urls, username, credential };
}

async function fetchCloudflareTurn(
  keyId: string,
  apiToken: string,
  ttlSeconds: number
): Promise<IceServerConfig[] | null> {
  try {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: ttlSeconds }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { iceServers?: IceServerConfig | IceServerConfig[] };
    if (!data.iceServers) return null;
    return Array.isArray(data.iceServers) ? data.iceServers : [data.iceServers];
  } catch {
    return null;
  }
}

async function fetchMeteredTurn(
  domain: string,
  apiKey?: string,
  secretKey?: string
): Promise<IceServerConfig[] | null> {
  try {
    let resolvedApiKey = apiKey;

    if (!resolvedApiKey && secretKey) {
      const createRes = await fetch(
        `https://${encodeURIComponent(domain)}/api/v1/turn/credential?secretKey=${encodeURIComponent(secretKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expiryInSeconds: 3600, label: 'ghostchat-call' }),
        }
      );
      if (createRes.ok) {
        const created = (await createRes.json()) as { apiKey?: string };
        resolvedApiKey = created.apiKey;
      }
    }

    if (!resolvedApiKey) return null;

    const res = await fetch(
      `https://${encodeURIComponent(domain)}/api/v1/turn/credentials?apiKey=${encodeURIComponent(resolvedApiKey)}`,
      { method: 'GET' }
    );
    if (!res.ok) return null;
    const servers = (await res.json()) as IceServerConfig[];
    return Array.isArray(servers) && servers.length > 0 ? servers : null;
  } catch {
    return null;
  }
}

export async function GET(): Promise<Response> {
  const stunServers = getStunServers();
  const now = Date.now();

  // 1) Self-hosted coturn with RFC use-auth-secret HMAC-SHA1 short-lived credentials
  const coturnUrls = parseList(process.env.COTURN_URLS);
  const coturnSecret = process.env.COTURN_SECRET?.trim();
  const coturnTtl = Math.max(
    300,
    Math.min(86_400, Number(process.env.COTURN_TTL_SECONDS) || 3600)
  );
  if (coturnUrls.length > 0 && coturnSecret) {
    const turnEntry = buildCoturnCredentials(coturnUrls, coturnSecret, coturnTtl);
    return jsonResponse({
      iceServers: [...stunServers, turnEntry],
      turnConfigured: true,
      privacyModeSupported: true,
      provider: 'coturn',
      expiresAt: now + coturnTtl * 1000,
    });
  }

  // 2) Cloudflare Calls Realtime TURN
  const cfKeyId = process.env.CLOUDFLARE_TURN_KEY_ID?.trim();
  const cfToken = process.env.CLOUDFLARE_TURN_API_TOKEN?.trim();
  const cfTtl = Math.max(
    300,
    Math.min(86_400, Number(process.env.CLOUDFLARE_TURN_TTL_SECONDS) || 3600)
  );
  if (cfKeyId && cfToken) {
    const turnServers = await fetchCloudflareTurn(cfKeyId, cfToken, cfTtl);
    if (turnServers && turnServers.length > 0) {
      return jsonResponse({
        iceServers: [...stunServers, ...turnServers],
        turnConfigured: true,
        privacyModeSupported: true,
        provider: 'cloudflare',
        expiresAt: now + cfTtl * 1000,
      });
    }
  }

  // 3) Metered TURN (supports either METERED_API_KEY or server-side METERED_SECRET_KEY)
  const meteredDomain = process.env.METERED_DOMAIN?.trim();
  const meteredApiKey = process.env.METERED_API_KEY?.trim();
  const meteredSecret = process.env.METERED_SECRET_KEY?.trim();
  if (meteredDomain && (meteredApiKey || meteredSecret)) {
    const turnServers = await fetchMeteredTurn(meteredDomain, meteredApiKey, meteredSecret);
    if (turnServers && turnServers.length > 0) {
      return jsonResponse({
        iceServers: [...stunServers, ...turnServers],
        turnConfigured: true,
        privacyModeSupported: true,
        provider: 'metered',
        expiresAt: now + 3600 * 1000,
      });
    }
  }

  // 4) STUN-only fallback (direct P2P works; Maximum Privacy Mode stays fail-closed)
  return jsonResponse({
    iceServers: stunServers,
    turnConfigured: false,
    privacyModeSupported: false,
    provider: 'stun-only',
    expiresAt: now + 3600 * 1000,
  });
}
