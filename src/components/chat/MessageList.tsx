import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Lock } from 'lucide-react';
import type {
  ChatMessage,
  ConnectionState,
  ImageAttachment,
  ReplyReference,
} from '../../types/chat';
import { formatDateSeparator, isSameCalendarDay } from '../../lib/format';
import { MessageBubble } from './MessageBubble';
import { TypingIndicator } from './TypingIndicator';
import { WaitingBanner } from './WaitingBanner';

interface MessageListProps {
  messages: ChatMessage[];
  selfId: string;
  peerName: string;
  showSenderNames?: boolean;
  peerTyping: boolean;
  connectionState: ConnectionState;
  inviteUrl: string;
  onReply: (ref: ReplyReference) => void;
  onReact: (messageId: string, emoji: string) => void;
  onCopy: (text: string) => void;
  onOpenImage: (image: ImageAttachment, caption: string, senderName: string) => void;
  onOpenInvite: () => void;
  onStartDemoPeer: () => void;
  onCopied: (message: string) => void;
}

export function MessageList({
  messages,
  selfId,
  peerName,
  showSenderNames = false,
  peerTyping,
  connectionState,
  inviteUrl,
  onReply,
  onReact,
  onCopy,
  onOpenImage,
  onOpenInvite,
  onStartDemoPeer,
  onCopied,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const prevCountRef = useRef(messages.length);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [unreadBelow, setUnreadBelow] = useState(0);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setUnreadBelow(0);
    setShowScrollButton(false);
    nearBottomRef.current = true;
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNear = distanceFromBottom < 120;
    nearBottomRef.current = isNear;
    setShowScrollButton(!isNear);
    if (isNear) {
      setUnreadBelow(0);
    }
  }, []);

  useEffect(() => {
    const added = messages.length - prevCountRef.current;
    prevCountRef.current = messages.length;

    const latest = messages[messages.length - 1];
    const sentBySelf = latest && latest.senderId === selfId;

    if (nearBottomRef.current || sentBySelf) {
      scrollToBottom(added > 2 ? 'auto' : 'smooth');
    } else if (added > 0 && latest?.kind === 'text') {
      setUnreadBelow((prev) => prev + added);
    }
  }, [messages, scrollToBottom, selfId]);

  useEffect(() => {
    if (peerTyping && nearBottomRef.current) {
      scrollToBottom('smooth');
    }
  }, [peerTyping, scrollToBottom]);

  const handleJumpToMessage = useCallback((messageId: string) => {
    const target = document.getElementById(`msg-${messageId}`);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(messageId);
    window.setTimeout(() => {
      setHighlightedId((prev) => (prev === messageId ? null : prev));
    }, 1250);
  }, []);

  const hasTextMessages = messages.some((m) => m.kind !== 'system');

  return (
    <div className="relative flex-1 min-h-0 chat-canvas">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-label="Conversation messages"
        className="h-full overflow-y-auto overscroll-contain chat-scroll px-3 sm:px-5 lg:px-8 pt-4 pb-3"
      >
        <div className="mx-auto max-w-3xl flex flex-col min-h-full">
          {/* Spacer pushes short conversations cleanly to the bottom like WhatsApp */}
          {(hasTextMessages || peerTyping) && (
            <div className="flex-1 min-h-[12px]" aria-hidden="true" />
          )}

          {messages.map((message, index) => {
            const prev = messages[index - 1];
            const showDate =
              !prev || !isSameCalendarDay(prev.timestamp, message.timestamp);

            if (message.kind === 'system') {
              return (
                <Fragment key={message.id}>
                  {showDate && (
                    <div className="my-2.5 flex justify-center">
                      <span className="rounded-full bg-[var(--bg-system-pill)] border border-[var(--border)] px-3 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                        {formatDateSeparator(message.timestamp)}
                      </span>
                    </div>
                  )}
                  <div className="my-1.5 flex justify-center">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-system-pill)] border border-[var(--border)] px-3 py-1 text-[11.5px] text-[var(--text-secondary)] text-center max-w-[92%]">
                      <Lock
                        className="h-3 w-3 shrink-0 text-[var(--accent)]"
                        aria-hidden="true"
                      />
                      <span className="break-words">{message.text}</span>
                    </span>
                  </div>
                </Fragment>
              );
            }

            const isFirstInGroup =
              showDate ||
              !prev ||
              prev.kind === 'system' ||
              prev.senderId !== message.senderId;

            return (
              <Fragment key={message.id}>
                {showDate && (
                  <div className="my-2.5 flex justify-center">
                    <span className="rounded-full bg-[var(--bg-system-pill)] border border-[var(--border)] px-3 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {formatDateSeparator(message.timestamp)}
                    </span>
                  </div>
                )}
                <MessageBubble
                  message={message}
                  selfId={selfId}
                  isFirstInGroup={isFirstInGroup}
                  showSenderName={showSenderNames && isFirstInGroup}
                  isHighlighted={highlightedId === message.id}
                  onReply={onReply}
                  onReact={onReact}
                  onCopy={onCopy}
                  onJumpToMessage={handleJumpToMessage}
                  onOpenImage={onOpenImage}
                />
              </Fragment>
            );
          })}

          {connectionState === 'waiting' && !hasTextMessages && (
            <div className="my-auto">
              <WaitingBanner
                inviteUrl={inviteUrl}
                onOpenInvite={onOpenInvite}
                onStartDemoPeer={onStartDemoPeer}
                onCopied={onCopied}
              />
            </div>
          )}

          {peerTyping && (
            <div className="mt-2">
              <TypingIndicator name={peerName} />
            </div>
          )}

          <div className="h-2 shrink-0" aria-hidden="true" />
        </div>
      </div>

      {/* Scroll to bottom button */}
      {showScrollButton && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          aria-label="Scroll to latest messages"
          className="absolute right-4 sm:right-6 bottom-4 h-10 w-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shadow-[var(--shadow-popover)] inline-flex items-center justify-center transition-colors animate-fade-in"
        >
          <ChevronDown className="h-5 w-5" aria-hidden="true" />
          {unreadBelow > 0 && (
            <span className="absolute -top-1.5 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-white text-[10.5px] font-semibold inline-flex items-center justify-center tabular-nums">
              {unreadBelow}
            </span>
          )}
        </button>
      )}
    </div>
  );
}
