import { create } from 'zustand';
import { Board, Bookmark, BookmrkData, MAX_PINS, Page, PendingDelete, PromptConfig, Settings } from '../shared/types';
import { StorageAdapter } from '../storage/local';
import { generateId } from '../shared/utils';
import { toast } from 'sonner';

interface AppState {
  data: BookmrkData | null;
  isLoading: boolean;
  activeSidebar: boolean;
  activePageId: string | null;
  blurMode: boolean;
  // Temporary unblur preview state
  tempUnblurBookmarkId?: string | null;
  tempUnblurRect?: { left: number; top: number; width: number; height: number } | null;
  quickSaveOpen: boolean;
  settingsModalOpen: boolean;
  backgroundModalOpen: boolean;
  // The most recent delete, kept just long enough to undo (see stageDelete/undoDelete)
  pendingDelete: PendingDelete | null;
  // The single in-flight text prompt, rendered once by App.
  prompt: PromptConfig | null;
  // Actions
  initialize: () => Promise<void>;
  setActivePage: (pageId: string) => void;
  toggleBlurMode: () => void;
  setBlurMode: (on: boolean) => void;
  toggleSidebar: () => void;
  openQuickSave: () => void;
  closeQuickSave: () => void;
  openSettingsModal: () => void;
  closeSettingsModal: () => void;
  openPrompt: (config: PromptConfig) => void;
  closePrompt: () => void;
  // Background customization
  setBackground: (bg: { type: 'color' | 'image'; value: string } | null) => void;
  clearBackground: () => void;
  setBackgroundModalOpen: (open: boolean) => void;
  // Settings management
  updateSettings: (settings: Partial<Settings>) => void;
  togglePin: (bookmarkId: string) => void;
  // Toasts
  addToast: (message: string, type?: 'info' | 'success' | 'error') => void;

  // Mutations
  addPage: (name: string) => void;
  updatePage: (id: string, name: string) => void;
  deletePage: (id: string) => void;

  addBoard: (pageId: string, name: string) => void;
  addBoardAt: (pageId: string, name: string, columnIndex: number) => void;
  updateBoard: (pageId: string, boardId: string, name: string, accentColor?: string) => void;
  // null icon removes it; iconColor undefined keeps the board's current one.
  setBoardIcon: (pageId: string, boardId: string, icon: string | null, iconColor?: string) => void;
  deleteBoard: (pageId: string, boardId: string) => void;
  moveBoardToColumn: (pageId: string, boardId: string, columnIndex: number, insertIndex?: number) => void;

  addBookmark: (pageId: string, boardId: string, url: string, title: string, description?: string) => Promise<void>;
  updateBookmark: (pageId: string, boardId: string, bookmarkId: string, title: string, url: string, description?: string, favicon?: string | null) => void;
  deleteBookmark: (pageId: string, boardId: string, bookmarkId: string) => void;
  setBookmarkTags: (pageId: string, boardId: string, bookmarkId: string, tags: string[]) => void;
  moveBookmark: (
    sourcePageId: string, sourceBoardId: string,
    destPageId: string, destBoardId: string,
    bookmarkId: string, newIndex: number
  ) => void;

  // Undo for the delete actions above (bookmark/board/page)
  undoDelete: () => void;

  exportData: () => void;
  importData: (file: File) => Promise<void>;
  importChromeBookmarks: (tree: chrome.bookmarks.BookmarkTreeNode[]) => {
    pagesCreated: number;
    boardsCreated: number;
    bookmarksCreated: number;
    skipped: number;
  };
  setPageVisibleBookmarks: (pageId: string, count: number) => void;
  // Temporary unblur preview actions
  showTemporaryUnblur: (bookmarkId: string, rect: { left: number; top: number; width: number; height: number }) => void;
  clearTemporaryUnblur: () => void;
}

const DEFAULT_DATA: BookmrkData = {
  version: 1,
  chromeBookmarksImported: false,
  pages: [
    {
      id: generateId(),
      name: 'Home',
      order: 0,
      boards: [
        {
          id: generateId(),
          name: 'To Read',
          order: 0,
          columnIndex: 0,
          bookmarks: []
        },
        {
          id: generateId(),
          name: 'Reference',
          order: 1,
          columnIndex: 1,
          bookmarks: []
        }
      ],
      visibleBookmarksPerBoard: 6
    }
  ],
  settings: {
    openLinksInNewTab: false,
    showBookmarkDescriptions: true,
    compactMode: false,
    themeMode: 'discord',
    colorMode: 'system'
  }
};

