import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type {
  ChatMessage,
  ConnectionState,
  Participant,
  RelayStatus,
  ReplyReference,
  SessionInfo,
  ThemeMode,
} from '../../types/chat';
import { ChatHeader } from './ChatHeader';
import { ChatSidebar } from './ChatSidebar';
import { MessageList } from './MessageList';
import { MessageComposer } from './MessageComposer';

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
  onToggleTheme: () => void;
  onSend: (text: string) => void;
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
  onToggleTheme,
  onSend,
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

  const userMessageCount = messages.filter((m) => m.kind === 'text').length;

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
      <main className="flex-1 flex flex-col min-w-0 h-full bg-[var(--bg-surface)]">
        <ChatHeader
          peer={peer}
          roomId={session.roomId}
          connectionState={connectionState}
          relayStatus={relayStatus}
          peerTyping={peerTyping}
          onOpenInfo={() => setDrawerOpen(true)}
          onOpenInvite={onOpenInvite}
          onLeave={onRequestLeave}
        />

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
          onOpenInvite={onOpenInvite}
          onStartDemoPeer={onStartDemoPeer}
          onCopied={onCopied}
        />

        <MessageComposer
          replyTarget={replyTarget}
          selfId={self.id}
          onCancelReply={() => onReply(null)}
          onSend={onSend}
          onTyping={onTyping}
        />
      </main>
    </div>
  );
}
