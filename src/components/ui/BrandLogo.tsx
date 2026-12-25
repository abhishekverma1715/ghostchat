import { cn } from '../../lib/cn';

interface BrandLogoProps {
  size?: 'sm' | 'md';
  showText?: boolean;
  className?: string;
}

export function BrandLogo({ size = 'md', showText = true, className }: BrandLogoProps) {
  const iconSize = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const textSize = size === 'sm' ? 'text-[15px]' : 'text-[17px]';

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        className={cn(iconSize, 'shrink-0')}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" fill="var(--accent)" />
        <path
          d="M16 6.5c-4.418 0-8 3.582-8 8v8.25c0 .75.87 1.16 1.45.68l2.06-1.7a1 1 0 0 1 1.28 0l1.93 1.6a1 1 0 0 0 1.28 0l1.93-1.6a1 1 0 0 1 1.28 0l2.06 1.7c.58.48 1.45.07 1.45-.68V14.5c0-4.418-3.582-8-8-8Z"
          fill="#FFFFFF"
        />
        <circle cx="13.2" cy="14.6" r="1.45" fill="var(--accent)" />
        <circle cx="18.8" cy="14.6" r="1.45" fill="var(--accent)" />
      </svg>
      {showText && (
        <span
          className={cn(
            textSize,
            'font-semibold tracking-[-0.02em] text-[var(--text-primary)]'
          )}
        >
          GhostChat
        </span>
      )}
    </span>
  );
}
