import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

interface LeaveConfirmDialogProps {
  open: boolean;
  roomId: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function LeaveConfirmDialog({
  open,
  roomId,
  onClose,
  onConfirm,
}: LeaveConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Leave and end session?"
      description={`Leaving room ${roomId} permanently clears all messages and wipes the encryption key from memory.`}
      maxWidthClass="max-w-sm"
    >
      <div className="flex items-center justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Stay in Chat
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          Leave Chat
        </Button>
      </div>
    </Modal>
  );
}
