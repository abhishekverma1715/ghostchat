import { Lock } from 'lucide-react';
import { cn } from '../../lib/cn';

interface EncryptionBadgeProps {
  compact?: boolean;
  label?: string;
  className?: string;
}

export function EncryptionBadge({
  compact = false,
  label,
  className,
}: EncryptionBadgeProps) {
  return (
    <span
      title="Messages are end-to-end encrypted with AES-256-GCM"
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-medium whitespace-nowrap select-none',
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-[11.5px]',
        className
      )}
    >
      <Lock className={compact ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'} aria-hidden="true" />
      <span>{label ?? (compact ? 'Encrypted' : 'AES-256-GCM Encrypted')}</span>
    </span>
  );
}
