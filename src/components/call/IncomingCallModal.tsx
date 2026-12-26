import { Lock, Phone, PhoneOff, Video } from 'lucide-react';
import type { CallType } from '../../types/call';

interface IncomingCallModalProps {
  callerName: string;
  callerInitials: string;
  callerAvatarColor: string;
  callType: CallType;
  onAccept: () => void;
  onReject: () => void;
}

export function IncomingCallModal({
  callerName,
  callerInitials,
  callerAvatarColor,
  callType,
  onAccept,
  onReject,
}: IncomingCallModalProps) {
  return (
    <div
      className="fixed inset-x-0 top-3 sm:top-5 z-50 flex justify-center px-3 pointer-events-none"
      role="alertdialog"
      aria-modal="false"
      aria-label={`Incoming ${callType} call from ${callerName}`}
    >
      <div className="pointer-events-auto w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-popover)] animate-pop-in">
        <div className="flex items-center gap-3">
          <span
            className="h-11 w-11 rounded-full shrink-0 inline-flex items-center justify-center text-[14px] font-semibold text-white ring-2 ring-[var(--accent)]/40"
            style={{ backgroundColor: callerAvatarColor }}
            aria-hidden="true"
          >
            {callerInitials}
          </span>

          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
              {callerName}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)]">
              {callType === 'video' ? (
                <Video className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
              ) : (
                <Phone className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
              )}
              <span>Incoming {callType} call</span>
              <span className="text-[var(--text-muted)]">·</span>
              <Lock className="h-3 w-3 text-[var(--accent)] shrink-0" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onReject}
            aria-label="Decline call"
            className="h-10 rounded-lg inline-flex items-center justify-center gap-2 text-[13.5px] font-medium bg-[var(--danger)] text-white hover:bg-[var(--danger-hover)] transition-colors"
          >
            <PhoneOff className="h-4 w-4" aria-hidden="true" />
            <span>Decline</span>
          </button>
          <button
            type="button"
            onClick={onAccept}
            aria-label={`Accept ${callType} call`}
            className="h-10 rounded-lg inline-flex items-center justify-center gap-2 text-[13.5px] font-medium bg-[#16a34a] text-white hover:bg-[#15803d] transition-colors"
          >
            {callType === 'video' ? (
              <Video className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Phone className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
}
