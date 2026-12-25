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
      className="fixed bottom-[76px] left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-xs pointer-events-none"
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
              'pointer-events-auto flex items-center gap-2 rounded-full border px-3.5 py-2 text-[12.5px] font-medium shadow-[var(--shadow-popover)] animate-pop-in',
              'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border)]'
            )}
          >
            <Icon
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                toast.tone === 'success' && 'text-[var(--online)]',
                toast.tone === 'warning' && 'text-[var(--warning)]',
                toast.tone === 'danger' && 'text-[var(--danger)]',
                (!toast.tone || toast.tone === 'default') && 'text-[var(--accent)]'
              )}
              aria-hidden="true"
            />
            <span className="flex-1 min-w-0 truncate">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="h-5 w-5 shrink-0 inline-flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
