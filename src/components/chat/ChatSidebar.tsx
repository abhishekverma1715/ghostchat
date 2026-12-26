import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  MessageSquareText,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type {
  ConnectionState,
  Participant,
  RelayStatus,
  SessionInfo,
  ThemeMode,
} from '../../types/chat';
import type { IceCredentialsResponse } from '../../types/call';
import { formatDateTime, formatDuration } from '../../lib/format';
import { BrandLogo } from '../ui/BrandLogo';
import { Button } from '../ui/Button';
import { ThemeToggle } from '../ui/ThemeToggle';
import { ConnectionStatus } from './ConnectionStatus';
import { EncryptionBadge } from './EncryptionBadge';

interface ChatSidebarProps {
  session: SessionInfo;
  self: Participant;
  peer: Participant | null;
  connectionState: ConnectionState;
  relayStatus: RelayStatus;
  peerTyping: boolean;
  messageCount: number;
  theme: ThemeMode;
  iceInfo: IceCredentialsResponse | null;
  maximumPrivacyMode: boolean;
  onToggleMaximumPrivacyMode: (enabled: boolean) => void;
  onToggleTheme: () => void;
  onOpenInvite: () => void;
  onLeave: () => void;
  onCopied: (message: string) => void;
  onCloseDrawer?: () => void;
}

