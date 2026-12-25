import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { parseRoomInput } from '../../lib/roomUrl';
import { generateAnonymousName } from '../../lib/identity';

interface JoinRoomDialogProps {
  open: boolean;
  onClose: () => void;
  onJoin: (roomId: string, keyString: string, displayName: string) => Promise<boolean>;
}

export function JoinRoomDialog({ open, onClose, onJoin }: JoinRoomDialogProps) {
  const [inviteInput, setInviteInput] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setInviteInput('');
      setName(generateAnonymousName());
      setError('');
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseRoomInput(inviteInput);
    if (!parsed) {
      setError('Paste a full GhostChat invite link containing #room=...&k=...');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const ok = await onJoin(
        parsed.roomId,
        parsed.keyString,
        name.trim() || generateAnonymousName()
      );
      if (ok) {
        onClose();
      } else {
        setError('Could not decrypt or join this room. Check that the link is complete.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join Private Chat"
      description="Paste the invitation link shared with you. The encryption key stays inside your browser."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="join-link-input"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1.5"
          >
            Invitation link
          </label>
          <textarea
            id="join-link-input"
            rows={2}
            value={inviteInput}
            onChange={(e) => {
              setInviteInput(e.target.value);
              if (error) setError('');
            }}
            placeholder="https://.../#room=XXXX-XXXX&k=..."
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] font-mono text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none resize-none"
          />
          {error && (
            <p className="mt-1.5 text-[12px] text-[var(--danger)]" role="alert">
              {error}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="join-name-input"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1.5"
          >
            Anonymous display name
          </label>
          <input
            id="join-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={28}
            autoComplete="off"
            className="w-full h-10 px-3 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || !inviteInput.trim()}>
            {submitting ? 'Joining…' : 'Join Room'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
