import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Bookmark as BookmarkIcon, ExternalLink, Globe, PinOff, X } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Bookmark, MAX_PINS } from '../../shared/types';
import { cn } from '../../shared/utils';
import { BookmarkFavicon } from '../Shared/BookmarkFavicon';
import { MenuItem } from '../Shared/ui/Menu';
import { ContextMenu, useContextMenu } from '../Shared/ui/ContextMenu';
import { buildResults } from '../Search/SearchModal';
import { useLiquidGlass, useWallpaperGlass } from '../../shared/glass';

type ZenViewProps = {
  isDark: boolean;
};

/**
 * Zen mode: no sidebar, no boards, no toolbar — just a hero clock, a search bar
 * and the (up to 20) pinned bookmarks in a bottom dock; 1–9 open the first nine.
 * Pins are bookmark ids, so they're
 * resolved against every page here and silently skipped if the bookmark is gone.
 */
/** Pinned bookmarks in pin order, shared by Zen and the sidebar's pin grid. */
export function usePinnedBookmarks() {
  const pages = useStore((s) => s.data?.pages);
  const ids = useStore((s) => s.data?.pinnedBookmarkIds);
  return useMemo(() => {
    const byId = new Map<string, Bookmark>();
    pages?.forEach((page) => page.boards.forEach((board) => board.bookmarks.forEach((bm) => byId.set(bm.id, bm))));
    return (ids ?? []).flatMap((id) => byId.get(id) ?? []).slice(0, MAX_PINS);
  }, [pages, ids]);
}

export function ZenView({ isDark }: ZenViewProps) {
  const { data, updateSettings } = useStore();
  const pinned = usePinnedBookmarks();
  const openInNewTab = data?.settings?.openLinksInNewTab ?? false;

  const exitZen = () => updateSettings({ zenMode: false });

  // 1–9 open the first nine pins. Skipped while typing or while a modal or
  // menu is open, so digits still reach those.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || !/^[1-9]$/.test(event.key)) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      const bookmark = pinned[Number(event.key) - 1];
      if (!bookmark) return;
      event.preventDefault();
      window.open(bookmark.url, openInNewTab ? '_blank' : '_self');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pinned, openInNewTab]);

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="absolute right-4 top-4 z-10">
        <button
          type="button"
          onClick={exitZen}
          title="Exit Zen mode (Z)"
          aria-label="Exit Zen mode"
          aria-keyshortcuts="Z"
          className="inline-flex h-10 items-center gap-2 rounded-full border pl-3 pr-2 text-sm font-medium transition-opacity hover:opacity-90 [border-width:var(--border-width)]"
          // Matte like the rest of the chrome: search and dock are the glass surfaces here.
          // The border keeps it visible where --surface-raised matches the page (light themes).
          style={{ backgroundColor: 'var(--surface-raised)', borderColor: 'var(--border)', color: 'var(--text)', boxShadow: 'var(--shadow-raised)' }}
        >
          <X className="h-4 w-4" />
          Exit
          <kbd className="rounded-md border px-1.5 font-mono text-[11px]" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>Z</kbd>
        </button>
      </div>

      {/* Bottom padding keeps the clock and search clear of the dock. */}
      <div className={cn('flex flex-1 flex-col items-center justify-center gap-8 overflow-y-auto px-6 pt-16 no-scrollbar', pinned.length > 0 ? 'pb-40' : 'pb-16')}>
        <ZenClock />
        <ZenSearch />
        {pinned.length === 0 && (
          // Matte backing: bare text over a wallpaper vanished on bright photos.
          <div className="flex max-w-sm flex-col items-center gap-4 rounded-surface px-6 py-5 text-center" style={{ color: 'var(--text-muted)', backgroundColor: 'var(--surface-raised)' }}>
            <p className="text-sm">Nothing pinned yet. Right-click any bookmark and choose <span style={{ color: 'var(--text)' }}>Pin</span>.</p>
            <button
              type="button"
              onClick={exitZen}
              className="rounded-control px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              Exit Zen
            </button>
          </div>
        )}
      </div>

      {pinned.length > 0 && <ZenDock pinned={pinned} isDark={isDark} />}
    </div>
  );
}

