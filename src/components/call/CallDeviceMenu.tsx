import { useEffect, useRef } from 'react';
import { Check, Mic, Speaker, Video } from 'lucide-react';
import type { CallType, MediaDeviceOption } from '../../types/call';
import { cn } from '../../lib/cn';

interface CallDeviceMenuProps {
  callType: CallType;
  devices: MediaDeviceOption[];
  selectedAudioIn: string;
  selectedVideoIn: string;
  selectedAudioOut: string;
  supportsSinkId: boolean;
  onSelect: (kind: 'audioinput' | 'videoinput' | 'audiooutput', deviceId: string) => void;
  onClose: () => void;
}

export function CallDeviceMenu({
  callType,
  devices,
  selectedAudioIn,
  selectedVideoIn,
  selectedAudioOut,
  supportsSinkId,
  onSelect,
  onClose,
}: CallDeviceMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const mics = devices.filter((d) => d.kind === 'audioinput');
  const cams = devices.filter((d) => d.kind === 'videoinput');
  const speakers = devices.filter((d) => d.kind === 'audiooutput');

  const renderGroup = (
    title: string,
    kind: 'audioinput' | 'videoinput' | 'audiooutput',
    items: MediaDeviceOption[],
    selected: string,
    Icon: typeof Mic
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="py-1.5">
        <div className="px-3 py-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/50">
          <Icon className="h-3 w-3" aria-hidden="true" />
          <span>{title}</span>
        </div>
        {items.map((item) => {
          const active = item.deviceId === selected;
          return (
            <button
              key={item.deviceId}
              type="button"
              onClick={() => {
                onSelect(kind, item.deviceId);
                onClose();
              }}
              className={cn(
                'w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-[12.5px] transition-colors',
                active
                  ? 'bg-white/12 text-white font-medium'
                  : 'text-white/80 hover:bg-white/8 hover:text-white'
              )}
            >
              <span className="truncate">{item.label}</span>
              {active && <Check className="h-3.5 w-3.5 text-teal-400 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    );
  };

  const hasAny =
    mics.length > 0 ||
    (callType === 'video' && cams.length > 0) ||
    (supportsSinkId && speakers.length > 0);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Audio and video device selection"
      className="absolute bottom-full mb-3 right-0 z-50 w-[264px] max-w-[calc(100vw-2rem)] rounded-xl border border-white/12 bg-[#161e26] shadow-2xl divide-y divide-white/10 animate-pop-in overflow-hidden"
    >
      {!hasAny ? (
        <div className="px-3 py-4 text-[12.5px] text-white/60 text-center">
          No selectable devices reported by browser.
        </div>
      ) : (
        <>
          {renderGroup('Microphone', 'audioinput', mics, selectedAudioIn, Mic)}
          {callType === 'video' &&
            renderGroup('Camera', 'videoinput', cams, selectedVideoIn, Video)}
          {supportsSinkId &&
            renderGroup('Speaker', 'audiooutput', speakers, selectedAudioOut, Speaker)}
        </>
      )}
    </div>
  );
}
