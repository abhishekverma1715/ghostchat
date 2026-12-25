export interface ParsedRoomLink {
  roomId: string;
  keyString: string;
}

export function buildInviteUrl(roomId: string, keyString: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#room=${encodeURIComponent(roomId)}&k=${encodeURIComponent(keyString)}`;
}

export function parseRoomFromHash(hash: string): ParsedRoomLink | null {
  const normalized = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!normalized) return null;
  const params = new URLSearchParams(normalized);
  const roomId = params.get('room')?.trim();
  const keyString = params.get('k')?.trim();
  if (!roomId || !keyString) return null;
  if (!/^[A-Z0-9-]{4,16}$/i.test(roomId)) return null;
  return { roomId: roomId.toUpperCase(), keyString };
}

export function parseRoomInput(rawInput: string): ParsedRoomLink | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const hashIndex = trimmed.indexOf('#');
  if (hashIndex !== -1) {
    return parseRoomFromHash(trimmed.slice(hashIndex));
  }

  if (trimmed.includes('room=') && trimmed.includes('k=')) {
    return parseRoomFromHash(trimmed);
  }

  return null;
}

export function setRoomHash(roomId: string, keyString: string): void {
  const next = `#room=${encodeURIComponent(roomId)}&k=${encodeURIComponent(keyString)}`;
  if (window.location.hash !== next) {
    window.history.replaceState(null, '', next);
  }
}

export function clearRoomHash(): void {
  if (window.location.hash) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
}
