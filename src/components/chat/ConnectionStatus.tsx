import type { ConnectionState } from '../../types/chat';
import { cn } from '../../lib/cn';

interface ConnectionStatusProps {
  state: ConnectionState;
  peerOnline?: boolean;
  isTyping?: boolean;
  compact?: boolean;
  className?: string;
}

export function ConnectionStatus({
  state,
  peerOnline = false,
  isTyping = false,
  compact = false,
  className,
}: ConnectionStatusProps) {
  let label = 'Waiting for peer…';
  let dotClass = 'bg-[var(--warning)]';
  let textClass = 'text-[var(--text-muted)]';

  if (isTyping) {
    label = 'typing…';
    dotClass = 'bg-[var(--accent)]';
    textClass = 'text-[var(--accent)] font-medium';
  } else if (state === 'connected' && peerOnline) {
    label = 'online';
    dotClass = 'bg-[var(--online)]';
    textClass = 'text-[var(--text-muted)]';
  } else if (state === 'connecting' || state === 'reconnecting') {
    label = state === 'reconnecting' ? 'reconnecting…' : 'connecting…';
    dotClass = 'bg-[var(--warning)]';
  } else if (state === 'initializing') {
    label = 'setting up encryption…';
    dotClass = 'bg-[var(--text-muted)]';
  } else if (state === 'ended') {
    label = 'session ended';
    dotClass = 'bg-[var(--text-muted)]';
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 leading-none',
        compact ? 'text-[12px]' : 'text-[12.5px]',
        textClass,
        className
      )}
    >
      <span
        className={cn('h-1.5 w-1.5 rounded-full shrink-0', dotClass)}
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
    </span>
  );
}