/** Pinned bookmarks in a glass dock along the bottom edge; wraps on narrow windows. */
function ZenDock({ pinned, isDark }: { pinned: Bookmark[]; isDark: boolean }) {
  const dockRef = useRef<HTMLUListElement | null>(null);
  const glass = useWallpaperGlass();
  useLiquidGlass(dockRef, glass, 4);

  return (
    <nav aria-label="Pinned bookmarks" className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center px-4">
      <ul
        ref={dockRef}
        className={cn(
          'pointer-events-auto flex max-w-full flex-wrap items-end justify-center gap-2.5 rounded-3xl px-3.5 py-2.5',
          glass ? 'glass' : 'border [border-width:var(--border-width)]',
        )}
        style={glass ? undefined : { backgroundColor: 'var(--surface-raised)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-raised)' }}
      >
        {pinned.map((bookmark, index) => (
          <li key={bookmark.id}>
            <ZenTile bookmark={bookmark} isDark={isDark} shortcut={index < 9 ? String(index + 1) : undefined} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

// A soft halo in the page colour, so text sitting straight on a wallpaper stays
// legible in both colour modes.
const TEXT_HALO = '0 1px 14px color-mix(in srgb, var(--surface) 70%, transparent)';

// No AM/PM: the hero clock reads cleaner without it, and the greeting says which half of the day it is.
const formatTime = () => new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AaPp]\.?\s?[Mm]\.?$/, '');

const greeting = (hour: number) =>
  hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : hour < 22 ? 'Good evening' : 'Good night';

/** Hero clock in the user's locale (12/24h follows the browser), with a greeting and the date. */
function ZenClock() {
  const [time, setTime] = useState(formatTime);

  useEffect(() => {
    // A string, not a Date: React skips the render when nothing changed, so
    // ticking every second costs one re-render per minute. The date below
    // rides along, since midnight is also a minute change.
    const id = setInterval(() => setTime(formatTime()), 1000);
    return () => clearInterval(id);
  }, []);

  const now = new Date();
  const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="flex flex-col items-center gap-2 select-none" style={{ color: 'var(--text)', textShadow: TEXT_HALO }}>
      <time className="block text-[clamp(4.5rem,13vw,10.5rem)] font-extralight leading-none tracking-tighter tabular-nums">
        {time}
      </time>
      <p className="text-base sm:text-lg" style={{ color: 'var(--text-muted)' }}>
        {greeting(now.getHours())} · {date}
      </p>
    </div>
  );
}

const SEARCH_MODES = [
  { value: 'web', label: 'Browser tab search', placeholder: 'Search the web', icon: Globe },
  { value: 'bookmarks', label: 'Bookmarks Search', placeholder: 'Search your bookmarks', icon: BookmarkIcon },
] as const;

/**
 * Full-width search bar. "Browser tab search" hands the query to the
 * browser's own default engine; "Bookmarks Search" filters bookmarks inline
 * (same matcher as the search modal). The chosen mode is saved in settings.
 */
function ZenSearch() {
  const { data, updateSettings } = useStore();
  const mode = data?.settings?.zenSearchMode ?? 'web';
  const openInNewTab = data?.settings?.openLinksInNewTab ?? false;
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();
  const glass = useWallpaperGlass();
  useLiquidGlass(barRef, glass, 4);

  const showResults = mode === 'bookmarks' && query.trim() !== '';
  const results = useMemo(() => (showResults ? buildResults(data, query).slice(0, 8) : []), [showResults, data, query]);
  const activeMode = SEARCH_MODES.find((m) => m.value === mode) ?? SEARCH_MODES[0];

  const open = (url: string) => window.open(url, openInNewTab ? '_blank' : '_self');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;

    if (mode === 'bookmarks') {
      if (results[activeIndex]) open(results[activeIndex].url);
      return;
    }

    // Uses whatever engine the user picked in the browser. Firefox < 111 has
    // no search.query, so fall back to a plain Google URL there (and in dev).
    if (typeof chrome !== 'undefined' && chrome.search?.query) {
      chrome.search.query({ text, disposition: openInNewTab ? 'NEW_TAB' : 'CURRENT_TAB' });
    } else {
      open(`https://www.google.com/search?q=${encodeURIComponent(text)}`);
    }
  };

  return (
    <form role="search" onSubmit={submit} className="relative w-full max-w-2xl">
      <div
        ref={barRef}
        className={cn(
          'ui-field-row flex h-14 items-center gap-2 rounded-full pl-1.5 pr-5',
          glass ? 'glass' : 'border [border-width:var(--border-width)]',
        )}
        style={glass ? undefined : { backgroundColor: 'var(--surface-raised)', borderColor: 'var(--border)' }}
      >
        <div className="flex shrink-0 gap-1 rounded-full p-1" style={{ backgroundColor: 'var(--surface-muted)' }} role="group" aria-label="Search mode">
          {SEARCH_MODES.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              aria-label={label}
              title={label}
              onClick={() => { updateSettings({ zenSearchMode: value }); setActiveIndex(0); inputRef.current?.focus(); }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors"
              style={mode === value ? { backgroundColor: 'var(--accent)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }}
            >
              <Icon className="h-4 w-4 shrink-0" />
            </button>
          ))}
        </div>
        <input
          id="zen-search"
          ref={inputRef}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { setQuery(''); return; }
            if (!showResults || results.length === 0) return;
            if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex((i) => Math.min(i + 1, results.length - 1)); }
            if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex((i) => Math.max(i - 1, 0)); }
          }}
          placeholder={activeMode.placeholder}
          aria-label={activeMode.placeholder}
          role={mode === 'bookmarks' ? 'combobox' : undefined}
          aria-expanded={mode === 'bookmarks' ? showResults : undefined}
          aria-controls={showResults ? listId : undefined}
          aria-activedescendant={showResults && results[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          autoComplete="off"
          className="ui-input-bare min-w-0 flex-1 px-2 text-base"
        />
      </div>

      {showResults && (
        <ul id={listId} role="listbox" aria-label="Matching bookmarks" className="ui-menu absolute inset-x-0 top-full z-30 mt-2 py-1">
          {results.length === 0 ? (
            <li className="px-4 py-3 text-sm" style={{ color: 'var(--text-muted)' }}>No bookmarks matched.</li>
          ) : results.map((result, index) => (
            <li
              key={result.bookmarkId}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => open(result.url)}
              className="ui-menu-item cursor-pointer"
              style={index === activeIndex ? { backgroundColor: 'var(--surface-hover)', color: 'var(--text)' } : undefined}
            >
              <span className="flex-1 truncate">{result.title}</span>
              <span className="shrink-0 truncate text-xs" style={{ color: 'var(--text-muted)' }}>{result.boardName}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

function ZenTile({ bookmark, isDark, shortcut }: { bookmark: Bookmark; isDark: boolean; shortcut?: string }) {
  const { data, blurMode, togglePin } = useStore();
  const contextMenu = useContextMenu();
  const openInNewTab = data?.settings?.openLinksInNewTab ?? false;
  const isNeoBrutalist = data?.settings?.themeMode === 'neobrutalist';
  const label = bookmark.customLabel || bookmark.title;

  return (
    <>
      <button
        type="button"
        onClick={() => window.open(bookmark.url, openInNewTab ? '_blank' : '_self')}
        onContextMenu={contextMenu.open}
        onKeyDown={contextMenu.openFromKeyboard}
        aria-label={`Open ${label}`}
        aria-haspopup="menu"
        aria-keyshortcuts={shortcut}
        className={cn(
          'group relative flex flex-col items-center rounded-control transition-all duration-200',
          blurMode && 'blur-sm opacity-70 hover:blur-none hover:opacity-100 focus-visible:blur-none focus-visible:opacity-100'
        )}
      >
        {/* Label pops above the dock on hover/focus, since the dock shows icons only. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full mb-3 flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          // Inverted (text colour as fill) so it stands out on both light and dark pages.
          style={{ backgroundColor: 'var(--text)', color: 'var(--surface)' }}
        >
          <span className="max-w-[12rem] truncate">{label}</span>
          {shortcut && <kbd className="rounded border px-1 font-mono text-[10px]" style={{ borderColor: 'color-mix(in srgb, var(--surface) 45%, transparent)' }}>{shortcut}</kbd>}
        </span>
        <span
          className="flex h-12 w-12 items-center justify-center rounded-control border transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-110 group-focus-visible:-translate-y-1 group-focus-visible:scale-110 [border-width:var(--border-width)]"
          style={{ backgroundColor: 'var(--surface-raised)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-raised)' }}
        >
          <BookmarkFavicon
            favicon={bookmark.favicon}
            title={bookmark.title}
            url={bookmark.url}
            isDark={isDark}
            isNeoBrutalistMode={isNeoBrutalist}
            className="h-7 w-7 text-sm"
            imageClassName="h-7 w-7"
          />
        </span>
      </button>

      <ContextMenu position={contextMenu.position} onClose={contextMenu.close} label={`${bookmark.title} actions`}>
        {(close) => (
          <>
            <MenuItem icon={<ExternalLink className="h-4 w-4 shrink-0" />} onClick={() => { window.open(bookmark.url, '_blank', 'noopener,noreferrer'); close(); }}>
              Open in new tab
            </MenuItem>
            <MenuItem icon={<PinOff className="h-4 w-4 shrink-0" />} onClick={() => { togglePin(bookmark.id); close(); }}>
              Unpin
            </MenuItem>
          </>
        )}
      </ContextMenu>
    </>
  );
}
