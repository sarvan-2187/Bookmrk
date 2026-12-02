import { useEffect, useRef, useState } from 'react';
import { useStore } from './store/useStore';
import { Sidebar } from './components/Sidebar';
import { PageView } from './components/Page/PageView';
import { Toolbar } from './components/Toolbar';
import { BlurOverlay } from './components/BlurOverlay';
import { QuickSaveModal } from './components/Bookmark/QuickSaveModal';
import { SearchModal } from './components/Search/SearchModal';
import { BackgroundModal } from './components/Background/BackgroundModal';
import { SettingsModal } from './components/Settings/SettingsModal';
import { InputModal } from './components/Shared/InputModal';
import { OnboardingModal } from './components/Shared/OnboardingModal';
import { ShortcutsHelpModal } from './components/Shared/ShortcutsHelpModal';
import { Toaster } from './components/Sonner';
import { ZenView } from './components/Zen/ZenView';
import { resolveIsDark, resolveNavStyle } from './shared/utils';
import { promptNewPage } from './shared/actions';
import { iconColor } from './shared/icons';
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react';

const ONBOARDING_STORAGE_KEY = 'bookmrk_onboarding_seen_v1';

/** Progressive blur strip pinned to one scroll edge (styles: `.scroll-edge` in components.css). */
function ScrollEdge({ side, visible }: { side: 'top' | 'bottom'; visible: boolean }) {
  return (
    <div className={`scroll-edge scroll-edge-${side}`} data-visible={visible} aria-hidden="true">
      <span /><span /><span /><span />
    </div>
  );
}

