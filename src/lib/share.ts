export function canUseNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function shareInviteLink(inviteUrl: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canUseNativeShare()) {
    return 'unsupported';
  }
  try {
    await navigator.share({
      title: 'GhostChat — Private Encrypted Chat',
      text: 'Join my private end-to-end encrypted GhostChat room:',
      url: inviteUrl,
    });
    return 'shared';
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export function buildExternalShareLinks(inviteUrl: string) {
  const message = `Join my private encrypted GhostChat room:\n${inviteUrl}`;
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(message)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(
      'Join my private encrypted GhostChat room'
    )}`,
    email: `mailto:?subject=${encodeURIComponent(
      'Private GhostChat Invite'
    )}&body=${encodeURIComponent(message)}`,
  };
}
