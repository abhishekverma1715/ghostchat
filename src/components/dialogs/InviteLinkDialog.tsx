import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import type { SessionInfo } from '../../types/chat';

interface InviteLinkDialogProps {
  open: boolean;
  session: SessionInfo | null;
  onClose: () => void;
  onCopied: (label: string) => void;
}

export function InviteLinkDialog({
  open,
  session,
  onClose,
  onCopied,
}: InviteLinkDialogProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!open) {
      setCopiedUrl(false);
      setCopiedCode(false);
    }
  }, [open]);

  if (!session) return null;

  const copyText = async (text: string, type: 'url' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    if (type === 'url') {
      setCopiedUrl(true);
      onCopied('Invite link copied to clipboard');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } else {
      setCopiedCode(true);
      onCopied('Room ID copied');
      window.setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite a Participant"
      description="Share this private link with one person. Anyone with the link can decrypt this session while it is open."
    >
      <div className="space-y-4">
        <div>
          <label
            htmlFor="invite-link-input"
            className="block text-[12px] font-medium uppercase tracking-wide text-[var(--text-muted)] mb-1.5"
          >
            Encrypted invite link
          </label>
          <div className="flex items-center gap-2">
            <input
              id="invite-link-input"
              type="text"
              readOnly
              value={session.inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] font-mono text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
            <Button
              variant={copiedUrl ? 'secondary' : 'primary'}
              onClick={() => void copyText(session.inviteUrl, 'url')}
              className="h-10 shrink-0"
            >
              {copiedUrl ? (
                <>
                  <Check className="h-4 w-4 text-[var(--online)]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] px-3.5 py-2.5 bg-[var(--bg-surface-subtle)]">
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Session ID
            </div>
            <div className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {session.roomId}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void copyText(session.roomId, 'code')}
          >
            {copiedCode ? (
              <Check className="h-3.5 w-3.5 text-[var(--online)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedCode ? 'Copied' : 'Copy ID'}</span>
          </Button>
        </div>

        <div className="flex items-start gap-2.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
          <ShieldCheck
            className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <span className="font-medium text-[var(--text-primary)]">Key fingerprint: </span>
            <span className="font-mono text-[11px] tabular-nums">{session.fingerprint}</span>
            <p className="mt-1 text-[var(--text-muted)]">
              Open this link on any phone, laptop, or second browser tab to connect
              instantly — all messages are encrypted before leaving your device.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <a
            href={session.inviteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--accent)] hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open in new tab</span>
          </a>
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}
