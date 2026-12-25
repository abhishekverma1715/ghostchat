import type { Participant } from '../types/chat';
import { generateId } from './crypto';

const ADJECTIVES = [
  'Quiet',
  'Cipher',
  'Calm',
  'Silver',
  'Hidden',
  'Cedar',
  'North',
  'Slate',
  'Amber',
  'Crisp',
  'Clear',
  'Still',
  'Muted',
  'Linen',
  'Stone',
];

const NOUNS = [
  'Fox',
  'Owl',
  'Finch',
  'Heron',
  'Lynx',
  'Wren',
  'Kestrel',
  'Otter',
  'Badger',
  'Pine',
  'Harbor',
  'Birch',
  'Sparrow',
  'Marten',
  'Crane',
];

const AVATAR_COLORS = [
  '#0F766E',
  '#2563EB',
  '#4F46E5',
  '#64748B',
  '#0284C7',
  '#475569',
  '#0E7490',
  '#6D28D9',
];

function pickRandom<T>(list: readonly T[]): T {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return list[arr[0] % list.length];
}

export function generateAnonymousName(): string {
  return `${pickRandom(ADJECTIVES)}${pickRandom(NOUNS)}`;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'GC';
  const camelParts = cleaned.split(/(?=[A-Z])|\s+|[-_]/).filter(Boolean);
  if (camelParts.length >= 2) {
    return `${camelParts[0][0]}${camelParts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function pickAvatarColor(seed?: string): string {
  if (!seed) return pickRandom(AVATAR_COLORS);
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function createParticipant(name?: string, id?: string): Participant {
  const resolvedId = id ?? generateId('usr');
  const resolvedName = (name?.trim() || generateAnonymousName()).slice(0, 28);
  return {
    id: resolvedId,
    name: resolvedName,
    initials: getInitials(resolvedName),
    avatarColor: pickAvatarColor(resolvedId),
    online: true,
    lastSeen: Date.now(),
  };
}
