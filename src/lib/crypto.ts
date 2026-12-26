import type { EncryptedEnvelope, WirePayload } from '../types/chat';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLength));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function isWebCryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && typeof crypto.subtle !== 'undefined';
}

export async function generateRoomKey(): Promise<{ key: CryptoKey; keyString: string }> {
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const raw = await crypto.subtle.exportKey('raw', key);
  return { key, keyString: bytesToBase64Url(new Uint8Array(raw)) };
}

export async function importRoomKey(keyString: string): Promise<CryptoKey> {
  const raw = base64UrlToBytes(keyString);
  if (raw.byteLength !== 32) {
    throw new Error('Invalid encryption key length.');
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
}

export async function computeKeyFingerprint(keyString: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`ghostchat:${keyString}`));
  const bytes = new Uint8Array(digest);
  const groups: string[] = [];
  for (let i = 0; i < 8; i += 2) {
    const pair = bytes[i].toString(16).padStart(2, '0') + bytes[i + 1].toString(16).padStart(2, '0');
    groups.push(pair.toUpperCase());
  }
  return groups.join(' · ');
}

/**
 * Derives an opaque, unguessable relay topic from roomId + room key.
 * Relays never learn the room ID or encryption key.
 */
export async function deriveRelayTopic(roomId: string, keyString: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`ghostchat:relay:v1:${roomId}:${keyString}`)
  );
  return `gc/v1/${bytesToHex(new Uint8Array(digest))}`;
}

export async function encryptPayload(
  key: CryptoKey,
  roomIdBytes: Uint8Array<ArrayBuffer>,
  payload: WirePayload
): Promise<EncryptedEnvelope> {
  const ivBuffer = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuffer);
  crypto.getRandomValues(iv);
  const plaintext = encoder.encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: roomIdBytes },
    key,
    plaintext
  );
  return {
    i: bytesToBase64Url(iv),
    c: bytesToBase64Url(new Uint8Array(encrypted)),
  };
}

export async function decryptPayload(
  key: CryptoKey,
  roomIdBytes: Uint8Array<ArrayBuffer>,
  envelope: EncryptedEnvelope
): Promise<WirePayload> {
  const iv = base64UrlToBytes(envelope.i);
  const ciphertext = base64UrlToBytes(envelope.c);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: roomIdBytes },
    key,
    ciphertext
  );
  return JSON.parse(decoder.decode(decrypted)) as WirePayload;
}

export function encodeRoomIdAad(roomId: string): Uint8Array<ArrayBuffer> {
  const encoded = encoder.encode(roomId);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const copy = new Uint8Array(buffer);
  copy.set(encoded);
  return copy;
}

export function generateId(prefix = 'id'): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return `${prefix}_${bytesToBase64Url(bytes)}`;
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i += 1) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

/**
 * Derives an isolated Trystero call room ID and AES-256-GCM call password
 * from the existing chat room secret using HKDF-SHA256.
 * Neither the original room key nor the derived call password is ever logged
 * or sent over signaling.
 */
export async function deriveTrysteroCallCredentials(
  roomId: string,
  keyString: string,
  callId: string
): Promise<{ callRoomId: string; callPassword: string }> {
  const rawKey = base64UrlToBytes(keyString);
  const keyMaterial = await crypto.subtle.importKey('raw', rawKey, 'HKDF', false, [
    'deriveBits',
  ]);
  const salt = encoder.encode(`ghostchat:call:v1:${roomId.toUpperCase()}:${callId}`);

  const [roomIdBits, passwordBits] = await Promise.all([
    crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encoder.encode('trystero-call-room-id'),
      },
      keyMaterial,
      128
    ),
    crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encoder.encode('trystero-call-password'),
      },
      keyMaterial,
      256
    ),
  ]);

  return {
    callRoomId: `gc_call_${bytesToHex(new Uint8Array(roomIdBits))}`,
    callPassword: bytesToBase64Url(new Uint8Array(passwordBits)),
  };
}