export function ChatSidebar({
  session,
  self,
  peer,
  connectionState,
  relayStatus,
  peerTyping,
  messageCount,
  theme,
  iceInfo,
  maximumPrivacyMode,
  onToggleMaximumPrivacyMode,
  onToggleTheme,
  onOpenInvite,
  onLeave,
  onCopied,
  onCloseDrawer,
}: ChatSidebarProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => Date.now() - session.createdAt);

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - session.createdAt);
    }, 1000);
    return () => window.clearInterval(id);
  }, [session.createdAt]);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(session.inviteUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = session.inviteUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedId(true);
    onCopied('Invite link copied to clipboard');
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  return (
    <aside
      aria-label="Session information"
      className="h-full w-full md:w-[300px] lg:w-[320px] shrink-0 flex flex-col bg-[var(--bg-surface)] border-r border-[var(--border)]"
    >
      {/* Top branding bar */}
      <div className="shrink-0 h-[58px] px-4 flex items-center justify-between border-b border-[var(--border)]">
        <BrandLogo size="sm" />
        <div className="flex items-center gap-1">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Close session details"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] md:hidden"
            >
              <X className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable session details */}
      <div className="flex-1 overflow-y-auto chat-scroll divide-y divide-[var(--border)]">
        {/* Current private session */}
        <section className="px-4 py-4">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h2 className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Private Session
            </h2>
            <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)] tabular-nums">
              {session.roomId}
            </span>
          </div>

          {session.demoMode && (
            <div className="mb-3 rounded-lg bg-[var(--warning-soft)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--warning)]">
              Local preview mode · Demo peer active
            </div>
          )}

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              onClick={() => void handleCopyInvite()}
            >
              {copiedId ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--online)]" aria-hidden="true" />
                  <span>Copied Link</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Link</span>
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="border border-[var(--border)]"
              onClick={onOpenInvite}
              aria-label="Open invitation link dialog"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Share</span>
            </Button>
          </div>
        </section>

        {/* Participants */}
        <section className="px-4 py-4 space-y-3">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Participants
          </h2>

          {/* Peer row */}
          <div className="flex items-center gap-2.5">
            <span className="relative shrink-0">
              <span
                className="h-9 w-9 rounded-full inline-flex items-center justify-center text-[12px] font-semibold text-white"
                style={{ backgroundColor: peer?.avatarColor ?? '#64748B' }}
                aria-hidden="true"
              >
                {peer ? peer.initials : <User className="h-4 w-4" />}
              </span>
              {peer?.online && (
                <span
                  className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[var(--online)] ring-2 ring-[var(--bg-surface)]"
                  aria-hidden="true"
                />
              )}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                {peer ? peer.name : 'Waiting for participant'}
              </div>
              <ConnectionStatus
                state={connectionState}
                relayStatus={relayStatus}
                peerOnline={peer?.online}
                isTyping={peerTyping}
                compact
                className="mt-1"
              />
            </div>
          </div>

          {/* Self row */}
          <div className="flex items-center gap-2.5">
            <span className="relative shrink-0">
              <span
                className="h-9 w-9 rounded-full inline-flex items-center justify-center text-[12px] font-semibold text-white"
                style={{ backgroundColor: self.avatarColor }}
                aria-hidden="true"
              >
                {self.initials}
              </span>
              <span
                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[var(--online)] ring-2 ring-[var(--bg-surface)]"
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                {self.name}{' '}
                <span className="text-[12px] font-normal text-[var(--text-muted)]">
                  (you)
                </span>
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)] leading-none">
                {session.isCreator ? 'Room creator' : 'Joined via link'}
              </div>
            </div>
          </div>
        </section>

        {/* Encryption status */}
        <section className="px-4 py-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Encryption
            </h2>
            <EncryptionBadge compact label="Verified" />
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-2.5">
            <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] mb-1">
              <KeyRound className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Key Fingerprint (SHA-256)</span>
            </div>
            <div className="font-mono text-[12px] font-medium text-[var(--text-primary)] tabular-nums">
              {session.fingerprint}
            </div>
          </div>

          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)]">
            Compare this code with the other participant to verify both devices share the
            same AES-256-GCM key.
          </p>
        </section>

        {/* Session metadata */}
        <section className="px-4 py-4 space-y-2.5">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Session Details
          </h2>

          <dl className="space-y-2 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Created</span>
              </dt>
              <dd className="text-[var(--text-primary)] tabular-nums">
                {formatDateTime(session.createdAt)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Elapsed</span>
              </dt>
              <dd className="text-[var(--text-primary)] font-mono tabular-nums">
                {formatDuration(elapsedMs)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Messages</span>
              </dt>
              <dd className="text-[var(--text-primary)] tabular-nums">{messageCount}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--text-muted)]">Relay</dt>
              <dd className="flex items-center gap-1.5 text-[var(--text-primary)]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    session.demoMode
                      ? 'bg-[var(--warning)]'
                      : relayStatus === 'online'
                        ? 'bg-[var(--online)]'
                        : relayStatus === 'offline'
                          ? 'bg-[var(--danger)]'
                          : 'bg-[var(--warning)]'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {session.demoMode
                    ? 'Local preview'
                    : relayStatus === 'online'
                      ? 'Connected'
                      : relayStatus === 'offline'
                        ? 'Reconnecting'
                        : 'Connecting'}
                </span>
              </dd>
            </div>
          </dl>
        </section>

        {/* Call Privacy */}
        <section className="px-4 py-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Call Privacy
            </h2>
            <span
              className={`text-[11px] font-medium ${
                iceInfo?.turnConfigured ? 'text-[var(--online)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {iceInfo?.turnConfigured ? 'TURN Ready' : 'STUN Only'}
            </span>
          </div>

          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Maximum Privacy Mode
              </div>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                Forces TURN relay-only calls to hide your IP from the peer. May add latency.
              </p>
            </div>
            <input
              type="checkbox"
              checked={maximumPrivacyMode}
              onChange={(e) => onToggleMaximumPrivacyMode(e.target.checked)}
              aria-label="Enable maximum privacy relay-only calling"
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
          </label>

          {maximumPrivacyMode && iceInfo && !iceInfo.turnConfigured && (
            <p className="rounded-md bg-[var(--warning-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--warning)] leading-snug">
              TURN relay not configured. Calls will not fall back to direct P2P while this mode is on.
            </p>
          )}
        </section>

        {/* Privacy note */}
        <section className="px-4 py-4">
          <div className="flex items-start gap-2 text-[12px] leading-relaxed text-[var(--text-secondary)]">
            <ShieldCheck
              className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p>
              Messages stay in browser memory only. Closing or leaving this session
              immediately clears the transcript and encryption key.
            </p>
          </div>
        </section>
      </div>

      {/* Bottom Leave action */}
      <div className="shrink-0 p-3 border-t border-[var(--border)] bg-[var(--bg-surface)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onLeave}
          className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg text-[13.5px] font-medium text-[var(--danger)] bg-[var(--danger-soft)] hover:opacity-90 transition-opacity"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Leave &amp; End Session</span>
        </button>
      </div>
    </aside>
  );
}
