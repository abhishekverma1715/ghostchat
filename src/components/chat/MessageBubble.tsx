import { useState } from 'react';
import { Check, CheckCheck, Clock, Copy, Reply, SmilePlus } from 'lucide-react';
import type { ChatMessage, ReplyReference } from '../../types/chat';
import { QUICK_REACTIONS } from '../../lib/emojis';
import { formatTime, truncateSnippet } from '../../lib/format';
import { cn } from '../../lib/cn';
import { MessageReactions } from './MessageReactions';

interface MessageBubbleProps {
  message: ChatMessage;
  selfId: string;
  isFirstInGroup: boolean;
  showSenderName?: boolean;
  isHighlighted: boolean;
  onReply: (ref: ReplyReference) => void;
  onReact: (messageId: string, emoji: string) => void;
  onCopy: (text: string) => void;
  onJumpToMessage: (messageId: string) => void;
}

export function MessageBubble({
  message,
  selfId,
  isFirstInGroup,
  showSenderName = false,
  isHighlighted,
  onReply,
  onReact,
  onCopy,
  onJumpToMessage,
}: MessageBubbleProps) {
  const [showReactionsBar, setShowReactionsBar] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);

  const isOutgoing = message.senderId === selfId;

  const handleReplyClick = () => {
    onReply({
      messageId: message.id,
      senderId: message.senderId,
      senderName: isOutgoing ? 'You' : message.senderName,
      text: truncateSnippet(message.text, 100),
    });
    setShowReactionsBar(false);
    setMobileActionsOpen(false);
  };

  const handleCopyClick = () => {
    onCopy(message.text);
    setShowReactionsBar(false);
    setMobileActionsOpen(false);
  };

  const handleReactClick = (emoji: string) => {
    onReact(message.id, emoji);
    setShowReactionsBar(false);
    setMobileActionsOpen(false);
  };

  const renderStatusIcon = () => {
    if (!isOutgoing) return null;
    if (message.status === 'sending') {
      return (
        <Clock
          className="h-3 w-3 text-[var(--bubble-out-meta)] opacity-80"
          aria-label="Sending"
        />
      );
    }
    if (message.status === 'sent') {
      return (
        <Check
          className="h-3.5 w-3.5 text-[var(--bubble-out-meta)]"
          aria-label="Sent"
        />
      );
    }
    if (message.status === 'delivered') {
      return (
        <CheckCheck
          className="h-3.5 w-3.5 text-[var(--bubble-out-meta)]"
          aria-label="Delivered"
        />
      );
    }
    return (
      <CheckCheck
        className="h-3.5 w-3.5 text-[var(--read-tick)]"
        aria-label="Read"
      />
    );
  };

  return (
    <div
      id={`msg-${message.id}`}
      className={cn(
        'group flex flex-col animate-msg-in rounded-lg transition-colors px-1 -mx-1',
        isFirstInGroup ? 'mt-2.5' : 'mt-0.5',
        isOutgoing ? 'items-end' : 'items-start',
        isHighlighted && 'animate-reply-flash'
      )}
      onMouseLeave={() => setShowReactionsBar(false)}
    >
      <div
        className={cn(
          'relative flex flex-col max-w-[85%] sm:max-w-[74%] lg:max-w-[66%]',
          isOutgoing ? 'items-end' : 'items-start'
        )}
      >
        {/* Floating action toolbar (hover/focus on desktop, tap toggle on touch) — zero extra horizontal width */}
        <div
          className={cn(
            'absolute -top-3.5 z-20 flex items-center gap-0.5 transition-opacity duration-100',
            isOutgoing ? 'right-1.5' : 'left-1.5',
            showReactionsBar || mobileActionsOpen
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto'
          )}
          role="toolbar"
          aria-label="Message actions"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowReactionsBar((prev) => !prev);
            }}
            aria-label="Add reaction"
            title="React"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-[var(--bg-surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] shadow-[var(--shadow-bubble)]"
          >
            <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleReplyClick();
            }}
            aria-label="Reply to message"
            title="Reply"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-[var(--bg-surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] shadow-[var(--shadow-bubble)]"
          >
            <Reply className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCopyClick();
            }}
            aria-label="Copy message"
            title="Copy"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-[var(--bg-surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] shadow-[var(--shadow-bubble)]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {/* Quick reaction popover */}
          {showReactionsBar && (
            <div
              className={cn(
                'absolute bottom-full mb-1.5 z-30 flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 py-1 shadow-[var(--shadow-popover)] animate-pop-in',
                isOutgoing ? 'right-0' : 'left-0'
              )}
              role="group"
              aria-label="Quick reactions"
            >
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleReactClick(emoji);
                  }}
                  aria-label={`React with ${emoji}`}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-full text-[16px] hover:bg-[var(--bg-surface-hover)] hover:scale-110 transition-transform"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Message Bubble */}
        <article
          onDoubleClick={handleReplyClick}
          onClick={() => {
            if (window.matchMedia('(hover: none)').matches) {
              setMobileActionsOpen((prev) => !prev);
            }
          }}
          className={cn(
            'relative max-w-full min-w-[76px] px-3 py-1.5 shadow-[var(--shadow-bubble)] break-words',
            isOutgoing
              ? cn(
                  'bg-[var(--bubble-out)] text-[var(--bubble-out-text)]',
                  isFirstInGroup ? 'rounded-xl rounded-tr-sm' : 'rounded-xl'
                )
              : cn(
                  'bg-[var(--bubble-in)] text-[var(--bubble-in-text)]',
                  isFirstInGroup ? 'rounded-xl rounded-tl-sm' : 'rounded-xl'
                )
          )}
        >
          {/* Optional sender label when multiple participants share the link */}
          {!isOutgoing && showSenderName && (
            <div className="mb-0.5 text-[11.5px] font-semibold text-[var(--accent)] leading-tight truncate">
              {message.senderName}
            </div>
          )}

          {/* Reply quote preview */}
          {message.replyTo && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJumpToMessage(message.replyTo!.messageId);
              }}
              className="mb-1.5 w-full text-left rounded-md border-l-2 border-[var(--accent)] bg-black/5 dark:bg-white/6 hover:bg-black/8 dark:hover:bg-white/10 transition-colors px-2 py-1"
            >
              <div className="text-[11.5px] font-semibold text-[var(--accent)] leading-tight truncate">
                {message.replyTo.senderId === selfId ? 'You' : message.replyTo.senderName}
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] truncate leading-snug">
                {message.replyTo.text}
              </div>
            </button>
          )}

          {/* Body + inline bottom-right timestamp (flow-root keeps float contained) */}
          <div className="flow-root text-[14.25px] leading-[1.45] whitespace-pre-wrap [overflow-wrap:anywhere]">
            <span>{message.text}</span>
            <span
              className={cn(
                'inline-flex items-center gap-1 float-right ml-2.5 mt-1.5 text-[10.75px] leading-none tabular-nums select-none whitespace-nowrap',
                isOutgoing
                  ? 'text-[var(--bubble-out-meta)]'
                  : 'text-[var(--bubble-in-meta)]'
              )}
            >
              <time dateTime={new Date(message.timestamp).toISOString()}>
                {formatTime(message.timestamp)}
              </time>
              {renderStatusIcon()}
            </span>
          </div>
        </article>
      </div>

      <MessageReactions
        reactions={message.reactions}
        selfId={selfId}
        align={isOutgoing ? 'right' : 'left'}
        onToggle={(emoji) => onReact(message.id, emoji)}
      />
    </div>
  );
}
