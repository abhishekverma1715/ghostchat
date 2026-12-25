import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { EMOJI_CATEGORIES } from '../../lib/emojis';
import { cn } from '../../lib/cn';

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  align?: 'left' | 'right';
}

export function EmojiPicker({ onSelect, onClose, align = 'left' }: EmojiPickerProps) {
  const [activeCategory, setActiveCategory] = useState(EMOJI_CATEGORIES[0].id);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const visibleEmojis = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return EMOJI_CATEGORIES.flatMap((cat) => cat.emojis).filter((item) =>
        item.keywords.includes(q)
      );
    }
    return EMOJI_CATEGORIES.find((cat) => cat.id === activeCategory)?.emojis ?? [];
  }, [activeCategory, query]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Emoji picker"
      className={cn(
        'absolute bottom-full mb-2 z-40 w-[min(304px,calc(100vw-24px))] rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)] animate-pop-in overflow-hidden',
        align === 'right' ? 'right-0' : 'left-0'
      )}
    >
      {/* Search */}
      <div className="p-2 border-b border-[var(--border)]">
        <div className="relative">
          <Search
            className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emoji"
            aria-label="Search emoji"
            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
      </div>

      {/* Category Tabs */}
      {!query.trim() && (
        <div
          className="flex border-b border-[var(--border)] px-1"
          role="tablist"
          aria-label="Emoji categories"
        >
          {EMOJI_CATEGORIES.map((category) => {
            const active = category.id === activeCategory;
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveCategory(category.id)}
                className={cn(
                  'flex-1 py-2 text-[11.5px] font-medium transition-colors border-b-2',
                  active
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {category.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Grid */}
      <div className="p-2 max-h-[212px] overflow-y-auto chat-scroll">
        {visibleEmojis.length === 0 ? (
          <p className="py-8 text-center text-[12.5px] text-[var(--text-muted)]">
            No matching emojis
          </p>
        ) : (
          <div className="grid grid-cols-7 gap-1">
            {visibleEmojis.map((item) => (
              <button
                key={item.char}
                type="button"
                onClick={() => onSelect(item.char)}
                aria-label={`Insert ${item.keywords.split(' ')[0]} emoji`}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[19px] hover:bg-[var(--bg-surface-hover)] active:scale-95 transition-all"
              >
                {item.char}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
