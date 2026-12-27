import { useState } from 'react';
import { Check, CheckCheck, Clock, Copy, Reply, SmilePlus } from 'lucide-react';
import type { ChatMessage, ImageAttachment, ReplyReference } from '../../types/chat';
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
  onOpenImage: (image: ImageAttachment, caption: string, senderName: string) => void;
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
  onOpenImage,
}: MessageBubbleProps) {
  const [showReactionsBar, setShowReactionsBar] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);

  const isOutgoing = message.senderId === selfId;

  const handleReplyClick = () => {
    onReply({
      messageId: message.id,
      senderId: message.senderId,
      senderName: isOutgoing ? 'You' : message.senderName,
      text: message.image && !message.text ? 'Photo' : truncateSnippet(message.text, 100),
      isImage: Boolean(message.image),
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

  const renderStatusIcon = (onDarkOverlay = false) => {
    if (!isOutgoing) return null;
    const baseColor = onDarkOverlay ? 'text-white/90' : 'text-[var(--bubble-out-meta)]';
    const readColor = onDarkOverlay ? 'text-sky-300' : 'text-[var(--read-tick)]';
    if (message.status === 'sending') {
      return (
        <Clock
          className={cn('h-3 w-3 opacity-85', baseColor)}
          aria-label="Sending"
        />
      );
    }
    if (message.status === 'sent') {
      return (
        <Check
          className={cn('h-3.5 w-3.5', baseColor)}
          aria-label="Sent"
        />
      );
    }
    if (message.status === 'delivered') {
      return (
        <CheckCheck
          className={cn('h-3.5 w-3.5', baseColor)}
          aria-label="Delivered"
        />
      );
    }
    return (
      <CheckCheck
        className={cn('h-3.5 w-3.5', readColor)}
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
          {message.text && (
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
          )}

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
            'relative max-w-full min-w-[76px] shadow-[var(--shadow-bubble)] break-words',
            message.image ? 'p-1' : 'px-3 py-1.5',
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
            <div
              className={cn(
                'mb-0.5 text-[11.5px] font-semibold text-[var(--accent)] leading-tight truncate',
                message.image && 'px-2 pt-1'
              )}
            >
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
              className={cn(
                'mb-1.5 w-full text-left rounded-md border-l-2 border-[var(--accent)] bg-black/5 dark:bg-white/6 hover:bg-black/8 dark:hover:bg-white/10 transition-colors px-2 py-1',
                message.image && 'mx-0'
              )}
            >
              <div className="text-[11.5px] font-semibold text-[var(--accent)] leading-tight truncate">
                {message.replyTo.senderId === selfId ? 'You' : message.replyTo.senderName}
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] truncate leading-snug">
                {message.replyTo.isImage && !message.replyTo.text ? 'Photo' : message.replyTo.text}
              </div>
            </button>
          )}

          {/* Image attachment */}
          {message.image && (
            <div className="relative overflow-hidden rounded-lg bg-black/5 dark:bg-white/5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenImage(
                    message.image!,
                    message.text,
                    isOutgoing ? 'You' : message.senderName
                  );
                }}
                aria-label="Open full-size image"
                className="block w-full focus-visible:outline-none"
              >
                <img
                  src={message.image.dataUrl}
                  alt={message.text || 'Shared photo'}
                  width={message.image.width}
                  height={message.image.height}
                  loading="lazy"
                  className="block max-w-[min(300px,70vw)] max-h-[340px] w-auto h-auto object-cover rounded-lg"
                />
              </button>

              {!message.text && (
                <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] leading-none text-white tabular-nums select-none whitespace-nowrap">
                  <time dateTime={new Date(message.timestamp).toISOString()}>
                    {formatTime(message.timestamp)}
                  </time>
                  {renderStatusIcon(true)}
                </span>
              )}
            </div>
          )}

          {/* Body + inline bottom-right timestamp (flow-root keeps float contained) */}
          {(!message.image || message.text) && (
            <div
              className={cn(
                'flow-root text-[14.25px] leading-[1.45] whitespace-pre-wrap [overflow-wrap:anywhere]',
                message.image && 'px-2 pt-1.5 pb-1'
              )}
            >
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
          )}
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
