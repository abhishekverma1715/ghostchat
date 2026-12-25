import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SendHorizontal, Smile, X } from 'lucide-react';
import type { ReplyReference } from '../../types/chat';
import { cn } from '../../lib/cn';
import { EmojiPicker } from './EmojiPicker';

interface MessageComposerProps {
  disabled?: boolean;
  replyTarget: ReplyReference | null;
  selfId: string;
  onCancelReply: () => void;
  onSend: (text: string) => void;
  onTyping: (isTyping: boolean) => void;
}

export function MessageComposer({
  disabled = false,
  replyTarget,
  selfId,
  onCancelReply,
  onSend,
  onTyping,
}: MessageComposerProps) {
  const [value, setValue] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
  }, []);

  useEffect(() => {
    resizeTextarea();
  }, [value, resizeTextarea]);

  useEffect(() => {
    if (replyTarget) {
      textareaRef.current?.focus();
    }
  }, [replyTarget]);

  const submitMessage = useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue('');
    setPickerOpen(false);
    onTyping(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }, [disabled, onSend, onTyping, value]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitMessage();
    }
  };

  const handleEmojiInsert = (emoji: string) => {
    const el = textareaRef.current;
    if (!el) {
      setValue((prev) => prev + emoji);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + emoji + value.slice(end);
    setValue(next);
    onTyping(true);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursor = start + emoji.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const canSend = value.trim().length > 0 && !disabled;

  return (
    <footer className="shrink-0 border-t border-[var(--border)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)]">
      {/* Reply preview banner */}
      {replyTarget && (
        <div className="mx-auto max-w-3xl px-3 sm:px-5 lg:px-8 pt-2.5 animate-fade-in">
          <div className="flex items-center gap-2.5 rounded-lg border-l-2 border-[var(--accent)] bg-[var(--bg-surface-subtle)] px-3 py-1.5">
            <div className="flex-1 min-w-0">
              <div className="text-[12px] font-semibold text-[var(--accent)] leading-tight">
                Replying to {replyTarget.senderId === selfId ? 'yourself' : replyTarget.senderName}
              </div>
              <div className="text-[12.5px] text-[var(--text-secondary)] truncate">
                {replyTarget.text}
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelReply}
              aria-label="Cancel reply"
              className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Input row */}
      <div className="mx-auto max-w-3xl px-2.5 sm:px-5 lg:px-8 py-2.5 flex items-end gap-2">
        <div className="relative shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setPickerOpen((prev) => !prev)}
            aria-label="Open emoji picker"
            aria-expanded={pickerOpen}
            title="Emoji"
            className={cn(
              'h-10 w-10 inline-flex items-center justify-center rounded-lg transition-colors',
              pickerOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
            )}
          >
            <Smile className="h-5 w-5" aria-hidden="true" />
          </button>
          {pickerOpen && (
            <EmojiPicker
              onSelect={handleEmojiInsert}
              onClose={() => setPickerOpen(false)}
            />
          )}
        </div>

        <label htmlFor="message-composer-input" className="sr-only">
          Write a message
        </label>
        <textarea
          ref={textareaRef}
          id="message-composer-input"
          rows={1}
          disabled={disabled}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            onTyping(e.target.value.trim().length > 0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Write a message"
          aria-multiline="true"
          className="flex-1 min-w-0 max-h-[148px] min-h-[40px] py-2 px-3.5 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] text-[14.25px] leading-[1.45] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none resize-none chat-scroll"
        />

        <button
          type="button"
          disabled={!canSend}
          onClick={submitMessage}
          aria-label="Send message"
          title="Send (Enter)"
          className={cn(
            'h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg transition-colors',
            canSend
              ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
              : 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] border border-[var(--border)]'
          )}
        >
          <SendHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}
