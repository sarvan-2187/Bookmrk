import { useRef } from 'react';
import { Plus, Hash, ExternalLink, PinOff } from 'lucide-react';
import { useStore } from '../store/useStore';
import type { Bookmark } from '../shared/types';
import { cn } from '../shared/utils';
import { promptNewPage } from '../shared/actions';
import { useLiquidGlass, useWallpaperGlass } from '../shared/glass';
import { Wordmark } from './Shared/Wordmark';
import { BookmarkFavicon } from './Shared/BookmarkFavicon';
import { MenuItem } from './Shared/ui/Menu';
import { ContextMenu, useContextMenu } from './Shared/ui/ContextMenu';
import { usePinnedBookmarks } from './Zen/ZenView';

/** Pinned sites as a favicon grid above the page list: one click away from
 * every page, the same pins Zen mode shows. */
function SidebarPins() {
  const pinned = usePinnedBookmarks();
  return (
    <section aria-label="Pinned" className="mb-5 px-3">
      {pinned.length ? (
        <div className="grid grid-cols-4 gap-1">
          {pinned.map((bookmark) => <SidebarPin key={bookmark.id} bookmark={bookmark} />)}
        </div>
      ) : (
        <p className="px-2 text-xs leading-5" style={{ color: 'var(--text-muted)' }}>
          Right-click a bookmark and choose <span style={{ color: 'var(--text)' }}>Pin</span> to keep it up here.
        </p>
      )}
    </section>
  );
}

function SidebarPin({ bookmark }: { bookmark: Bookmark }) {
  const { data, blurMode, togglePin } = useStore();
  const contextMenu = useContextMenu();
  const openInNewTab = data?.settings?.openLinksInNewTab ?? false;
  const isDark = document.documentElement.dataset.colorMode === 'dark';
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
        title={label}
        className={cn('ui-pin', blurMode && 'blur-sm hover:blur-none focus-visible:blur-none')}
      >
        <BookmarkFavicon
          favicon={bookmark.favicon}
          title={bookmark.title}
          url={bookmark.url}
          isDark={isDark}
          isNeoBrutalistMode={data?.settings?.themeMode === 'neobrutalist'}
          className="h-4 w-4 rounded-[30%] text-[9px]"
          imageClassName="h-4 w-4"
        />
      </button>

      <ContextMenu position={contextMenu.position} onClose={contextMenu.close} label={`${label} actions`}>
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

/**
 * Page navigation for the "sidebar" layout. Deliberately pages-only: the data
 * actions (export/import/backgrounds/chrome import) live in the toolbar's
 * overflow menu and page settings in its Pages menu, so the sidebar and tabs
 * layouts differ *only* in how pages are listed — never in which features you
 * can reach, and never in where an action lives.
 */
export function Sidebar() {
  const { data, activePageId, setActivePage } = useStore();
  const asideRef = useRef<HTMLElement | null>(null);
  const glass = useWallpaperGlass();
  useLiquidGlass(asideRef, glass, 8);

  return (
    <aside
      ref={asideRef}
      className={cn('flex h-full w-60 flex-col rounded-surface pt-5', glass ? 'glass glass-flat' : 'border [border-width:var(--border-width)]')}
      style={glass ? undefined : { backgroundColor: 'var(--surface-raised)' }}
      aria-label="Pages"
    >
      {data?.settings?.showBranding !== false ? (
        <div className="mb-6 px-5">
          <h1 className="m-0"><Wordmark className="text-xl" /></h1>
        </div>
      ) : (
        <h1 className="sr-only">Bookmrk</h1>
      )}

      {data?.settings?.showSidebarPins !== false && <SidebarPins />}

      <nav className="flex-1 overflow-y-auto px-2 space-y-1" aria-label="Page list">
        {data?.pages.map((page) => (
          <div key={page.id} className="w-full flex items-center gap-1">
            {/* Same states as the navbar's page tabs (.ui-page-tab), so the two
                layouts mark the current page identically. */}
            <button
              onClick={() => setActivePage(page.id)}
              aria-current={activePageId === page.id ? 'page' : undefined}
              className="ui-page-tab flex flex-1 items-center gap-3 text-left"
              // Inline: .ui-page-tab's tab sizing (flex: none, max-width) outranks utilities.
              style={{ flex: '1 1 auto', maxWidth: 'none', height: '2.25rem', borderRadius: 'var(--radius-control)', padding: '0 0.625rem' }}
            >
              <Hash className="w-4 h-4" />
              <span className="flex-1 text-left truncate">{page.name}</span>
            </button>
          </div>
        ))}
      </nav>

      <div className="px-2 py-4 ui-divider-t">
        <button
          onClick={promptNewPage}
          className="w-full flex items-center gap-3 px-2 py-1.5 rounded-control text-sm font-medium hover:opacity-90" 
          style={{ color: 'var(--text-muted)' }}
        >
          <Plus className="w-4 h-4" />
          <span>New Page</span>
        </button>
      </div>
    </aside>
  );
}
