import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import type { ToastItem } from '../../types/chat';
import { cn } from '../../lib/cn';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'warning' || toast.tone === 'danger'
              ? AlertTriangle
              : Info;

        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px] font-medium shadow-[var(--shadow-popover)] animate-pop-in',
              'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border)]'
            )}
          >
            <Icon
              className={cn(
                'h-4 w-4 shrink-0',
                toast.tone === 'success' && 'text-[var(--online)]',
                toast.tone === 'warning' && 'text-[var(--warning)]',
                toast.tone === 'danger' && 'text-[var(--danger)]',
                (!toast.tone || toast.tone === 'default') && 'text-[var(--accent)]'
              )}
              aria-hidden="true"
            />
            <span className="flex-1 min-w-0 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
