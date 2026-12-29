import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  Lock,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  RefreshCw,
  SlidersHorizontal,
  Video,
  VideoOff,
} from 'lucide-react';
import type {
  CallState,
  CallStatsSnapshot,
  CallType,
  MediaDeviceOption,
  RemoteMediaState,
} from '../../types/call';
import { formatDuration } from '../../lib/format';
import { cn } from '../../lib/cn';
import { CallNetworkIndicator } from './CallNetworkIndicator';
import { CallDeviceMenu } from './CallDeviceMenu';

type SinkableMediaElement = HTMLMediaElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

interface CallOverlayProps {
  visible: boolean;
  peerName: string;
  peerInitials: string;
  peerAvatarColor: string;
  callState: CallState;
  callType: CallType;
  statusMessage: string | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  remoteMedia: RemoteMediaState;
  facingMode: 'user' | 'environment';
  elapsedMs: number;
  stats: CallStatsSnapshot;
  safetyCode: string | null;
  dtlsVerified: boolean;
  maximumPrivacyMode: boolean;
  devices: MediaDeviceOption[];
  selectedAudioIn: string;
  selectedVideoIn: string;
  selectedAudioOut: string;
  onMinimize: () => void;
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onSwitchCamera: () => void;
  onSelectDevice: (kind: 'audioinput' | 'videoinput' | 'audiooutput', deviceId: string) => void;
  onEnd: () => void;
}

