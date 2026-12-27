import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import { ImagePlus, SendHorizontal, Smile, X } from 'lucide-react';
import type { ImageAttachment, ReplyReference } from '../../types/chat';
import { processImageForSend } from '../../lib/image';
import { formatBytes } from '../../lib/format';
import { cn } from '../../lib/cn';
import { EmojiPicker } from './EmojiPicker';

interface MessageComposerProps {
  disabled?: boolean;
  replyTarget: ReplyReference | null;
  selfId: string;
  stagedImage: ImageAttachment | null;
  onStageImage: (image: ImageAttachment | null) => void;
  onImageError: (message: string) => void;
  onCancelReply: () => void;
  onSend: (text: string, image?: ImageAttachment) => void;
  onTyping: (isTyping: boolean) => void;
}

export function MessageComposer({
  disabled = false,
  replyTarget,
  selfId,
  stagedImage,
  onStageImage,
  onImageError,
  onCancelReply,
  onSend,
  onTyping,
}: MessageComposerProps) {
  const [value, setValue] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    if (replyTarget || stagedImage) {
      textareaRef.current?.focus();
    }
  }, [replyTarget, stagedImage]);

  const handleImageFile = useCallback(
    async (file: File) => {
      if (processingImage) return;
      setProcessingImage(true);
      try {
        const processed = await processImageForSend(file);
        onStageImage(processed);
      } catch (err) {
        onImageError(
          err instanceof Error ? err.message : 'Could not process image.'
        );
      } finally {
        setProcessingImage(false);
      }
    },
    [onImageError, onStageImage, processingImage]
  );

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void handleImageFile(file);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void handleImageFile(file);
          break;
        }
      }
    }
  };

  const submitMessage = useCallback(() => {
    const trimmed = value.trim();
    if ((!trimmed && !stagedImage) || disabled || processingImage) return;
    onSend(trimmed, stagedImage ?? undefined);
    setValue('');
    onStageImage(null);
    setPickerOpen(false);
    onTyping(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }, [disabled, onSend, onStageImage, onTyping, processingImage, stagedImage, value]);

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

  const canSend = (value.trim().length > 0 || Boolean(stagedImage)) && !disabled && !processingImage;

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
                {replyTarget.isImage && !replyTarget.text ? 'Photo' : replyTarget.text}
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

      {/* Staged Image Preview */}
      {stagedImage && (
        <div className="mx-auto max-w-3xl px-3 sm:px-5 lg:px-8 pt-2.5 animate-fade-in">
          <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-2">
            <img
              src={stagedImage.dataUrl}
              alt="Selected photo preview"
              className="h-14 w-14 rounded-md object-cover shrink-0 border border-[var(--border)]"
            />
            <div className="flex-1 min-w-0 leading-tight">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Ready to send encrypted photo
              </div>
              <div className="mt-1 text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {stagedImage.width}×{stagedImage.height} · {formatBytes(stagedImage.sizeBytes)} · Metadata stripped
              </div>
            </div>
            <button
              type="button"
              onClick={() => onStageImage(null)}
              aria-label="Remove selected image"
              className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Input row */}
      <div className="mx-auto max-w-3xl px-2.5 sm:px-5 lg:px-8 py-2.5 flex items-end gap-1.5 sm:gap-2">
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

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFileChange}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <button
          type="button"
          disabled={disabled || processingImage}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Send an image"
          title="Send image"
          className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors disabled:opacity-50"
        >
          <ImagePlus className="h-[19px] w-[19px]" aria-hidden="true" />
        </button>

        <label htmlFor="message-composer-input" className="sr-only">
          {stagedImage ? 'Add a caption' : 'Write a message'}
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
          onPaste={handlePaste}
          placeholder={processingImage ? 'Preparing image…' : stagedImage ? 'Add a caption…' : 'Write a message'}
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
