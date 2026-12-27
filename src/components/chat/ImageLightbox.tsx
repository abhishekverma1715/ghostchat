import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import type { ImageAttachment } from '../../types/chat';

interface ImageLightboxProps {
  image: ImageAttachment | null;
  caption?: string;
  senderName?: string;
  onClose: () => void;
}

export function ImageLightbox({
  image,
  caption,
  senderName,
  onClose,
}: ImageLightboxProps) {
  useEffect(() => {
    if (!image) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [image, onClose]);

  if (!image) return null;

  const ext =
    image.mimeType === 'image/png'
      ? 'png'
      : image.mimeType === 'image/webp'
        ? 'webp'
        : 'jpg';

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-black/92 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={senderName ? `Image from ${senderName}` : 'Image viewer'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Bar */}
      <div className="shrink-0 h-14 px-4 flex items-center justify-between gap-3 pt-[env(safe-area-inset-top)]">
        <div className="text-[14px] font-medium text-white/90 truncate">
          {senderName ?? 'Photo'}
        </div>
        <div className="flex items-center gap-1.5">
          <a
            href={image.dataUrl}
            download={`ghostchat-image.${ext}`}
            aria-label="Download image"
            title="Download"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-white/85 hover:text-white hover:bg-white/12 transition-colors"
          >
            <Download className="h-[18px] w-[18px]" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image viewer"
            title="Close (Esc)"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-white/85 hover:text-white hover:bg-white/12 transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Centered Image */}
      <div
        className="flex-1 min-h-0 flex items-center justify-center p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={image.dataUrl}
          alt={caption || 'Shared encrypted photo'}
          width={image.width}
          height={image.height}
          className="max-h-full max-w-full object-contain rounded-md select-none"
        />
      </div>

      {/* Optional Caption */}
      {caption && (
        <div className="shrink-0 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 text-center">
          <p className="mx-auto max-w-2xl text-[14px] leading-relaxed text-white/90 whitespace-pre-wrap">
            {caption}
          </p>
        </div>
      )}
    </div>
  );
}
