import { useRef, useState, useEffect, type DragEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type {
  ChatMessage,
  ConnectionState,
  ImageAttachment,
  Participant,
  RelayStatus,
  ReplyReference,
  SessionInfo,
  ThemeMode,
} from '../../types/chat';
import { processImageForSend } from '../../lib/image';
import type {
  CallState,
  CallStatsSnapshot,
  CallType,
  IceCredentialsResponse,
  MediaDeviceOption,
  RemoteMediaState,
} from '../../types/call';
import { ChatHeader } from './ChatHeader';
import { ChatSidebar } from './ChatSidebar';
import { MessageList } from './MessageList';
import { MessageComposer } from './MessageComposer';
import { ImageLightbox } from './ImageLightbox';
import { ActiveCallBar } from '../call/ActiveCallBar';
import { IncomingCallModal } from '../call/IncomingCallModal';
import { CallOverlay } from '../call/CallOverlay';

interface IncomingCallData {
  callId: string;
  callerId: string;
  callerName: string;
  callerInitials: string;
  callerAvatarColor: string;
  callType: CallType;
}

interface CallControlsProps {
  callState: CallState;
  callType: CallType;
  incomingCall: IncomingCallData | null;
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
  minimized: boolean;
  devices: MediaDeviceOption[];
  selectedAudioIn: string;
  selectedVideoIn: string;
  selectedAudioOut: string;
  iceInfo: IceCredentialsResponse | null;
  maximumPrivacyMode: boolean;
  onSetMinimized: (minimized: boolean) => void;
  onSetMaximumPrivacyMode: (enabled: boolean) => void;
  onStartCall: (type: CallType) => void;
  onAcceptIncoming: () => void;
  onRejectIncoming: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onSwitchCamera: () => void;
  onSelectDevice: (kind: 'audioinput' | 'videoinput' | 'audiooutput', deviceId: string) => void;
}

interface ChatLayoutProps {
  session: SessionInfo;
  self: Participant;
  peer: Participant | null;
  peerCount: number;
  messages: ChatMessage[];
  connectionState: ConnectionState;
  relayStatus: RelayStatus;
  peerTyping: boolean;
  replyTarget: ReplyReference | null;
  theme: ThemeMode;
  call: CallControlsProps;
  onToggleTheme: () => void;
  onSend: (text: string, image?: ImageAttachment) => void;
  onImageError: (message: string) => void;
  onTyping: (isTyping: boolean) => void;
  onReply: (ref: ReplyReference | null) => void;
  onReact: (messageId: string, emoji: string) => void;
  onCopy: (text: string) => void;
  onOpenInvite: () => void;
  onStartDemoPeer: () => void;
  onRequestLeave: () => void;
  onCopied: (message: string) => void;
}

export function ChatLayout({
  session,
  self,
  peer,
  peerCount,
  messages,
  connectionState,
  relayStatus,
  peerTyping,
  replyTarget,
  theme,
  call,
  onToggleTheme,
  onSend,
  onImageError,
  onTyping,
  onReply,
  onReact,
  onCopy,
  onOpenInvite,
  onStartDemoPeer,
  onRequestLeave,
  onCopied,
}: ChatLayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [stagedImage, setStagedImage] = useState<ImageAttachment | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [lightbox, setLightbox] = useState<{
    image: ImageAttachment;
    caption: string;
    senderName: string;
  } | null>(null);
  const dragDepthRef = useRef(0);
  const [viewportStyle, setViewportStyle] = useState<{ height: string; top: string } | undefined>(
    undefined
  );
  const drawerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(drawerRef, drawerOpen, () => setDrawerOpen(false));

  // Keep mobile header pinned and composer right above the soft keyboard on iOS/Android
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const updateViewport = () => {
      const isKeyboardOpen = window.innerHeight - vv.height > 120;
      if (isKeyboardOpen) {
        setViewportStyle({
          height: `${Math.round(vv.height)}px`,
          top: `${Math.round(vv.offsetTop)}px`,
        });
      } else {
        setViewportStyle(undefined);
      }
    };

    vv.addEventListener('resize', updateViewport);
    vv.addEventListener('scroll', updateViewport);
    return () => {
      vv.removeEventListener('resize', updateViewport);
      vv.removeEventListener('scroll', updateViewport);
    };
  }, []);

  const userMessageCount = messages.filter((m) => m.kind !== 'system').length;

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingImage(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingImage(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingImage(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    void processImageForSend(file)
      .then((processed) => setStagedImage(processed))
      .catch((err) =>
        onImageError(err instanceof Error ? err.message : 'Could not process image.')
      );
  };
  const canStartCall =
    !session.demoMode && Boolean(peer?.online) && peerCount === 1 && call.callState === 'IDLE';
  const hasCallOverlay =
    call.callState !== 'IDLE' && call.callState !== 'INCOMING';
  const showActiveBar = hasCallOverlay && call.minimized;
  const showOverlay = hasCallOverlay && !call.minimized;

  return (
    <div
      style={viewportStyle}
      className={`fixed inset-x-0 flex overflow-hidden bg-[var(--bg-app)] ${
        viewportStyle ? '' : 'top-0 bottom-0'
      }`}
    >
      {/* Desktop / Tablet Persistent Left Sidebar */}
      <div className="hidden md:flex h-full shrink-0">
        <ChatSidebar
          session={session}
          self={self}
          peer={peer}
          connectionState={connectionState}
          relayStatus={relayStatus}
          peerTyping={peerTyping}
          messageCount={userMessageCount}
          theme={theme}
          iceInfo={call.iceInfo}
          maximumPrivacyMode={call.maximumPrivacyMode}
          onToggleMaximumPrivacyMode={call.onSetMaximumPrivacyMode}
          onToggleTheme={onToggleTheme}
          onOpenInvite={onOpenInvite}
          onLeave={onRequestLeave}
          onCopied={onCopied}
        />
      </div>

      {/* Mobile Session Info Slide-over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden flex justify-end bg-black/45 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Session details drawer"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div
            ref={drawerRef}
            tabIndex={-1}
            className="w-full max-w-[320px] h-full bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
          >
            <ChatSidebar
              session={session}
              self={self}
              peer={peer}
              connectionState={connectionState}
              relayStatus={relayStatus}
              peerTyping={peerTyping}
              messageCount={userMessageCount}
              theme={theme}
              iceInfo={call.iceInfo}
              maximumPrivacyMode={call.maximumPrivacyMode}
              onToggleMaximumPrivacyMode={call.onSetMaximumPrivacyMode}
              onToggleTheme={onToggleTheme}
              onOpenInvite={() => {
                setDrawerOpen(false);
                onOpenInvite();
              }}
              onLeave={() => {
                setDrawerOpen(false);
                onRequestLeave();
              }}
              onCopied={onCopied}
              onCloseDrawer={() => setDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main Conversation Column */}
      <main
        className="relative flex-1 flex flex-col min-w-0 h-full bg-[var(--bg-surface)]"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDraggingImage && (
          <div className="pointer-events-none fixed md:absolute inset-0 z-30 flex items-center justify-center bg-[var(--bg-surface)]/85 border-2 border-dashed border-[var(--accent)] m-2 rounded-xl animate-fade-in">
            <div className="flex flex-col items-center gap-2 text-[var(--accent)]">
              <ImagePlus className="h-8 w-8" aria-hidden="true" />
              <span className="text-[14.5px] font-semibold">Drop image to send securely</span>
            </div>
          </div>
        )}
        <ChatHeader
          peer={peer}
          roomId={session.roomId}
          connectionState={connectionState}
          relayStatus={relayStatus}
          peerTyping={peerTyping}
          canStartCall={canStartCall}
          inActiveCall={hasCallOverlay}
          onStartCall={(type) => {
            if (hasCallOverlay) {
              call.onSetMinimized(false);
            } else {
              call.onStartCall(type);
            }
          }}
          onOpenInfo={() => setDrawerOpen(true)}
          onOpenInvite={onOpenInvite}
          onLeave={onRequestLeave}
        />

        {showActiveBar && (
          <ActiveCallBar
            peerName={peer?.name ?? 'Participant'}
            callType={call.callType}
            callState={call.callState}
            elapsedMs={call.elapsedMs}
            audioMuted={call.audioMuted}
            onExpand={() => call.onSetMinimized(false)}
            onToggleMute={call.onToggleMute}
            onEnd={call.onEndCall}
          />
        )}

        <MessageList
          messages={messages}
          selfId={self.id}
          peerName={peer?.name ?? 'Participant'}
          showSenderNames={peerCount > 1}
          peerTyping={peerTyping}
          connectionState={connectionState}
          inviteUrl={session.inviteUrl}
          onReply={onReply}
          onReact={onReact}
          onCopy={onCopy}
          onOpenImage={(image, caption, senderName) =>
            setLightbox({ image, caption, senderName })
          }
          onOpenInvite={onOpenInvite}
          onStartDemoPeer={onStartDemoPeer}
          onCopied={onCopied}
        />

        <MessageComposer
          replyTarget={replyTarget}
          selfId={self.id}
          stagedImage={stagedImage}
          onStageImage={setStagedImage}
          onImageError={onImageError}
          onCancelReply={() => onReply(null)}
          onSend={onSend}
          onTyping={onTyping}
        />
      </main>

      <ImageLightbox
        image={lightbox?.image ?? null}
        caption={lightbox?.caption}
        senderName={lightbox?.senderName}
        onClose={() => setLightbox(null)}
      />

      {call.callState === 'INCOMING' && call.incomingCall && (
        <IncomingCallModal
          callerName={call.incomingCall.callerName}
          callerInitials={call.incomingCall.callerInitials}
          callerAvatarColor={call.incomingCall.callerAvatarColor}
          callType={call.incomingCall.callType}
          onAccept={call.onAcceptIncoming}
          onReject={call.onRejectIncoming}
        />
      )}

      <CallOverlay
        visible={showOverlay}
        peerName={peer?.name ?? call.incomingCall?.callerName ?? 'Participant'}
        peerInitials={peer?.initials ?? call.incomingCall?.callerInitials ?? 'GC'}
        peerAvatarColor={peer?.avatarColor ?? call.incomingCall?.callerAvatarColor ?? '#64748B'}
        callState={call.callState}
        callType={call.callType}
        statusMessage={call.statusMessage}
        localStream={call.localStream}
        remoteStream={call.remoteStream}
        audioMuted={call.audioMuted}
        videoMuted={call.videoMuted}
        remoteMedia={call.remoteMedia}
        facingMode={call.facingMode}
        elapsedMs={call.elapsedMs}
        stats={call.stats}
        safetyCode={call.safetyCode}
        dtlsVerified={call.dtlsVerified}
        maximumPrivacyMode={call.maximumPrivacyMode}
        devices={call.devices}
        selectedAudioIn={call.selectedAudioIn}
        selectedVideoIn={call.selectedVideoIn}
        selectedAudioOut={call.selectedAudioOut}
        onMinimize={() => call.onSetMinimized(true)}
        onToggleMute={call.onToggleMute}
        onToggleVideo={call.onToggleVideo}
        onSwitchCamera={call.onSwitchCamera}
        onSelectDevice={call.onSelectDevice}
        onEnd={call.onEndCall}
      />
    </div>
  );
}
