import type { MessageReaction } from '../../types/chat';
import { cn } from '../../lib/cn';

interface MessageReactionsProps {
  reactions: MessageReaction[];
  selfId: string;
  align: 'left' | 'right';
  onToggle: (emoji: string) => void;
}

export function MessageReactions({
  reactions,
  selfId,
  align,
  onToggle,
}: MessageReactionsProps) {
  if (reactions.length === 0) return null;

  return (
    <div
      className={cn(
        'flex flex-wrap gap-1 mt-1',
        align === 'right' ? 'justify-end' : 'justify-start'
      )}
    >
      {reactions.map((reaction) => {
        const active = reaction.userIds.includes(selfId);
        return (
          <button
            key={reaction.emoji}
            type="button"
            onClick={() => onToggle(reaction.emoji)}
            aria-pressed={active}
            aria-label={`${reaction.emoji} reaction, ${reaction.userIds.length} ${
              reaction.userIds.length === 1 ? 'person' : 'people'
            }`}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] leading-none transition-colors shadow-[var(--shadow-bubble)]',
              active
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--bg-surface)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
            )}
          >
            <span className="text-[13px] leading-none">{reaction.emoji}</span>
            <span className="tabular-nums font-medium text-[11px]">
              {reaction.userIds.length}
            </span>
          </button>
        );
      })}
    </div>
  );
}