function cloneData(source: BookmrkData): BookmrkData {
  return {
    version: source.version,
    chromeBookmarksImported: source.chromeBookmarksImported ?? false,
    background: source.background ?? null,
    settings: source.settings ? { ...source.settings } : undefined,
    pinnedBookmarkIds: source.pinnedBookmarkIds ? [...source.pinnedBookmarkIds] : undefined,
    pages: source.pages.map((page) => ({
      ...page,
      boards: page.boards.map((board) => ({
        ...board,
        bookmarks: board.bookmarks.map((bookmark) => ({
          ...bookmark,
          tags: bookmark.tags ? [...bookmark.tags] : undefined,
        })),
      })),
    })),
  };
}

function normalizeChromeUrl(url: string): string {
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).toString();
  } catch {
    return url;
  }
}

function getChromeFaviconUrl(bookmarkUrl: string): string {
  try {
    const resolvedUrl = new URL(bookmarkUrl.startsWith('http') ? bookmarkUrl : `https://${bookmarkUrl}`);
    return `https://www.google.com/s2/favicons?domain=${resolvedUrl.hostname}&sz=64`;
  } catch {
    return `https://www.google.com/s2/favicons?domain=${bookmarkUrl}&sz=64`;
  }
}

async function fetchBookmarkDescription(bookmarkUrl: string): Promise<string | undefined> {
  try {
    const resolvedUrl = new URL(bookmarkUrl.startsWith('http') ? bookmarkUrl : `https://${bookmarkUrl}`).toString();
    const response = await fetch(resolvedUrl, {
      method: 'GET',
      redirect: 'follow',
    });

    if (!response.ok) return undefined;

    const html = await response.text();
    const metaPatterns = [
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["'][^>]*>/i,
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["'][^>]*>/i,
      /<meta[^>]+name=["']twitter:description["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    ];

    for (const pattern of metaPatterns) {
      const match = html.match(pattern);
      const value = match?.[1]?.trim();
      if (value) return value.slice(0, 280);
    }
  } catch {
    return undefined;
  }

  return undefined;
}

const BOARD_COLUMN_COUNT = 4;

function rebuildBoardsFromColumns(columns: Board[][]): Board[] {
  return columns.flatMap((columnBoards, columnIndex) =>
    columnBoards.map((board, order) => ({
      ...board,
      columnIndex,
      order,
    }))
  );
}

function normalizeBoardColumns(boards: Board[]): Board[] {
  const columns = Array.from({ length: BOARD_COLUMN_COUNT }, () => [] as Board[]);
  const hasColumnIndices = boards.some((board) => typeof board.columnIndex === 'number');

  if (!hasColumnIndices) {
    boards.forEach((board, index) => {
      const columnIndex = index % BOARD_COLUMN_COUNT;
      const order = Math.floor(index / BOARD_COLUMN_COUNT);
      columns[columnIndex].push({ ...board, columnIndex, order });
    });
    return rebuildBoardsFromColumns(columns);
  }

  boards.forEach((board, index) => {
    const columnIndex = Math.max(0, Math.min(BOARD_COLUMN_COUNT - 1, board.columnIndex ?? (index % BOARD_COLUMN_COUNT)));
    columns[columnIndex].push({ ...board, columnIndex, order: board.order ?? 0 });
  });

  return rebuildBoardsFromColumns(
    columns.map((columnBoards) =>
      columnBoards
        .slice()
        .sort((left, right) => left.order - right.order)
    )
  );
}

let storageSyncAttached = false;
let uiStateSyncAttached = false;
// Module-level (not store state) so staging a new delete can cleanly cancel
// the previous one's timer without fighting React's render cycle.
let pendingDeleteTimer: ReturnType<typeof setTimeout> | undefined;
const PENDING_DELETE_MS = 6000;

export const useStore = create<AppState>((set, get) => {
  // Common path for every soft-delete: apply `apply` to produce the
  // post-delete data, save it, then stage an undo that runs `restore`
  // against whatever data looks like at undo time. Any earlier pending
  // delete is left committed (its data change already happened) — only its
  // "Undo" affordance goes away.
  const stageDelete = (kind: PendingDelete['kind'], label: string, apply: (data: BookmrkData) => BookmrkData, restore: (data: BookmrkData) => BookmrkData) => {
    const { data } = get();
    if (!data) return;

    if (pendingDeleteTimer) clearTimeout(pendingDeleteTimer);

    const newData = apply(data);
    pendingDeleteTimer = setTimeout(() => {
      pendingDeleteTimer = undefined;
      set((state) => (state.pendingDelete?.label === label ? { pendingDelete: null } : {}));
    }, PENDING_DELETE_MS);

    set({ data: newData, pendingDelete: { kind, label, restore } });
    StorageAdapter.save(newData);
    toast.success(label, { action: { label: 'Undo', onClick: () => get().undoDelete() } });
  };

  return {
  data: null,
  isLoading: true,
  activeSidebar: true,
  activePageId: null,
  blurMode: false,
  tempUnblurBookmarkId: null,
  tempUnblurRect: null,
  quickSaveOpen: false,
  settingsModalOpen: false,
  pendingDelete: null,
  prompt: null,
  // UI state


  initialize: async () => {
    try {
      const data = await StorageAdapter.load();
      const uiState = await StorageAdapter.loadUIState();
      const initialBlurMode = uiState?.blurMode ?? false;
      if (data) {
        const normalizedData = {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            boards: normalizeBoardColumns(page.boards),
          })),
        };
        set({ data: normalizedData, blurMode: initialBlurMode, isLoading: false, activePageId: normalizedData.pages[0]?.id || null });
        StorageAdapter.save(normalizedData);
      } else {
        await StorageAdapter.save(DEFAULT_DATA);
        set({ data: DEFAULT_DATA, blurMode: initialBlurMode, isLoading: false, activePageId: DEFAULT_DATA.pages[0].id });
      }

      if (!storageSyncAttached && typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        storageSyncAttached = true;
        chrome.storage.onChanged.addListener((changes, areaName) => {
          if (areaName !== 'local' || !changes.bookmrk_data) return;

          StorageAdapter.load()
            .then((latestData) => {
              if (!latestData) return;

              const currentActivePageId = get().activePageId;
              const nextActivePageId = latestData.pages.some((page) => page.id === currentActivePageId)
                ? currentActivePageId
                : latestData.pages[0]?.id || null;

              const normalizedLatestData = {
                ...latestData,
                pages: latestData.pages.map((page) => ({
                  ...page,
                  boards: normalizeBoardColumns(page.boards),
                })),
              };

              set({
                data: normalizedLatestData,
                isLoading: false,
                activePageId: nextActivePageId
              });
            })
            .catch((error) => {
              console.error('Failed to sync storage changes', error);
            });
        });
      }

      if (!uiStateSyncAttached && typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        uiStateSyncAttached = true;
        chrome.storage.onChanged.addListener((changes, areaName) => {
          if (areaName !== 'local' || !changes.bookmrk_ui_state) return;

          const nextBlurMode = changes.bookmrk_ui_state.newValue?.blurMode ?? false;
          set({ blurMode: nextBlurMode });
        });
      }

      if (typeof window !== 'undefined' && typeof chrome === 'undefined') {
        window.addEventListener('storage', (event) => {
          if (event.key !== 'bookmrk_ui_state') return;

          try {
            const nextState = event.newValue ? JSON.parse(event.newValue) as { blurMode?: boolean } : null;
            set({ blurMode: nextState?.blurMode ?? false });
          } catch (error) {
            console.error('Failed to sync UI state from storage event', error);
          }
        });
      }
    } catch (error) {
      console.error('Failed to load storage', error);
      const uiState = await StorageAdapter.loadUIState().catch(() => null);
      set({ data: DEFAULT_DATA, blurMode: uiState?.blurMode ?? false, isLoading: false, activePageId: DEFAULT_DATA.pages[0].id });
    }
  },

  setActivePage: (pageId) => set({ activePageId: pageId }),

  toggleBlurMode: async () => {
    const nextBlurMode = !get().blurMode;
    set({ blurMode: nextBlurMode });
    await StorageAdapter.saveUIState({ blurMode: nextBlurMode });
  },
  setBlurMode: async (on: boolean) => {
    set({ blurMode: on });
    await StorageAdapter.saveUIState({ blurMode: on });
  },
  toggleSidebar: () => set((state) => ({ activeSidebar: !state.activeSidebar })),
  openQuickSave: () => set({ quickSaveOpen: true }),
  closeQuickSave: () => set({ quickSaveOpen: false }),
  openSettingsModal: () => set({ settingsModalOpen: true }),
  closeSettingsModal: () => set({ settingsModalOpen: false }),
  openPrompt: (config) => set({ prompt: config }),
  closePrompt: () => set({ prompt: null }),

  setBackground: (bg) => {
    const { data } = get();
    if (!data) return;
    const newData = { ...data, background: bg };
    set({ data: newData });
    StorageAdapter.save(newData);
  },
  clearBackground: () => {
    const { data } = get();
    if (!data) return;
    const newData = { ...data, background: null };
    set({ data: newData });
    StorageAdapter.save(newData);
  },
  updateSettings: (settings) => {
    const { data } = get();
    if (!data) return;
    const newData = {
      ...data,
      settings: {
        ...data.settings,
        ...settings
      }
    };
    set({ data: newData });
    StorageAdapter.save(newData);
  },
  togglePin: (bookmarkId) => {
    const { data } = get();
    if (!data) return;
    const pins = data.pinnedBookmarkIds ?? [];
    if (!pins.includes(bookmarkId) && pins.length >= MAX_PINS) {
      toast.info(`Zen holds up to ${MAX_PINS} pins. Unpin one first`);
      return;
    }
    const newData = {
      ...data,
      pinnedBookmarkIds: pins.includes(bookmarkId) ? pins.filter((id) => id !== bookmarkId) : [...pins, bookmarkId],
    };
    set({ data: newData });
    StorageAdapter.save(newData);
  },
  addToast: (message, type = 'info') => {
    if (type === 'success') {
      toast.success(message);
      return;
    }

    if (type === 'error') {
      toast.error(message);
      return;
    }

    toast(message);
  },
  // Background modal control
  backgroundModalOpen: false,
  setBackgroundModalOpen: (open: boolean) => set({ backgroundModalOpen: open }),

  // Temporary unblur preview implementation
  showTemporaryUnblur: (bookmarkId, rect) => {
    // Persist the unblur state until explicitly cleared (e.g., on mouse leave)
    set({ tempUnblurBookmarkId: bookmarkId, tempUnblurRect: rect });
  },

  clearTemporaryUnblur: () => {
    try {
      const existing = (window as any).__bookmrk_temp_unblur_timer;
      if (existing) {
        clearTimeout(existing);
        (window as any).__bookmrk_temp_unblur_timer = null;
      }
    } catch (e) {
      // ignore
    }
    set({ tempUnblurBookmarkId: null, tempUnblurRect: null });
  },

  addPage: (name) => {
    const { data } = get();
    if (!data) return;

    const newPage: Page = {
      id: generateId(),
      name,
      order: data.pages.length,
      boards: [],
      visibleBookmarksPerBoard: 6
    };

    const newData = { ...data, pages: [...data.pages, newPage] };
    set({ data: newData });
    StorageAdapter.save(newData);
  },

  updatePage: (id, name) => {
    const { data } = get();
    if (!data) return;

    const newData = {
      ...data,
      pages: data.pages.map(p => p.id === id ? { ...p, name } : p)
    };

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  deletePage: (id) => {
    const { data, activePageId } = get();
    if (!data) return;

    const pageIndex = data.pages.findIndex(p => p.id === id);
    if (pageIndex === -1) return;
    const removedPage = data.pages[pageIndex];

    let nextActiveId = activePageId;

    stageDelete(
      'page',
      `Deleted page "${removedPage.name}"`,
      (current) => {
        const idx = current.pages.findIndex(p => p.id === id);
        if (idx === -1) return current;
        const newData = { ...current, pages: current.pages.filter(p => p.id !== id) };
        if (activePageId === id) {
          nextActiveId = newData.pages.length > 0 ? newData.pages[0].id : null;
        }
        return newData;
      },
      (current) => {
        if (current.pages.some(p => p.id === id)) return current;
        const pages = [...current.pages];
        pages.splice(Math.min(pageIndex, pages.length), 0, removedPage);
        return { ...current, pages };
      }
    );

    set({ activePageId: nextActiveId });
  },

  addBoard: (pageId, name) => {
    get().addBoardAt(pageId, name, 0);
  },

  addBoardAt: (pageId, name, columnIndex) => {
    const { data } = get();
    if (!data) return;

    const pageIndex = data.pages.findIndex(p => p.id === pageId);
    if (pageIndex === -1) return;

    const page = { ...data.pages[pageIndex], boards: normalizeBoardColumns(data.pages[pageIndex].boards) };
    const targetColumn = Math.max(0, Math.min(BOARD_COLUMN_COUNT - 1, columnIndex));
    const columns = Array.from({ length: BOARD_COLUMN_COUNT }, () => [] as Board[]);
    page.boards.forEach((board) => {
      columns[Math.max(0, Math.min(BOARD_COLUMN_COUNT - 1, board.columnIndex ?? 0))].push(board);
    });

    const newBoard: Board = {
      id: generateId(),
      name,
      order: columns[targetColumn].length,
      columnIndex: targetColumn,
      bookmarks: []
    };

    columns[targetColumn].push(newBoard);
    page.boards = rebuildBoardsFromColumns(columns.map((columnBoards) => columnBoards.slice().sort((left, right) => left.order - right.order)));

    const newData = { ...data, pages: [...data.pages] };
    newData.pages[pageIndex] = page;

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  updateBoard: (pageId, boardId, name, accentColor) => {
    const { data } = get();
    if (!data) return;

    const newData = {
      ...data,
      pages: data.pages.map(p => {
        if (p.id !== pageId) return p;
        return {
          ...p,
          boards: p.boards.map(b =>
            b.id === boardId ? { ...b, name, accentColor: accentColor !== undefined ? accentColor : b.accentColor } : b
          )
        };
      })
    };

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  setBoardIcon: (pageId, boardId, icon, iconColor) => {
    const { data } = get();
    if (!data) return;

    const newData = {
      ...data,
      pages: data.pages.map(p => p.id !== pageId ? p : {
        ...p,
        boards: p.boards.map(b => b.id !== boardId ? b : {
          ...b,
          icon: icon ?? undefined,
          iconColor: iconColor !== undefined ? iconColor : b.iconColor,
        }),
      }),
    };

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  deleteBoard: (pageId, boardId) => {
    const { data } = get();
    if (!data) return;

    const page = data.pages.find(p => p.id === pageId);
    const boardToDelete = page?.boards.find(b => b.id === boardId);
    if (!page || !boardToDelete) return;

    stageDelete(
      'board',
      `Deleted board "${boardToDelete.name}"`,
      (current) => {
        const newData = {
          ...current,
          pages: current.pages.map(p => {
            if (p.id !== pageId) return p;
            return {
              ...p,
              boards: normalizeBoardColumns(p.boards.filter(b => b.id !== boardId))
            };
          })
        };

        // If the removed board was the imported-bookmarks board, clear the chrome import flag
        if (boardToDelete.name === 'Imported') {
          newData.chromeBookmarksImported = false;
        }

        return newData;
      },
      (current) => {
        const currentPage = current.pages.find(p => p.id === pageId);
        if (!currentPage || currentPage.boards.some(b => b.id === boardId)) return current;
        return {
          ...current,
          pages: current.pages.map(p =>
            p.id !== pageId ? p : { ...p, boards: normalizeBoardColumns([...p.boards, boardToDelete]) }
          )
        };
      }
    );
  },

  moveBoardToColumn: (pageId, boardId, columnIndex, insertIndex) => {
    const { data } = get();
    if (!data) return;

    const newData = { ...data, pages: [...data.pages] };
    const pageIndex = newData.pages.findIndex(p => p.id === pageId);
    if (pageIndex === -1) return;

    const page = { ...newData.pages[pageIndex], boards: normalizeBoardColumns(newData.pages[pageIndex].boards) };
    const columns = Array.from({ length: BOARD_COLUMN_COUNT }, () => [] as Board[]);
    let movedBoard: Board | undefined;

    page.boards.forEach((board) => {
      const targetColumn = Math.max(0, Math.min(BOARD_COLUMN_COUNT - 1, board.columnIndex ?? 0));
      if (board.id === boardId) {
        movedBoard = { ...board };
        return;
      }
      columns[targetColumn].push({ ...board, columnIndex: targetColumn });
    });

    if (!movedBoard) return;

    const targetColumn = Math.max(0, Math.min(BOARD_COLUMN_COUNT - 1, columnIndex));

    // Determine insertion position
    let finalInsertIndex = columns[targetColumn].length; // Default: append to end
    if (typeof insertIndex === 'number' && insertIndex >= 0) {
      // Clamp insertIndex to valid range [0, columnLength]
      finalInsertIndex = Math.min(insertIndex, columns[targetColumn].length);
    }

    movedBoard = { ...movedBoard, columnIndex: targetColumn, order: finalInsertIndex };
    columns[targetColumn].splice(finalInsertIndex, 0, movedBoard);

    page.boards = rebuildBoardsFromColumns(columns.map((columnBoards) => columnBoards.slice().sort((left, right) => left.order - right.order)));

    newData.pages[pageIndex] = page;
    set({ data: newData });
    StorageAdapter.save(newData);
  },

  addBookmark: async (pageId, boardId, url, title, description) => {
    const { data } = get();
    if (!data) return;

    const newUrl = new URL(url.startsWith('http') ? url : `https://${url}`);
    const favicon = `https://www.google.com/s2/favicons?domain=${newUrl.hostname}&sz=64`;
    const autoDescription = description?.trim() || (await fetchBookmarkDescription(newUrl.toString()));
    const finalDescription = autoDescription?.trim() || undefined;

    const newBookmark: Bookmark = {
      id: generateId(),
      url: newUrl.toString(),
      title: title || newUrl.hostname,
      description: finalDescription,
      note: finalDescription,
      favicon,
      addedAt: Date.now()
    };

    const newData = {
      ...data,
      pages: data.pages.map(p => {
        if (p.id !== pageId) return p;
        return {
          ...p,
          boards: p.boards.map(b => {
            if (b.id !== boardId) return b;
            return {
              ...b,
              bookmarks: [newBookmark, ...b.bookmarks] // Add to top
            };
          })
        };
      })
    };

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  updateBookmark: (pageId, boardId, bookmarkId, title, url, description, favicon) => {
    // implementation left simple
    const { data } = get();
    if (!data) return;

    const newUrl = new URL(url.startsWith('http') ? url : `https://${url}`);

    const newData = {
      ...data,
      pages: data.pages.map(p => {
        if (p.id !== pageId) return p;
        return {
          ...p,
          boards: p.boards.map(b => {
            if (b.id !== boardId) return b;
            return {
              ...b,
              bookmarks: b.bookmarks.map(bm => {
                if (bm.id !== bookmarkId) return bm;
                const nextDescription = description?.trim() || undefined;
                const currentIsDefaultFavicon = !bm.favicon || bm.favicon === getChromeFaviconUrl(bm.url);
                const nextFavicon = favicon !== undefined
                  ? favicon || undefined
                  : currentIsDefaultFavicon
                    ? getChromeFaviconUrl(newUrl.toString())
                    : bm.favicon;

                return { ...bm, title, url: newUrl.toString(), favicon: nextFavicon, description: nextDescription, note: nextDescription };
              })
            };
          })
        };
      })
    };

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  setBookmarkTags: (pageId, boardId, bookmarkId, tags) => {
    const { data } = get();
    if (!data) return;

    const cleanTags = Array.from(new Set(tags.map(t => t.trim()).filter(Boolean)));

    const newData = {
      ...data,
      pages: data.pages.map(p => {
        if (p.id !== pageId) return p;
        return {
          ...p,
          boards: p.boards.map(b => {
            if (b.id !== boardId) return b;
            return {
              ...b,
              bookmarks: b.bookmarks.map(bm =>
                bm.id === bookmarkId ? { ...bm, tags: cleanTags.length ? cleanTags : undefined } : bm
              )
            };
          })
        };
      })
    };

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  deleteBookmark: (pageId, boardId, bookmarkId) => {
    const { data } = get();
    if (!data) return;

    const board = data.pages.find(p => p.id === pageId)?.boards.find(b => b.id === boardId);
    const bookmarkIndex = board?.bookmarks.findIndex(bm => bm.id === bookmarkId) ?? -1;
    if (!board || bookmarkIndex === -1) return;
    const removedBookmark = board.bookmarks[bookmarkIndex];

    stageDelete(
      'bookmark',
      `Deleted "${removedBookmark.title}"`,
      (current) => ({
        ...current,
        pages: current.pages.map(p => {
          if (p.id !== pageId) return p;
          return {
            ...p,
            boards: p.boards.map(b =>
              b.id !== boardId ? b : { ...b, bookmarks: b.bookmarks.filter(bm => bm.id !== bookmarkId) }
            )
          };
        })
      }),
      (current) => {
        const currentBoard = current.pages.find(p => p.id === pageId)?.boards.find(b => b.id === boardId);
        if (!currentBoard || currentBoard.bookmarks.some(bm => bm.id === bookmarkId)) return current;

        return {
          ...current,
          pages: current.pages.map(p => {
            if (p.id !== pageId) return p;
            return {
              ...p,
              boards: p.boards.map(b => {
                if (b.id !== boardId) return b;
                const bookmarks = [...b.bookmarks];
                bookmarks.splice(Math.min(bookmarkIndex, bookmarks.length), 0, removedBookmark);
                return { ...b, bookmarks };
              })
            };
          })
        };
      }
    );
  },

  undoDelete: () => {
    const { data, pendingDelete } = get();
    if (!data || !pendingDelete) return;

    if (pendingDeleteTimer) {
      clearTimeout(pendingDeleteTimer);
      pendingDeleteTimer = undefined;
    }

    const restoredData = pendingDelete.restore(data);
    set({ data: restoredData, pendingDelete: null });
    if (pendingDelete.kind === 'page') {
      // Best-effort: jump back to the page that was just restored.
      const restoredPage = restoredData.pages.find(p => !data.pages.some(existing => existing.id === p.id));
      if (restoredPage) set({ activePageId: restoredPage.id });
    }
    StorageAdapter.save(restoredData);
  },

  moveBookmark: (sourcePageId, sourceBoardId, destPageId, destBoardId, bookmarkId, newIndex) => {
    const { data } = get();
    if (!data) return;

    const newData = { ...data, pages: [...data.pages] };

    const sourcePageIndex = newData.pages.findIndex(p => p.id === sourcePageId);
    const destPageIndex = newData.pages.findIndex(p => p.id === destPageId);
    if (sourcePageIndex === -1 || destPageIndex === -1) return;

    const sourcePage = { ...newData.pages[sourcePageIndex], boards: [...newData.pages[sourcePageIndex].boards] };
    const destPage = sourcePageId === destPageId ? sourcePage : { ...newData.pages[destPageIndex], boards: [...newData.pages[destPageIndex].boards] };

    const sourceBoardIndex = sourcePage.boards.findIndex(b => b.id === sourceBoardId);
    const destBoardIndex = destPage.boards.findIndex(b => b.id === destBoardId);
    if (sourceBoardIndex === -1 || destBoardIndex === -1) return;

    const sourceBoard = { ...sourcePage.boards[sourceBoardIndex], bookmarks: [...sourcePage.boards[sourceBoardIndex].bookmarks] };
    const destBoard = sourceBoardId === destBoardId ? sourceBoard : { ...destPage.boards[destBoardIndex], bookmarks: [...destPage.boards[destBoardIndex].bookmarks] };

    const bookmarkIndex = sourceBoard.bookmarks.findIndex(bm => bm.id === bookmarkId);
    if (bookmarkIndex === -1) return;

    const [movedBookmark] = sourceBoard.bookmarks.splice(bookmarkIndex, 1);

    // Safety check for newIndex bounds
    const safeIndex = Math.max(0, Math.min(newIndex, destBoard.bookmarks.length));
    destBoard.bookmarks.splice(safeIndex, 0, movedBookmark);

    sourcePage.boards[sourceBoardIndex] = sourceBoard;
    if (sourcePageId !== destPageId) {
      destPage.boards[destBoardIndex] = destBoard;
      newData.pages[destPageIndex] = destPage;
    } else if (sourceBoardId !== destBoardId) {
      sourcePage.boards[destBoardIndex] = destBoard;
    }

    newData.pages[sourcePageIndex] = sourcePage;

    set({ data: newData });
    StorageAdapter.save(newData);
  },

  exportData: () => {
    const { data } = get();
    if (data) {
      StorageAdapter.exportJSON(data);
    }
  },

  importData: async (file: File) => {
    try {
      const parsedData = await StorageAdapter.importJSON(file);
      const normalizedData: BookmrkData = {
        ...parsedData,
        chromeBookmarksImported: parsedData.chromeBookmarksImported ?? false,
        background: parsedData.background ?? null,
        pages: parsedData.pages.map((page) => ({
          ...page,
          boards: normalizeBoardColumns(page.boards),
        })),
      };
      set({ data: normalizedData, activePageId: normalizedData.pages[0]?.id || null });
      StorageAdapter.save(normalizedData);
      toast.success(`Imported ${normalizedData.pages.length} page(s) from "${file.name}"`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to import data: ' + (err as Error).message);
      throw err;
    }
  },

  importChromeBookmarks: (tree) => {
    const currentData = get().data ? cloneData(get().data as BookmrkData) : cloneData(DEFAULT_DATA);
    const summary = {
      pagesCreated: 0,
      boardsCreated: 0,
      bookmarksCreated: 0,
      skipped: 0,
    };

    let targetPage = currentData.pages.find((page) => page.id === get().activePageId) || currentData.pages[0];
    if (!targetPage) {
      targetPage = {
        id: generateId(),
        name: 'Home',
        order: 0,
        boards: [],
      };
      currentData.pages.push(targetPage);
      summary.pagesCreated += 1;
    }

    let importedBoard = targetPage.boards.find((board) => board.name === 'Imported');
    if (!importedBoard) {
      importedBoard = {
        id: generateId(),
        name: 'Imported',
        order: targetPage.boards.length,
        columnIndex: 0,
        bookmarks: [],
      };
      targetPage.boards.push(importedBoard);
      summary.boardsCreated += 1;
    }

    const addBookmark = (node: chrome.bookmarks.BookmarkTreeNode) => {
      if (!node.url) return;

      const normalizedUrl = normalizeChromeUrl(node.url);
      const newUrl = new URL(normalizedUrl);
      const favicon = `https://www.google.com/s2/favicons?domain=${newUrl.hostname}&sz=64`;

      importedBoard.bookmarks.push({
        id: generateId(),
        url: normalizedUrl,
        title: node.title || newUrl.hostname,
        favicon,
        addedAt: Date.now(),
      });

      summary.bookmarksCreated += 1;
    };

    const walkFolder = (page: Page, folderPath: string[], node: chrome.bookmarks.BookmarkTreeNode) => {
      if (node.url) {
        addBookmark(node);
        return;
      }

      const nextFolderPath = node.title ? [...folderPath, node.title.trim()] : folderPath;
      if (!node.children?.length) return;

      for (const child of node.children) {
        walkFolder(page, nextFolderPath, child);
      }
    };

    for (const rootNode of tree.flatMap((node) => node.children ?? [])) {
      if (rootNode.url) {
        addBookmark(rootNode);
        continue;
      }

      if (!rootNode.children?.length) continue;

      for (const child of rootNode.children) {
        walkFolder(targetPage, [], child);
      }
    }

    const nextActivePageId = currentData.pages.some((page) => page.id === get().activePageId)
      ? get().activePageId
      : targetPage.id;

    currentData.chromeBookmarksImported = true;
    currentData.pages = currentData.pages.map((page) => ({
      ...page,
      boards: normalizeBoardColumns(page.boards),
    }));

    set({ data: currentData, activePageId: nextActivePageId });
    StorageAdapter.save(currentData);

    return summary;
  }

  ,
  setPageVisibleBookmarks: (pageId, count) => {
    const { data } = get();
    if (!data) return;

    const newData = {
      ...data,
      pages: data.pages.map(p => p.id === pageId ? { ...p, visibleBookmarksPerBoard: count } : p)
    };

    set({ data: newData });
    StorageAdapter.save(newData);
  }

  };
});