export default function App() {
  const { initialize, isLoading, activeSidebar, blurMode, data, backgroundModalOpen, setBackgroundModalOpen, settingsModalOpen, closeSettingsModal, addToast, toggleSidebar, openSettingsModal, toggleBlurMode, prompt, closePrompt, importData, updateSettings } = useStore();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  // '>' opens the palette straight into command mode (Ctrl+K); '' is plain search ('/').
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [prefersDarkOS, setPrefersDarkOS] = useState(
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
  );

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return;
    const onChange = (e: MediaQueryListEvent) => setPrefersDarkOS(e.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const layoutMode = data?.settings?.themeMode ?? 'discord';
  const isDark = resolveIsDark(data?.settings?.colorMode, prefersDarkOS);
  const isNeoBrutalistMode = layoutMode === 'neobrutalist';
  // Layout is the user's own setting, independent of which theme is active.
  const navStyle = resolveNavStyle(data?.settings);
  const zenMode = data?.settings?.zenMode ?? false;

  // Which edges of the board area have content scrolled under them; drives
  // the progressive blur strips. A string compare keeps scroll events from
  // re-rendering unless an edge actually flips.
  const mainRef = useRef<HTMLElement | null>(null);
  const [scrollEdges, setScrollEdges] = useState({ top: false, bottom: false });
  const updateScrollEdges = () => {
    const el = mainRef.current;
    if (!el) return;
    const next = { top: el.scrollTop > 0, bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 1 };
    setScrollEdges((prev) => (prev.top === next.top && prev.bottom === next.bottom ? prev : next));
  };
  useEffect(() => {
    updateScrollEdges();
    window.addEventListener('resize', updateScrollEdges);
    return () => window.removeEventListener('resize', updateScrollEdges);
  }, [data, zenMode, isLoading]);

  // Everything downstream reads these from CSS (see styles/themes.css) instead
  // of re-deriving isDark/isNeoBrutalist/... booleans per component.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', layoutMode);
    document.documentElement.setAttribute('data-color-mode', isNeoBrutalistMode ? 'light' : isDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-font-family', data?.settings?.fontFamily ?? 'geist');
  }, [layoutMode, isDark, isNeoBrutalistMode, data?.settings?.fontFamily]);

  // Icon colour: tints chrome icons only (see .ui-icon-btn rules in
  // components.css). Unset removes the var, so icons fall back to currentColor.
  const iconAccent = data?.settings?.iconAccent;
  useEffect(() => {
    const tint = iconColor(iconAccent, layoutMode === 'glass' || (!isNeoBrutalistMode && isDark));
    if (tint) document.documentElement.style.setProperty('--icon-accent', tint);
    else document.documentElement.style.removeProperty('--icon-accent');
  }, [iconAccent, layoutMode, isDark, isNeoBrutalistMode]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const isMod = event.ctrlKey || event.metaKey;

      const target = event.target as HTMLElement | null;
      const isTypingTarget = target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      );

      // Command palette: Ctrl/Cmd+K works even while typing elsewhere, like most apps.
      if (isMod && key === 'k') {
        event.preventDefault();
        setSearchInitialQuery('>');
        setIsSearchOpen(true);
        return;
      }

      if (isTypingTarget) return;
      if (!['/', 's', 'p', 'i', 'x', 'z', '?'].includes(key)) return;
      if (['s', 'p', 'i', 'x', 'z'].includes(key) && isMod) return;

      if (key === 's') {
        event.preventDefault();
        // Rather than dying silently in the tabs layout, say where to change it.
        if (resolveNavStyle(useStore.getState().data?.settings) === 'tabs') {
          addToast('Sidebar is off in the Tabs layout. Switch it in Settings → Appearance → Layout', 'info');
          return;
        }
        toggleSidebar();
        return;
      }

      if (key === '/') {
        event.preventDefault();
        // Zen has its own inline search bar; '/' focuses it instead of the modal.
        const zenSearch = document.getElementById('zen-search');
        if (zenSearch) {
          zenSearch.focus();
          return;
        }
        setSearchInitialQuery('');
        setIsSearchOpen(true);
        return;
      }

      if (key === 'p') {
        event.preventDefault();
        promptNewPage();
        return;
      }

      if (key === 'i') {
        event.preventDefault();
        openSettingsModal();
        return;
      }

      if (key === 'x') {
        event.preventDefault();
        toggleBlurMode();
        return;
      }

      if (key === 'z') {
        event.preventDefault();
        updateSettings({ zenMode: !useStore.getState().data?.settings?.zenMode });
        return;
      }

      if (key === '?') {
        event.preventDefault();
        setIsShortcutsHelpOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addToast, toggleSidebar, openSettingsModal, toggleBlurMode, updateSettings]);

  useEffect(() => {
    if (isLoading) return;

    const hasSeenOnboarding = window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === 'true';
    setShowOnboarding(!hasSeenOnboarding);
  }, [isLoading]);

  const closeOnboarding = () => {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
    setShowOnboarding(false);
  };

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center font-mono" style={{ backgroundColor: 'var(--surface)', color: 'var(--text)' }}>
        Loading...
      </div>
    );
  }

  const bg = data?.background || null;
  const isGlassTheme = layoutMode === 'glass';
  const bgStyle = bg?.type === 'image'
    ? { backgroundImage: `url("${bg.value}")` }
    : isGlassTheme
      // Glass needs detail behind it to bend; without a wallpaper the theme
      // paints its own backdrop over the chosen colour.
      ? { backgroundColor: bg?.value ?? 'var(--surface)', backgroundImage: 'var(--page-art)' }
      : bg
        ? { backgroundColor: bg.value }
        : { backgroundColor: 'var(--surface)' };
  // Other themes dim the wallpaper to keep their translucent cards legible;
  // Glass shows it at full strength and dims inside each glass surface instead.
  const bgDim = isGlassTheme || bg?.type === 'color' ? '' : isDark ? 'opacity-70' : 'opacity-40';

  return (
    <div className="flex h-screen w-screen overflow-hidden relative" style={{ backgroundColor: 'var(--surface)', color: 'var(--text)' }}>
      {/* Background Layer (image or color) */}
      <div
        // Dimmed just enough to keep text on the translucent cards readable;
        // the image itself should still be clearly visible.
        className={`absolute inset-0 z-0 ${bgDim} bg-cover bg-center bg-no-repeat`}
        style={bgStyle}
      />

      {/* Sidebar — shown by layout choice, not by theme. Backgrounds and the
          other data actions live in the toolbar's overflow menu in both
          layouts, so no theme can leave a feature unreachable. */}
      {zenMode ? (
        <div className="relative z-10 flex-1 min-w-0">
          <ZenView isDark={isDark} />
        </div>
      ) : (<>
      {navStyle === 'sidebar' && activeSidebar && (
        <div className="z-10 py-3 pl-3">
          <Sidebar />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 relative min-w-0 z-10">
        <Toolbar
          onOpenSearch={() => { setSearchInitialQuery(''); setIsSearchOpen(true); }}
          onOpenShortcutsHelp={() => setIsShortcutsHelpOpen(true)}
          onOpenImportFilePicker={() => importInputRef.current?.click()}
        />
        <main ref={mainRef} onScroll={updateScrollEdges} className="flex-1 overflow-x-auto overflow-y-auto relative no-scrollbar">
          <ScrollEdge side="top" visible={scrollEdges.top} />
          <PageView />
          <ScrollEdge side="bottom" visible={scrollEdges.bottom} />
        </main>
      </div>
      </>)}

      <Toaster
        theme="system"
        position="top-right"
        richColors
        closeButton
        className="toaster group"
        style={{ fontFamily: 'var(--font-sans)' }}
        icons={{
          success: <CircleCheckIcon className="h-4 w-4" />,
          info: <InfoIcon className="h-4 w-4" />,
          warning: <TriangleAlertIcon className="h-4 w-4" />,
          error: <OctagonXIcon className="h-4 w-4" />,
          loading: <Loader2Icon className="h-4 w-4 animate-spin" />,
        }}
        toastOptions={{
          duration: 4000,
          classNames: {
            toast: 'cn-toast',
          },
        }}
      />

      <BackgroundModal isOpen={backgroundModalOpen} onClose={() => setBackgroundModalOpen(false)} />

      <QuickSaveModal />
      <SearchModal
        isOpen={isSearchOpen}
        initialQuery={searchInitialQuery}
        data={data}
        onClose={() => setIsSearchOpen(false)}
        onOpenShortcutsHelp={() => { setIsSearchOpen(false); setIsShortcutsHelpOpen(true); }}
        onOpenImportFilePicker={() => importInputRef.current?.click()}
      />
      <ShortcutsHelpModal isOpen={isShortcutsHelpOpen} onClose={() => setIsShortcutsHelpOpen(false)} />
      <SettingsModal
        isOpen={settingsModalOpen}
        onClose={closeSettingsModal}
        onOpenShortcuts={() => { closeSettingsModal(); setIsShortcutsHelpOpen(true); }}
      />
      <OnboardingModal isOpen={showOnboarding} onClose={closeOnboarding} />
      {/* One prompt for the whole app (new page / new board / rename), raised
          from the store so the palette and every surface share the same flow. */}
      <InputModal
        isOpen={Boolean(prompt)}
        title={prompt?.title}
        label={prompt?.label}
        placeholder={prompt?.placeholder}
        maxLength={prompt?.maxLength}
        onClose={closePrompt}
        onSave={(value) => prompt?.onSave(value)}
      />

      {/* Shared by the toolbar menu and the 'Import JSON' command. */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json"
        className="sr-only"
        aria-label="Import Bookmrk JSON export"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (file) await importData(file).catch(() => {});
          event.target.value = '';
        }}
      />
      {blurMode && <BlurOverlay />}
    </div>
  );
}
