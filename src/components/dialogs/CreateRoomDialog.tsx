import { useEffect, useState, type FormEvent } from 'react';
import { Lock, RefreshCw, Share2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { generateAnonymousName } from '../../lib/identity';

interface CreateRoomDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (displayName: string, shareImmediately?: boolean) => void | Promise<void>;
}

export function CreateRoomDialog({ open, onClose, onCreate }: CreateRoomDialogProps) {
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setName(generateAnonymousName());
      setSubmitting(false);
    }
  }, [open]);

  const submitWithOption = async (shareImmediately: boolean) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onCreate(name.trim() || generateAnonymousName(), shareImmediately);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitWithOption(false);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Private Chat"
      description="A fresh AES-256-GCM encryption key is generated locally in your browser."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="create-room-name"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1.5"
          >
            Anonymous display name
          </label>
          <div className="flex items-center gap-2">
            <input
              id="create-room-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              placeholder="e.g. CipherFox"
              autoComplete="off"
              className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
            <Button
              variant="secondary"
              size="icon"
              className="h-10 w-10 shrink-0"
              onClick={() => setName(generateAnonymousName())}
              aria-label="Generate another anonymous name"
              title="Randomize name"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">
            No account or email required. This name exists only for this session.
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] px-3 py-2.5">
          <Lock className="h-4 w-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)]">
            The decryption key lives solely inside your invite link (after{' '}
            <code className="font-mono text-[11px]">#</code>) and is wiped when you leave.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            disabled={submitting}
            onClick={() => void submitWithOption(true)}
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            <span>Create &amp; Share</span>
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create Room'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
