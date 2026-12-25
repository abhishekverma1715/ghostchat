interface TypingIndicatorProps {
  name: string;
}

export function TypingIndicator({ name }: TypingIndicatorProps) {
  return (
    <div
      className="flex justify-start animate-msg-in"
      role="status"
      aria-live="polite"
      aria-label={`${name} is typing`}
    >
      <div className="inline-flex items-center gap-1 rounded-xl rounded-tl-sm bg-[var(--bubble-in)] px-3.5 py-2.5 shadow-[var(--shadow-bubble)]">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)] typing-dot-1" />
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)] typing-dot-2" />
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)] typing-dot-3" />
      </div>
    </div>
  );
}
