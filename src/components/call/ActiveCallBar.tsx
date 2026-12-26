import { Maximize2, Mic, MicOff, Phone, PhoneOff, Video } from 'lucide-react';
import type { CallState, CallType } from '../../types/call';
import { formatDuration } from '../../lib/format';

interface ActiveCallBarProps {
  peerName: string;
  callType: CallType;
  callState: CallState;
  elapsedMs: number;
  audioMuted: boolean;
  onExpand: () => void;
  onToggleMute: () => void;
  onEnd: () => void;
}

export function ActiveCallBar({
  peerName,
  callType,
  callState,
  elapsedMs,
  audioMuted,
  onExpand,
  onToggleMute,
  onEnd,
}: ActiveCallBarProps) {
  const statusText =
    callState === 'CONNECTED'
      ? formatDuration(elapsedMs)
      : callState === 'RECONNECTING'
        ? 'Reconnecting…'
        : callState === 'RINGING'
          ? 'Ringing…'
          : 'Calling…';

  return (
    <div className="shrink-0 h-11 px-3 sm:px-4 flex items-center justify-between gap-2 bg-[var(--accent)] text-white border-b border-black/10">
      <button
        type="button"
        onClick={onExpand}
        className="flex items-center gap-2 min-w-0 flex-1 text-left"
        aria-label="Return to active call"
      >
        {callType === 'video' ? (
          <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span className="text-[13px] font-medium truncate">{peerName}</span>
        <span className="text-[12px] text-white/85 tabular-nums shrink-0">
          · {statusText}
        </span>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center hover:bg-white/15 transition-colors"
        >
          {audioMuted ? (
            <MicOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={onExpand}
          aria-label="Expand call view"
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center hover:bg-white/15 transition-colors"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onEnd}
          aria-label="End call"
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center bg-[#dc2626] hover:bg-[#b91c1c] transition-colors"
        >
          <PhoneOff className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
