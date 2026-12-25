import { Check, Copy, Link2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui/Button';

interface WaitingBannerProps {
  inviteUrl: string;
  onOpenInvite: () => void;
  onStartDemoPeer: () => void;
  onCopied: (message: string) => void;
}

export function WaitingBanner({
  inviteUrl,
  onOpenInvite,
  onStartDemoPeer,
  onCopied,
}: WaitingBannerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = inviteUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    onCopied('Invite link copied to clipboard');
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto my-4 max-w-md rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-5 py-5 text-center shadow-[var(--shadow-bubble)] animate-fade-in">
      <div className="mx-auto mb-3 h-10 w-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center">
        <Link2 className="h-[18px] w-[18px]" aria-hidden="true" />
      </div>
      <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
        Waiting for the other participant
      </h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
        Share your invite link with the other person on any device or browser. As soon as
        they open it, both ends connect over an encrypted real-time channel.
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" onClick={() => void handleCopy()}>
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy Invite Link</span>
            </>
          )}
        </Button>
        <Button variant="secondary" size="sm" onClick={onOpenInvite}>
          View Details
        </Button>
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--border)]">
        <button
          type="button"
          onClick={onStartDemoPeer}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Try conversation with a local demo peer</span>
        </button>
      </div>
    </div>
  );
}
