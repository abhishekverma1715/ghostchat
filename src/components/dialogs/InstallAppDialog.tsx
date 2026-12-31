import { Download, MoreVertical, Share, Smartphone } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

interface InstallAppDialogProps {
  open: boolean;
  isIos: boolean;
  canPromptDirectly: boolean;
  onInstallNow: () => void | Promise<void>;
  onClose: () => void;
}

export function InstallAppDialog({
  open,
  isIos,
  canPromptDirectly,
  onInstallNow,
  onClose,
}: InstallAppDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Install GhostChat App"
      description="Use GhostChat like a native mobile app — full screen, fast launch, and home-screen access with no app store needed."
      maxWidthClass="max-w-sm"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-3">
          <img
            src="/icon-192.png"
            alt="GhostChat app icon"
            className="h-12 w-12 rounded-xl shrink-0"
          />
          <div className="min-w-0 leading-tight">
            <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
              GhostChat
            </div>
            <div className="mt-1 text-[12px] text-[var(--text-muted)]">
              Private encrypted chat &amp; calling
            </div>
          </div>
        </div>

        {canPromptDirectly ? (
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={onClose}>
              Not now
            </Button>
            <Button onClick={() => void onInstallNow()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Install App</span>
            </Button>
          </div>
        ) : isIos ? (
          <ol className="space-y-2.5 text-[13px] text-[var(--text-secondary)]">
            <li className="flex items-start gap-2.5">
              <Share className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Tap the <strong className="text-[var(--text-primary)]">Share</strong> icon in Safari&apos;s bottom bar.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Smartphone className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Scroll down and choose <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-[13px] text-[var(--text-secondary)]">
            <li className="flex items-start gap-2.5">
              <MoreVertical className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Open your browser menu (<strong className="text-[var(--text-primary)]">⋮</strong> in Chrome or Edge).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Download className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Tap <strong className="text-[var(--text-primary)]">Install app</strong> or <strong className="text-[var(--text-primary)]">Add to Home screen</strong>.
              </span>
            </li>
          </ol>
        )}

        {!canPromptDirectly && (
          <div className="flex justify-end pt-1">
            <Button variant="secondary" onClick={onClose}>
              Got it
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
