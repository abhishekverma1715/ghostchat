import { CheckCircle2, Home, Plus, ShieldCheck } from 'lucide-react';
import type { SessionEndedSummary, ThemeMode } from '../../types/chat';
import { formatDuration } from '../../lib/format';
import { BrandLogo } from '../ui/BrandLogo';
import { Button } from '../ui/Button';
import { ThemeToggle } from '../ui/ThemeToggle';

interface SessionEndedScreenProps {
  summary: SessionEndedSummary;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onCreateNew: () => void;
  onReturnHome: () => void;
}

export function SessionEndedScreen({
  summary,
  theme,
  onToggleTheme,
  onCreateNew,
  onReturnHome,
}: SessionEndedScreenProps) {
  const headline =
    summary.reason === 'peer_left'
      ? 'The other participant ended this chat'
      : summary.reason === 'error'
        ? 'This session was closed'
        : 'Private session ended';

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-app)]">
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-surface)]">
        <button
          type="button"
          onClick={onReturnHome}
          aria-label="Return to GhostChat home"
          className="inline-flex items-center rounded-md"
        >
          <BrandLogo size="sm" />
        </button>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-6 text-center shadow-[var(--shadow-bubble)] animate-pop-in">
          <div className="mx-auto mb-4 h-11 w-11 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </div>

          <h1 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            {headline}
          </h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
            All messages and the room&apos;s AES-256-GCM encryption key have been cleared
            from memory.
          </p>

          <dl className="mt-5 grid grid-cols-3 divide-x divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] py-3">
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Session
              </dt>
              <dd className="mt-0.5 font-mono text-[12.5px] font-semibold text-[var(--text-primary)]">
                {summary.roomId}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Duration
              </dt>
              <dd className="mt-0.5 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatDuration(summary.durationMs)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Messages
              </dt>
              <dd className="mt-0.5 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                {summary.messageCount}
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-[var(--text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Zero history retained</span>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <Button onClick={onCreateNew} className="w-full sm:w-auto">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Start New Private Chat</span>
            </Button>
            <Button
              variant="secondary"
              onClick={onReturnHome}
              className="w-full sm:w-auto"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Return Home</span>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
