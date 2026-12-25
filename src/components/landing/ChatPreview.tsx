import { CheckCheck, Lock, SendHorizontal, Smile } from 'lucide-react';

export function ChatPreview() {
  return (
    <div
      className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden"
      aria-label="Preview of a GhostChat encrypted conversation"
    >
      {/* Window header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[11px] font-semibold text-white shrink-0"
            style={{ backgroundColor: '#475569' }}
            aria-hidden="true"
          >
            QO
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
              QuietOwl
            </div>
            <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
              <span
                className="h-1.5 w-1.5 rounded-full bg-[var(--online)]"
                aria-hidden="true"
              />
              <span>Online</span>
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
          <Lock className="h-3 w-3" aria-hidden="true" />
          <span>E2EE</span>
        </span>
      </div>

      {/* Conversation area */}
      <div className="chat-canvas px-3.5 py-4 space-y-2.5">
        <div className="flex justify-center">
          <span className="rounded-full bg-[var(--bg-system-pill)] border border-[var(--border)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)]">
            Today · AES-256-GCM verified
          </span>
        </div>

        {/* Incoming */}
        <div className="flex justify-start">
          <div className="max-w-[82%] rounded-xl rounded-tl-sm bg-[var(--bubble-in)] px-3 py-2 text-[13px] leading-[1.45] text-[var(--bubble-in-text)] shadow-[var(--shadow-bubble)]">
            <p>Sent the rotated staging token — did the link open cleanly?</p>
            <div className="mt-1 flex items-center justify-end text-[10.5px] text-[var(--bubble-in-meta)] tabular-nums">
              14:18
            </div>
          </div>
        </div>

        {/* Outgoing with reply preview */}
        <div className="flex justify-end">
          <div className="max-w-[84%] rounded-xl rounded-tr-sm bg-[var(--bubble-out)] px-3 py-2 text-[13px] leading-[1.45] text-[var(--bubble-out-text)] shadow-[var(--shadow-bubble)]">
            <div className="mb-1.5 rounded border-l-2 border-[var(--accent)] bg-black/5 dark:bg-white/5 px-2 py-1 text-[11.5px] leading-snug">
              <div className="font-semibold text-[var(--accent)]">QuietOwl</div>
              <div className="text-[var(--text-secondary)] truncate">
                Sent the rotated staging token — did the link open…
              </div>
            </div>
            <p>Got it, deploying now. Will close this room right after.</p>
            <div className="mt-1 flex items-center justify-end gap-1 text-[10.5px] text-[var(--bubble-out-meta)] tabular-nums">
              <span>14:19</span>
              <CheckCheck className="h-3.5 w-3.5 text-[var(--read-tick)]" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* Reaction pill */}
        <div className="flex justify-end -mt-1 pr-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] shadow-[var(--shadow-bubble)]">
            <span>👍</span>
            <span className="tabular-nums font-medium">1</span>
          </span>
        </div>

        {/* Incoming */}
        <div className="flex justify-start">
          <div className="max-w-[78%] rounded-xl rounded-tl-sm bg-[var(--bubble-in)] px-3 py-2 text-[13px] leading-[1.45] text-[var(--bubble-in-text)] shadow-[var(--shadow-bubble)]">
            <p>Perfect. No trace left once we disconnect.</p>
            <div className="mt-1 flex items-center justify-end text-[10.5px] text-[var(--bubble-in-meta)] tabular-nums">
              14:19
            </div>
          </div>
        </div>
      </div>

      {/* Disabled preview composer */}
      <div className="flex items-center gap-2 px-3 py-2.5 border-t border-[var(--border)] bg-[var(--bg-surface)]">
        <span className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)]">
          <Smile className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div className="flex-1 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] px-3 py-1.5 text-[13px] text-[var(--text-muted)]">
          Write a message…
        </div>
        <span className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-[var(--accent)] text-white">
          <SendHorizontal className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}
