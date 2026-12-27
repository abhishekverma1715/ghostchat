import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
  Send,
  Share2,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import type { SessionInfo } from '../../types/chat';
import {
  buildExternalShareLinks,
  canUseNativeShare,
  shareInviteLink,
} from '../../lib/share';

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
  const nativeShareAvailable = canUseNativeShare();

  useEffect(() => {
    if (!open) {
      setCopiedUrl(false);
      setCopiedCode(false);
    }
  }, [open]);

  if (!session) return null;

  const shareLinks = buildExternalShareLinks(session.inviteUrl);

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
      onCopied('Invite link copied');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } else {
      setCopiedCode(true);
      onCopied('Room ID copied');
      window.setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleNativeShare = async () => {
    const result = await shareInviteLink(session.inviteUrl);
    if (result === 'shared') {
      onCopied('Invite link shared');
    } else if (result === 'unsupported') {
      await copyText(session.inviteUrl, 'url');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite a Participant"
      description="Share this private link with one person. Anyone with the link can join this session while it stays open."
    >
      <div className="space-y-4">
        {/* Invite URL */}
        <div>
          <label
            htmlFor="invite-link-input"
            className="block text-[12px] font-medium uppercase tracking-wide text-[var(--text-muted)] mb-1.5"
          >
            Private invite link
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

        {/* Direct Share to Any App */}
        <div className="space-y-2">
          <div className="text-[12px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            Share directly
          </div>

          {nativeShareAvailable && (
            <Button
              variant="secondary"
              className="w-full h-10 justify-center"
              onClick={() => void handleNativeShare()}
            >
              <Share2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Share to any app</span>
            </Button>
          )}

          <div className="grid grid-cols-3 gap-2">
            <a
              href={shareLinks.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-hover)] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5 text-[#16a34a]" aria-hidden="true" />
              <span>WhatsApp</span>
            </a>
            <a
              href={shareLinks.telegram}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-hover)] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors"
            >
              <Send className="h-3.5 w-3.5 text-[#0284c7]" aria-hidden="true" />
              <span>Telegram</span>
            </a>
            <a
              href={shareLinks.email}
              className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-hover)] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors"
            >
              <Mail className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Email</span>
            </a>
          </div>
        </div>

        {/* Room Code */}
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