export function CallOverlay({
  visible,
  peerName,
  peerInitials,
  peerAvatarColor,
  callState,
  callType,
  statusMessage,
  localStream,
  remoteStream,
  audioMuted,
  videoMuted,
  remoteMedia,
  facingMode,
  elapsedMs,
  stats,
  safetyCode,
  dtlsVerified,
  maximumPrivacyMode,
  devices,
  selectedAudioIn,
  selectedVideoIn,
  selectedAudioOut,
  onMinimize,
  onToggleMute,
  onToggleVideo,
  onSwitchCamera,
  onSelectDevice,
  onEnd,
}: CallOverlayProps) {
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [deviceMenuOpen, setDeviceMenuOpen] = useState(false);
  const [pipOffset, setPipOffset] = useState<{ x: number; y: number } | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const supportsSinkId =
    typeof HTMLMediaElement !== 'undefined' &&
    typeof (HTMLMediaElement.prototype as SinkableMediaElement).setSinkId === 'function';

  // Bind remote audio stream (stays active even when call UI is minimized!)
  useEffect(() => {
    const el = remoteAudioRef.current as SinkableMediaElement | null;
    if (!el) return;
    if (el.srcObject !== remoteStream) {
      el.srcObject = remoteStream;
    }
    if (remoteStream) {
      void el
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
    } else {
      setAudioBlocked(false);
    }
    if (supportsSinkId && selectedAudioOut && el.setSinkId) {
      void el.setSinkId(selectedAudioOut).catch(() => undefined);
    }
  }, [remoteStream, selectedAudioOut, supportsSinkId]);

  // Bind remote video stream
  useEffect(() => {
    const el = remoteVideoRef.current;
    if (!el) return;
    if (el.srcObject !== remoteStream) {
      el.srcObject = remoteStream;
    }
    if (remoteStream) {
      void el.play().catch(() => undefined);
    }
  }, [remoteStream, visible, callType]);

  // Bind local preview stream
  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    if (el.srcObject !== localStream) {
      el.srcObject = localStream;
    }
    if (localStream) {
      void el.play().catch(() => undefined);
    }
  }, [localStream, visible, callType]);

  // Close menu when hiding overlay
  useEffect(() => {
    if (!visible) setDeviceMenuOpen(false);
  }, [visible]);

  const handlePipPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const pip = pipRef.current;
    if (!stage || !pip) return;
    const stageRect = stage.getBoundingClientRect();
    const pipRect = pip.getBoundingClientRect();
    const currentX = pipOffset?.x ?? pipRect.left - stageRect.left;
    const currentY = pipOffset?.y ?? pipRect.top - stageRect.top;
    dragStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: currentX,
      originY: currentY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePipPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const stage = stageRef.current;
    const pip = pipRef.current;
    if (!drag || !stage || !pip) return;

    const maxX = Math.max(12, stage.clientWidth - pip.offsetWidth - 12);
    const maxY = Math.max(68, stage.clientHeight - pip.offsetHeight - 104);
    const nextX = Math.min(maxX, Math.max(12, drag.originX + (event.clientX - drag.startX)));
    const nextY = Math.min(maxY, Math.max(68, drag.originY + (event.clientY - drag.startY)));
    setPipOffset({ x: nextX, y: nextY });
  };

  const handlePipPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const remoteHasVideoTrack = Boolean(
    remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live')
  );
  const showRemoteVideo =
    callType === 'video' && remoteHasVideoTrack && !remoteMedia.videoMuted && callState === 'CONNECTED';

  const label =
    statusMessage ??
    (callState === 'CONNECTED'
      ? formatDuration(elapsedMs)
      : callState === 'RINGING'
        ? 'Ringing…'
        : callState === 'OUTGOING'
          ? 'Calling…'
          : callState === 'CONNECTING'
            ? 'Connecting…'
            : callState === 'RECONNECTING'
              ? 'Reconnecting…'
              : callState === 'REJECTED'
                ? 'Call declined'
                : callState === 'BUSY'
                  ? 'Busy'
                  : callState === 'FAILED'
                    ? 'Call failed'
                    : 'Call ended');

  const isTerminal =
    callState === 'REJECTED' ||
    callState === 'BUSY' ||
    callState === 'FAILED' ||
    callState === 'ENDED';

  return (
    <>
      {/* Persistent audio output stays live even while call UI is minimized */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />

      {visible && (
        <div
          ref={stageRef}
          role="dialog"
          aria-modal="true"
          aria-label={`${callType === 'video' ? 'Video' : 'Audio'} call with ${peerName}`}
          className="fixed inset-0 z-50 flex flex-col bg-[#0f161d] text-white select-none animate-fade-in"
        >
          {/* Remote Video Canvas (when video call) */}
          {callType === 'video' && (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted
              className={cn(
                'absolute inset-0 h-full w-full object-cover transition-opacity duration-200',
                showRemoteVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'
              )}
            />
          )}

          {/* Top Status Bar */}
          <div className="relative z-20 flex items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-black/55 to-transparent">
            <div className="flex items-center gap-2.5 min-w-0">
              {!isTerminal && (
                <button
                  type="button"
                  onClick={onMinimize}
                  aria-label="Minimize call to chat"
                  title="Back to chat"
                  className="h-9 w-9 shrink-0 rounded-lg inline-flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <Minimize2 className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              )}
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[15px] font-semibold truncate">{peerName}</span>
                  {remoteMedia.audioMuted && callState === 'CONNECTED' && (
                    <span
                      title={`${peerName} is muted`}
                      className="inline-flex items-center gap-1 rounded bg-white/15 px-1.5 py-0.5 text-[10.5px] font-medium text-white/90"
                    >
                      <MicOff className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[12px] text-white/75 tabular-nums">
                  <span>{label}</span>
                  {dtlsVerified && (
                    <span
                      title={safetyCode ? `Session verified (${safetyCode})` : 'DTLS-SRTP encrypted call'}
                      className="inline-flex items-center gap-1 text-teal-300 text-[11.5px]"
                    >
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Encrypted</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {maximumPrivacyMode && (
                <span className="hidden sm:inline-flex items-center rounded px-2 py-0.5 text-[10.5px] font-medium bg-teal-500/20 text-teal-200 border border-teal-400/25">
                  Relay Privacy
                </span>
              )}
              <CallNetworkIndicator stats={stats} />
            </div>
          </div>

          {/* Center Stage (Audio call or video placeholder while connecting / cam off) */}
          {!showRemoteVideo && (
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
              <div className="relative mb-5">
                {(callState === 'OUTGOING' || callState === 'RINGING') && (
                  <span
                    className="absolute -inset-3 rounded-full border border-teal-400/40 animate-ping"
                    aria-hidden="true"
                  />
                )}
                <span
                  className="relative h-24 w-24 sm:h-28 sm:w-28 rounded-full inline-flex items-center justify-center text-[30px] sm:text-[34px] font-semibold text-white shadow-lg"
                  style={{ backgroundColor: peerAvatarColor }}
                  aria-hidden="true"
                >
                  {peerInitials}
                </span>
              </div>

              <h2 className="text-[22px] font-semibold tracking-[-0.015em]">{peerName}</h2>
              <p className="mt-1.5 text-[14px] text-white/70 tabular-nums">{label}</p>

              {dtlsVerified && (
                <div
                  title={safetyCode ? `Session verified (${safetyCode})` : 'DTLS-SRTP encrypted'}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/8 border border-white/12 px-3 py-1 text-[11.5px] text-white/80"
                >
                  <Lock className="h-3 w-3 text-teal-400" aria-hidden="true" />
                  <span>End-to-end encrypted</span>
                </div>
              )}

              {audioBlocked && callState === 'CONNECTED' && (
                <button
                  type="button"
                  onClick={() => {
                    const el = remoteAudioRef.current;
                    if (!el) return;
                    void el
                      .play()
                      .then(() => setAudioBlocked(false))
                      .catch(() => undefined);
                  }}
                  className="mt-4 rounded-full bg-teal-500/20 border border-teal-400/40 px-4 py-1.5 text-[12.5px] font-medium text-teal-200 hover:bg-teal-500/30 transition-colors"
                >
                  Tap to enable call audio
                </button>
              )}

              {stats.audioOnlyFallbackActive && callType === 'video' && (
                <p className="mt-3 text-[12px] text-amber-300/90 max-w-xs">
                  Weak network detected — video bitrate lowered automatically for smoother audio.
                </p>
              )}
            </div>
          )}

          {showRemoteVideo && <div className="flex-1" />}

          {/* Floating Draggable Local PiP Video */}
          {callType === 'video' && localStream && !isTerminal && (
            <div
              ref={pipRef}
              onPointerDown={handlePipPointerDown}
              onPointerMove={handlePipPointerMove}
              onPointerUp={handlePipPointerUp}
              style={
                pipOffset
                  ? { left: `${pipOffset.x}px`, top: `${pipOffset.y}px` }
                  : undefined
              }
              className={cn(
                'absolute z-30 w-[108px] h-[152px] sm:w-[148px] sm:h-[204px] rounded-xl overflow-hidden border border-white/20 bg-[#1a2430] shadow-xl cursor-grab active:cursor-grabbing touch-none',
                !pipOffset && 'right-3 sm:right-5 bottom-[104px] sm:bottom-[108px]'
              )}
              aria-label="Your camera preview (drag to reposition)"
            >
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={cn(
                  'h-full w-full object-cover',
                  facingMode === 'user' && 'scale-x-[-1]',
                  videoMuted && 'opacity-0'
                )}
              />
              {videoMuted && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-white/60 text-[11px]">
                  <VideoOff className="h-5 w-5" aria-hidden="true" />
                  <span>Camera off</span>
                </div>
              )}
            </div>
          )}

          {/* Bottom Control Bar */}
          <div className="relative z-20 px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/65 to-transparent">
            <div className="mx-auto max-w-md flex items-center justify-center gap-3 sm:gap-4">
              {/* Mute / Unmute */}
              <button
                type="button"
                disabled={isTerminal || !localStream}
                onClick={onToggleMute}
                aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={audioMuted}
                title={audioMuted ? 'Unmute' : 'Mute'}
                className={cn(
                  'h-12 w-12 rounded-full inline-flex items-center justify-center transition-colors disabled:opacity-40',
                  audioMuted
                    ? 'bg-white text-[#111b21]'
                    : 'bg-white/15 text-white hover:bg-white/25'
                )}
              >
                {audioMuted ? (
                  <MicOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Mic className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              {/* Camera On / Off */}
              {callType === 'video' && (
                <button
                  type="button"
                  disabled={isTerminal || !localStream}
                  onClick={onToggleVideo}
                  aria-label={videoMuted ? 'Turn camera on' : 'Turn camera off'}
                  aria-pressed={videoMuted}
                  title={videoMuted ? 'Turn camera on' : 'Turn camera off'}
                  className={cn(
                    'h-12 w-12 rounded-full inline-flex items-center justify-center transition-colors disabled:opacity-40',
                    videoMuted
                      ? 'bg-white text-[#111b21]'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  )}
                >
                  {videoMuted ? (
                    <VideoOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Video className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              )}

              {/* Switch Camera (Front / Back) */}
              {callType === 'video' && (
                <button
                  type="button"
                  disabled={isTerminal || !localStream}
                  onClick={() => void onSwitchCamera()}
                  aria-label="Switch front or back camera"
                  title="Switch camera"
                  className="h-12 w-12 rounded-full inline-flex items-center justify-center bg-white/15 text-white hover:bg-white/25 transition-colors disabled:opacity-40"
                >
                  <RefreshCw className="h-5 w-5" aria-hidden="true" />
                </button>
              )}

              {/* Device Selector */}
              <div className="relative">
                <button
                  type="button"
                  disabled={isTerminal}
                  onClick={() => setDeviceMenuOpen((prev) => !prev)}
                  aria-label="Select microphone, camera, or speaker"
                  aria-expanded={deviceMenuOpen}
                  title="Devices"
                  className={cn(
                    'h-12 w-12 rounded-full inline-flex items-center justify-center transition-colors disabled:opacity-40',
                    deviceMenuOpen
                      ? 'bg-white text-[#111b21]'
                      : 'bg-white/15 text-white hover:bg-white/25'
                  )}
                >
                  <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
                </button>

                {deviceMenuOpen && (
                  <CallDeviceMenu
                    callType={callType}
                    devices={devices}
                    selectedAudioIn={selectedAudioIn}
                    selectedVideoIn={selectedVideoIn}
                    selectedAudioOut={selectedAudioOut}
                    supportsSinkId={supportsSinkId}
                    onSelect={onSelectDevice}
                    onClose={() => setDeviceMenuOpen(false)}
                  />
                )}
              </div>

              {/* End Call */}
              <button
                type="button"
                onClick={onEnd}
                aria-label="End call"
                title="End call"
                className="h-12 px-5 rounded-full inline-flex items-center justify-center gap-2 bg-[#dc2626] text-white hover:bg-[#b91c1c] transition-colors"
              >
                <PhoneOff className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
