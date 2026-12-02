import { useSortable, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Board } from '../../shared/types';
import { BookmarkTile } from '../Bookmark/BookmarkTile';
import { Plus, Pencil, Rocket, SmilePlus, Trash2 } from 'lucide-react';
import { BOARD_ICONS, iconColor, isDarkUi } from '../../shared/icons';
import { IconPicker } from './IconPicker';
import { useCallback, useRef, useState } from 'react';
import { useStore } from '../../store/useStore';
import { cn } from '../../shared/utils';
import { useLiquidGlass, useWallpaperGlass } from '../../shared/glass';
import { promptRenameBoard, summonBoard } from '../../shared/actions';
import { AddBookmarkModal } from '../Bookmark/AddBookmarkModal';
import { IconButton } from '../Shared/ui/IconButton';
import { MenuItem } from '../Shared/ui/Menu';
import { ContextMenu, useContextMenu } from '../Shared/ui/ContextMenu';

interface BoardColumnProps {
  board: Board;
  pageId: string;
  isOverlay?: boolean;
}

export function BoardColumn({ board, pageId, isOverlay }: BoardColumnProps) {
  const { addBookmark, deleteBoard, setBoardIcon } = useStore();
  const [isAddBookmarkOpen, setIsAddBookmarkOpen] = useState(false);
  const contextMenu = useContextMenu();
  const [iconPickerAt, setIconPickerAt] = useState<{ x: number; y: number } | null>(null);
  const iconButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeIconPicker = useCallback(() => { setIconPickerAt(null); iconButtonRef.current?.focus(); }, []);
  const BoardIcon = board.icon ? BOARD_ICONS[board.icon] : undefined;
  const isDark = isDarkUi();

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: board.id,
    data: { type: 'Board', board, columnIndex: board.columnIndex ?? 0 }
  });

  const visibleCount = useStore((s) => s.data?.pages.find(p => p.id === pageId)?.visibleBookmarksPerBoard ?? 6);
  const [expanded, setExpanded] = useState(false);

  // Truncate board name to 25 characters
  const truncatedName = board.name.length > 25 ? board.name.substring(0, 25) + '...' : board.name;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  // dnd-kit needs the node too, so both refs are fed from one callback.
  const glassRef = useRef<HTMLDivElement | null>(null);
  const setRefs = useCallback((node: HTMLDivElement | null) => { setNodeRef(node); glassRef.current = node; }, [setNodeRef]);
  const glass = useWallpaperGlass();
  // Heavier frost than bars: cards hold the most text, and a soft, creamy
  // backdrop is what makes the dark glass read as smoked rather than murky.
  useLiquidGlass(glassRef, glass, 14);

  return (
    <>
      <div
        ref={setRefs}
        style={glass
          ? { ...style, borderRadius: 'var(--radius)' }
          : { ...style, backgroundColor: 'var(--surface-raised)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-raised)', borderRadius: 'var(--radius)' }}
        className={cn(
          'group/board w-full flex flex-col overflow-hidden transition-[opacity,transform] duration-200',
          glass ? 'glass glass-flat glass-card' : 'border [border-width:var(--border-width)]',
          isDragging && 'opacity-30',
          isOverlay && 'ring-2 shadow-2xl rotate-1'
        )}
        onContextMenu={contextMenu.open}
      >
        {/* The header itself is the drag handle: it has no click action of its
            own, so dragging it is unambiguous and needs no grip icon reserving
            a gutter — which is what left the title indented 44px while the
            controls opposite it sat at 20px. dnd-kit's `attributes` supply
            role/tabIndex, so this stays keyboard-draggable. */}
        <div
          ref={setActivatorNodeRef}
          className="px-5 py-2.5 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
          aria-label={`${board.name} — drag to reorder`}
          {...attributes}
          {...listeners}
        >
          <div className="flex min-w-0 items-center gap-2">
            {/* Board icon, only when set: an invisible placeholder still took
                its 28px and pushed every plain board's title right. Adding one
                lives in the board's right-click menu. Swallows pointerdown:
                the header is the drag handle. */}
            {BoardIcon && !isOverlay && (
              <button
                ref={iconButtonRef}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  setIconPickerAt((open) => (open ? null : { x: rect.left, y: rect.bottom + 6 }));
                }}
                aria-label={`Change icon for ${board.name}`}
                aria-haspopup="dialog"
                aria-expanded={!!iconPickerAt}
                title="Change icon"
                className="-ml-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-control hover:bg-[color-mix(in_srgb,var(--text)_10%,transparent)]"
                style={{ color: iconColor(board.iconColor, isDark) ?? 'var(--text)' }}
              >
                <BoardIcon className="h-4.5 w-4.5" />
              </button>
            )}
            {board.accentColor && (
              <div className="w-2 h-2 shrink-0 rounded-full" style={{ backgroundColor: board.accentColor }} />
            )}
            <h3 className="ui-board-title truncate font-bold text-base tracking-tight" style={{ color: 'var(--text)' }} title={board.name}>{truncatedName}</h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-widest border [border-width:var(--border-width)]" style={{ color: 'var(--text-muted)', backgroundColor: 'var(--surface-muted)', borderColor: 'var(--border)' }}>
              {board.bookmarks.length}
            </span>
            <IconButton
              // The header above is a drag activator, so this must swallow the
              // pointerdown or clicking "+" would start dragging the board.
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setIsAddBookmarkOpen(true)}
              title="Add bookmark"
              aria-label={`Add bookmark to ${board.name}`}
            >
              <Plus className="w-4 h-4" />
            </IconButton>
          </div>
        </div>

        <div className="px-2 pb-2 pt-0.5 space-y-1 min-h-25">
          <SortableContext items={board.bookmarks.map(b => b.id)} strategy={verticalListSortingStrategy}>
            {(expanded ? board.bookmarks : board.bookmarks.slice(0, visibleCount)).map(bookmark => (
              <BookmarkTile
                key={bookmark.id}
                bookmark={bookmark}
                boardId={board.id}
                pageId={pageId}
              />
            ))}
          </SortableContext>

          {board.bookmarks.length > visibleCount && (
            <div className="px-3">
              <button
                type="button"
                onClick={() => setExpanded(v => !v)}
                className="w-full text-sm mt-2 py-2 rounded-control hover:opacity-90"
                style={{ color: 'var(--text)', backgroundColor: 'var(--surface-muted)' }}
              >
                {expanded ? 'Show less' : `Show ${board.bookmarks.length - visibleCount} more`}
              </button>
            </div>
          )}

          {board.bookmarks.length === 0 && (
            <div className="h-24 rounded-control flex items-center justify-center text-xs font-medium" style={{ color: 'var(--text-muted)', backgroundColor: 'var(--surface-muted)' }}>
              Drop bookmarks here
            </div>
          )}
        </div>
      </div>

      <ContextMenu position={contextMenu.position} onClose={contextMenu.close} label={`${board.name} actions`}>
        {(close) => (
          <>
            <MenuItem icon={<Plus className="h-4 w-4 shrink-0" />} onClick={() => { setIsAddBookmarkOpen(true); close(); }}>
              Add bookmark
            </MenuItem>
            <MenuItem icon={<Pencil className="h-4 w-4 shrink-0" />} onClick={() => { promptRenameBoard(pageId, board.id); close(); }}>
              Rename board
            </MenuItem>
            <MenuItem
              icon={<SmilePlus className="h-4 w-4 shrink-0" />}
              onClick={() => {
                // Open under the board's title, where the icon will appear.
                const rect = glassRef.current?.getBoundingClientRect();
                if (rect) setIconPickerAt({ x: rect.left + 12, y: rect.top + 52 });
                close();
              }}
            >
              {BoardIcon ? 'Change icon' : 'Add icon'}
            </MenuItem>
            <MenuItem
              icon={<Rocket className="h-4 w-4 shrink-0" />}
              disabled={board.bookmarks.length === 0}
              onClick={() => { summonBoard(pageId, board.id); close(); }}
            >
              Open all ({board.bookmarks.length})
            </MenuItem>
            <div className="ui-menu-separator" role="separator" />
            <MenuItem
              icon={<Trash2 className="h-4 w-4 shrink-0" />}
              style={{ color: 'var(--danger)' }}
              // deleteBoard() raises its own toast with an Undo action, which is
              // why this no longer needs a confirmation checkbox.
              onClick={() => { deleteBoard(pageId, board.id); close(); }}
            >
              Delete board
            </MenuItem>
          </>
        )}
      </ContextMenu>

      {iconPickerAt && (
        <IconPicker
          position={iconPickerAt}
          icon={board.icon}
          color={board.iconColor}
          isDark={isDark}
          onPick={(icon) => setBoardIcon(pageId, board.id, icon)}
          onColor={(color) => setBoardIcon(pageId, board.id, board.icon ?? 'star', color)}
          onRemove={() => { setBoardIcon(pageId, board.id, null); closeIconPicker(); }}
          onClose={closeIconPicker}
        />
      )}

      <AddBookmarkModal
        isOpen={isAddBookmarkOpen}
        boardName={board.name}
        onClose={() => setIsAddBookmarkOpen(false)}
        onSave={async (url, title) => {
          await addBookmark(pageId, board.id, url, title);
        }}
      />
    </>
  );
}
